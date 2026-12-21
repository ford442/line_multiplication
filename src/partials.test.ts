import { describe, expect, it } from 'vitest';
import { buildGeometry, computeCarries } from './geometry';
import { buildPartials, latticeAnswer, latticeStrips, partialId, partialsInZone, partialValue, zoneTotals } from './partials';

const digits = (n: number) => String(n).split('').map(Number);
const pairs: [number, number][] = [[47, 36], [23, 12], [105, 24], [999, 999], [1, 1], [9, 9], [10, 10], [1234, 5678], [9999, 9999], [100, 1000], [7, 4321]];

describe('partial products', () => {
  it('has one entry per digit pair, with a stable id, place values and count', () => {
    const ps = buildPartials(digits(47), digits(36));
    expect(ps.map(p => p.id)).toEqual(['p1x1', 'p1x0', 'p0x1', 'p0x0']);
    expect(ps[0]).toEqual({ id: 'p1x1', ia: 0, ib: 0, da: 4, db: 3, pa: 1, pb: 1, zone: 2, count: 12 });
    expect(ps.map(p => partialValue(p))).toEqual([1200n, 240n, 210n, 42n]);
    expect(ps.map(p => partialValue(p, 2))).toEqual([48n, 48n, 42n, 42n]);
    expect(partialValue(ps[0]!, null)).toBe(1200n);
    expect(partialId(2, 0)).toBe('p2x0');
    expect(partialsInZone(ps, 1).map(p => p.id)).toEqual(['p1x0', 'p0x1']);
  });

  it('keeps zero digits as empty partials', () => {
    const ps = buildPartials(digits(105), digits(24));
    expect(ps).toHaveLength(6);
    expect(ps.filter(p => p.count === 0).map(p => p.id)).toEqual(['p1x1', 'p1x0']);
  });

  it.each(pairs)('sums to a × b for %i × %i', (a, b) => {
    const ps = buildPartials(digits(a), digits(b));
    expect(ps.reduce((s, p) => s + partialValue(p), 0n)).toBe(BigInt(a * b));
    expect(new Set(ps.map(p => p.id)).size).toBe(ps.length);
  });

  it.each(pairs)('agrees with the stick geometry for %i × %i', (a, b) => {
    const g = buildGeometry(a, b);
    expect(g.partials.reduce((s, p) => s + partialValue(p), 0n)).toBe(BigInt(a * b));
    // Each cluster is the partial with the same id, with the same dot count.
    g.clusters.forEach(c => {
      const p = g.partials.find(q => q.id === c.id)!;
      expect(p).toMatchObject({ zone: c.zone, da: c.da, db: c.db, count: c.count });
    });
    expect(g.clusters).toHaveLength(g.partials.filter(p => p.count > 0).length);
    // The dots counted per zone are the partial products summed per zone.
    expect(zoneTotals(g.partials, g.zones.length)).toEqual(g.zones.map(z => z.count));
  });
});

describe('lattice diagonals', () => {
  it.each(pairs)('diagonal sums are exactly the computeCarries input for %i × %i', (a, b) => {
    const g = buildGeometry(a, b);
    const sums = zoneTotals(g.partials, g.zones.length);
    expect(computeCarries(sums)).toEqual(g.carries);
  });

  it('writes tens above and ones below, strip by strip, for 47 × 36', () => {
    const strips = latticeStrips(buildPartials(digits(47), digits(36)), 3);
    expect(strips.map(s => s.sum)).toEqual([2, 9, 6, 1]);
    expect(strips.map(s => s.digit)).toEqual([2, 9, 6, 1]);
    expect(strips[0]!.parts).toEqual([{ id: 'p0x0', part: 'ones', digit: 2 }]);
    expect(latticeAnswer(strips)).toBe(1692n);
  });

  it('carries from strip to strip', () => {
    const strips = latticeStrips(buildPartials(digits(99), digits(99)), 3);
    expect(strips.map(s => [s.sum, s.carryIn, s.digit, s.carryOut])).toEqual([[1, 0, 1, 0], [10, 0, 0, 1], [17, 1, 8, 1], [8, 1, 9, 0]]);
    expect(latticeAnswer(strips)).toBe(9801n);
  });

  it.each(pairs)('reads the product off the strips for %i × %i, and sums to it without carries', (a, b) => {
    const g = buildGeometry(a, b);
    expect(g.strips).toHaveLength(g.zones.length + 1);
    expect(latticeAnswer(g.strips)).toBe(BigInt(a * b));
    expect(g.strips.reduce((s, st) => s + st.sum * 10 ** st.zone, 0)).toBe(a * b);
    expect(latticeAnswer(g.strips)).toBe(g.answer);
  });

  it('agrees with the stick answer for many random problems', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return 1 + (seed % n); };
    for (let i = 0; i < 300; i++) {
      const a = rnd(9999), b = rnd(9999);
      const g = buildGeometry(a, b);
      expect(latticeAnswer(g.strips)).toBe(BigInt(a * b));
      expect(g.answer).toBe(BigInt(a * b));
    }
  });
});
