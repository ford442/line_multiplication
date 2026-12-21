// Area (box) model layout: a rectangle whose width is split by A's digits and height by B's digits, one box
// per partial product. Pure; units are fractions of the rectangle (0..1), not to scale.
import type { Geometry } from '../geometry';

export type AreaTrack = { index: number; digit: number; place: number; value: number; start: number; size: number };
export type AreaCell = { id: string; zone: number; ia: number; ib: number; x: number; y: number; w: number; h: number };
export type AreaLayout = { cols: AreaTrack[]; rows: AreaTrack[]; cells: AreaCell[] };

/**
 * Every digit gets a share of 0.5 plus its share of the number, so a 7 next to a 40 is still wide enough to
 * write in and a 0 keeps a (narrow) box instead of vanishing.
 */
const MIN_SHARE = 0.5;

const tracks = (digits: readonly number[]): AreaTrack[] => {
  const values = digits.map((d, i) => d * 10 ** (digits.length - 1 - i));
  const total = values.reduce((s, v) => s + v, 0) || 1;
  const weights = values.map(v => MIN_SHARE + v / total);
  const sum = weights.reduce((s, w) => s + w, 0);
  let start = 0;
  return digits.map((digit, index) => {
    const size = weights[index]! / sum;
    const t = { index, digit, place: digits.length - 1 - index, value: values[index]!, start, size };
    start += size;
    return t;
  });
};

export const areaLayout = (geo: Geometry): AreaLayout => {
  const cols = tracks(geo.digitsA), rows = tracks(geo.digitsB);
  const cells = geo.partials.map(p => {
    const c = cols[p.ia]!, r = rows[p.ib]!;
    return { id: p.id, zone: p.zone, ia: p.ia, ib: p.ib, x: c.start, y: r.start, w: c.size, h: r.size };
  });
  return { cols, rows, cells };
};
