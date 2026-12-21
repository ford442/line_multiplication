// Canvas 2D fallback for the stick diagram. Mirrors the WebGPU look with strokes, arcs and shadow glow.
import { COLOR_A, COLOR_B, forEachDot, LINE_SPACING } from '../geometry';
import { cssColor, zoneColor } from '../palette';
import { DOT_BUDGET, drawsEveryDot, focusRadius, REVEAL_SPAN, screenProjector, type StickModel, type StickScene } from './sticks';
import type { Canvas2DSurface, ModelView } from './view';

const colorA = cssColor(COLOR_A), colorB = cssColor(COLOR_B);

export const createCanvasStickView = (surface: Canvas2DSurface): ModelView<StickModel, StickScene> => {
  let model: StickModel | null = null;
  return {
    setModel(m) { model = m; },
    invalidate() {},
    dispose() { model = null; },
    render(s) {
      if (!model) return;
      const { geo } = model;
      const { canvas, ctx, dpr } = surface;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const toScreen = screenProjector(s.viewProj, w, h);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const grd = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
      grd.addColorStop(0, '#13151d'); grd.addColorStop(1, '#050507');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
      const fz = geo.zones[s.focusZone];
      if (fz && s.focusAmt > 0) {
        const r = focusRadius(model, s.focusZone);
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
      // One path per set: hundreds of lines cost two strokes, not one each.
      for (const set of [0, 1] as const) {
        const rev = set === 0 ? s.revealA : s.revealB;
        ctx.strokeStyle = set === 0 ? colorA : colorB;
        ctx.beginPath();
        for (const l of geo.lines) {
          if (l.set !== set) continue;
          const p = Math.min(Math.max((rev * REVEAL_SPAN - l.order) / 0.35, 0), 1);
          if (p <= 0) continue;
          const a = toScreen(l.x1, l.y1);
          const b = toScreen(l.x1 + (l.x2 - l.x1) * p, l.y1 + (l.y2 - l.y1) * p);
          if (!a || !b) continue;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (!drawsEveryDot(geo, DOT_BUDGET.canvas)) {
        // Over the budget: one patch per cluster, shaded like the WebGPU `fs_patches`. Clusters are sorted by
        // zone and a zone's patches share one colour, so each zone is a single path: one fill per place.
        let zone = -1;
        const fillZone = () => { if (zone >= 0) ctx.fill(); };
        for (const cl of geo.clusters) {
          const t = Math.min(Math.max(s.zonesShown - cl.zone, 0), 1);
          if (t <= 0) break; // later clusters are in later zones
          if (cl.zone !== zone) {
            fillZone();
            zone = cl.zone;
            const dim = zone === s.focusZone || s.focusAmt === 0 ? 1 : 1 - 0.65 * s.focusAmt;
            ctx.fillStyle = cssColor(zoneColor(zone), 0.8 * t * dim);
            ctx.beginPath();
          }
          const ha = cl.da * LINE_SPACING / 2, hb = cl.db * LINE_SPACING / 2; // patchHalf, without an array
          const p0 = toScreen(cl.cx + (-ha + hb) * Math.SQRT1_2, cl.cy + (-ha - hb) * Math.SQRT1_2);
          const p1 = toScreen(cl.cx + (ha + hb) * Math.SQRT1_2, cl.cy + (ha - hb) * Math.SQRT1_2);
          const p2 = toScreen(cl.cx + (ha - hb) * Math.SQRT1_2, cl.cy + (ha + hb) * Math.SQRT1_2);
          const p3 = toScreen(cl.cx + (-ha - hb) * Math.SQRT1_2, cl.cy + (-ha + hb) * Math.SQRT1_2);
          if (!p0 || !p1 || !p2 || !p3) continue;
          ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.closePath();
        }
        fillZone();
        return;
      }
      forEachDot(geo, (x, y, zone, order) => {
        const f = s.zonesShown - zone;
        const t = Math.min(Math.max((f - order * 0.8) / 0.18, 0), 1);
        if (t <= 0) return;
        const p = toScreen(x, y);
        if (!p) return;
        const focused = zone === s.focusZone;
        const pulse = 1 + (focused ? s.focusAmt * 0.18 * Math.sin(s.time / 200 - order * 6.28) : 0);
        const rad = 3 * t * (1 + 0.6 * Math.sin(t * Math.PI)) * pulse;
        const dim = focused || s.focusAmt === 0 ? 1 : 1 - 0.65 * s.focusAmt;
        const c = zoneColor(zone);
        ctx.shadowColor = cssColor(c, 0.9 * dim); ctx.shadowBlur = rad * 2.5;
        ctx.fillStyle = cssColor(c, dim);
        ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.fill();
      });
      ctx.shadowBlur = 0;
    },
  };
};
