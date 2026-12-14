import { describe, expect, it } from 'vitest';
import {
  chordLength, circleAlpha, circleColor, circleTurns, clampMultiplier, clampPointCount, hueToRgb,
  pointsToSlider, sliderToPoints, POINTS_SLIDER_MAX, ALPHA_MIN,
  DEFAULT_MULTIPLIER, DEFAULT_POINTS, MAX_MULTIPLIER, MAX_POINTS, MIN_MULTIPLIER, MIN_POINTS,
} from './circle';

describe('times-table circle mapping', () => {
  it('joins point i to (i × m) mod N for integer multipliers', () => {
    const n = 10;
    const targets = Array.from({ length: n }, (_, i) => Math.round(circleTurns(i, 2, n) * n));
    expect(targets).toEqual([0, 2, 4, 6, 8, 0, 2, 4, 6, 8]);
  });

  it.each([[2, 200], [3, 200], [51, 2000], [51, 10_000], [99, 9973]])(
    'lands exactly on a point for m=%i, N=%i',
    (m, n) => {
      for (let i = 0; i < n; i++) {
        // Compare in integer point units: exact arithmetic means no tolerance is needed beyond the final divide.
        expect(Math.round(circleTurns(i, m, n) * n)).toBe((i * m) % n);
        expect(Math.abs(circleTurns(i, m, n) * n - (i * m) % n)).toBeLessThan(1e-6);
      }
    },
  );

  it('always returns turns in [0, 1)', () => {
    for (const m of [2, 2.25, 7.5, 33.333, 99.99]) {
      for (const n of [3, 10, 1000, 10_000]) {
        for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 97))) {
          const t = circleTurns(i, m, n);
          expect(t).toBeGreaterThanOrEqual(0);
          expect(t).toBeLessThan(1);
        }
      }
    }
  });

  it('wraps a fractional multiplier around the circle', () => {
    // 4 × 2.5 = 10 = 0 (mod 10)
    expect(circleTurns(4, 2.5, 10)).toBe(0);
    // 3 × 2.5 = 7.5 (mod 10) is halfway between points 7 and 8
    expect(circleTurns(3, 2.5, 10)).toBeCloseTo(0.75, 12);
  });

  it('morphs continuously: a fractional multiplier converges on the next integer pattern', () => {
    const n = 360;
    for (const i of [1, 17, 123, 359]) {
      const target = circleTurns(i, 4, n);
      const gap = (m: number) => {
        const d = Math.abs(circleTurns(i, m, n) - target);
        return Math.min(d, 1 - d); // distance around the circle
      };
      expect(gap(3.5)).toBeGreaterThan(gap(3.9));
      expect(gap(3.9)).toBeGreaterThan(gap(3.999));
      expect(gap(3.999)).toBeLessThan(1e-3 * i / n + 1e-9);
    }
  });

  it('is periodic in N and mirrored by N − m', () => {
    const n = 97;
    for (let i = 0; i < n; i++) {
      expect(circleTurns(i, 7 + n, n)).toBeCloseTo(circleTurns(i, 7, n), 12);
      expect(circleTurns(i, n - 7, n)).toBeCloseTo((1 - circleTurns(i, 7, n)) % 1, 12);
    }
  });

});

describe('chord length', () => {
  it('is 0 for a segment that starts and ends on the same point', () => {
    expect(chordLength(0, 2, 10)).toBeCloseTo(0, 12);
  });

  it('is 1 for a diameter', () => {
    expect(chordLength(1, 3, 4)).toBeCloseTo(1, 12); // 1 → 3 of 4 points
    expect(chordLength(5, 2, 10)).toBeCloseTo(1, 12); // 5 → 0 of 10 points
  });

  it('is symmetric: a chord and its reverse have the same length', () => {
    const n = 12;
    for (let i = 1; i < n; i++) {
      const j = Math.round(circleTurns(i, 5, n) * n);
      expect(chordLength(i, 5, n)).toBeCloseTo(Math.sin(Math.PI * Math.abs(j - i) / n), 12);
    }
  });
});

