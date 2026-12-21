// WebGPU device lifecycle for the stage canvas: adapter and device request, canvas configuration, shader
// compilation, first-frame health check, loss and recovery, and the shared depth attachment. It knows nothing
// about what is drawn: views are `GpuClient`s that create their pipelines in `mount` on every device adopted.

const DEPTH_FORMAT: GPUTextureFormat = 'depth24plus';
/** Consecutive failures (setups that fail, or devices lost before STABLE_MS) before Canvas 2D takes over. */
export const MAX_RECOVERY_ATTEMPTS = 3;
/** A device that stays alive this long counts as healthy and resets the failure budget. */
const STABLE_MS = 1000;
/** How long the first-frame health check may take before the device is treated as unusable. */
const HEALTH_TIMEOUT_MS = 3000;
export const CLEAR_COLOR: GPUColorDict = { r: 0.02, g: 0.02, b: 0.03, a: 1 };

/** What a view gets to draw with. Valid from `mount` until the matching `unmount`. */
export type GpuContext = {
  device: GPUDevice;
  context: GPUCanvasContext;
  canvas: HTMLCanvasElement;
  format: GPUTextureFormat;
  /** The whole of shaders.wgsl, compiled once per device and shared by every view's pipelines. */
  module: GPUShaderModule;
  depthFormat: GPUTextureFormat;
  /** Whether the device has `timestamp-query` (only requested for profiling). */
  timestamps: boolean;
  /** Depth attachment sized to the canvas backing store; recreated only when that size changes. */
  depthView(): GPUTextureView;
};

/** Something that owns GPU resources: pipelines and buffers are created in `mount`, dropped in `unmount`. */
export interface GpuClient {
  /** Create everything on this device. Runs inside the setup's validation scope, so errors reject the device. */
  mount(gpu: GpuContext): void;
  /** The device is gone (lost, or rejected during setup): forget its resources and stop drawing. */
  unmount(): void;
}

export type GpuDevice = {
  /** True while an adopted device is alive; false during recovery and after giving up. */
  readonly live: boolean;
};

export type DeviceOptions = {
  shader: string;
  /** Features to enable when the adapter has them (profiling asks for `timestamp-query`); never required. */
  optionalFeatures?: readonly GPUFeatureName[];
  clients: readonly GpuClient[];
  /** A replacement device was adopted after a loss; the picture must be redrawn. */
  onRestored: () => void;
  /** Recovery budget spent; called at most once. The caller switches to Canvas 2D. */
  onUnrecoverable: () => void;
};

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const requestDevice = async (optional: readonly GPUFeatureName[] = []): Promise<GPUDevice | null> => {
  if (!navigator.gpu) return null;
  // powerPreference is only a hint; some adapters refuse it, so retry without options.
  const adapter = (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))
    ?? (await navigator.gpu.requestAdapter());
  if (!adapter) return null;
  const info = adapter.info;
  if (info) console.info(`WebGPU adapter: ${[info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' · ') || 'unknown'}`);
  // No required limits and, by default, no features: every view fits the defaults, which keeps the most
  // adapters usable. Optional features are only asked for when this adapter has them.
  const requiredFeatures = optional.length ? optional.filter(f => adapter.features.has(f)) : [];
  return adapter.requestDevice({ label: 'stage device', ...(requiredFeatures.length ? { requiredFeatures } : {}) });
};

