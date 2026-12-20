import shader from './shaders.wgsl?raw';
import { mat4, vec3, project, type Mat4 } from './math';
import { type Geometry, zoneColor, COLOR_A, COLOR_B } from './geometry';
import { backingSize, cameraFor, focusRadius, type Renderer } from './renderer';
import { clampMultiplier, clampPointCount } from './circle';

const DEPTH_FORMAT: GPUTextureFormat = 'depth24plus';
/** Consecutive failures (setups that fail, or devices lost before STABLE_MS) before Canvas 2D takes over. */
const MAX_RECOVERY_ATTEMPTS = 3;
/** A device that stays alive this long counts as healthy and resets the failure budget. */
const STABLE_MS = 1000;
/** How long the first-frame health check may take before the device is treated as unusable. */
const HEALTH_TIMEOUT_MS = 3000;
const LINE_FLOATS = 10, DOT_FLOATS = 7;
const CLEAR = { r: 0.02, g: 0.02, b: 0.03, a: 1 };

// The circle's whole per-frame input, laid out as struct C in shaders.wgsl: f32 multiplier, u32 pointCount,
// f32 aspect, f32 phase (16 bytes). One buffer, two views, so the u32 field is written as an integer.
const CIRCLE_BYTES = 16;
const circleBytes = new ArrayBuffer(CIRCLE_BYTES);
const circleF32 = new Float32Array(circleBytes), circleU32 = new Uint32Array(circleBytes);

/** A vertex buffer that only ever grows; contents are replaced with queue.writeBuffer. */
type GrowBuffer = { buffer: GPUBuffer; capacity: number };

/** Everything that belongs to one GPUDevice. Dropped wholesale when the device is lost. */
type Gpu = {
  device: GPUDevice;
  context: GPUCanvasContext;
  ubuf: GPUBuffer;
  ground: GPURenderPipeline; groundBG: GPUBindGroup;
  lines: GPURenderPipeline; linesBG: GPUBindGroup;
  dots: GPURenderPipeline; dotsBG: GPUBindGroup;
  /** Times-table circle: line-list pipeline, no vertex buffer; the 16-byte uniform is its only input. */
  circle: GPURenderPipeline; circleBG: GPUBindGroup; cbuf: GPUBuffer;
  /** Last values written to `cbuf` (multiplier, pointCount, aspect, phase); NaN forces the first write. */
  circleKey: Float64Array;
  depthTex: GPUTexture | null;
  lineBuf: GrowBuffer | null;
  dotBuf: GrowBuffer | null;
};

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const requestDevice = async (): Promise<GPUDevice | null> => {
  if (!navigator.gpu) return null;
  // powerPreference is only a hint; some adapters refuse it, so retry without options.
  const adapter = (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))
    ?? (await navigator.gpu.requestAdapter());
  return adapter ? adapter.requestDevice() : null;
};

/** Builds a device, configures the canvas and creates all pipelines. Returns null (never throws on the
 *  expected failure modes) so the caller can fall back to Canvas 2D. */
