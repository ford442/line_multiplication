// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWebGPURenderer } from './gpu';

/** What the next requested device does: survive, die, or fail its first-frame health check. */
type Plan = 'ok' | 'validation-error' | 'hang';

type FakeDevice = {
  lose: (reason: GPUDeviceLostReason) => void;
  destroyed: boolean;
};

/** Just enough of the WebGPU API for setupGpu: every create* returns an inert object. */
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
      addEventListener() {},
      destroy() { fake.destroyed = true; fake.lose('destroyed'); },
      createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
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

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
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
    expect(await createWebGPURenderer(fakeCanvas(), onUnrecoverable)).not.toBeNull();
    gpu.devices[0]?.lose(reason);
    await vi.advanceTimersByTimeAsync(2000);
    expect(gpu.requested()).toBe(2);
    expect(onUnrecoverable).not.toHaveBeenCalled();
  });

  it('falls back to Canvas 2D when each rebuilt device dies right after adoption', async () => {
    // The sandbox trace from the review: loss, recovery, then the new device is lost as "destroyed".
    const gpu = installFakeGpu([]);
    const onUnrecoverable = vi.fn();
    await createWebGPURenderer(fakeCanvas(), onUnrecoverable);
    gpu.devices[0]?.lose('unknown');
    for (let i = 0; i < 10 && !onUnrecoverable.mock.calls.length; i++) {
      await vi.advanceTimersByTimeAsync(300 * (i + 1));
      gpu.last().lose('destroyed');
    }
    await vi.advanceTimersByTimeAsync(5000);
    expect(onUnrecoverable).toHaveBeenCalledTimes(1);
    expect(gpu.requested()).toBe(4); // initial device + MAX_RECOVERY_ATTEMPTS rebuilds
  });

  it('refills the budget once a rebuilt device stays alive', async () => {
    const gpu = installFakeGpu([]);
    const onUnrecoverable = vi.fn();
    await createWebGPURenderer(fakeCanvas(), onUnrecoverable);
    for (let i = 0; i < 6; i++) {
      gpu.last().lose('unknown');
      await vi.advanceTimersByTimeAsync(5000); // rebuild, then live well past the stability window
    }
    expect(gpu.requested()).toBe(7);
    expect(onUnrecoverable).not.toHaveBeenCalled();
  });

  it('rejects a device whose first frame fails, at startup and during recovery', async () => {
    expect(await createWebGPURenderer(fakeCanvas(), vi.fn())).toBeNull();
    const startup = installFakeGpu(['validation-error']);
    expect(await createWebGPURenderer(fakeCanvas(), vi.fn())).toBeNull();
    expect(startup.devices[0]?.destroyed).toBe(true);

    const gpu = installFakeGpu(['ok', 'hang', 'validation-error', 'hang']);
    const onUnrecoverable = vi.fn();
    await createWebGPURenderer(fakeCanvas(), onUnrecoverable);
    gpu.devices[0]?.lose('unknown');
    await vi.advanceTimersByTimeAsync(20000);
    expect(onUnrecoverable).toHaveBeenCalledTimes(1);
    expect(gpu.devices.slice(1).every(d => d.destroyed)).toBe(true);
  });
});
