// The partial products of a multiplication, independent of any picture. Every view (sticks, area, lattice,
// the breakdown table) reads these instead of re-deriving digit pairs: one entry per (digit of A, digit of B).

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
  /** `count × 10^zone`: the box's full value (40 × 30 = 1200). */
  value: number;
};

export const partialId = (pa: number, pb: number) => `p${pa}x${pb}`;

export const buildPartials = (digitsA: readonly number[], digitsB: readonly number[]): PartialProduct[] => {
  const out: PartialProduct[] = [];
  digitsA.forEach((da, ia) => digitsB.forEach((db, ib) => {
    const pa = digitsA.length - 1 - ia, pb = digitsB.length - 1 - ib;
    out.push({ id: partialId(pa, pb), ia, ib, da, db, pa, pb, zone: pa + pb, count: da * db, value: da * db * 10 ** (pa + pb) });
  }));
  return out;
};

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

/** One digit written in a lattice strip: the ones or the tens digit of a box's product. */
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
 * digits of zone-(z−1) boxes, so there is one more strip than zones. Carries run strip to strip.
 */
export const latticeStrips = (partials: readonly PartialProduct[], zoneCount: number): LatticeStrip[] => {
  const strips: LatticeStrip[] = [];
  let carry = 0;
  for (let zone = 0; zone <= zoneCount; zone++) {
    const parts: StripPart[] = [];
    partials.forEach(p => {
      if (p.zone === zone) parts.push({ id: p.id, part: 'ones', digit: p.count % 10 });
      else if (p.zone === zone - 1) parts.push({ id: p.id, part: 'tens', digit: Math.floor(p.count / 10) });
    });
    const sum = parts.reduce((s, q) => s + q.digit, 0);
    const total = sum + carry;
    const strip = { zone, parts, sum, carryIn: carry, total, digit: total % 10, carryOut: Math.floor(total / 10) };
    carry = strip.carryOut;
    strips.push(strip);
  }
  return strips;
};

/** The number read off the strips, highest first. */
export const latticeAnswer = (strips: readonly LatticeStrip[]) =>
  Number(strips.map(s => s.digit).reverse().join('') || '0');
