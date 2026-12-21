import { describe, expect, it } from 'vitest';
import { buildGeometry, type Geometry, listDots } from '../geometry';
import { cameraFor, countBelow, DEFAULT_ORBIT, dotKey, dotsShown, focusRadius, linesShown, screenProjector, stickModel } from './sticks';

/** The per-frame scans the model replaces, as the renderer used to do them. */
const naive = (g: Geometry, revealA: number, revealB: number, zonesShown: number) => {
  const firstB = g.lines.findIndex(l => l.set === 1);
  const aCount = firstB < 0 ? g.lines.length : firstB;
  return {
    aCount,
    a: g.lines.slice(0, aCount).filter(l => l.order < revealA * 1.35).length,
    b: g.lines.slice(aCount).filter(l => l.order < revealB * 1.35).length,
    dots: listDots(g).filter(d => d.zone + d.order * 0.8 < zonesShown).length,
  };
};

const naiveFocusRadius = (g: Geometry, z: number) => {
  const pts = listDots(g).filter(d => d.zone === z);
  const zi = g.zones[z];
  if (!zi || !pts.length) return 0.6;
  return Math.max(...pts.map(p => Math.hypot(p.x - zi.cx, p.y - zi.cy))) + 0.45;
};

const PROBLEMS: [number, number][] = [[1, 1], [12, 3], [47, 36], [105, 24], [9999, 9999], [1000, 7], [0, 5], [808, 909]];

describe('stick model', () => {
  it.each(PROBLEMS)('counts the same lines and dots as a full scan for %i × %i', (a, b) => {
    const g = buildGeometry(a, b);
    const m = stickModel(g);
    for (let r = -0.1; r <= 1.1; r += 0.01) {
      const z = r * (g.zones.length + 1);
      const want = naive(g, r, 1 - r, z);
      expect([m.aCount, linesShown(m.lineKeysA, r), linesShown(m.lineKeysB, 1 - r), dotsShown(m, z)])
        .toEqual([want.aCount, want.a, want.b, want.dots]);
    }
  });

  it.each(PROBLEMS)('precomputes the focus radius of every zone for %i × %i', (a, b) => {
    const g = buildGeometry(a, b);
    const m = stickModel(g);
    for (let z = -1; z <= g.zones.length; z++) expect(focusRadius(m, z)).toBeCloseTo(naiveFocusRadius(g, z), 12);
  });

  it('keeps dot keys strictly increasing in reveal order, which the binary search relies on', () => {
    const g = buildGeometry(9876, 5432);
    const keys = listDots(g).map(d => d.zone + d.order * 0.8);
    for (let i = 1; i < keys.length; i++) expect(keys[i]!).toBeGreaterThan(keys[i - 1]!);
    // The closed-form key of each zone's dots is the key the GPU and Canvas 2D compute from (zone, order).
    let i = 0;
    g.zones.forEach(z => { for (let k = 0; k < z.count; k++, i++) expect(dotKey(z.zone, k, z.count)).toBe(keys[i]); });
  });

  it('countBelow handles empty, all-below and all-above key sets', () => {
    expect(countBelow(new Float64Array(0), 1)).toBe(0);
    expect(countBelow(Float64Array.of(0, 0.5, 0.9), 2)).toBe(3);
    expect(countBelow(Float64Array.of(0, 0.5, 0.9), 0)).toBe(0);
    expect(countBelow(Float64Array.of(0, 0.5, 0.9), 0.5)).toBe(1);
  });
});

describe('stick camera', () => {
  it('frames the diagram centre in the middle of the canvas and puts it in front of the camera', () => {
    const g = buildGeometry(47, 36);
    const vp = cameraFor(g, DEFAULT_ORBIT, 1000 / 900);
    const cx = (g.bounds.minX + g.bounds.maxX) / 2, cy = (g.bounds.minY + g.bounds.maxY) / 2;
    const p = screenProjector(vp, 1000, 900)(cx, cy)!;
    expect(p.x).toBeCloseTo(500, 3);
    expect(p.y).toBeCloseTo(450, 3);
    // Every line end stays on screen at the default framing.
    for (const l of g.lines) {
      for (const q of [screenProjector(vp, 1000, 900)(l.x1, l.y1)!, screenProjector(vp, 1000, 900)(l.x2, l.y2)!]) {
        expect(q.x).toBeGreaterThan(0); expect(q.x).toBeLessThan(1000);
        expect(q.y).toBeGreaterThan(0); expect(q.y).toBeLessThan(900);
      }
    }
  });
});
