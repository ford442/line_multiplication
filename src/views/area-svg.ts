// The area model as SVG. Built once per problem; each frame only writes opacities, and only when they change.
// It reads the same reveal state as the stick scene: A's digits split the width, B's the height, and a box
// fills in once its place value has been counted.
import type { Geometry } from '../geometry';
import { text } from '../lessons';
import { areaLayout } from './area';
import { partialValue } from '../partials';
import { zoneIndex } from '../palette';
import { clamp01, gridAvailable, type GridScene, numericAttr, stagger, svgEl, toggleAttr } from './grid';
import { digitText, formatTerm } from '../convolution';
import type { ModelView } from './view';

const VIEW_W = 1000, VIEW_H = 600;
const X0 = 170, Y0 = 120, W = 790, H = 400;
const INSET = 3;
const fmt = (n: bigint) => n.toLocaleString('en-US');

type Cell = {
  zone: number; ia: number; ib: number;
  group: SVGGElement;
  opacity: ReturnType<typeof numericAttr>; fill: ReturnType<typeof numericAttr>;
  visible: ReturnType<typeof toggleAttr>; spot: ReturnType<typeof toggleAttr>;
};
type Header = { index: number; els: SVGElement[]; opacity: ReturnType<typeof numericAttr>[] };

export const createAreaView = (host: SVGSVGElement): ModelView<Geometry, GridScene> => {
  let cells: Cell[] = [], colHeads: Header[] = [], rowHeads: Header[] = [];
  const caches: { reset(): void }[] = [];

  /** A bar with its label, in one group. */
  const header = (parent: Element, label: Record<string, string | number>, bar: Record<string, string | number>, content: string, cls: string): SVGElement[] => {
    const g = svgEl('g', { class: cls }, parent);
    return [svgEl('rect', bar, g), svgEl('text', label, g, content)];
  };

  return {
    setModel(geo) {
      host.replaceChildren();
      caches.length = 0;
      cells = []; colHeads = []; rowHeads = [];
      if (!gridAvailable(geo, 'area')) return; // the tab is disabled; nothing to build
      host.setAttribute('viewBox', `0 0 ${VIEW_W} ${VIEW_H}`);
      host.setAttribute('aria-label', text().viewLabel('area', geo));
      const layout = areaLayout(geo);
      const track = (arr: Header[], t: { index: number }, els: SVGElement[]) => {
        const opacity = els.map(el => { const a = numericAttr(el, 'opacity'); caches.push(a); return a; });
        arr.push({ index: t.index, els, opacity });
      };

      colHeads = []; rowHeads = [];
      const heads = svgEl('g', { class: 'area-heads', 'aria-hidden': 'true' }, host);
      layout.cols.forEach(c => {
        const cx = X0 + (c.start + c.size / 2) * W;
        const els = header(heads, { x: cx, y: Y0 - 34, 'text-anchor': 'middle', class: 'head ca' },
          { x: X0 + c.start * W + INSET, y: Y0 - 22, width: c.size * W - 2 * INSET, height: 6, rx: 3, class: 'bar ca' }, c.label, 'col-head');
        track(colHeads, c, els);
      });
      layout.rows.forEach(r => {
        const cy = Y0 + (r.start + r.size / 2) * H;
        const els = header(heads, { x: X0 - 34, y: cy, 'text-anchor': 'end', 'dominant-baseline': 'central', class: 'head cb' },
          { x: X0 - 22, y: Y0 + r.start * H + INSET, width: 6, height: r.size * H - 2 * INSET, rx: 3, class: 'bar cb' }, r.label, 'row-head');
        track(rowHeads, r, els);
      });

      const ordered = [...layout.cells].sort((p, q) => p.ib - q.ib || p.ia - q.ia);
      const byId = new Map(geo.partials.map(p => [p.id, p]));
      cells = ordered.map(c => {
        const p = byId.get(c.id)!;
        const x = X0 + c.x * W + INSET, y = Y0 + c.y * H + INSET, w = c.w * W - 2 * INSET, h = c.h * H - 2 * INSET;
        const g = svgEl('g', {
          class: `cell z${zoneIndex(c.zone)}`, 'data-pid': c.id, 'data-z': c.zone,
          tabindex: 0, role: 'img', 'aria-label': text().partial.label(p, geo.radix),
        }, host);
        svgEl('rect', { class: 'box', x, y, width: w, height: h, rx: 10 }, g);
        const fill = svgEl('g', { class: 'fill' }, g);
        svgEl('rect', { class: 'tintbg', x, y, width: w, height: h, rx: 10 }, fill);
        const eqSize = Math.min(Math.max(Math.min(w * 0.17, h * 0.2), 14), 34);
        const valSize = Math.min(Math.max(Math.min(w * 0.19, h * 0.32), 16), 52);
        svgEl('text', { class: 'eq', x: x + w / 2, y: y + h / 2 - valSize * 0.45, 'text-anchor': 'middle', 'font-size': eqSize }, fill, `${digitText(p.da, geo.radix)} × ${digitText(p.db, geo.radix)}`);
        svgEl('text', { class: 'val', x: x + w / 2, y: y + h / 2 + valSize * 0.75, 'text-anchor': 'middle', 'font-size': valSize }, fill, geo.radix === null ? formatTerm(p.count, p.zone) : fmt(partialValue(p, geo.radix)));
        const cell: Cell = {
          zone: c.zone, ia: c.ia, ib: c.ib, group: g,
          opacity: numericAttr(g, 'opacity'), fill: numericAttr(fill, 'opacity'),
          visible: toggleAttr(g, 'visible', 'hidden'), spot: toggleAttr(g, 'spot', '', 'data-spot'),
        };
        caches.push(cell.opacity, cell.fill, cell.visible, cell.spot);
        return cell;
      });
    },

    render(s) {
      const nCols = colHeads.length, nRows = rowHeads.length;
      colHeads.forEach(h => { const v = stagger(s.revealA, nCols, h.index); h.opacity.forEach(w => w(v)); });
      rowHeads.forEach(h => { const v = stagger(s.revealB, nRows, h.index); h.opacity.forEach(w => w(v)); });
      for (const c of cells) {
        const shown = Math.min(stagger(s.revealA, nCols, c.ia), stagger(s.revealB, nRows, c.ib));
        const spot = s.focusAmt > 0.5 && c.zone === s.focusZone;
        const dim = s.focusAmt > 0 && s.focusZone >= 0 && c.zone !== s.focusZone ? 1 - 0.6 * s.focusAmt : 1;
        c.visible(shown > 0.02);
        c.opacity(shown * dim);
        c.fill(clamp01(s.zonesShown - c.zone));
        c.spot(spot);
      }
    },

    invalidate() { caches.forEach(c => c.reset()); },
    dispose() { host.replaceChildren(); cells = []; colHeads = []; rowHeads = []; caches.length = 0; },
  };
};
