// The partial products of a multiplication, independent of any picture. Every view (sticks, area, lattice,
// the breakdown table) reads these instead of re-deriving digit pairs: one entry per (digit of A, digit of B).
import { placeValue } from './convolution';

export type PartialProduct = {
  /** Stable key shared by every view and the focus channel: `p{placeA}x{placeB}`. */
  id: string;
  /** Digit indices, most significant first (the order the digits are written). */
  ia: number; ib: number;
  da: number; db: number;
  /** Place value of each digit (0 = ones). */
  pa: number; pb: number;
  /** Place value of the product, `pa + pb`: the colour and column it belongs to. */
  zone: number;
  /** `da × db`: how many crossing dots the pair makes, and the box's content in units of 10^zone. */
  count: number;
};

export const partialId = (pa: number, pb: number) => `p${pa}x${pb}`;

export const buildPartials = (digitsA: readonly number[], digitsB: readonly number[]): PartialProduct[] => {
  const out: PartialProduct[] = [];
  digitsA.forEach((da, ia) => digitsB.forEach((db, ib) => {
    const pa = digitsA.length - 1 - ia, pb = digitsB.length - 1 - ib;
    out.push({ id: partialId(pa, pb), ia, ib, da, db, pa, pb, zone: pa + pb, count: da * db });
  }));
  return out;
};

/**
 * `count × radix^zone`: the box's full value (40 × 30 = 1200). Polynomials use x = 10. Exact at any size.
 * A function, not a field: at 200 digits there are 40,000 partials whose values run to 400 digits, and only
 * the small pictures (≤ 144 boxes) ever show one.
 */
export const partialValue = (p: PartialProduct, radix: number | null = 10): bigint =>
  p.count ? BigInt(p.count) * placeValue(radix ?? 10, p.zone) : 0n;

export const partialsInZone = (partials: readonly PartialProduct[], zone: number) => partials.filter(p => p.zone === zone);

/**
 * Sum of the partial products on each diagonal (`count` per zone). This is exactly the input of
 * `computeCarries`: the dots of a zone, the boxes of an area-model diagonal, the products of a lattice diagonal.
 */
export const zoneTotals = (partials: readonly PartialProduct[], zoneCount: number): number[] => {
  const totals = new Array<number>(zoneCount).fill(0);
  partials.forEach(p => { totals[p.zone] = (totals[p.zone] ?? 0) + p.count; });
  return totals;
};

/** One digit written in a lattice strip: the low or the high digit of a box's product (ones and tens in base 10). */
export type StripPart = { id: string; part: 'ones' | 'tens'; digit: number };

/** One diagonal strip of the lattice (gelosia) grid, with its own carry. */
export type LatticeStrip = {
  zone: number;
  parts: StripPart[];
  /** Sum of the written digits, before any carry. */
  sum: number;
  carryIn: number;
  total: number;
  digit: number;
  carryOut: number;
};

/**
 * The lattice grid writes each box's product split across its diagonal: tens digit in the upper-left
 * triangle, ones digit in the lower-right. Strip `z` collects the ones digits of zone-z boxes and the tens
 * digits of zone-(z−1) boxes, so there is one more strip than zones. Carries run strip to strip. In base b a
 * product of two digits is at most (b − 1)² < b², so it always fits the two triangles.
 */
export const latticeStrips = (partials: readonly PartialProduct[], zoneCount: number, radix = 10): LatticeStrip[] => {
  // Bucket partial indices by zone once, so the strips cost O(partials) rather than O(zones × partials).
  const byZone = Array.from({ length: zoneCount + 1 }, () => [] as number[]);
  partials.forEach((p, i) => byZone[p.zone]?.push(i));
  const strips: LatticeStrip[] = [];
  let carry = 0;
  for (let zone = 0; zone <= zoneCount; zone++) {
    const parts: StripPart[] = [];
    // This zone's ones digits and the zone below's tens digits, in partial order.
    const ones = byZone[zone] ?? [], tens = byZone[zone - 1] ?? [];
    for (let i = 0, j = 0; i < ones.length || j < tens.length;) {
      if (j >= tens.length || (i < ones.length && ones[i]! < tens[j]!)) {
        const p = partials[ones[i++]!]!;
        parts.push({ id: p.id, part: 'ones', digit: p.count % radix });
      } else {
        const p = partials[tens[j++]!]!;
        parts.push({ id: p.id, part: 'tens', digit: Math.floor(p.count / radix) });
      }
    }
    const sum = parts.reduce((s, q) => s + q.digit, 0);
    const total = sum + carry;
    const strip = { zone, parts, sum, carryIn: carry, total, digit: total % radix, carryOut: Math.floor(total / radix) };
    carry = strip.carryOut;
    strips.push(strip);
  }
  return strips;
};

/** The number read off the strips, highest first. */
export const latticeAnswer = (strips: readonly LatticeStrip[], radix = 10) =>
  strips.reduceRight((v, s) => v * BigInt(radix) + BigInt(s.digit), 0n);
