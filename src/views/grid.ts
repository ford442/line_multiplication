// Shared by the 2D grid views (area model and lattice): the scene they draw and small helpers. No layout here.
import type { Reveal } from '../app/playback';
import type { Geometry } from '../geometry';

/** The lesson's reveal state (the same object the stick scene uses) plus whether answers are masked (quiz). */
export type GridScene = Reveal & { hideAnswer: boolean };

/** The grid views draw one box per digit pair; past 12 × 12 digits there are too many to draw or read. */
export const GRID_LIMIT = 144;
export type GridView = 'area' | 'lattice';
/** Whether a grid view can show `geo`: few enough boxes, and (lattice) digits to split, which polynomials lack. */
export const gridAvailable = (geo: Pick<Geometry, 'partials' | 'radix'>, view: GridView) =>
  geo.partials.length <= GRID_LIMIT && (view === 'area' || geo.radix !== null);

export const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);

/** How far along item `i` of `n` is when the whole is `t` (0..1) revealed: items appear one after another. */
export const stagger = (t: number, n: number, i: number) => clamp01(t * n - i);

export const SVG_NS = 'http://www.w3.org/2000/svg';

export const svgEl = <K extends keyof SVGElementTagNameMap>(
  name: K, attrs: Record<string, string | number> = {}, parent?: Element, text?: string,
): SVGElementTagNameMap[K] => {
  const el = document.createElementNS(SVG_NS, name);
  for (const k in attrs) el.setAttribute(k, String(attrs[k]));
  if (text !== undefined) el.textContent = text;
  parent?.appendChild(el);
  return el;
};

/**
 * A numeric attribute (opacity…) written only when its value, rounded to 1/200, changes, so the per-frame
 * pass touches the DOM only while something moves. `reset()` forgets the cache.
 */
export const numericAttr = (el: Element, name: string) => {
  let last = NaN;
  const write = (v: number) => {
    const q = Math.round(v * 200);
    if (q === last) return;
    last = q;
    el.setAttribute(name, String(q / 200));
  };
  write.reset = () => { last = NaN; };
  return write;
};

/** A boolean toggle written only on change (`visibility`, classes). */
export const toggleAttr = (el: Element, on: string, off: string, name = 'visibility') => {
  let last: boolean | null = null;
  const write = (v: boolean) => {
    if (v === last) return;
    last = v;
    el.setAttribute(name, v ? on : off);
  };
  write.reset = () => { last = null; };
  return write;
};
