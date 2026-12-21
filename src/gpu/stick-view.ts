// WebGPU stick diagram: ground plane, thick line quads and dot quads, all instanced from two vertex buffers.
import { COLOR_A, COLOR_B } from '../geometry';
import { zoneColor } from '../palette';
import { CLEAR_COLOR, type GpuContext } from './device';
import type { GpuView, ModelView } from '../views/view';
import { dotsShown, focusRadius, linesShown, type StickModel, type StickScene } from '../views/sticks';

const LINE_FLOATS = 10, DOT_FLOATS = 7;
/** CSS-pixel dot size passed to `vs_dots` */
const DOT_SIZE = 3;

/**
 * `struct U` in shaders.wgsl, as float offsets into the uniform buffer. gpu-layout.test.ts checks these
 * against the WGSL struct, so a field added on one side only fails the tests.
 */
export const STICK_UNIFORM = {
  viewProj: 0,  // mat4x4<f32>
  p0: 16,       // revealA, revealB, zonesShown, time (s)
  p1: 20,       // focusZone, focusAmt, focusCx, focusCy
  p2: 24,       // focusRadius, focusColor.rgb
  viewport: 28, // CSS width, height, dot size, padding
  floats: 32,
} as const;

/** A vertex buffer that only ever grows; contents are replaced with queue.writeBuffer. */
type GrowBuffer = { buffer: GPUBuffer; capacity: number };

/** Grow-only: reuse the buffer while it is big enough, otherwise replace it with a larger one. */
const ensureCapacity = (device: GPUDevice, cur: GrowBuffer | null, bytes: number, label: string): GrowBuffer => {
  if (cur && cur.capacity >= bytes) return cur;
  cur?.buffer.destroy();
  const capacity = Math.max(bytes, (cur?.capacity ?? 0) * 2, 1024);
  return { buffer: device.createBuffer({ label, size: capacity, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }), capacity };
};

type Resources = {
  gpu: GpuContext;
  ubuf: GPUBuffer;
  ground: GPURenderPipeline; groundBG: GPUBindGroup;
  lines: GPURenderPipeline; linesBG: GPUBindGroup;
  dots: GPURenderPipeline; dotsBG: GPUBindGroup;
  lineBuf: GrowBuffer | null;
  dotBuf: GrowBuffer | null;
};

const createResources = (gpu: GpuContext): Resources => {
  const { device, module, format } = gpu;
  const ubuf = device.createBuffer({
    label: 'sticks uniforms', size: STICK_UNIFORM.floats * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const depth: GPUDepthStencilState = { format: gpu.depthFormat, depthCompare: 'less', depthWriteEnabled: false };
  // The shaders emit straight (non-premultiplied) colour, so blend with plain src-alpha.
  const blend: GPUBlendState = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  };
  const ground = device.createRenderPipeline({
    label: 'sticks ground',
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_ground' },
    fragment: { module, entryPoint: 'fs_ground', targets: [{ format }] },
    depthStencil: { ...depth, depthWriteEnabled: true },
  });
  const lines = device.createRenderPipeline({
    label: 'sticks lines',
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs_lines',
      buffers: [{ arrayStride: LINE_FLOATS * 4, stepMode: 'instance', attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x2' },
        { shaderLocation: 1, offset: 8, format: 'float32x2' },
        { shaderLocation: 2, offset: 16, format: 'float32x3' },
        { shaderLocation: 3, offset: 28, format: 'float32x3' },
      ] }],
    },
    fragment: { module, entryPoint: 'fs_lines', targets: [{ format, blend }] },
    depthStencil: depth,
  });
  const dots = device.createRenderPipeline({
    label: 'sticks dots',
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs_dots',
      buffers: [{ arrayStride: DOT_FLOATS * 4, stepMode: 'instance', attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x2' },
        { shaderLocation: 1, offset: 8, format: 'float32x3' },
        { shaderLocation: 2, offset: 20, format: 'float32x2' },
      ] }],
    },
    fragment: { module, entryPoint: 'fs_dots', targets: [{ format, blend }] },
    depthStencil: depth,
  });
  const bg = (p: GPURenderPipeline, label: string) => device.createBindGroup({
    label, layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }],
  });
  return {
    gpu, ubuf,
    ground, groundBG: bg(ground, 'sticks ground'),
    lines, linesBG: bg(lines, 'sticks lines'),
    dots, dotsBG: bg(dots, 'sticks dots'),
    lineBuf: null, dotBuf: null,
  };
};

const packLines = (m: StickModel) => {
  const data = new Float32Array(m.geo.lines.length * LINE_FLOATS);
  m.geo.lines.forEach((l, i) => {
    const c = l.set === 0 ? COLOR_A : COLOR_B;
    data.set([l.x1, l.y1, l.x2, l.y2, c[0], c[1], c[2], l.order, l.set, l.power], i * LINE_FLOATS);
  });
  return data;
};

