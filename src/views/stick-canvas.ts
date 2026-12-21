// Canvas 2D fallback for the stick diagram. Mirrors the WebGPU look with strokes, arcs and shadow glow.
import { COLOR_A, COLOR_B } from '../geometry';
import { cssColor, zoneColor } from '../palette';
import { focusRadius, REVEAL_SPAN, screenProjector, type StickModel, type StickScene } from './sticks';
import type { Canvas2DSurface, ModelView } from './view';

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
      geo.lines.forEach(l => {
        const rev = l.set === 0 ? s.revealA : s.revealB;
        const p = Math.min(Math.max((rev * REVEAL_SPAN - l.order) / 0.35, 0), 1);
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
  };
};
