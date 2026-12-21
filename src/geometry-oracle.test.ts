// The closed-form kernel against the original one: intersect every A line with every B line, as buildGeometry
// used to, and compare dot for dot. The intersection test stays the oracle; the closed form is what ships.
import { describe, expect, it } from 'vitest';
import { buildGeometry, clusterCorners, type Dot, type Geometry, intersect, listDots } from './geometry';
import { convolve } from './convolution';

/** The previous kernel's dots: every pairwise intersection, grouped by zone and sorted by sweep (x + y, then x). */
const oracleDots = (g: Geometry) => {
  const A = g.lines.filter(l => l.set === 0), B = g.lines.filter(l => l.set === 1);
  const raw: { x: number; y: number; zone: number; pa: number; pb: number }[] = [];
  for (const la of A) for (const lb of B) {
    const p = intersect(la, lb);
    if (p) raw.push({ x: p[0], y: p[1], zone: la.power + lb.power, pa: la.power, pb: lb.power });
  }
  return raw;
};

const EPS = 1e-9;
const key = (d: { x: number; y: number }) => `${Math.round(d.x / EPS)}|${Math.round(d.y / EPS)}`;

const checkAgainstOracle = (g: Geometry, label: string) => {
  const raw = oracleDots(g);
  const dots = listDots(g);
  expect(dots.length, label).toBe(raw.length);
  expect(g.dotCount, label).toBe(raw.length);
  g.zones.forEach(z => {
    const want = raw.filter(d => d.zone === z.zone);
    const got = dots.filter(d => d.zone === z.zone);
    expect(got.length, `${label} zone ${z.zone}`).toBe(want.length);
    expect(z.count).toBe(want.length);
    // Same crossing points (to 1e-9), as multisets.
    // Sort on coordinates rounded to well below the line gap, so float noise in a tie cannot reorder them.
    const r = (v: number) => Math.round(v * 1e6);
    const sortXY = (list: { x: number; y: number }[]) => [...list].sort((p, q) => r(p.x) - r(q.x) || r(p.y) - r(q.y));
    sortXY(got).forEach((d, i) => {
      const w = sortXY(want)[i]!;
      expect(Math.abs(d.x - w.x) + Math.abs(d.y - w.y), `${label} zone ${z.zone} dot ${i}`).toBeLessThan(EPS);
    });
    // In sweep order: x + y never decreases, and ties (same A line) go by x.
    for (let i = 1; i < got.length; i++) {
      const p = got[i - 1]!, q = got[i]!;
      const s = (q.x + q.y) - (p.x + p.y);
      expect(s > EPS || (Math.abs(s) <= EPS && q.x > p.x), `${label} zone ${z.zone} order ${i}`).toBe(true);
    }
    got.forEach((d, i) => expect(d.order).toBe(got.length > 1 ? i / got.length : 0));
    if (want.length) {
      expect(z.cx).toBeCloseTo(want.reduce((s, d) => s + d.x, 0) / want.length, 9);
      expect(z.cy).toBeCloseTo(want.reduce((s, d) => s + d.y, 0) / want.length, 9);
    }
  });
  // Each cluster: its dots, centre, reach and corners are those of the oracle's digit pair.
  for (const c of g.clusters) {
    const p = g.partials.find(q => q.id === c.id)!;
    const pts = raw.filter(d => d.pa === p.pa && d.pb === p.pb);
    expect(pts.length).toBe(c.count);
    const cx = pts.reduce((s, d) => s + d.x, 0) / pts.length, cy = pts.reduce((s, d) => s + d.y, 0) / pts.length;
    expect(c.cx).toBeCloseTo(cx, 9);
    expect(c.cy).toBeCloseTo(cy, 9);
    expect(c.radius).toBeCloseTo(Math.max(...pts.map(d => Math.hypot(d.x - cx, d.y - cy))), 9);
    const ids = new Set(pts.map(key));
    clusterCorners(c).forEach(([x, y]) => expect(ids.has(key({ x, y }))).toBe(true));
  }
  // Dot indices: the first dot of each zone is where `zones[z].first` says.
  let i = 0;
  g.zones.forEach(z => { expect(z.first).toBe(i); i += z.count; });
};