const packDots = (m: StickModel) => {
  const data = new Float32Array(m.geo.dots.length * DOT_FLOATS);
  m.geo.dots.forEach((d, i) => {
    const c = zoneColor(d.zone);
    data.set([d.x, d.y, c[0], c[1], c[2], d.zone, d.order], i * DOT_FLOATS);
  });
  return data;
};

export const createGpuStickView = (): GpuView<ModelView<StickModel, StickScene>> => {
  let res: Resources | null = null;
  let model: StickModel | null = null;
  let lineData = new Float32Array(0), dotData = new Float32Array(0);
  const uniforms = new Float32Array(STICK_UNIFORM.floats);
  // Reused every frame; only the attachment views change.
  const color: GPURenderPassColorAttachment = {
    view: null as unknown as GPUTextureView, clearValue: CLEAR_COLOR, loadOp: 'clear', storeOp: 'store',
  };
  const depth: GPURenderPassDepthStencilAttachment = {
    view: null as unknown as GPUTextureView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store',
  };
  const passDesc: GPURenderPassDescriptor = { label: 'sticks', colorAttachments: [color], depthStencilAttachment: depth };
  const encDesc: GPUCommandEncoderDescriptor = { label: 'sticks' };
  const commands: GPUCommandBuffer[] = [];

  const upload = (r: Resources) => {
    const { device } = r.gpu;
    r.lineBuf = ensureCapacity(device, r.lineBuf, lineData.byteLength, 'sticks lines');
    r.dotBuf = ensureCapacity(device, r.dotBuf, dotData.byteLength, 'sticks dots');
    if (lineData.byteLength) device.queue.writeBuffer(r.lineBuf.buffer, 0, lineData);
    if (dotData.byteLength) device.queue.writeBuffer(r.dotBuf.buffer, 0, dotData);
  };

  return {
    mount(gpu) {
      res = createResources(gpu);
      upload(res);
    },
    unmount() { res = null; }, // the device is gone, and its buffers with it
    setModel(m) {
      model = m;
      lineData = packLines(m);
      dotData = packDots(m);
      if (res) upload(res);
    },
    invalidate() {}, // every render redraws the whole frame
    render(s) {
      const r = res, m = model;
      if (!r || !m) return;
      const { device, context, canvas } = r.gpu;
      const fz = m.geo.zones[s.focusZone];
      const fc = zoneColor(Math.max(s.focusZone, 0));
      const u = uniforms, U = STICK_UNIFORM;
      u.set(s.viewProj, U.viewProj);
      u[U.p0] = s.revealA; u[U.p0 + 1] = s.revealB; u[U.p0 + 2] = s.zonesShown; u[U.p0 + 3] = s.time / 1000;
      u[U.p1] = s.focusZone; u[U.p1 + 1] = fz ? s.focusAmt : 0; u[U.p1 + 2] = fz?.cx ?? 0; u[U.p1 + 3] = fz?.cy ?? 0;
      u[U.p2] = fz ? focusRadius(m, s.focusZone) : 0; u[U.p2 + 1] = fc[0]; u[U.p2 + 2] = fc[1]; u[U.p2 + 3] = fc[2];
      u[U.viewport] = canvas.clientWidth; u[U.viewport + 1] = canvas.clientHeight; u[U.viewport + 2] = DOT_SIZE; u[U.viewport + 3] = 0;
      device.queue.writeBuffer(r.ubuf, 0, u);

      color.view = context.getCurrentTexture().createView();
      depth.view = r.gpu.depthView();
      const enc = device.createCommandEncoder(encDesc);
      const pass = enc.beginRenderPass(passDesc);
      pass.setPipeline(r.ground); pass.setBindGroup(0, r.groundBG); pass.draw(6);
      const shownA = linesShown(m.lineKeysA, s.revealA), shownB = linesShown(m.lineKeysB, s.revealB);
      if ((shownA || shownB) && r.lineBuf) {
        pass.setPipeline(r.lines); pass.setBindGroup(0, r.linesBG); pass.setVertexBuffer(0, r.lineBuf.buffer);
        if (shownA) pass.draw(6, shownA);
        if (shownB) pass.draw(6, shownB, 0, m.aCount);
      }
      const shownDots = dotsShown(m, s.zonesShown);
      if (shownDots && r.dotBuf) {
        pass.setPipeline(r.dots); pass.setBindGroup(0, r.dotsBG); pass.setVertexBuffer(0, r.dotBuf.buffer);
        pass.draw(6, shownDots);
      }
      pass.end();
      commands[0] = enc.finish();
      device.queue.submit(commands);
    },
    dispose() {
      res?.lineBuf?.buffer.destroy();
      res?.dotBuf?.buffer.destroy();
      res?.ubuf.destroy();
      res = null;
    },
  };
};
