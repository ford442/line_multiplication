// Pure geometry + arithmetic for line multiplication. No rendering here.
//
// The kernel is closed form. Set A's lines run along (−1, 1)/√2 at offset `oa` along (1, 1)/√2; set B's run
// along (1, 1)/√2 at offset `ob` along (1, −1)/√2. Line `oa` therefore meets line `ob` at
// (√½ (oa + ob), √½ (oa − ob)), always within both segments (lines are longer than either bundle is wide), so
// no intersection test is needed and no dot is stored: a cluster (one digit pair) records where its first lines
// sit and every dot is generated on demand in reveal order. `intersect()` is kept as the test oracle.
import { buildPartials, latticeStrips, type LatticeStrip, type PartialProduct } from './partials';
import {
  type CarryStep, convolve, digitText, digitsOf, normalize, parseDigits, stripLeadingZeros, valueOf, writtenDigits,
} from './convolution';

export type { CarryStep } from './convolution';

export const LINE_SPACING = 0.15;
export const DIGIT_SPACING = 0.5;
const MIN_LINE_LENGTH = 10.0;
const C = Math.SQRT1_2;

export const COLOR_A: [number, number, number] = [0.42, 0.45, 1.0];
export const COLOR_B: [number, number, number] = [0.3, 0.85, 0.65];

export type Line = {
  x1: number; y1: number; x2: number; y2: number;
  set: 0 | 1;        // 0 = first number (A), 1 = second number (B)
  power: number;     // place value of the digit group
  order: number;     // 0..1 reveal order within its set
};

export type Dot = { x: number; y: number; zone: number; order: number };

export type Label = { text: string; x: number; y: number; type: 'A' | 'B' };

export type ZoneInfo = {
  zone: number; count: number; cx: number; cy: number;
  /** Index of the zone's first dot in reveal order: dots run zone by zone, ones first. */
  first: number;
};

/**
 * One bundle-meets-bundle region = one non-zero partial product (e.g. 4 lines × 6 lines), placed in the
 * stick diagram. `id` is the partial product's id; `radius` is how far its dots reach from the centre.
 * Its dot (k, m), for line k of A's bundle and line m of B's, sits where offsets `oa + k·s` and `ob + m·s`
 * cross (s = LINE_SPACING) and is dot number `first + k·db + m` in reveal order.
 */
export type Cluster = {
  id: string; zone: number; da: number; db: number; count: number; cx: number; cy: number; radius: number;
  /** Digit index of A's bundle (most significant first); clusters are sorted by zone, then by this. */
  ia: number;
  /** Offsets of the bundle's first A line and first B line. */
  oa: number; ob: number;
  first: number;
};

export type Geometry = {
  /** Carry base, or null for polynomials (zone counts are the coefficients and nothing carries). */
  radix: number | null;
  /** Operand values; polynomials are evaluated at x = 10. */
  a: bigint; b: bigint;
  /** `a × b` by BigInt multiplication: the independent check of the answer read off the picture. */
  product: bigint;
  /** The value of `digitsWritten` (in `radix`, or at x = 10 for polynomials). */
  answer: bigint;
  /** The answer's digits (coefficients for polynomials), most significant first. */
  digitsWritten: number[];
  digitsA: number[]; digitsB: number[];
  lines: Line[]; labels: Label[];
  /** Crossings in the whole picture; generate them with `forEachDot`. */
  dotCount: number;
  zones: ZoneInfo[];          // indexed by zone (power), ones first
  /** Every digit-pair product (zeros included), shared by all views. */
  partials: PartialProduct[];
  /** The partial products that make dots, in reveal order (zone, then A's digit). */
  clusters: Cluster[];
  /** The lattice view's diagonal strips (one more than there are zones); empty for polynomials. */
  strips: LatticeStrip[];
  carries: CarryStep[];       // same order as zones
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
};

/** Where two segments cross, or null. The closed-form kernel is checked against this in the tests. */
export const intersect = (l1: Line, l2: Line): [number, number] | null => {
  const denom = (l2.y2 - l2.y1) * (l1.x2 - l1.x1) - (l2.x2 - l2.x1) * (l1.y2 - l1.y1);
  if (denom === 0) return null;
  const ua = ((l2.x2 - l2.x1) * (l1.y1 - l2.y1) - (l2.y2 - l2.y1) * (l1.x1 - l2.x1)) / denom;
  const ub = ((l1.x2 - l1.x1) * (l1.y1 - l2.y1) - (l1.y2 - l1.y1) * (l1.x1 - l2.x1)) / denom;
  if (ua < 0 || ua > 1 || ub < 0 || ub > 1) return null;
  return [l1.x1 + ua * (l1.x2 - l1.x1), l1.y1 + ua * (l1.y2 - l1.y1)];
};