/** Submits one clear pass and returns a description of what went wrong, or null if the device is usable. */
const firstFrameProblem = async (
  device: GPUDevice, context: GPUCanvasContext, canvas: HTMLCanvasElement,
): Promise<string | null> => {
  let scope: Promise<GPUError | null>;
  device.pushErrorScope('validation');
  try {
    const enc = device.createCommandEncoder({ label: 'health check' });
    if (canvas.width && canvas.height) {
      enc.beginRenderPass({
        label: 'health check',
        colorAttachments: [{ view: context.getCurrentTexture().createView(), clearValue: CLEAR_COLOR, loadOp: 'clear', storeOp: 'store' }],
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

/**
 * Why a setup produced no device. `unavailable`: no WebGPU, or this page cannot use it (no adapter, no
 * context, a shader or pipeline the implementation rejects); trying again will not help. `unhealthy`: a
 * device was created but died or failed its first frame, which can be transient.
 */
type SetupFailure = 'unavailable' | 'unhealthy';

/**
 * Builds a device, configures the canvas, compiles the shader, mounts every client and checks that a first
 * frame goes through. Never throws on the expected failure modes, so the caller can retry or fall back to
 * Canvas 2D. A rejected device is destroyed after its clients are unmounted.
 */
const setup = async (canvas: HTMLCanvasElement, opts: DeviceOptions): Promise<GPUDevice | SetupFailure> => {
  const device = await requestDevice(opts.optionalFeatures);
  if (!device) return 'unavailable';
  let mounted = false;
  const fail = (...msg: unknown[]) => {
    console.warn(...msg);
    if (mounted) opts.clients.forEach(c => c.unmount());
    device.destroy();
    return 'unavailable' as const;
  };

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

  const module = device.createShaderModule({ label: 'shaders.wgsl', code: opts.shader });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter(m => m.type === 'error');
  if (errors.length) {
    return fail('WebGPU: shader compilation failed\n' +
      errors.map(m => `  ${m.lineNum}:${m.linePos} ${m.message}`).join('\n'));
  }

  let depthTex: GPUTexture | null = null;
  let depthView: GPUTextureView | null = null;
  const gpu: GpuContext = {
    device, context, canvas, format, module, depthFormat: DEPTH_FORMAT, timestamps: device.features.has('timestamp-query'),
    depthView() {
      const w = Math.max(canvas.width, 1), h = Math.max(canvas.height, 1);
      if (!depthTex || !depthView || depthTex.width !== w || depthTex.height !== h) {
        depthTex?.destroy();
        depthTex = device.createTexture({ label: 'stage depth', size: [w, h], format: DEPTH_FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT });
        depthView = depthTex.createView({ label: 'stage depth' });
      }
      return depthView;
    },
  };

  device.pushErrorScope('validation');
  let thrown: unknown = null;
  try {
    opts.clients.forEach(c => c.mount(gpu));
  } catch (e) {
    thrown = e ?? 'unknown error';
  }
  mounted = true; // unmount on failure even if only some clients mounted; unmount is idempotent
  const err = await device.popErrorScope();
  if (thrown) return fail('WebGPU: view setup threw:', thrown);
  if (err) return fail('WebGPU: pipeline creation failed:', err.message);

  // First-frame health check: a device can be handed out and then reject work or die straight away.
  // Clear the canvas once and wait for the queue, so success means the device has actually presented.
  const unhealthy = await firstFrameProblem(device, context, canvas);
  if (unhealthy) { fail('WebGPU: first-frame health check failed:', unhealthy); return 'unhealthy'; }
  return device;
};

/**
 * Creates the stage's WebGPU device, or returns null when WebGPU is unavailable (caller falls back to Canvas 2D).
 * A lost device is rebuilt on the same canvas, whatever the loss reason: the app never destroys a device it
 * has adopted, so even `destroyed` came from the browser or driver. Failed rebuilds and devices that die
 * within STABLE_MS share one budget of MAX_RECOVERY_ATTEMPTS; once it is spent, `onUnrecoverable` is called
 * once. A first device that dies during setup is retried from the same budget before giving up.
 */
export const createGpuDevice = async (canvas: HTMLCanvasElement, opts: DeviceOptions): Promise<GpuDevice | null> => {
  let current: GPUDevice | null = null;
  let recovering = false;
  let gaveUp = false;
  let failures = 0; // consecutive; reset once an adopted device has stayed alive for STABLE_MS
  let stableTimer: ReturnType<typeof setTimeout> | undefined;

  const adopt = (device: GPUDevice) => {
    current = device;
    clearTimeout(stableTimer);
    stableTimer = setTimeout(() => { if (current === device) failures = 0; }, STABLE_MS);
    void device.lost.then(info => {
      if (current !== device) return;
      current = null; // views stop drawing immediately
      clearTimeout(stableTimer);
      opts.clients.forEach(c => c.unmount());
      console.warn(`WebGPU device lost (${info.reason}): ${info.message}`);
      void recover();
    });
  };

  /** Rebuild until a device is adopted (true) or the budget is spent (false). */
  const rebuild = async () => {
    while (failures < MAX_RECOVERY_ATTEMPTS) {
      // Each attempt is charged up front; a device that then lives for STABLE_MS refunds the budget.
      const attempt = ++failures;
      await wait(250 * attempt);
      try {
        const device = await setup(canvas, opts);
        if (typeof device !== 'string') { adopt(device); return true; }
      } catch (e) {
        console.warn(`WebGPU recovery attempt ${attempt} failed`, e);
      }
    }
    return false;
  };

  const recover = async () => {
    if (recovering || gaveUp) return;
    recovering = true;
    try {
      if (await rebuild()) { opts.onRestored(); return; }
      gaveUp = true;
      console.warn('WebGPU could not be restored; falling back to Canvas 2D');
      opts.onUnrecoverable();
    } finally {
      recovering = false;
    }
  };

  const first = await setup(canvas, opts);
  if (first === 'unavailable') return null;
  if (first === 'unhealthy') {
    failures = 1;
    if (!(await rebuild())) { gaveUp = true; return null; }
  } else {
    adopt(first);
  }
  return { get live() { return current !== null; } };
};
