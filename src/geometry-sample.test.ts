import { describe, expect, it } from 'vitest';
import { buildGeometry } from './geometry';

describe('seeded geometry sample', () => {
  it('matches digit-product counts and arithmetic across repeatable input pairs', () => {
    let seed = 0x12345678;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return 1 + seed % 9999;
    };
    for (let sample = 0; sample < 100; sample++) {
      const a = next(), b = next();
      const left = Array.from(String(a), Number).reverse();
      const right = Array.from(String(b), Number).reverse();
      const counts = Array<number>(left.length + right.length - 1).fill(0);
      left.forEach((da, i) => right.forEach((db, j) => { counts[i + j]! += da * db; }));
      const geo = buildGeometry(a, b);
      expect(geo.zones.map(zone => zone.count), `${a} × ${b}`).toEqual(counts);
      expect(geo.dotCount, `${a} × ${b}`).toBe(counts.reduce((sum, n) => sum + n, 0));
      expect(geo.answer, `${a} × ${b}`).toBe(BigInt(a * b));
      expect(geo.digitsWritten.join(''), `${a} × ${b}`).toBe(String(a * b));
    }
  });
});
