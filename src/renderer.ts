import { mat4, vec3, project, type Mat4 } from './math';
import { type Geometry, zoneColor, COLOR_A, COLOR_B, cssColor } from './geometry';
import {
  type CircleState, CIRCLE_MARGIN, MAX_POINTS, circleAlpha, circleColor, circleTurns, clampMultiplier, clampPointCount,
} from './circle';

export type SceneState = {
  revealA: number; revealB: number; zonesShown: number;
  focusZone: number; focusAmt: number;
  time: number;
  yaw: number; pitch: number; zoom: number;
};

export interface Renderer {
  kind: 'webgpu' | 'canvas2d';
  setGeometry(g: Geometry): void;
  render(s: SceneState): void;
  /** Times-table circle view. Needs no geometry: the three numbers in `c` are the whole scene. */
  renderCircle(c: CircleState): void;
  /** world (x, y-plane) -> CSS pixels in the canvas, or null if off-screen */
  toScreen(x: number, y: number): { x: number; y: number } | null;
  resize(): void;
}

export const focusRadius = (g: Geometry, z: number) => {
  const pts = g.dots.filter(d => d.zone === z);
  const zi = g.zones[z];
  if (!zi || !pts.length) return 0.6;
  let r = 0;
  pts.forEach(p => { r = Math.max(r, Math.hypot(p.x - zi.cx, p.y - zi.cy)); });
  return r + 0.45;
};

// ---------------------------------------------------------------- camera
export const cameraFor = (g: Geometry, s: SceneState, aspect: number) => {
  const b = g.bounds;
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const maxDim = Math.max(b.maxX - b.minX, (b.maxY - b.minY));
  const fov = (60 * Math.PI) / 180;
  let dist = (maxDim / 2) / Math.tan(fov / 2) * 1.05;
  if (aspect < 1) dist /= Math.max(aspect, 0.45);
  dist = Math.max(dist, 5) / s.zoom;
  const yaw = s.yaw;
  const pitch = s.pitch;
  const eye = vec3.create(
    cx + Math.sin(yaw) * Math.cos(pitch) * dist,
    Math.sin(pitch) * dist,
    cy + Math.cos(yaw) * Math.cos(pitch) * dist,
  );
  const view = mat4.lookAt(eye, vec3.create(cx, 0, cy), vec3.create(0, 1, 0));
  const proj = mat4.perspective(fov, aspect, 0.1, 2000);
  return mat4.multiply(proj, view);
};

/** Canvas backing-store size in device pixels (DPR capped at 2); 0 when the canvas has no layout box. */
export const backingSize = (canvas: HTMLCanvasElement) => {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  return { width: Math.floor(canvas.clientWidth * dpr), height: Math.floor(canvas.clientHeight * dpr) };
};

// ---------------------------------------------------------------- Canvas 2D fallback
/** Colour buckets for the circle: one path and one stroke per bucket instead of one per segment. */
const CIRCLE_BUCKETS = 32;

