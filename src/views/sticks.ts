// The stick diagram's scene, model and camera. No DOM, no GPU: both backends and the labels read these.
import { mat4, vec3, project, type Mat4 } from '../math';
import type { Geometry } from '../geometry';

/** A line is drawn once reveal × REVEAL_SPAN passes its order; matches `vs_lines`. */
export const REVEAL_SPAN = 1.35;
/** Dots in a zone pop in over its first DOT_STAGGER of zonesShown; matches `vs_dots`. */
export const DOT_STAGGER = 0.8;

/** Orbit camera, driven by pointer input. */
export type Orbit = { yaw: number; pitch: number; zoom: number };
export const DEFAULT_ORBIT: Readonly<Orbit> = { yaw: 0, pitch: 1.05, zoom: 1 };

/** Everything that changes per frame. `viewProj` is computed once per frame and shared by backends and labels. */
export type StickScene = {
  revealA: number; revealB: number; zonesShown: number;
  focusZone: number; focusAmt: number;
  /** ms, for the focused zone's pulse */
  time: number;
  viewProj: Mat4;
};

/**
 * Geometry plus what rendering needs from it, computed once when the problem changes so that no frame has to
 * scan the lines or dots. Lines of each set and all dots are already in reveal order, so the number shown is
 * a binary search over these keys.
 */
export type StickModel = {
  geo: Geometry;
  /** index of the first set-B line (= number of set-A lines) */
  aCount: number;
  lineKeysA: Float64Array;
  lineKeysB: Float64Array;
  /** zone + order × DOT_STAGGER, strictly increasing over geo.dots */
  dotKeys: Float64Array;
  /** spotlight radius per zone */
  focusRadii: Float64Array;
};

const FOCUS_PADDING = 0.45, EMPTY_FOCUS_RADIUS = 0.6;

export const stickModel = (geo: Geometry): StickModel => {
  const firstB = geo.lines.findIndex(l => l.set === 1);
  const aCount = firstB < 0 ? geo.lines.length : firstB;
  const keys = (from: number, to: number) => Float64Array.from(geo.lines.slice(from, to), l => l.order);
  const focusRadii = new Float64Array(geo.zones.length).fill(-1);
  geo.dots.forEach(d => {
    const z = geo.zones[d.zone];
    if (z) focusRadii[d.zone] = Math.max(focusRadii[d.zone]!, Math.hypot(d.x - z.cx, d.y - z.cy));
  });
  focusRadii.forEach((r, z) => { focusRadii[z] = r < 0 ? EMPTY_FOCUS_RADIUS : r + FOCUS_PADDING; });
  return {
    geo, aCount,
    lineKeysA: keys(0, aCount),
    lineKeysB: keys(aCount, geo.lines.length),
    dotKeys: Float64Array.from(geo.dots, d => d.zone + d.order * DOT_STAGGER),
    focusRadii,
  };
};

/** Number of leading keys strictly below `limit` (keys ascending). */
export const countBelow = (keys: Float64Array, limit: number) => {
  let lo = 0, hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (keys[mid]! < limit) lo = mid + 1; else hi = mid;
  }
  return lo;
};

export const linesShown = (keys: Float64Array, reveal: number) => countBelow(keys, reveal * REVEAL_SPAN);
export const dotsShown = (m: StickModel, zonesShown: number) => countBelow(m.dotKeys, zonesShown);
export const focusRadius = (m: StickModel, zone: number) => m.focusRadii[zone] ?? EMPTY_FOCUS_RADIUS;

export const cameraFor = (g: Geometry, o: Orbit, aspect: number): Mat4 => {
  const b = g.bounds;
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const maxDim = Math.max(b.maxX - b.minX, (b.maxY - b.minY));
  const fov = (60 * Math.PI) / 180;
  let dist = (maxDim / 2) / Math.tan(fov / 2) * 1.05;
  if (aspect < 1) dist /= Math.max(aspect, 0.45);
  dist = Math.max(dist, 5) / o.zoom;
  const eye = vec3.create(
    cx + Math.sin(o.yaw) * Math.cos(o.pitch) * dist,
    Math.sin(o.pitch) * dist,
    cy + Math.cos(o.yaw) * Math.cos(o.pitch) * dist,
  );
  const view = mat4.lookAt(eye, vec3.create(cx, 0, cy), vec3.create(0, 1, 0));
  const proj = mat4.perspective(fov, aspect, 0.1, 2000);
  return mat4.multiply(proj, view);
};

/** A point on the ground plane (world x, y) in CSS pixels of a width × height canvas, or null if behind the camera. */
export type ToScreen = (x: number, y: number) => { x: number; y: number } | null;
export const screenProjector = (viewProj: Mat4, width: number, height: number): ToScreen =>
  (x, y) => project(vec3.create(x, 0, y), viewProj, width, height);