/** Base-10 carries, as the lesson always had them. */
export const computeCarries = (counts: number[], radix: number | null = 10): CarryStep[] => normalize(counts, radix);

/** A number, a BigInt, digits in the radix as text, or digits/coefficients (most significant first). */
export type Operand = number | bigint | string | readonly number[];

const toDigits = (v: Operand, radix: number | null): number[] => {
  if (typeof v === 'string') {
    const d = parseDigits(v, radix ?? 16);
    if (!d) throw new RangeError(`not a number in base ${radix ?? 16}: ${v}`);
    return stripLeadingZeros(d);
  }
  if (typeof v === 'number' || typeof v === 'bigint') return digitsOf(typeof v === 'number' ? Math.trunc(v) : v, radix ?? 10);
  return [...v];
};

/** The dot (k, m) of a cluster: line k of A's digit crossing line m of B's. Every consumer goes through here, so positions agree bit for bit. */
export const dotX = (c: Cluster, k: number, m: number) => C * ((c.oa + k * LINE_SPACING) + (c.ob + m * LINE_SPACING));
export const dotY = (c: Cluster, k: number, m: number) => C * ((c.oa + k * LINE_SPACING) - (c.ob + m * LINE_SPACING));

/** A dot's place in its zone's count-up sweep, 0..1: the GPU, Canvas 2D and the reveal search all use this. */
export const dotOrder = (local: number, zoneCount: number) => (zoneCount > 1 ? local / zoneCount : 0);

/**
 * Calls `fn` for every dot, in reveal order: zone by zone (ones first), and within a zone by A's line offset,
 * then B's, so a zone "counts up" as a sweep across the picture. O(dots), no allocation.
 */
export const forEachDot = (
  g: Geometry,
  fn: (x: number, y: number, zone: number, order: number, index: number) => void,
) => {
  for (const c of g.clusters) {
    const z = g.zones[c.zone]!;
    let i = c.first;
    for (let k = 0; k < c.da; k++) {
      for (let m = 0; m < c.db; m++, i++) fn(dotX(c, k, m), dotY(c, k, m), c.zone, dotOrder(i - z.first, z.count), i);
    }
  }
};

/** Every dot as an object. For tests and small pictures only: a 200-digit problem has millions. */
export const listDots = (g: Geometry): Dot[] => {
  const out: Dot[] = [];
  forEachDot(g, (x, y, zone, order) => out.push({ x, y, zone, order }));
  return out;
};

/** The four corner dots of a cluster. Its dots form a convex lattice, so any extreme is at one of these. */
export const clusterCorners = (c: Cluster): [number, number][] => {
  const k1 = c.da - 1, m1 = c.db - 1;
  return [[0, 0], [k1, 0], [0, m1], [k1, m1]].map(([k, m]) => [dotX(c, k!, m!), dotY(c, k!, m!)]);
};

/**
 * Lay out and count `a × b`. With `radix` null the operands are polynomial coefficients (highest power first)
 * and the zone counts are the product's coefficients. Cost is O(lines + digit pairs); dots are not built.
 */
