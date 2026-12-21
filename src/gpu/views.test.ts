import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildGeometry } from '../geometry';
import { mat4 } from '../math';
import { stickModel, type StickScene } from '../views/sticks';
import type { GpuContext } from './device';
import { createGpuStickView, STICK_UNIFORM } from './stick-view';
import { createGpuCircleView } from './circle-view';

type Call = [string, ...unknown[]];

/** A device that records draws and buffer writes. */
const fakeGpu = (width = 1000, height = 900) => {
  const calls: Call[] = [];
  const labels: string[] = [];
  const obj = (d?: { label?: string }) => { if (d?.label) labels.push(d.label); return { destroy() {}, getBindGroupLayout: () => ({}), createView: () => ({}) }; };
  const device = {
    createBuffer: obj, createRenderPipeline: obj, createBindGroup: obj, createTexture: obj,
    createCommandEncoder: (d?: { label?: string }) => {
      obj(d);
      return {
        beginRenderPass: (p: { label?: string }) => {
          calls.push(['pass', p.label]);
          return {
            setPipeline() {}, setBindGroup() {}, setVertexBuffer() {}, end() {},
            draw: (...args: unknown[]) => { calls.push(['draw', ...args]); },
          };
        },
        finish: () => ({}),
      };
    },
    queue: {
      writeBuffer: (_b: unknown, _o: number, data: ArrayBufferView | ArrayBuffer) => {
        const bytes = data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
        calls.push(['write', bytes]);
      },
      submit() {},
    },
  };
  vi.stubGlobal('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2, VERTEX: 4 });
  const ctx: GpuContext = {
    device: device as unknown as GPUDevice,
    context: { getCurrentTexture: () => ({ createView: () => ({}) }) } as unknown as GPUCanvasContext,
    canvas: { width, height, clientWidth: width / 2, clientHeight: height / 2 } as HTMLCanvasElement,
    format: 'bgra8unorm', module: {} as GPUShaderModule, depthFormat: 'depth24plus', timestamps: false,
    depthView: () => ({}) as GPUTextureView,
  };
  return { ctx, calls, labels, draws: () => calls.filter(c => c[0] === 'draw').map(c => c.slice(1)) };
};

const scene = (over: Partial<StickScene> = {}): StickScene =>
  ({ revealA: 1, revealB: 1, zonesShown: 99, focusZone: -1, focusAmt: 0, time: 0, viewProj: mat4.create(), ...over });

beforeEach(() => { vi.unstubAllGlobals(); });

describe('GPU stick view', () => {
  it('draws the ground, each revealed line set and the shown dots', () => {
    const gpu = fakeGpu();
    const view = createGpuStickView();
    const geo = buildGeometry(47, 36);
    view.mount(gpu.ctx);
    view.setModel(stickModel(geo));
    view.render(scene());
    const aCount = geo.lines.filter(l => l.set === 0).length;
    expect(gpu.draws()).toEqual([[6], [6, aCount], [6, geo.lines.length - aCount, 0, aCount], [6, geo.dotCount]]);

    gpu.calls.length = 0;
    view.render(scene({ revealA: 0.5, revealB: 0, zonesShown: 1 }));
    const halfA = geo.lines.filter(l => l.set === 0 && l.order < 0.5 * 1.35).length;
    const ones = geo.zones[0]!.count;
    expect(gpu.draws()).toEqual([[6], [6, halfA], [6, ones]]);
  });

  it('draws one patch per digit pair when the dots exceed the budget, and uploads no dot buffer', () => {
    const gpu = fakeGpu();
    const view = createGpuStickView();
    const geo = buildGeometry('9'.repeat(200), '9'.repeat(200)); // 3.24M dots, 40,000 digit pairs
    view.mount(gpu.ctx);
    view.setModel(stickModel(geo));
    view.render(scene({ zonesShown: 1 }));
    const draws = gpu.draws();
    expect(draws[draws.length - 1]).toEqual([6, geo.clusters.length]);
    expect(geo.clusters.length).toBe(40_000);
    const largest = Math.max(...gpu.calls.filter(c => c[0] === 'write').map(c => (c[1] as ArrayBuffer).byteLength));
    expect(largest).toBeLessThan(geo.dotCount * 4); // patches only: 8 floats × 40,000
  });

  it('writes the scene into the uniform layout the shader expects', () => {
    const gpu = fakeGpu();
    const view = createGpuStickView();
    const geo = buildGeometry(12, 3);
    view.mount(gpu.ctx);
    view.setModel(stickModel(geo));
    gpu.calls.length = 0;
    view.render(scene({ revealA: 0.25, revealB: 0.75, zonesShown: 1.5, time: 2000, focusZone: 1, focusAmt: 0.5 }));
    const write = gpu.calls.find(c => c[0] === 'write')![1] as ArrayBuffer;
    const u = new Float32Array(write);
    const U = STICK_UNIFORM;
    expect(u.length).toBe(U.floats);
    expect([...u.subarray(U.p0, U.p0 + 4)]).toEqual([0.25, 0.75, 1.5, 2]);
    expect([u[U.p1], u[U.p1 + 1]]).toEqual([1, 0.5]);
    expect(u[U.p1 + 2]).toBeCloseTo(geo.zones[1]!.cx, 5);
    expect([u[U.viewport], u[U.viewport + 1], u[U.viewport + 2]]).toEqual([500, 450, 3]);
  });

  it('labels its GPU objects, draws nothing while unmounted and re-uploads on remount', () => {
    const gpu = fakeGpu();
    const view = createGpuStickView();
    view.setModel(stickModel(buildGeometry(12, 3)));
    view.render(scene());
    expect(gpu.calls).toEqual([]);
    view.mount(gpu.ctx);
    expect(gpu.labels).toEqual(expect.arrayContaining(['sticks uniforms', 'sticks lines', 'sticks dots', 'sticks ground']));
    expect(gpu.calls.filter(c => c[0] === 'write')).toHaveLength(2); // lines + dots uploaded on mount
    view.unmount();
    view.render(scene());
    expect(gpu.draws()).toEqual([]);
  });
});

describe('GPU circle view', () => {
  it('draws pointCount × 2 vertices and writes the uniform only when a value changes', () => {
    const gpu = fakeGpu(1000, 500);
    const view = createGpuCircleView();
    view.mount(gpu.ctx);
    const c = { multiplier: 51, pointCount: 2000, phase: 0 };
    view.render(c);
    view.render(c);
    expect(gpu.draws()).toEqual([[4000], [4000]]);
    const writes = () => gpu.calls.filter(x => x[0] === 'write');
    expect(writes()).toHaveLength(1);
    const bytes = writes()[0]![1] as ArrayBuffer;
    expect(new Float32Array(bytes)[0]).toBe(51);
    expect(new Uint32Array(bytes)[1]).toBe(2000);
    expect(new Float32Array(bytes)[2]).toBe(2);
    view.render({ ...c, phase: 0.5 });
    expect(writes()).toHaveLength(2);
    view.unmount(); view.mount(gpu.ctx); // a new device starts with an unwritten buffer
    view.render({ ...c, phase: 0.5 });
    expect(writes()).toHaveLength(3);
  });
});
