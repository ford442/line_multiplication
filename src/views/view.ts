import type { GpuClient } from '../gpu/device';

/**
 * One picture drawn on the shared stage canvas. Each view has a WebGPU and a Canvas 2D implementation; the
 * stage picks the backend and routes to the active one, so the app only sees this interface.
 */
export interface View<Scene> {
  /** Draw one frame. Called only while the canvas has a layout box. */
  render(scene: Scene): void;
  /** Forget any cached picture: the canvas was cleared or another view drew over it. */
  invalidate(): void;
  /** Release everything; the view is not used again. */
  dispose(): void;
}

/** A view whose content comes from a model that changes rarely (uploaded once) and a scene that changes per frame. */
export interface ModelView<Model, Scene> extends View<Scene> {
  setModel(model: Model): void;
}

/** A WebGPU view: the device module mounts it on every device it adopts, and unmounts it on loss. */
export type GpuView<V> = V & GpuClient;

/** What a Canvas 2D view draws with. `dpr` is updated by the stage on every resize. */
export type Canvas2DSurface = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  dpr: number;
};