export const buildGeometry = (a: Operand, b: Operand, radix: number | null = 10): Geometry => {
  const digitsA = toDigits(a, radix);
  const digitsB = toDigits(b, radix);
  const lines: Line[] = [];
  const labels: Label[] = [];
  const len = Math.max(MIN_LINE_LENGTH, Math.max(digitsA.length, digitsB.length) * 3 + 2);
  const half = len / 2;

  /** Lays out one set's lines and labels; returns each digit's first line offset. */
  const buildSet = (digits: number[], set: 0 | 1): number[] => {
    const total = digits.reduce((s, d) => s + d, 0) || 1;
    const sign = set === 0 ? 1 : -1;
    const width = digits.reduce((s, d) => s + Math.max(d - 1, 0) * LINE_SPACING, 0) +
      (digits.length - 1) * DIGIT_SPACING;
    const starts: number[] = [];
    let off = -width / 2;
    let n = 0;
    digits.forEach((digit, i) => {
      const power = digits.length - 1 - i;
      starts.push(off);
      for (let k = 0; k < digit; k++) {
        const o = off + k * LINE_SPACING;
        // Rotate a vertical line at offset o by ±45°.
        const x1 = o * C + half * sign * C, y1 = o * C * sign - half * C;
        const x2 = o * C - half * sign * C, y2 = o * C * sign + half * C;
        lines.push({ x1, y1, x2, y2, set, power, order: n / total });
        n++;
      }
      const mid = off + Math.max(digit - 1, 0) * LINE_SPACING * 0.5;
      const ld = -half - 0.5;
      labels.push({
        text: digitText(digit, radix),
        x: mid * C - ld * sign * C,
        y: mid * C * sign + ld * C,
        type: set === 0 ? 'A' : 'B',
      });
      off += Math.max(digit - 1, 0) * LINE_SPACING + DIGIT_SPACING;
    });
    return starts;
  };
  const startsA = buildSet(digitsA, 0);
  const startsB = buildSet(digitsB, 1);

  const counts = convolve(digitsA, digitsB);
  const partials = buildPartials(digitsA, digitsB);

  // Clusters in reveal order: by zone, then by A's digit (whose lines lie at increasing offsets).
  const clusters: Cluster[] = partials.filter(p => p.count > 0)
    .sort((p, q) => p.zone - q.zone || p.ia - q.ia)
    .map(p => {
      const oa = startsA[p.ia]!, ob = startsB[p.ib]!;
      const ha = (p.da - 1) * LINE_SPACING / 2, hb = (p.db - 1) * LINE_SPACING / 2;
      return {
        id: p.id, zone: p.zone, da: p.da, db: p.db, count: p.count, ia: p.ia, oa, ob, first: 0,
        cx: C * ((oa + ha) + (ob + hb)), cy: C * ((oa + ha) - (ob + hb)),
        radius: Math.hypot(ha, hb), // the dot lattice is a 45°-rotated rectangle: its corners are farthest
      };
    });

  const zones: ZoneInfo[] = counts.map((count, zone) => ({ zone, count, cx: 0, cy: 0, first: 0 }));
  let next = 0;
  zones.forEach(z => { z.first = next; next += z.count; });
  const filled = new Array<number>(zones.length).fill(0);
  for (const c of clusters) {
    const z = zones[c.zone]!;
    c.first = z.first + filled[c.zone]!;
    filled[c.zone]! += c.count;
    // Centroid of the zone's dots, accumulated cluster by cluster.
    z.cx += c.cx * c.count / z.count; z.cy += c.cy * c.count / z.count;
  }

  // Empty zones (a 0 digit) — place the badge between neighbours.
  zones.forEach((z, i) => {
    if (z.count === 0) {
      const near = zones.filter(o => o.count > 0);
      if (near.length) {
        const prev = zones.slice(0, i).reverse().find(o => o.count > 0) ?? near[0]!;
        const nextZ = zones.slice(i + 1).find(o => o.count > 0) ?? near[near.length - 1]!;
        z.cx = (prev.cx + nextZ.cx) / 2; z.cy = (prev.cy + nextZ.cy) / 2;
      }
    }
  });

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  lines.forEach(l => {
    minX = Math.min(minX, l.x1, l.x2); maxX = Math.max(maxX, l.x1, l.x2);
    minY = Math.min(minY, l.y1, l.y2); maxY = Math.max(maxY, l.y1, l.y2);
  });
  if (minX === Infinity) { minX = -5; maxX = 5; minY = -5; maxY = 5; }

  const carries = normalize(counts, radix);
  const strips = radix === null ? [] : latticeStrips(partials, zones.length, radix);
  const digitsWritten = writtenDigits(carries);
  const base = radix ?? 10;
  const va = valueOf(digitsA, base), vb = valueOf(digitsB, base);

  return {
    radix, a: va, b: vb, product: va * vb, digitsA, digitsB, lines, labels, dotCount: next, zones, partials,
    clusters, strips, carries, answer: valueOf(digitsWritten, base), digitsWritten,
    bounds: { minX: minX - 1.5, maxX: maxX + 1.5, minY: minY - 1.5, maxY: maxY + 1.5 },
  };
};