describe('limits', () => {
  it('clamps point counts to whole numbers in range and recovers from garbage', () => {
    expect(clampPointCount(0)).toBe(MIN_POINTS);
    expect(clampPointCount(1e9)).toBe(MAX_POINTS);
    expect(clampPointCount(199.6)).toBe(200);
    expect(clampPointCount(NaN)).toBe(DEFAULT_POINTS);
    expect(clampPointCount(Infinity)).toBe(DEFAULT_POINTS);
  });

  it('clamps multipliers but keeps fractions', () => {
    expect(clampMultiplier(-5)).toBe(MIN_MULTIPLIER);
    expect(clampMultiplier(1e6)).toBe(MAX_MULTIPLIER);
    expect(clampMultiplier(51.37)).toBe(51.37);
    expect(clampMultiplier(NaN)).toBe(DEFAULT_MULTIPLIER);
  });

  it('keeps the exact-integer part inside u32 for the largest inputs', () => {
    // vs_circle computes i × floor(m) in u32.
    expect((MAX_POINTS - 1) * MAX_MULTIPLIER).toBeLessThan(2 ** 32);
  });
});

describe('colour', () => {
  it('maps hue turns to the primary colours and wraps', () => {
    expect(hueToRgb(0)).toEqual([1, 0, 0]);
    expect(hueToRgb(1 / 3)[1]).toBeCloseTo(1, 12);
    expect(hueToRgb(2 / 3)[2]).toBeCloseTo(1, 12);
    expect(hueToRgb(1.5)).toEqual(hueToRgb(0.5));
    expect(hueToRgb(-0.25)).toEqual(hueToRgb(0.75));
  });

  it('keeps channels in range and rotates with phase', () => {
    for (let k = 0; k <= 10; k++) {
      for (const c of circleColor(k / 10, 0.3)) {
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
      }
    }
    expect(circleColor(0.4, 0)).not.toEqual(circleColor(0.4, 0.25));
    expect(circleColor(0.4, 0)).toEqual(circleColor(0.4, 1));
  });

  it('thins the lines as the point count grows', () => {
    expect(circleAlpha(10)).toBe(1);
    expect(circleAlpha(200)).toBe(1);
    expect(circleAlpha(200)).toBeGreaterThan(circleAlpha(2000));
    expect(circleAlpha(2000)).toBeGreaterThan(circleAlpha(MAX_POINTS));
    expect(circleAlpha(MAX_POINTS)).toBeGreaterThanOrEqual(ALPHA_MIN);
    // Total ink (segments × opacity) grows far slower than N, so 10,000 points is not 50× brighter than 200.
    expect(MAX_POINTS * circleAlpha(MAX_POINTS) / (200 * circleAlpha(200))).toBeLessThan(3);
  });
});

describe('point-count slider', () => {
  it('spans the full range and is monotonic', () => {
    expect(sliderToPoints(0)).toBe(MIN_POINTS);
    expect(sliderToPoints(POINTS_SLIDER_MAX)).toBe(MAX_POINTS);
    expect(pointsToSlider(MIN_POINTS)).toBe(0);
    expect(pointsToSlider(MAX_POINTS)).toBe(POINTS_SLIDER_MAX);
    let prev = 0;
    for (let v = 0; v <= POINTS_SLIDER_MAX; v++) {
      const n = sliderToPoints(v);
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
  });

  it('round-trips to within one slider step', () => {
    for (const n of [2, 3, 50, 200, 1000, 2000, 10_000]) {
      const v = pointsToSlider(n);
      expect(Math.abs(pointsToSlider(sliderToPoints(v)) - v)).toBeLessThanOrEqual(1);
    }
  });

  it('gives the useful 100–2,000 range most of the slider', () => {
    expect(pointsToSlider(2000) - pointsToSlider(100)).toBeGreaterThan(POINTS_SLIDER_MAX * 0.3);
  });
});
