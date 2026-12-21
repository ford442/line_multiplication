// The stage canvas: picks WebGPU or Canvas 2D, owns the backing-store size, and routes each view's calls to
// the active backend. Both views share one canvas and, with WebGPU, one device: switching views changes
// which view renders, never the device. If WebGPU cannot be kept alive the canvas is swapped for a fresh one
// (a canvas that has had a webgpu context cannot get a 2d one) and the Canvas 2D views take over.
import shader from '../shaders.wgsl?raw';
import { createGpuDevice, type GpuDevice } from '../gpu/device';
import { createGpuStickView } from '../gpu/stick-view';
import { createGpuCircleView } from '../gpu/circle-view';
import { createCanvasStickView } from '../views/stick-canvas';
import { createCanvasCircleView } from '../views/circle-canvas';
import type { Canvas2DSurface, ModelView, View } from '../views/view';
import type { StickModel, StickScene } from '../views/sticks';
import type { CircleState } from '../circle';

export type StageKind = 'webgpu' | 'canvas2d';

export type Stage = {
  readonly kind: StageKind;
  /** The live canvas element; replaced once if the stage falls back to Canvas 2D. */
  readonly canvas: HTMLCanvasElement;
  readonly sticks: ModelView<StickModel, StickScene>;
  readonly circle: View<CircleState>;
};

export type StageEvents = {
  /** The picture must be redrawn: resize, device restored, or backend switched (to `kind`). */
  onChange: (kind: StageKind) => void;
  /** The canvas element was replaced; rebind input listeners to it. */
  onCanvas: (canvas: HTMLCanvasElement) => void;
};

export type StageOptions = {
  /** Profiling: ask for `timestamp-query` and report the stick pass's GPU time (ms). */
  onGpuTime?: (ms: number) => void;
};

const MAX_DPR = 2;
const dprNow = () => Math.min(window.devicePixelRatio || 1, MAX_DPR);

export const createStage = async (initial: HTMLCanvasElement, events: StageEvents, options: StageOptions = {}): Promise<Stage> => {
  let canvas = initial;
  let kind: StageKind = 'webgpu';
  let gpu: GpuDevice | null = null;
  let surface: Canvas2DSurface | null = null;
  let model: StickModel | null = null;
  const gpuSticks = createGpuStickView({ onGpuTime: options.onGpuTime }), gpuCircle = createGpuCircleView();
  let sticks: ModelView<StickModel, StickScene> = gpuSticks;
  let circle: View<CircleState> = gpuCircle;
  /** The view whose picture the canvas shows now; anything else must invalidate before it draws. */
  let shown: View<never> | null = null;

  /** Size the backing store to the layout box × DPR. Returns whether anything changed. */
  const resize = () => {
    const dpr = dprNow();
    let w = Math.floor(canvas.clientWidth * dpr), h = Math.floor(canvas.clientHeight * dpr);
    if (kind === 'webgpu' && (!w || !h)) return false; // hidden or not laid out: keep the old store
    w = Math.max(w, 1); h = Math.max(h, 1);
    const changed = canvas.width !== w || canvas.height !== h || (surface !== null && surface.dpr !== dpr);
    if (surface) surface.dpr = dpr;
    if (canvas.width !== w) canvas.width = w;   // assigning clears the canvas, so only when it differs
    if (canvas.height !== h) canvas.height = h;
    if (changed) shown = null;
    return changed;
  };
  const resizeAndRedraw = () => { if (resize()) events.onChange(kind); };

  const observer = new ResizeObserver(resizeAndRedraw);
  observer.observe(canvas);
  // Moving the window between displays (or browser zoom) changes devicePixelRatio without resizing the box.
  const watchDevicePixelRatio = () => {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      .addEventListener('change', () => { resizeAndRedraw(); watchDevicePixelRatio(); }, { once: true });
  };
  watchDevicePixelRatio();

  const useCanvas2D = () => {
    gpuSticks.dispose(); gpuCircle.dispose();
    gpu = null;
    const fresh = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    canvas = fresh;
    kind = 'canvas2d';
    surface = { canvas: fresh, ctx: fresh.getContext('2d')!, dpr: dprNow() };
    sticks = createCanvasStickView(surface);
    circle = createCanvasCircleView(surface);
    if (model) sticks.setModel(model);
    shown = null;
    observer.disconnect();
    observer.observe(fresh);
    resize();
    events.onCanvas(fresh);
    events.onChange(kind);
  };

  /** Draw `scene` with whichever backend view `pick` returns, if there is anything to draw into. */
  const route = <S>(pick: () => View<S>) => (scene: S) => {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    if (kind === 'webgpu' && !gpu?.live) return; // device lost; recovery is in flight
    resize(); // catches layout or DPR changes no observer reported yet
    const view = pick();
    if (shown !== view) { view.invalidate(); shown = view; }
    view.render(scene);
  };

  resize();
  try {
    gpu = await createGpuDevice(canvas, {
      shader,
      optionalFeatures: options.onGpuTime ? ['timestamp-query'] : [],
      clients: [gpuSticks, gpuCircle],
      onRestored: () => { shown = null; resize(); events.onChange(kind); },
      onUnrecoverable: useCanvas2D,
    });
  } catch (e) {
    console.warn('WebGPU init failed', e);
  }
  if (!gpu) useCanvas2D();

  return {
    get kind() { return kind; },
    get canvas() { return canvas; },
    sticks: {
      setModel(m) { model = m; sticks.setModel(m); },
      render: route(() => sticks),
      invalidate: () => sticks.invalidate(),
      dispose: () => sticks.dispose(),
    },
    circle: {
      render: route(() => circle),
      invalidate: () => circle.invalidate(),
      dispose: () => circle.dispose(),
    },
  };
};
