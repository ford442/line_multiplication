// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGpuDevice, MAX_RECOVERY_ATTEMPTS, type GpuClient } from './device';

/** What the next requested device does: survive, die, or fail its first-frame health check. */
type Plan = 'ok' | 'validation-error' | 'hang' | 'shader-error';

type FakeDevice = {
  lose: (reason: GPUDeviceLostReason) => void;
  destroyed: boolean;
};

/** Just enough of the WebGPU API for device setup: every create* returns an inert object. */
const installFakeGpu = (plans: Plan[]) => {
  const devices: FakeDevice[] = [];
  const makeDevice = (plan: Plan) => {
    let resolveLost!: (info: GPUDeviceLostInfo) => void;
    const lost = new Promise<GPUDeviceLostInfo>(r => { resolveLost = r; });
    const fake: FakeDevice = {
      destroyed: false,
      lose: reason => resolveLost({ reason, message: `test loss (${reason})` } as GPUDeviceLostInfo),
    };
    devices.push(fake);
    let submitted = false;
    const inert = () => ({ destroy() {}, getBindGroupLayout: () => ({}), createView: () => ({}), width: 0, height: 0 });
    const device = {
      lost,
      features: new Set<string>(),
      addEventListener() {},
      destroy() { fake.destroyed = true; fake.lose('destroyed'); },
      createShaderModule: () => ({ getCompilationInfo: async () => ({
        messages: plan === 'shader-error' ? [{ type: 'error', lineNum: 1, linePos: 1, message: 'bad' }] : [],
      }) }),
      createBuffer: inert, createTexture: inert, createRenderPipeline: inert, createBindGroup: inert,
      createCommandEncoder: () => ({
        beginRenderPass: () => ({ end() {}, setPipeline() {}, setBindGroup() {}, setVertexBuffer() {}, draw() {} }),
        finish: () => ({}),
      }),
      pushErrorScope() {},
      popErrorScope: async () => {
        // The health-check scope is the one that wraps a submit.
        return submitted && plan === 'validation-error' ? { message: 'bad submit' } : null;
      },
      queue: {
        submit() { submitted = true; },
        writeBuffer() {},
        onSubmittedWorkDone: () => (plan === 'hang' ? new Promise<void>(() => {}) : Promise.resolve()),
      },
    };
    return device as unknown as GPUDevice;
  };
  let next = 0;
  const adapter = { requestDevice: async () => makeDevice(plans[next++] ?? 'ok') };
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => adapter, getPreferredCanvasFormat: () => 'bgra8unorm' } });
  vi.stubGlobal('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2, VERTEX: 4 });
  vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 1 });
  const last = () => {
    const d = devices[devices.length - 1];
    if (!d) throw new Error('no device requested yet');
    return d;
  };
  return { devices, last, requested: () => next };
};

const fakeCanvas = () => ({
  width: 300, height: 150, clientWidth: 0, clientHeight: 0,
  getContext: () => ({ configure() {}, getCurrentTexture: () => ({ createView: () => ({}) }) }),
}) as unknown as HTMLCanvasElement;

/** createGpuDevice with defaults for the options a test does not care about. */
const startDevice = (canvas: HTMLCanvasElement, onUnrecoverable: () => void, clients: GpuClient[] = [], onRestored = () => {}) =>
  createGpuDevice(canvas, { shader: '', clients, onRestored, onUnrecoverable });