const setupGpu = async (canvas: HTMLCanvasElement): Promise<Gpu | null> => {
  const device = await requestDevice();
  if (!device) return null;
  const fail = (...msg: unknown[]) => { console.warn(...msg); device.destroy(); return null; };

  device.addEventListener('uncapturederror', e => console.error('WebGPU uncaptured error:', e.error.message));

  const context = canvas.getContext('webgpu');
  if (!context) return fail('WebGPU: canvas.getContext("webgpu") returned null');
  const format = navigator.gpu.getPreferredCanvasFormat();
  try {
    context.configure({
      device, format,
      alphaMode: 'opaque',                 // full-bleed stage: nothing shows through the canvas
      colorSpace: 'srgb',                  // keep the place-value palette independent of future defaults
      toneMapping: { mode: 'extended' },   // 0–1 stays as authored instead of the standard tone map
    });
  } catch (e) {
    return fail('WebGPU: context.configure failed', e);
  }

  const module = device.createShaderModule({ code: shader });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter(m => m.type === 'error');
  if (errors.length) {
    return fail('WebGPU: shader compilation failed\n' +
      errors.map(m => `  ${m.lineNum}:${m.linePos} ${m.message}`).join('\n'));
  }

  device.pushErrorScope('validation');
  const ubuf = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const depth: GPUDepthStencilState = { format: DEPTH_FORMAT, depthCompare: 'less', depthWriteEnabled: false };
  // The shaders emit straight (non-premultiplied) colour, so blend with plain src-alpha.
  const blend: GPUBlendState = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  };
  const ground = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_ground' },
    fragment: { module, entryPoint: 'fs_ground', targets: [{ format }] },
    depthStencil: { ...depth, depthWriteEnabled: true },
  });
  const lines = device.createRenderPipeline({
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
  // Circle: thin 1px segments straight from vertex_index, so there is nothing to expand into quads and no
  // vertex buffer to rebuild. Additive blending lets overlapping chords build up the envelope glow.
  const additive: GPUBlendState = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one', operation: 'add' },
    alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' },
  };
  const circle = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_circle' },
    fragment: { module, entryPoint: 'fs_circle', targets: [{ format, blend: additive }] },
    primitive: { topology: 'line-list' },
  });
  const cbuf = device.createBuffer({ size: CIRCLE_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const circleBG = device.createBindGroup({
    layout: circle.getBindGroupLayout(0), entries: [{ binding: 1, resource: { buffer: cbuf } }],
  });
  const bg = (p: GPURenderPipeline) => device.createBindGroup({
    layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }],
  });
  const groundBG = bg(ground), linesBG = bg(lines), dotsBG = bg(dots);
  const err = await device.popErrorScope();
  if (err) return fail('WebGPU: pipeline creation failed:', err.message);

  // First-frame health check: a device can be handed out and then reject work or die straight away.
  // Clear the canvas once and wait for the queue, so success means the device has actually presented.
  const unhealthy = await firstFrameProblem(device, context, canvas);
  if (unhealthy) return fail('WebGPU: first-frame health check failed:', unhealthy);

  return {
    device, context, ubuf, ground, groundBG, lines, linesBG, dots, dotsBG,
    circle, circleBG, cbuf, circleKey: new Float64Array(4).fill(NaN),
    depthTex: null, lineBuf: null, dotBuf: null,
  };
};

