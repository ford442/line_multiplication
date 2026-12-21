// The stick diagram's scene, model and camera. No DOM, no GPU: both backends and the labels read these.
import { mat4, vec3, project, type Mat4 } from '../math';
import { type Cluster, dotOrder, dotX, dotY, type Geometry, LINE_SPACING } from '../geometry';

/** A line is drawn once reveal × REVEAL_SPAN passes its order; matches `vs_lines`. */
export const REVEAL_SPAN = 1.35;
/** Dots in a zone pop in over its first DOT_STAGGER of zonesShown; matches `vs_dots`. */
export const DOT_STAGGER = 0.8;

/**
 * Most dots a backend draws one by one. Past it every cluster is drawn as one patch shaded by density (its
 * count is in the zone badge and the carry table). WebGPU: 2 M instances × 28 bytes = 56 MB, inside the 256 MiB
 * `maxBufferSize` every device has by default, and the measured frame cost stays interactive (plan.md).
 * Canvas 2D strokes and blurs each dot, so its budget is far lower.
 */
export const DOT_BUDGET = { webgpu: 2_000_000, canvas: 20_000 } as const;
export const drawsEveryDot = (geo: Geometry, budget: number) => geo.dotCount <= budget;
/** Half the patch's extent along A's and B's offsets: the lattice plus half a line gap on every side. */
export const patchHalf = (c: Cluster): [number, number] => [c.da * LINE_SPACING / 2, c.db * LINE_SPACING / 2];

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
 * a binary search: over line keys, and over one zone's dots (whose keys are known in closed form).
 */
export type StickModel = {
  geo: Geometry;
  /** index of the first set-B line (= number of set-A lines) */
  aCount: number;
  lineKeysA: Float64Array;
  lineKeysB: Float64Array;
  /** spotlight radius per zone */
  focusRadii: Float64Array;
};

const FOCUS_PADDING = 0.45, EMPTY_FOCUS_RADIUS = 0.6;

export const stickModel = (geo: Geometry): StickModel => {
  const firstB = geo.lines.findIndex(l => l.set === 1);
  const aCount = firstB < 0 ? geo.lines.length : firstB;
  const keys = (from: number, to: number) => Float64Array.from(geo.lines.slice(from, to), l => l.order);
  // Squared distance from each zone's centroid to its farthest dot, which is a corner of one of its clusters.
  const focusRadii = new Float64Array(geo.zones.length).fill(-1);
  for (const c of geo.clusters) {
    const z = geo.zones[c.zone]!;
    let r = focusRadii[c.zone]!;
    for (let i = 0; i < 4; i++) {
      const k = i & 1 ? c.da - 1 : 0, m = i & 2 ? c.db - 1 : 0;
      const x = dotX(c, k, m) - z.cx, y = dotY(c, k, m) - z.cy;
      r = Math.max(r, x * x + y * y);
    }
    focusRadii[c.zone] = r;
  }
  focusRadii.forEach((r, z) => { focusRadii[z] = r < 0 ? EMPTY_FOCUS_RADIUS : Math.sqrt(r) + FOCUS_PADDING; });
  return { geo, aCount, lineKeysA: keys(0, aCount), lineKeysB: keys(aCount, geo.lines.length), focusRadii };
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

/** A dot's reveal key, `zone + order × DOT_STAGGER`; strictly increasing in reveal order. Matches `vs_dots`. */
export const dotKey = (zone: number, local: number, zoneCount: number) => zone + dotOrder(local, zoneCount) * DOT_STAGGER;

/**
 * Dots whose key is below `zonesShown`. Every dot of a zone below ⌊zonesShown⌋ is shown and none above it,
 * so only one zone needs a search: O(log dots), no per-dot array.
 */
export const dotsShown = (m: StickModel, zonesShown: number) => {
  const zones = m.geo.zones;
  if (!(zonesShown > 0) || !zones.length) return 0;
  const zi = Math.floor(zonesShown);
  if (zi >= zones.length) return m.geo.dotCount;
  const z = zones[zi]!;
  let lo = 0, hi = z.count;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (dotKey(zi, mid, z.count) < zonesShown) lo = mid + 1; else hi = mid;
  }
  return z.first + lo;
};

export const linesShown = (keys: Float64Array, reveal: number) => countBelow(keys, reveal * REVEAL_SPAN);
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
  // Depth precision: a fixed 0.1 near plane leaves ~0.2 world units of 24-bit depth resolution at the
  // distance a 200-digit picture needs, more than the 0.07 between ground and lines. Pitch is at least 0.35
  // rad, so nothing is nearer than a third of `dist`; a near plane at 2 % of it never clips.
  const near = Math.max(0.1, dist * 0.02), far = Math.max(2000, (dist + maxDim) * 2);
  const proj = mat4.perspective(fov, aspect, near, far);
  return mat4.multiply(proj, view);
};

/** A point on the ground plane (world x, y) in CSS pixels of a width × height canvas, or null if behind the camera. */
export type ToScreen = (x: number, y: number) => { x: number; y: number } | null;
export const screenProjector = (viewProj: Mat4, width: number, height: number): ToScreen =>
  (x, y) => project(vec3.create(x, 0, y), viewProj, width, height);
