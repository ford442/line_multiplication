// Lattice (gelosia) layout: digits of A across the top, digits of B down the right, one square per partial
// product split by its diagonal (tens above, ones below), and a label at the end of every diagonal strip.
// Pure; coordinates are in grid units where one box is CELL wide, origin at the grid's top-left corner.
import type { Geometry } from '../geometry';

export const CELL = 100;

export type LatticeBox = { id: string; zone: number; ia: number; ib: number; x: number; y: number; tens: number; ones: number };
export type StripLabel = { zone: number; x: number; y: number; side: 'bottom' | 'left' };
export type LatticeLayout = {
  cols: number; rows: number;
  boxes: LatticeBox[];
  /** Digit labels: A along the top, B down the right. */
  top: { x: number; y: number; digit: number }[];
  right: { x: number; y: number; digit: number }[];
  strips: StripLabel[];
  /** Padded bounds for the SVG viewBox. */
  view: { x: number; y: number; w: number; h: number };
};

/**
 * Where a strip's sum goes. Strip `z` is the band between the diagonals x + y = s + 1 and s + 2 (in boxes), with
 * s = cols + rows − 2 − z; it leaves the grid through the bottom edge for z < cols, otherwise through the left.
 */
export const stripLabel = (z: number, cols: number, rows: number): StripLabel =>
  z < cols
    ? { zone: z, side: 'bottom', x: (cols - z - 0.5) * CELL, y: rows * CELL + 0.45 * CELL }
    : { zone: z, side: 'left', x: -0.3 * CELL, y: (cols + rows - z - 0.5) * CELL };

export const latticeLayout = (geo: Geometry): LatticeLayout => {
  const cols = geo.digitsA.length, rows = geo.digitsB.length;
  const radix = geo.radix ?? 10;
  // In base b a box's two digits are its b's and its ones: (b − 1)² < b² always fits.
  const boxes = geo.partials.map(p => ({
    id: p.id, zone: p.zone, ia: p.ia, ib: p.ib, x: p.ia * CELL, y: p.ib * CELL,
    tens: Math.floor(p.count / radix), ones: p.count % radix,
  }));
  return {
    cols, rows, boxes,
    top: geo.digitsA.map((digit, i) => ({ x: (i + 0.5) * CELL, y: -0.35 * CELL, digit })),
    right: geo.digitsB.map((digit, j) => ({ x: cols * CELL + 0.4 * CELL, y: (j + 0.5) * CELL, digit })),
    strips: geo.strips.map(s => stripLabel(s.zone, cols, rows)),
    view: { x: -1.0 * CELL, y: -0.8 * CELL, w: (cols + 1.9) * CELL, h: (rows + 1.7) * CELL },
  };
};