const recordingClient = () => {
  const log: string[] = [];
  const client: GpuClient = { mount: gpu => log.push(`mount ${gpu.format}`), unmount: () => log.push('unmount') };
  return { client, log };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('WebGPU device loss', () => {
  it.each(['unknown', 'destroyed'] as const)('rebuilds the device after a %s loss', async reason => {
    const gpu = installFakeGpu([]);
    const onUnrecoverable = vi.fn();
    expect(await startDevice(fakeCanvas(), onUnrecoverable)).not.toBeNull();
    gpu.devices[0]?.lose(reason);
    await vi.advanceTimersByTimeAsync(2000);
    expect(gpu.requested()).toBe(2);
    expect(onUnrecoverable).not.toHaveBeenCalled();
  });

  it('falls back to Canvas 2D when each rebuilt device dies right after adoption', async () => {
    // The sandbox trace from the review: loss, recovery, then the new device is lost as "destroyed".
    const gpu = installFakeGpu([]);
    const onUnrecoverable = vi.fn();
    await startDevice(fakeCanvas(), onUnrecoverable);
    gpu.devices[0]?.lose('unknown');
    for (let i = 0; i < 10 && !onUnrecoverable.mock.calls.length; i++) {
      await vi.advanceTimersByTimeAsync(300 * (i + 1));
      gpu.last().lose('destroyed');
    }
    await vi.advanceTimersByTimeAsync(5000);
    expect(onUnrecoverable).toHaveBeenCalledTimes(1);
    expect(gpu.requested()).toBe(1 + MAX_RECOVERY_ATTEMPTS); // initial device + every rebuild
  });

  it('refills the budget once a rebuilt device stays alive', async () => {
    const gpu = installFakeGpu([]);
    const onUnrecoverable = vi.fn();
    await startDevice(fakeCanvas(), onUnrecoverable);
    for (let i = 0; i < 6; i++) {
      gpu.last().lose('unknown');
      await vi.advanceTimersByTimeAsync(5000); // rebuild, then live well past the stability window
    }
    expect(gpu.requested()).toBe(7);
    expect(onUnrecoverable).not.toHaveBeenCalled();
  });

  it('returns null at once when there is no WebGPU', async () => {
    expect(await startDevice(fakeCanvas(), vi.fn())).toBeNull();
  });

  it('retries a first device that fails its first frame, then gives up after the budget', async () => {
    const flaky = installFakeGpu(['validation-error', 'ok']);
    const recovered = startDevice(fakeCanvas(), vi.fn());
    await vi.advanceTimersByTimeAsync(2000);
    expect((await recovered)?.live).toBe(true);
    expect(flaky.devices[0]?.destroyed).toBe(true);
    expect(flaky.requested()).toBe(2);

    const broken = installFakeGpu(Array(MAX_RECOVERY_ATTEMPTS).fill('validation-error'));
    const onUnrecoverable = vi.fn();
    const none = startDevice(fakeCanvas(), onUnrecoverable);
    await vi.advanceTimersByTimeAsync(20000);
    expect(await none).toBeNull();
    expect(broken.requested()).toBe(MAX_RECOVERY_ATTEMPTS); // the failed first setup counts against the budget
    expect(broken.devices.every(d => d.destroyed)).toBe(true);
    expect(onUnrecoverable).not.toHaveBeenCalled(); // null already tells the caller to use Canvas 2D
  });

  it('does not retry a failure that would repeat, such as a shader the implementation rejects', async () => {
    const gpu = installFakeGpu(['shader-error', 'ok']);
    const created = startDevice(fakeCanvas(), vi.fn());
    await vi.advanceTimersByTimeAsync(5000);
    expect(await created).toBeNull();
    expect(gpu.requested()).toBe(1);
    expect(gpu.devices[0]?.destroyed).toBe(true);
  });

  it('rejects a device whose first frame fails during recovery', async () => {

    const gpu = installFakeGpu(['ok', 'hang', 'validation-error', 'hang']);
    const onUnrecoverable = vi.fn();
    await startDevice(fakeCanvas(), onUnrecoverable);
    gpu.devices[0]?.lose('unknown');
    await vi.advanceTimersByTimeAsync(20000);
    expect(onUnrecoverable).toHaveBeenCalledTimes(1);
    expect(gpu.devices.slice(1).every(d => d.destroyed)).toBe(true);
  });

  it('mounts views on every adopted device and unmounts them on loss', async () => {
    const gpu = installFakeGpu([]);
    const { client, log } = recordingClient();
    const onRestored = vi.fn();
    const handle = await startDevice(fakeCanvas(), vi.fn(), [client], onRestored);
    expect(handle?.live).toBe(true);
    expect(log).toEqual(['mount bgra8unorm']);
    gpu.devices[0]?.lose('unknown');
    await Promise.resolve();
    expect(handle?.live).toBe(false);
    expect(log).toEqual(['mount bgra8unorm', 'unmount']);
    await vi.advanceTimersByTimeAsync(2000);
    expect(log).toEqual(['mount bgra8unorm', 'unmount', 'mount bgra8unorm']);
    expect(onRestored).toHaveBeenCalledTimes(1);
    expect(handle?.live).toBe(true);
  });

  it('rejects and destroys a device whose view setup throws', async () => {
    const gpu = installFakeGpu([]);
    const { client, log } = recordingClient();
    const broken: GpuClient = { mount() { throw new Error('bad pipeline'); }, unmount() {} };
    expect(await startDevice(fakeCanvas(), vi.fn(), [client, broken])).toBeNull();
    expect(gpu.devices[0]?.destroyed).toBe(true);
    expect(log).toEqual(['mount bgra8unorm', 'unmount']);
  });
});
