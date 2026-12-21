// @vitest-environment happy-dom
// Bases, polynomials and big numbers through the lesson, the overlays, the grid views and the stick model.
import { describe, expect, it } from 'vitest';
import { buildGeometry } from './geometry';
import { buildSteps, captionFor, renderBreakdown, STEP_PER_ZONE_LIMIT } from './lesson';
import { en } from './lessons/en';
import { createLabels, OVERLAY_LIMITS } from './labels';
import { E_100, PI_100 } from './convolution';
import { cameraFor, DEFAULT_ORBIT, DOT_BUDGET, dotsShown, drawsEveryDot, stickModel } from './views/sticks';
import { gridAvailable } from './views/grid';
import { createAreaView } from './views/area-svg';
import { createLatticeView } from './views/lattice-svg';
import { easeToward, resetReveal, type Reveal } from './app/playback';
import { randomIn } from './app/quiz';

const parse = (markup: string) => { const d = document.createElement('div'); d.innerHTML = markup; return d; };
const words = (g: ReturnType<typeof buildGeometry>, i: number, view: 'sticks' | 'area' | 'lattice' = 'sticks') =>
  parse(captionFor(buildSteps(g)[i]!, g, view).body.value).textContent!;
const svg = () => document.createElementNS('http://www.w3.org/2000/svg', 'svg');

describe('base-b lesson', () => {
  const g = buildGeometry('1111', '1111', 2); // 15 × 15 = 225 = 11100001₂

  it('counts and carries in the base, naming places by their value', () => {
    expect(g.zones.map(z => z.count)).toEqual([1, 2, 3, 4, 3, 2, 1]);
    expect(g.carries.map(c => [c.digit, c.carryOut])).toEqual([[1, 0], [0, 1], [0, 2], [0, 3], [0, 3], [1, 2], [1, 1]]);
    expect(g.digitsWritten.join('')).toBe('11100001');
    expect(g.answer).toBe(225n);
    expect(en.zoneName(3, 2)).toBe('8s');
    expect(words(g, 4)).toContain("That's 2 or more, so keep 0 and carry 1 to the 4s.");
    expect(words(g, buildSteps(g).length - 1)).toContain('1111₂ × 1111₂ = 11100001₂');
    expect(words(g, buildSteps(g).length - 1)).toContain('15 × 15 = 225');
  });

  it('writes digits above 9 as letters, in the lattice too', () => {
    const h = buildGeometry('FF', '1A', 16); // 255 × 26 = 6630 = 19E6₁₆
    expect(h.digitsWritten.join(',')).toBe('1,9,14,6');
    expect(en.equation(h, true).value).toContain('19E6₁₆');
    expect(words(h, 1)).toContain('FF');
    expect(h.labels.map(l => l.text)).toEqual(['F', 'F', '1', 'A']);
    const host = svg();
    createLatticeView(host).setModel(h);
    expect(Array.from(host.querySelectorAll('.head'), e => e.textContent)).toEqual(['F', 'F', '1', 'A']);
    // F × A = 150 = 96₁₆: the box writes 9 and 6.
    const box = host.querySelector('[data-pid="p0x0"]')!;
    expect([box.querySelector('.tens')!.textContent, box.querySelector('.ones')!.textContent]).toEqual(['9', '6']);
  });
});

describe('polynomial lesson', () => {
  const g = buildGeometry([2, 3, 1], [1, 4], null);

  it('never carries: each colour is a coefficient', () => {
    expect(g.carries.every(c => c.carryOut === 0)).toBe(true);
    expect(g.digitsWritten).toEqual([2, 11, 13, 4]);
    expect(words(g, 0)).toContain('(2x² + 3x + 1) × (x + 4)');
    expect(words(g, 4)).toContain('That is the x coefficient: polynomials never carry.');
    expect(words(g, buildSteps(g).length - 1)).toContain('Read the coefficients, highest power first: (2x² + 3x + 1) × (x + 4) = 2x³ + 11x² + 13x + 4');
    const table = parse(renderBreakdown(g, g.zones.length, false));
    expect(table.textContent).not.toContain('Carry');
    expect(Array.from(table.querySelectorAll('.zdigit'), e => e.textContent)).toEqual(['2', '11', '13', '4']);
    expect(en.partial.label(g.partials[0]!, null)).toBe('2x² times x equals 2x³');
    expect(parse(en.why(g).value).textContent).toContain('Put x = 10 and this is 231 × 14 = 3,234');
  });

  it('has an area model of terms, and no lattice', () => {
    expect(gridAvailable(g, 'area')).toBe(true);
    expect(gridAvailable(g, 'lattice')).toBe(false);
    const host = svg();
    createAreaView(host).setModel(g);
    expect(Array.from(host.querySelectorAll('.col-head text'), e => e.textContent)).toEqual(['2x²', '3x', '1']);
    expect(host.querySelector('[data-pid="p2x1"] .val')!.textContent).toBe('2x³');
    const lattice = svg();
    createLatticeView(lattice).setModel(g);
    expect(lattice.childElementCount).toBe(0);
    expect(en.viewUnavailable('lattice', g)).toContain('polynomials');
  });
});

