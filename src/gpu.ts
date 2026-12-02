import shader from './shaders.wgsl?raw';
import { mat4, vec3, project, Mat4 } from './math';
import { Geometry, zoneColor, COLOR_A, COLOR_B } from './geometry';
import { cameraFor, focusRadius, Renderer } from './renderer';

export const createWebGPURenderer = async (canvas: HTMLCanvasElement): Promise<Renderer | null> => {
  if (!navigator.gpu) return null;
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const context = canvas.getContext('webgpu');
  if (!context) return null;
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'premultiplied' });

  const ubuf = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const module = device.createShaderModule({ code: shader });
  const depth: GPUDepthStencilState = { format: 'depth24plus', depthCompare: 'less', depthWriteEnabled: false };
  const blend: GPUBlendState = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  };
  const ground = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_ground' },
    fragment: { module, entryPoint: 'fs_ground', targets: [{ format }] },
    depthStencil: { ...depth, depthWriteEnabled: true },
  });
  const linesP = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs_lines',
      buffers: [{ arrayStride: 40, stepMode: 'instance', attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x2' },
        { shaderLocation: 1, offset: 8, format: 'float32x2' },
        { shaderLocation: 2, offset: 16, format: 'float32x3' },
        { shaderLocation: 3, offset: 28, format: 'float32x3' },
      ] }],
    },
    fragment: { module, entryPoint: 'fs_lines', targets: [{ format, blend }] },
    depthStencil: depth,
  });
  const dotsP = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs_dots',
      buffers: [{ arrayStride: 28, stepMode: 'instance', attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x2' },
        { shaderLocation: 1, offset: 8, format: 'float32x3' },
        { shaderLocation: 2, offset: 20, format: 'float32x2' },
      ] }],
    },
    fragment: { module, entryPoint: 'fs_dots', targets: [{ format, blend }] },
    depthStencil: depth,
  });
  const bg = (p: GPURenderPipeline) => device.createBindGroup({
    layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }],
  });
  const groundBG = bg(ground), linesBG = bg(linesP), dotsBG = bg(dotsP);

  let depthTex: GPUTexture | null = null;
  let lineBuf: GPUBuffer | null = null, dotBuf: GPUBuffer | null = null;
  let nLines = 0, nDots = 0;
  let geo: Geometry | null = null;
  let viewProj: Mat4 = mat4.create();
  const uniforms = new Float32Array(32);

  const r: Renderer = {
    kind: 'webgpu',
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      depthTex?.destroy();
      depthTex = device.createTexture({ size: [canvas.width, canvas.height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
    },
    setGeometry(g) {
      geo = g;
      const L = new Float32Array(Math.max(g.lines.length, 1) * 10);
      g.lines.forEach((l, i) => {
        const c = l.set === 0 ? COLOR_A : COLOR_B;
        L.set([l.x1, l.y1, l.x2, l.y2, c[0], c[1], c[2], l.order, l.set, l.power], i * 10);
      });
      const D = new Float32Array(Math.max(g.dots.length, 1) * 7);
      g.dots.forEach((d, i) => {
        const c = zoneColor(d.zone);
        D.set([d.x, d.y, c[0], c[1], c[2], d.zone, d.order], i * 7);
      });
      lineBuf?.destroy(); dotBuf?.destroy();
      lineBuf = device.createBuffer({ size: L.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      dotBuf = device.createBuffer({ size: D.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(lineBuf, 0, L);
      device.queue.writeBuffer(dotBuf, 0, D);
      nLines = g.lines.length; nDots = g.dots.length;
    },
    render(s) {
      if (!geo || !depthTex) return;
      viewProj = cameraFor(geo, s, canvas.width / canvas.height);
      const fz = geo.zones[s.focusZone];
      const fc = zoneColor(Math.max(s.focusZone, 0));
      uniforms.set(viewProj, 0);
      uniforms.set([s.revealA, s.revealB, s.zonesShown, s.time / 1000], 16);
      uniforms.set([s.focusZone, fz ? s.focusAmt : 0, fz?.cx ?? 0, fz?.cy ?? 0], 20);
      uniforms.set([fz ? focusRadius(geo, s.focusZone) : 0, fc[0], fc[1], fc[2]], 24);
      uniforms.set([Math.max(canvas.clientWidth, 1), Math.max(canvas.clientHeight, 1), 3, 0], 28);
      device.queue.writeBuffer(ubuf, 0, uniforms);

      const enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), clearValue: { r: 0.02, g: 0.02, b: 0.03, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: depthTex.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setPipeline(ground); pass.setBindGroup(0, groundBG); pass.draw(6);
      if (nLines && lineBuf) {
        pass.setPipeline(linesP); pass.setBindGroup(0, linesBG); pass.setVertexBuffer(0, lineBuf);
        const firstB = geo.lines.findIndex(l => l.set === 1);
        const aCount = firstB < 0 ? nLines : firstB;
        const shownA = geo.lines.slice(0, aCount).filter(l => l.order < s.revealA * 1.35).length;
        const shownB = geo.lines.slice(aCount).filter(l => l.order < s.revealB * 1.35).length;
        if (shownA) pass.draw(6, shownA);
        if (shownB) pass.draw(6, shownB, 0, aCount);
      }
      if (nDots && dotBuf) {
        const shown = geo.dots.filter(d => d.zone + d.order * 0.8 < s.zonesShown).length;
        if (shown) { pass.setPipeline(dotsP); pass.setBindGroup(0, dotsBG); pass.setVertexBuffer(0, dotBuf); pass.draw(6, shown); }
      }
      pass.end();
      device.queue.submit([enc.finish()]);
    },
    toScreen(x, y) {
      const p = project(vec3.create(x, 0, y), viewProj, canvas.clientWidth, canvas.clientHeight);
      return p;
    },
  };
  r.resize();
  return r;
};

export const startRenderLoop = (frame: (now: number) => void) => {
  const tick = (now: number) => {
    frame(now);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
