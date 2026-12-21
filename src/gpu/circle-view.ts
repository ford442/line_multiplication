// WebGPU times-table circle: one line-list draw, no vertex buffer. `vs_circle` derives every position and
// colour from vertex_index and the 16-byte `struct C` uniform, which is written only when a value changes.
import { clampMultiplier, clampPointCount, type CircleState } from '../circle';
import { CLEAR_COLOR, type GpuContext } from './device';
import type { GpuView, View } from '../views/view';

/** `struct C` in shaders.wgsl, as byte offsets. gpu-layout.test.ts checks these against the WGSL struct. */
export const CIRCLE_UNIFORM = {
  multiplier: 0, // f32
  pointCount: 4, // u32
  aspect: 8,     // f32, backing-store width / height
  phase: 12,     // f32, colour rotation in turns
  bytes: 16,
} as const;

type Resources = { gpu: GpuContext; pipeline: GPURenderPipeline; bindGroup: GPUBindGroup; ubuf: GPUBuffer };

const createResources = (gpu: GpuContext): Resources => {
  const { device, module, format } = gpu;
  // Thin 1px segments straight from vertex_index, so there is nothing to expand into quads and no vertex
  // buffer to rebuild. Additive blending lets overlapping chords build up the envelope glow.
  const additive: GPUBlendState = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one', operation: 'add' },
    alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' },
  };
  const pipeline = device.createRenderPipeline({
    label: 'circle',
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_circle' },
    fragment: { module, entryPoint: 'fs_circle', targets: [{ format, blend: additive }] },
    primitive: { topology: 'line-list' },
  });
  const ubuf = device.createBuffer({
    label: 'circle uniforms', size: CIRCLE_UNIFORM.bytes, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const bindGroup = device.createBindGroup({
    label: 'circle', layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 1, resource: { buffer: ubuf } }],
  });
  return { gpu, pipeline, bindGroup, ubuf };
};

export const createGpuCircleView = (): GpuView<View<CircleState>> => {
  let res: Resources | null = null;
  // One buffer, two views, so the u32 field is written as an integer.
  const bytes = new ArrayBuffer(CIRCLE_UNIFORM.bytes);
  const f32 = new Float32Array(bytes), u32 = new Uint32Array(bytes);
  /** Last values written (multiplier, pointCount, aspect, phase); NaN forces the first write on each device. */
  const written = new Float64Array(4).fill(NaN);
  const color: GPURenderPassColorAttachment = {
    view: null as unknown as GPUTextureView, clearValue: CLEAR_COLOR, loadOp: 'clear', storeOp: 'store',
  };
  const passDesc: GPURenderPassDescriptor = { label: 'circle', colorAttachments: [color] };
  const encDesc: GPUCommandEncoderDescriptor = { label: 'circle' };
  const commands: GPUCommandBuffer[] = [];

  const write = (r: Resources, multiplier: number, n: number, aspect: number, phase: number) => {
    const k = written;
    if (k[0] === multiplier && k[1] === n && k[2] === aspect && k[3] === phase) return;
    f32[CIRCLE_UNIFORM.multiplier / 4] = multiplier;
    u32[CIRCLE_UNIFORM.pointCount / 4] = n;
    f32[CIRCLE_UNIFORM.aspect / 4] = aspect;
    f32[CIRCLE_UNIFORM.phase / 4] = phase;
    r.gpu.device.queue.writeBuffer(r.ubuf, 0, bytes);
    k[0] = multiplier; k[1] = n; k[2] = aspect; k[3] = phase;
  };

  return {
    mount(gpu) { res = createResources(gpu); written.fill(NaN); },
    unmount() { res = null; },
    invalidate() {}, // every render redraws the whole frame
    render(c) {
      const r = res;
      if (!r) return;
      const { device, context, canvas } = r.gpu;
      if (!canvas.width || !canvas.height) return;
      const n = clampPointCount(c.pointCount);
      // aspect comes from the backing store the pass actually draws into, so it follows every resize.
      write(r, clampMultiplier(c.multiplier), n, canvas.width / canvas.height, c.phase);

      color.view = context.getCurrentTexture().createView();
      const enc = device.createCommandEncoder(encDesc);
      const pass = enc.beginRenderPass(passDesc);
      pass.setPipeline(r.pipeline); pass.setBindGroup(0, r.bindGroup);
      pass.draw(n * 2); // two vertices per segment; positions and colours all come from vertex_index
      pass.end();
      commands[0] = enc.finish();
      device.queue.submit(commands);
    },
    dispose() { res?.ubuf.destroy(); res = null; },
  };
};
