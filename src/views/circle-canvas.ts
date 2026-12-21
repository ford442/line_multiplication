// Canvas 2D fallback for the times-table circle: the same picture as `vs_circle`, drawn with bucketed strokes.
import { cssColor } from '../geometry';
import {
  type CircleState, CIRCLE_MARGIN, MAX_POINTS, circleAlpha, circleColor, circleTurns, clampMultiplier, clampPointCount,
} from '../circle';
import type { Canvas2DSurface, View } from './view';

/** Colour buckets for the circle: one path and one stroke per bucket instead of one per segment. */
const CIRCLE_BUCKETS = 32;

export const createCanvasCircleView = (surface: Canvas2DSurface): View<CircleState> => {
  // Scratch space, allocated once: segment endpoints (x1, y1, x2, y2), each segment's colour bucket,
  // and a counting sort that groups segments by bucket.
  const ends = new Float32Array(MAX_POINTS * 4);
  const bucketOf = new Uint8Array(MAX_POINTS);
  const sorted = new Uint16Array(MAX_POINTS);
  const first = new Uint32Array(CIRCLE_BUCKETS + 1);
  const cursor = new Uint32Array(CIRCLE_BUCKETS);
  // What the canvas currently shows of the circle, so an unchanged picture is not redrawn. This matters:
  // Canvas 2D records fast but rasterises later (about 0.3 s per frame at 10,000 chords on a software
  // canvas), so redrawing a static picture at 60 Hz builds an unbounded raster backlog. The stage
  // invalidates it whenever the backing store is reset or the stick view paints over it.
  const drawnKey = new Float64Array(6);
  let drawn = false;

  return {
    invalidate() { drawn = false; },
    dispose() { drawn = false; },
    render(c) {
      const { canvas, ctx, dpr } = surface;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const n = clampPointCount(c.pointCount), m = clampMultiplier(c.multiplier);
      const k = drawnKey;
      if (drawn && k[0] === m && k[1] === n && k[2] === c.phase && k[3] === canvas.width && k[4] === canvas.height && k[5] === dpr) return;
      k[0] = m; k[1] = n; k[2] = c.phase; k[3] = canvas.width; k[4] = canvas.height; k[5] = dpr;
      drawn = true;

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
        const bucket = Math.min(CIRCLE_BUCKETS - 1, Math.floor(Math.sin(Math.PI * Math.abs(far - near)) * CIRCLE_BUCKETS));
        bucketOf[i] = bucket;
        first[bucket + 1] = first[bucket + 1]! + 1;
      }
      for (let b = 0; b < CIRCLE_BUCKETS; b++) {
        first[b + 1] = first[b + 1]! + first[b]!;
        cursor[b] = first[b]!;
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
      for (let b = 0; b < CIRCLE_BUCKETS; b++) {
        const start = first[b]!, end = first[b + 1]!;
        if (start === end) continue;
        ctx.strokeStyle = cssColor(circleColor((b + 0.5) / CIRCLE_BUCKETS, c.phase), alpha);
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
  };
};