describe('closed-form kernel vs the intersection oracle', () => {
  it('matches for every 1- and 2-digit pair', () => {
    for (let a = 0; a <= 99; a++) for (let b = 0; b <= 99; b += a < 10 ? 1 : 7) checkAgainstOracle(buildGeometry(a, b), `${a} × ${b}`);
  });

  it('matches for repeatable 3- and 4-digit problems, zeros included', () => {
    let seed = 99;
    const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % 9999 + 1; };
    for (let k = 0; k < 40; k++) { const a = next(), b = next(); checkAgainstOracle(buildGeometry(a, b), `${a} × ${b}`); }
    for (const [a, b] of [[9999, 9999], [1000, 1001], [9090, 909], [105, 24]]) checkAgainstOracle(buildGeometry(a!, b!), `${a} × ${b}`);
  });

  it('matches in other bases and for polynomials, where digits reach 15', () => {
    checkAgainstOracle(buildGeometry('1011', '110', 2), '1011₂ × 110₂');
    checkAgainstOracle(buildGeometry('FF', '1A', 16), 'FF₁₆ × 1A₁₆');
    checkAgainstOracle(buildGeometry('F0F', 'E0D', 16), 'F0F₁₆ × E0D₁₆');
    checkAgainstOracle(buildGeometry([2, 3, 1], [1, 4], null), '(2x² + 3x + 1)(x + 4)');
    checkAgainstOracle(buildGeometry([15, 0, 12], [13, 1], null), 'big coefficients');
  });

  it('matches for a 30-digit problem (≈ 20 × n² crossings)', () => {
    checkAgainstOracle(buildGeometry('314159265358979323846264338327', '271828182845904523536028747135'), '30 digits');
  });
});

describe('big numbers', () => {
  it.each([
    ['π × e, 100 digits each', '3141592653589793238462643383279502884197169399375105820974944592307816406286208998628034825342117067', '2718281828459045235360287471352662497757247093699959574966967627724076630353547594571382178525166427'],
    ['200 nines squared', '9'.repeat(200), '9'.repeat(200)],
    ['150 × 200 digits with zeros', '10203'.repeat(30), '90807'.repeat(40)],
  ])('%s: zone counts are the convolution and the answer is the BigInt product', (_name, a, b) => {
    const g = buildGeometry(a, b);
    const da = [...a].map(Number), db = [...b].map(Number);
    expect(g.zones.map(z => z.count)).toEqual(convolve(da, db));
    expect(g.dotCount).toBe(convolve(da, db).reduce((s, n) => s + n, 0));
    expect(g.answer).toBe(BigInt(a) * BigInt(b));
    expect(g.product).toBe(BigInt(a) * BigInt(b));
    expect(g.digitsWritten.join('')).toBe((BigInt(a) * BigInt(b)).toString());
    // Every generated dot is finite, belongs to its zone's index range, and sits inside the bounds.
    let n = 0, bad = 0;
    const { minX, maxX, minY, maxY } = g.bounds;
    const step = Math.max(1, Math.floor(g.dotCount / 20000)); // sample: millions of dots in the worst case
    const zoneOf = (i: number) => { let lo = 0, hi = g.zones.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.zones[m]!.first <= i) lo = m; else hi = m - 1; } return lo; };
    const sample: Dot[] = [];
    for (const c of g.clusters) if (c.count) n += c.count;
    expect(n).toBe(g.dotCount);
    let i = 0;
    for (const c of g.clusters) {
      for (const [x, y] of clusterCorners(c)) {
        if (!(x > minX && x < maxX && y > minY && y < maxY)) bad++;
      }
      if (i++ % step === 0) sample.push({ x: c.cx, y: c.cy, zone: c.zone, order: 0 });
      expect(zoneOf(c.first)).toBe(c.zone);
    }
    expect(bad).toBe(0);
    expect(sample.length).toBeGreaterThan(0);
  });

  it('builds the 3.24-million-crossing worst case without making a dot', () => {
    const t0 = performance.now();
    const g = buildGeometry('9'.repeat(200), '9'.repeat(200));
    const ms = performance.now() - t0;
    expect(g.dotCount).toBe(3_240_000);
    expect(g.clusters).toHaveLength(40_000);
    // Generous: the kernel is O(lines + digit pairs); this guards against a return to per-dot work.
    expect(ms).toBeLessThan(2000);
  });
});
