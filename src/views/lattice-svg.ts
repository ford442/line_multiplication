// The lattice (gelosia) grid as SVG, on the same reveal state as the other views: A's digits appear across
// the top, B's down the side, a box's two digits once its place value is counted, and each diagonal's sum
// at its end as that place is counted.
import type { Geometry } from '../geometry';
import { text } from '../lessons';
import { CELL, latticeLayout } from './lattice';
import { zoneIndex } from '../palette';
import { clamp01, gridAvailable, type GridScene, numericAttr, stagger, svgEl, toggleAttr } from './grid';
import { digitChar } from '../convolution';
import type { ModelView } from './view';

type Wr = ReturnType<typeof numericAttr>;
type Box = {
  zone: number; ia: number; ib: number;
  opacity: Wr; digits: Wr; visible: ReturnType<typeof toggleAttr>;
  /** triangle fills: lower-right belongs to strip `zone`, upper-left to strip `zone + 1` */
  lo: Wr; up: Wr;
};
type Label = { zone: number; opacity: Wr; sum: SVGTextElement; res: SVGTextElement; sumText: string; resText: string };
type Head = { index: number; opacity: Wr };

const tc = zoneIndex;

export const createLatticeView = (host: SVGSVGElement): ModelView<Geometry, GridScene> => {
  let geo: Geometry | null = null;
  let boxes: Box[] = [], tops: Head[] = [], rights: Head[] = [], labels: Label[] = [];
  const caches: { reset(): void }[] = [];
  const track = <T extends { reset(): void }>(w: T) => { caches.push(w); return w; };

  return {
    setModel(g) {
      geo = g;
      host.replaceChildren();
      caches.length = 0;
      boxes = []; tops = []; rights = []; labels = [];
      if (!gridAvailable(g, 'lattice')) { geo = null; return; } // the tab is disabled; nothing to build
      const L = latticeLayout(g);
      host.setAttribute('viewBox', `${L.view.x} ${L.view.y} ${L.view.w} ${L.view.h}`);
      host.setAttribute('aria-label', text().viewLabel('lattice', g));

      const heads = svgEl('g', { 'aria-hidden': 'true', class: 'lattice-heads' }, host);
      tops = L.top.map((t, index) => {
        const el = svgEl('text', { class: 'head ca', x: t.x, y: t.y, 'text-anchor': 'middle', 'font-size': 52 }, heads, digitChar(t.digit));
        return { index, opacity: track(numericAttr(el, 'opacity')) };
      });
      rights = L.right.map((t, index) => {
        const el = svgEl('text', { class: 'head cb', x: t.x, y: t.y, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 52 }, heads, digitChar(t.digit));
        return { index, opacity: track(numericAttr(el, 'opacity')) };
      });

      const byId = new Map(g.partials.map(p => [p.id, p]));
      boxes = [...L.boxes].sort((p, q) => p.ib - q.ib || p.ia - q.ia).map(b => {
        const p = byId.get(b.id)!;
        const { x, y } = b;
        const grp = svgEl('g', {
          class: `lcell z${tc(b.zone)}`, 'data-pid': b.id, 'data-z': b.zone,
          tabindex: 0, role: 'img', 'aria-label': text().partial.label(p, g.radix),
        }, host);
        svgEl('rect', { class: 'box', x, y, width: CELL, height: CELL }, grp);
        const up = svgEl('polygon', { class: `tri up z${tc(b.zone + 1)}`, points: `${x},${y} ${x + CELL},${y} ${x},${y + CELL}` }, grp);
        const lo = svgEl('polygon', { class: 'tri lo', points: `${x + CELL},${y} ${x + CELL},${y + CELL} ${x},${y + CELL}` }, grp);
        svgEl('line', { class: 'diag', x1: x + CELL, y1: y, x2: x, y2: y + CELL }, grp);
        const digits = svgEl('g', { class: 'digits' }, grp);
        svgEl('text', { class: `tens z${tc(b.zone + 1)}`, x: x + CELL * 0.27, y: y + CELL * 0.36, 'text-anchor': 'middle', 'font-size': 38 }, digits, digitChar(b.tens));
        svgEl('text', { class: 'ones', x: x + CELL * 0.73, y: y + CELL * 0.8, 'text-anchor': 'middle', 'font-size': 38 }, digits, digitChar(b.ones));
        return {
          zone: b.zone, ia: b.ia, ib: b.ib,
          opacity: track(numericAttr(grp, 'opacity')), digits: track(numericAttr(digits, 'opacity')),
          visible: track(toggleAttr(grp, 'visible', 'hidden')),
          lo: track(numericAttr(lo, 'fill-opacity')), up: track(numericAttr(up, 'fill-opacity')),
        };
      });

      const sums = svgEl('g', { class: 'lattice-sums', 'aria-hidden': 'true' }, host);
      labels = L.strips.map(s => {
        const left = s.side === 'left';
        const anchor = left ? 'end' : 'middle';
        const grp = svgEl('g', { class: `strip z${tc(s.zone)}` }, sums);
        const sum = svgEl('text', { class: 'sum', x: s.x, y: s.y - (left ? 4 : 0), 'text-anchor': anchor, 'font-size': 30 }, grp);
        const res = svgEl('text', { class: 'res', x: s.x, y: s.y + (left ? 30 : 36), 'text-anchor': anchor, 'font-size': 34 }, grp);
        return { zone: s.zone, opacity: track(numericAttr(grp, 'opacity')), sum, res, sumText: '', resText: '' };
      });
    },

    render(s) {
      if (!geo) return;
      const nCols = tops.length, nRows = rights.length;
      tops.forEach(h => h.opacity(stagger(s.revealA, nCols, h.index)));
      rights.forEach(h => h.opacity(stagger(s.revealB, nRows, h.index)));
      const spot = s.focusZone >= 0 ? s.focusAmt * 0.45 : 0;
      for (const b of boxes) {
        const shown = Math.min(stagger(s.revealA, nCols, b.ia), stagger(s.revealB, nRows, b.ib));
        b.visible(shown > 0.02);
        b.opacity(shown);
        b.digits(clamp01(s.zonesShown - b.zone));
        // The focused place's strip: this box's ones triangle, and the tens triangle of the box one place down.
        b.lo(b.zone === s.focusZone ? spot : 0);
        b.up(b.zone + 1 === s.focusZone ? spot : 0);
      }
      const lastZone = geo.strips.length - 1;
      for (const l of labels) {
        l.opacity(clamp01(s.zonesShown - Math.min(l.zone, lastZone - 1)));
        const strip = geo.strips[l.zone]!;
        const sumText = strip.carryIn && !s.hideAnswer ? `${strip.sum} +${strip.carryIn}` : String(strip.sum);
        const resText = s.hideAnswer ? '' : `= ${digitChar(strip.digit)}`;
        if (sumText !== l.sumText) { l.sumText = sumText; l.sum.textContent = sumText; }
        if (resText !== l.resText) { l.resText = resText; l.res.textContent = resText; }
      }
    },

    invalidate() { caches.forEach(c => c.reset()); labels.forEach(l => { l.sumText = l.resText = '\0'; }); },
    dispose() { host.replaceChildren(); geo = null; boxes = []; tops = []; rights = []; labels = []; caches.length = 0; },
  };
};