describe('big numbers', () => {
  const g = buildGeometry(PI_100, E_100);

  it('counts every place in one sweep, with the answer checked by BigInt', () => {
    const steps = buildSteps(g);
    expect(g.zones.length).toBeGreaterThan(STEP_PER_ZONE_LIMIT);
    expect(steps.map(s => s.spec.kind)).toEqual(['challenge', 'draw-a', 'draw-b', 'count-all', 'answer']);
    expect(steps[3]!.zoneRate).toBeCloseTo(g.zones.length / 6);
    expect(steps[4]!.zoneRate).toBe(steps[3]!.zoneRate); // jumping straight to the answer sweeps as fast
    expect(buildSteps(buildGeometry(47, 36)).some(s => s.zoneRate)).toBe(false);
    expect(words(g, 3)).toContain('199 of them');
    expect(words(g, 1)).toContain('100 digits, ');
    const answer = words(g, 4);
    expect(answer).toContain((BigInt(PI_100) * BigInt(E_100)).toLocaleString('en-US'));
    expect(answer).toContain('JavaScript BigInt check: the same number');
  });

  it('sweeps all places in about six seconds instead of a few seconds each', () => {
    const steps = buildSteps(g);
    const r: Reveal = { revealA: 1, revealB: 1, zonesShown: 0, focusZone: -1, focusAmt: 0 };
    let t = 0;
    while (!easeToward(r, steps[3]!, g.zones, 1 / 60) && t < 20) t += 1 / 60;
    expect(t).toBeGreaterThan(5.5);
    expect(t).toBeLessThan(6.5);
    resetReveal(r);
  });

  it('keeps the DOM small: a scrolling carry table, no per-product rows, overlays and grids off', () => {
    const table = parse(renderBreakdown(g, g.zones.length, false));
    expect(table.querySelector('.breakdown-scroll table.compact')).not.toBeNull();
    expect(table.querySelectorAll('button.pp')).toHaveLength(0);
    expect(table.querySelectorAll('td').length).toBe(g.zones.length * 4);
    const why = parse(en.why(g).value);
    expect(why.querySelectorAll('button')).toHaveLength(0);
    expect(why.textContent).toContain('convolution');
    expect(en.gridTable(g).value).toBe('');
    expect(gridAvailable(g, 'area')).toBe(false);
    expect(en.viewUnavailable('area', g)).toContain('100 × 100 digits');
    const overlay = document.createElement('div');
    createLabels(overlay).setGeometry(g);
    expect(overlay.childElementCount).toBe(0);
    expect(g.labels.length).toBeGreaterThan(OVERLAY_LIMITS.digitLabels);
  });

  it('reveals dots by zone without a per-dot array, and frames the picture with usable depth precision', () => {
    const m = stickModel(g);
    expect(dotsShown(m, 0)).toBe(0);
    expect(dotsShown(m, 1)).toBe(g.zones[0]!.count);
    expect(dotsShown(m, g.zones.length)).toBe(g.dotCount);
    expect(dotsShown(m, 99.5)).toBeGreaterThan(g.zones[99]!.first);
    expect(dotsShown(m, 99.5)).toBeLessThan(g.zones[100]!.first);
    expect(drawsEveryDot(g, DOT_BUDGET.webgpu)).toBe(true);
    expect(drawsEveryDot(g, DOT_BUDGET.canvas)).toBe(false);
    expect(drawsEveryDot(buildGeometry('9'.repeat(200), '9'.repeat(200)), DOT_BUDGET.webgpu)).toBe(false);
    // The near plane moves out with the camera: the projection's depth row is not that of a 0.1 near plane.
    const vp = cameraFor(g, DEFAULT_ORBIT, 1.5), small = cameraFor(buildGeometry(12, 3), DEFAULT_ORBIT, 1.5);
    expect(vp.every(Number.isFinite)).toBe(true);
    expect(Math.abs(vp[14]!)).toBeGreaterThan(Math.abs(small[14]!));
  });

  it('notes when the picture is drawn as patches, and that WebGPU draws every dot', () => {
    expect(en.drawingNote(g, { canvas: false, everyDot: true })).toBeNull();
    expect(en.drawingNote(g, { canvas: true, everyDot: false })).toContain('WebGPU');
  });
});

describe('random problems per mode', () => {
  it('stays within each mode', () => {
    let s = 5;
    const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
    for (let i = 0; i < 50; i++) {
      const base = randomIn('base', 3, rand);
      expect(base.a.every(d => d < 3) && base.a[0] !== 0).toBe(true);
      const poly = randomIn('poly', 10, rand);
      expect(poly.radix).toBeNull();
      const big = randomIn('big', 10, rand);
      expect(big.a.length).toBeGreaterThanOrEqual(60);
      expect(randomIn('decimal', 10, rand).mode).toBe('decimal');
    }
  });
});