export const createCanvas2DRenderer = (canvas: HTMLCanvasElement): Renderer => {
  const ctx = canvas.getContext('2d')!;
  let geo: Geometry | null = null;
  let dpr = 1;
  // Circle scratch space, allocated once: segment endpoints (x1, y1, x2, y2), each segment's colour bucket,
  // and a counting sort that groups segments by bucket.
  const ends = new Float32Array(MAX_POINTS * 4);
  const bucketOf = new Uint8Array(MAX_POINTS);
  const sorted = new Uint16Array(MAX_POINTS);
  const first = new Uint32Array(CIRCLE_BUCKETS + 1);
  const cursor = new Uint32Array(CIRCLE_BUCKETS);
  // What the canvas currently shows of the circle, so an unchanged picture is not redrawn every frame. This
  // matters: Canvas 2D records fast but rasterises later (about 0.3 s per frame at 10,000 chords on a
  // software canvas), so redrawing a static picture at 60 Hz builds an unbounded raster backlog.
  // Cleared whenever something else paints over it or the backing store is reset.
  const circleKey = new Float64Array(6);
  let circleDrawn = false;
  let viewProj: Mat4 = mat4.create();
  const toScreen = (x: number, y: number) =>
    project(vec3.create(x, 0, y), viewProj, canvas.clientWidth, canvas.clientHeight);
  return {
    kind: 'canvas2d',
    resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      circleDrawn = false; // assigning canvas.width clears the bitmap
    },
    setGeometry(g) { geo = g; },
    render(s) {
      if (!geo) return;
      circleDrawn = false; // the stick diagram paints over any circle
      const w = canvas.clientWidth, h = canvas.clientHeight;
      viewProj = cameraFor(geo, s, Math.max(w, 1) / Math.max(h, 1));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const grd = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
      grd.addColorStop(0, '#13151d'); grd.addColorStop(1, '#050507');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
      const fz = geo.zones[s.focusZone];
      if (fz && s.focusAmt > 0) {
        const r = focusRadius(geo, s.focusZone);
        const c = zoneColor(s.focusZone);
        ctx.fillStyle = cssColor(c, 0.12 * s.focusAmt);
        ctx.strokeStyle = cssColor(c, 0.7 * s.focusAmt);
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 48; i++) {
          const angle = i / 48 * Math.PI * 2;
          const p = toScreen(fz.cx + Math.cos(angle) * r, fz.cy + Math.sin(angle) * r);
          if (p) { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }

      ctx.lineCap = 'round';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 1 - 0.45 * s.focusAmt;
      geo.lines.forEach(l => {
        const rev = l.set === 0 ? s.revealA : s.revealB;
        const p = Math.min(Math.max((rev * 1.35 - l.order) / 0.35, 0), 1);
        if (p <= 0) return;
        const a = toScreen(l.x1, l.y1);
        const b = toScreen(l.x1 + (l.x2 - l.x1) * p, l.y1 + (l.y2 - l.y1) * p);
        if (!a || !b) return;
        ctx.strokeStyle = cssColor(l.set === 0 ? COLOR_A : COLOR_B);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;

      geo.dots.forEach(d => {
        const f = s.zonesShown - d.zone;
        const t = Math.min(Math.max((f - d.order * 0.8) / 0.18, 0), 1);
        if (t <= 0) return;
        const p = toScreen(d.x, d.y);
        if (!p) return;
        const focused = d.zone === s.focusZone;
        const pulse = 1 + (focused ? s.focusAmt * 0.18 * Math.sin(s.time / 200 - d.order * 6.28) : 0);
        const rad = 3 * t * (1 + 0.6 * Math.sin(t * Math.PI)) * pulse;
        const dim = focused || s.focusAmt === 0 ? 1 : 1 - 0.65 * s.focusAmt;
        const c = zoneColor(d.zone);
        ctx.shadowColor = cssColor(c, 0.9 * dim); ctx.shadowBlur = rad * 2.5;
        ctx.fillStyle = cssColor(c, dim);
        ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.fill();
      });
      ctx.shadowBlur = 0;
    },
    renderCircle(c) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const n = clampPointCount(c.pointCount), m = clampMultiplier(c.multiplier);
      const unchanged = circleDrawn && circleKey[0] === m && circleKey[1] === n && circleKey[2] === c.phase &&
        circleKey[3] === canvas.width && circleKey[4] === canvas.height && circleKey[5] === dpr;
      if (unchanged) return;
      circleKey[0] = m; circleKey[1] = n; circleKey[2] = c.phase;
      circleKey[3] = canvas.width; circleKey[4] = canvas.height; circleKey[5] = dpr;
      circleDrawn = true;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#050508';
      ctx.fillRect(0, 0, w, h);

      // Same layout as vs_circle: the circle fills CIRCLE_MARGIN of the shorter axis, point 0 at 3 o'clock,
      // counter-clockwise (canvas y points down, hence the minus).
      const cx = w / 2, cy = h / 2, radius = CIRCLE_MARGIN * Math.min(w, h) / 2;
      first.fill(0);
      for (let i = 0; i < n; i++) {
        const near = i / n, far = circleTurns(i, m, n);
        const a = near * Math.PI * 2, b = far * Math.PI * 2;
        ends[i * 4] = cx + Math.cos(a) * radius; ends[i * 4 + 1] = cy - Math.sin(a) * radius;
        ends[i * 4 + 2] = cx + Math.cos(b) * radius; ends[i * 4 + 3] = cy - Math.sin(b) * radius;
        const k = Math.min(CIRCLE_BUCKETS - 1, Math.floor(Math.sin(Math.PI * Math.abs(far - near)) * CIRCLE_BUCKETS));
        bucketOf[i] = k;
        first[k + 1] = first[k + 1]! + 1;
      }
      for (let k = 0; k < CIRCLE_BUCKETS; k++) {
        first[k + 1] = first[k + 1]! + first[k]!;
        cursor[k] = first[k]!;
      }
      for (let i = 0; i < n; i++) {
        const bucket = bucketOf[i]!;
        const offset = cursor[bucket]!;
        sorted[offset] = i;
        cursor[bucket] = offset + 1;
      }

      ctx.globalCompositeOperation = 'lighter'; // additive, like the GPU blend
      ctx.lineWidth = 1;
      const alpha = circleAlpha(n);
      for (let k = 0; k < CIRCLE_BUCKETS; k++) {
        const start = first[k]!, end = first[k + 1]!;
        if (start === end) continue;
        ctx.strokeStyle = cssColor(circleColor((k + 0.5) / CIRCLE_BUCKETS, c.phase), alpha);
        ctx.beginPath();
        for (let j = start; j < end; j++) {
          const e = sorted[j]! * 4;
          ctx.moveTo(ends[e]!, ends[e + 1]!);
          ctx.lineTo(ends[e + 2]!, ends[e + 3]!);
        }
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
    toScreen,
  };
};