/** Submits one clear pass and returns a description of what went wrong, or null if the device is usable. */
const firstFrameProblem = async (
  device: GPUDevice, context: GPUCanvasContext, canvas: HTMLCanvasElement,
): Promise<string | null> => {
  let scope: Promise<GPUError | null>;
  device.pushErrorScope('validation');
  try {
    const enc = device.createCommandEncoder();
    if (canvas.width && canvas.height) {
      enc.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), clearValue: CLEAR, loadOp: 'clear', storeOp: 'store' }],
      }).end();
    }
    device.queue.submit([enc.finish()]);
  } finally {
    scope = device.popErrorScope();
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.all([device.queue.onSubmittedWorkDone(), scope])
        .then(([, e]) => (e ? `validation error: ${e.message}` : null), (e: unknown) => String(e)),
      device.lost.then(i => `device lost (${i.reason}): ${i.message}`),
      new Promise<string>(resolve => { timer = setTimeout(() => resolve('timed out'), HEALTH_TIMEOUT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

/** Grow-only: reuse the buffer while it is big enough, otherwise replace it with a larger one. */
const ensureCapacity = (device: GPUDevice, cur: GrowBuffer | null, bytes: number): GrowBuffer => {
  if (cur && cur.capacity >= bytes) return cur;
  cur?.buffer.destroy();
  const capacity = Math.max(bytes, (cur?.capacity ?? 0) * 2, 1024);
  return { buffer: device.createBuffer({ size: capacity, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }), capacity };
};

/**
 * Creates the WebGPU renderer, or returns null when WebGPU is unavailable (caller falls back to Canvas 2D).
 * A lost device is rebuilt on the same canvas, whatever the loss reason: the app never destroys a device it
 * has adopted, so even `destroyed` came from the browser or driver. Failed rebuilds and devices that die
 * within STABLE_MS share one budget; once it is spent, `onUnrecoverable` is called once (Canvas 2D).
 */
export const createWebGPURenderer = async (
  canvas: HTMLCanvasElement,
  onUnrecoverable: () => void,
): Promise<Renderer | null> => {
  let gpu: Gpu | null = null;
  let geo: Geometry | null = null;
  let lineData = new Float32Array(0), dotData = new Float32Array(0);
  let nLines = 0, nDots = 0;
  let viewProj: Mat4 = mat4.create();
  let recovering = false;
  let gaveUp = false;
  let failures = 0; // consecutive; reset once an adopted device has stayed alive for STABLE_MS
  let stableTimer: ReturnType<typeof setTimeout> | undefined;
  const uniforms = new Float32Array(32);

  const ensureDepth = (g: Gpu) => {
    if (g.depthTex && g.depthTex.width === canvas.width && g.depthTex.height === canvas.height) return;
    g.depthTex?.destroy();
    g.depthTex = g.device.createTexture({
      size: [canvas.width, canvas.height], format: DEPTH_FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
  };

  /** Re-sync the backing store if the layout box or devicePixelRatio changed since the last resize(). */
  const syncBacking = () => {
    const want = backingSize(canvas);
    if (canvas.width !== want.width || canvas.height !== want.height) r.resize();
  };

  /** CPU side of the circle: write the uniform only when a value actually changed (slider, resize, phase). */
  const writeCircleUniform = (g: Gpu, multiplier: number, n: number, aspect: number, phase: number) => {
    const k = g.circleKey;
    if (k[0] === multiplier && k[1] === n && k[2] === aspect && k[3] === phase) return;
    circleF32[0] = multiplier; circleU32[1] = n; circleF32[2] = aspect; circleF32[3] = phase;
    g.device.queue.writeBuffer(g.cbuf, 0, circleBytes);
    k[0] = multiplier; k[1] = n; k[2] = aspect; k[3] = phase;
  };

  const upload = (g: Gpu) => {
    g.lineBuf = ensureCapacity(g.device, g.lineBuf, lineData.byteLength);
    g.dotBuf = ensureCapacity(g.device, g.dotBuf, dotData.byteLength);
    if (lineData.byteLength) g.device.queue.writeBuffer(g.lineBuf.buffer, 0, lineData);
    if (dotData.byteLength) g.device.queue.writeBuffer(g.dotBuf.buffer, 0, dotData);
  };

  const r: Renderer = {
    kind: 'webgpu',
    resize() {
      const { width, height } = backingSize(canvas);
      if (!width || !height) return; // first layout or hidden canvas: keep the old store, render() skips
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      if (gpu) ensureDepth(gpu);
    },
    setGeometry(g) {
      geo = g;
      lineData = new Float32Array(g.lines.length * LINE_FLOATS);
      g.lines.forEach((l, i) => {
        const c = l.set === 0 ? COLOR_A : COLOR_B;
        lineData.set([l.x1, l.y1, l.x2, l.y2, c[0], c[1], c[2], l.order, l.set, l.power], i * LINE_FLOATS);
      });
      dotData = new Float32Array(g.dots.length * DOT_FLOATS);
      g.dots.forEach((d, i) => {
        const c = zoneColor(d.zone);
        dotData.set([d.x, d.y, c[0], c[1], c[2], d.zone, d.order], i * DOT_FLOATS);
      });
      nLines = g.lines.length; nDots = g.dots.length;
      if (gpu) upload(gpu);
    },
    render(s) {
      if (!geo) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return; // nothing to draw into
      viewProj = cameraFor(geo, s, w / h); // keep label projection live even while the device is being rebuilt
      const g = gpu;
      if (!g) return; // device lost; recovery is in flight
      syncBacking();
      ensureDepth(g);

      const fz = geo.zones[s.focusZone];
      const fc = zoneColor(Math.max(s.focusZone, 0));
      uniforms.set(viewProj, 0);
      uniforms.set([s.revealA, s.revealB, s.zonesShown, s.time / 1000], 16);
      uniforms.set([s.focusZone, fz ? s.focusAmt : 0, fz?.cx ?? 0, fz?.cy ?? 0], 20);
      uniforms.set([fz ? focusRadius(geo, s.focusZone) : 0, fc[0], fc[1], fc[2]], 24);
      uniforms.set([w, h, 3, 0], 28);
      g.device.queue.writeBuffer(g.ubuf, 0, uniforms);

      const enc = g.device.createCommandEncoder();
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: g.context.getCurrentTexture().createView(), clearValue: CLEAR, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: g.depthTex!.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setPipeline(g.ground); pass.setBindGroup(0, g.groundBG); pass.draw(6);
      if (nLines && g.lineBuf) {
        pass.setPipeline(g.lines); pass.setBindGroup(0, g.linesBG); pass.setVertexBuffer(0, g.lineBuf.buffer);
        const firstB = geo.lines.findIndex(l => l.set === 1);
        const aCount = firstB < 0 ? nLines : firstB;
        const shownA = geo.lines.slice(0, aCount).filter(l => l.order < s.revealA * 1.35).length;
        const shownB = geo.lines.slice(aCount).filter(l => l.order < s.revealB * 1.35).length;
        if (shownA) pass.draw(6, shownA);
        if (shownB) pass.draw(6, shownB, 0, aCount);
      }
      if (nDots && g.dotBuf) {
        const shown = geo.dots.filter(d => d.zone + d.order * 0.8 < s.zonesShown).length;
        if (shown) { pass.setPipeline(g.dots); pass.setBindGroup(0, g.dotsBG); pass.setVertexBuffer(0, g.dotBuf.buffer); pass.draw(6, shown); }
      }
      pass.end();
      g.device.queue.submit([enc.finish()]);
    },
    renderCircle(c) {
      const g = gpu;
      if (!g) return; // device lost; recovery is in flight
      if (!canvas.clientWidth || !canvas.clientHeight) return; // nothing to draw into
      syncBacking();
      if (!canvas.width || !canvas.height) return;
      const n = clampPointCount(c.pointCount);
      // aspect comes from the backing store the pass actually draws into, so it follows every resize.
      writeCircleUniform(g, clampMultiplier(c.multiplier), n, canvas.width / canvas.height, c.phase);

      const enc = g.device.createCommandEncoder();
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: g.context.getCurrentTexture().createView(), clearValue: CLEAR, loadOp: 'clear', storeOp: 'store' }],
      });
      pass.setPipeline(g.circle); pass.setBindGroup(0, g.circleBG);
      pass.draw(n * 2); // two vertices per segment; positions and colours all come from vertex_index
      pass.end();
      g.device.queue.submit([enc.finish()]);
    },
    toScreen(x, y) {
      return project(vec3.create(x, 0, y), viewProj, canvas.clientWidth, canvas.clientHeight);
    },
  };

  /** Make `g` the live device: watch for loss, and restore the size-dependent and geometry state. */
  const adopt = (g: Gpu) => {
    gpu = g;
    clearTimeout(stableTimer);
    stableTimer = setTimeout(() => { if (gpu === g) failures = 0; }, STABLE_MS);
    void g.device.lost.then(info => {
      if (gpu !== g) return;
      gpu = null; // stops drawing immediately; render() becomes a no-op
      clearTimeout(stableTimer);
      console.warn(`WebGPU device lost (${info.reason}): ${info.message}`);
      void recover();
    });
    r.resize();
    if (canvas.width && canvas.height) ensureDepth(g);
    upload(g);
  };

  const recover = async () => {
    if (recovering || gaveUp) return;
    recovering = true;
    try {
      while (failures < MAX_RECOVERY_ATTEMPTS) {
        // Each attempt is charged up front; a device that then lives for STABLE_MS refunds the budget.
        const attempt = ++failures;
        await wait(250 * attempt);
        try {
          const g = await setupGpu(canvas);
          if (g) { adopt(g); return; }
        } catch (e) {
          console.warn(`WebGPU recovery attempt ${attempt} failed`, e);
        }
      }
      gaveUp = true;
      console.warn('WebGPU could not be restored; falling back to Canvas 2D');
      onUnrecoverable();
    } finally {
      recovering = false;
    }
  };

  const first = await setupGpu(canvas);
  if (!first) return null;
  adopt(first);
  return r;
};

export const startRenderLoop = (frame: (now: number) => void) => {
  let lastError = '';
  const tick = (now: number) => {
    // Schedule first so one bad frame cannot kill the loop, and report each distinct error once.
    requestAnimationFrame(tick);
    try {
      frame(now);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== lastError) { lastError = msg; console.error('Frame failed:', e); }
    }
  };
  requestAnimationFrame(tick);
};
