import { describe, expect, it } from 'vitest';
import { buildGeometry, computeCarries, DIGIT_SPACING, LINE_SPACING, listDots } from './geometry';
import { buildSteps, captionFor, renderBreakdown } from './lesson';

describe('line multiplication geometry', () => {
  it.each([
    { a: 12, b: 3, counts: [6, 3], digits: [3, 6], answer: 36 },
    { a: 10, b: 10, counts: [0, 0, 1], digits: [1, 0, 0], answer: 100 },
    { a: 101, b: 11, counts: [1, 1, 1, 1], digits: [1, 1, 1, 1], answer: 1111 },
    { a: 25, b: 25, counts: [25, 20, 4], digits: [6, 2, 5], answer: 625 },
    { a: 99, b: 99, counts: [81, 162, 81], digits: [9, 8, 0, 1], answer: 9801 },
  ])('$a × $b counts dots and writes $answer', ({ a, b, counts, digits, answer }) => {
    const g = buildGeometry(a, b);
    expect(g.zones.map(z => z.count)).toEqual(counts);
    expect(counts.map((_, z) => listDots(g).filter(d => d.zone === z).length)).toEqual(counts);
    expect(g.digitsWritten).toEqual(digits);
    expect(g.answer).toBe(BigInt(answer));
    expect(g.product).toBe(BigInt(answer));
  });

  it('builds the 12 × 3 diagram from its digit bundles', () => {
    const g = buildGeometry(12, 3);
    expect(g.lines.filter(l => l.set === 0).map(l => l.power)).toEqual([1, 0, 0]);
    expect(g.lines.filter(l => l.set === 1).map(l => l.power)).toEqual([0, 0, 0]);
    expect(g.labels.map(l => [l.type, l.text])).toEqual([['A', '1'], ['A', '2'], ['B', '3']]);
    expect(listDots(g)).toHaveLength(9);
    expect(g.dotCount).toBe(9);
    expect(g.zones.map(z => z.count)).toEqual([6, 3]);
  });

  it('explains each carry in 25 × 25', () => {
    const g = buildGeometry(25, 25);
    expect(g.carries.map(({ count, carryIn, total, digit, carryOut }) =>
      [count, carryIn, total, digit, carryOut])).toEqual([
      [25, 0, 25, 5, 2], [20, 2, 22, 2, 2], [4, 2, 6, 6, 0],
    ]);
    const steps = buildSteps(g);
    const html = (i: number) => captionFor(steps[i]!, g, 'sticks').body.value;
    expect(html(3)).toContain('carry <b>2</b>');
    expect(html(4)).toContain('<b>22</b>');
    expect(html(steps.length - 1)).toContain('JavaScript check: 625');
    expect(renderBreakdown(g, g.zones.length, false)).toContain('>20</td>');
  });

  it.each([10, 101, 20])('reserves and labels the zero slot in %i', a => {
    const g = buildGeometry(a, 10);
    const digits = String(a).split('').map(Number);
    const labels = g.labels.filter(l => l.type === 'A');
    const offsets = labels.map(l => (l.x + l.y) * Math.SQRT1_2);
    expect(labels.map(l => l.text)).toEqual(digits.map(String));
    digits.forEach((digit, i) => {
      expect(g.lines.filter(l => l.set === 0 && l.power === digits.length - 1 - i)).toHaveLength(digit);
      if (i > 0) {
        const previousWidth = Math.max(digits[i - 1]! - 1, 0) * LINE_SPACING;
        const width = Math.max(digit - 1, 0) * LINE_SPACING;
        expect(offsets[i]! - offsets[i - 1]!).toBeCloseTo(DIGIT_SPACING + (previousWidth + width) / 2);
      }
    });
  });

  it('preserves a leading carry and internal zero digits', () => {
    for (const [a, b] of [[9, 9], [9999, 9999], [1000, 1000], [9999, 1001], [9090, 9090]] as const) {
      const g = buildGeometry(a, b);
      expect(g.answer).toBe(BigInt(a * b));
      expect(g.digitsWritten.join('')).toBe(String(a * b));
    }
    const g = buildGeometry(99, 99);
    expect(g.carries[g.carries.length - 1]!.carryOut).toBe(9);
    expect(renderBreakdown(g, g.zones.length, false)).toContain('>98</td>');
  });

  it('propagates digit counts across the full input range', () => {
    for (let a = 1; a <= 9999; a++) {
      for (const b of [1, 10, 101, 9999]) {
        const left = String(a).split('').reverse().map(Number);
        const right = String(b).split('').reverse().map(Number);
        const counts = Array(left.length + right.length - 1).fill(0) as number[];
        left.forEach((x, i) => right.forEach((y, j) => { counts[i + j]! += x * y; }));
        const carries = computeCarries(counts);
        const result = `${carries[carries.length - 1]!.carryOut || ''}${carries.map(c => c.digit).reverse().join('')}`;
        expect(Number(result)).toBe(a * b);
      }
    }
  });
});
