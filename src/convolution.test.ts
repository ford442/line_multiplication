import { describe, expect, it } from 'vitest';
import {
  clampProblem, convolve, digitsOf, E_100, EXAMPLES, formatDigits, formatPoly, LIMITS, normalize, operandText,
  parseDigits, parseOperand, parsePoly, PI_100, valueOf, writtenDigits,
} from './convolution';

/** A repeatable generator, so failures name an input that can be replayed. */
const seeded = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const randomDigits = (rand: () => number, n: number, radix: number) =>
  Array.from({ length: n }, (_, i) => (i ? 0 : 1) + Math.floor(rand() * (radix - (i ? 0 : 1))));

/** Naive polynomial product, highest power first: the reference for polynomial mode. */
const polyProduct = (p: number[], q: number[]) => {
  const out = new Array<number>(p.length + q.length - 1).fill(0);
  p.forEach((a, i) => q.forEach((b, j) => { out[i + j]! += a * b; }));
  return out;
};

describe('digits and values', () => {
  it('round-trips digits and BigInt values in every base', () => {
    const rand = seeded(1);
    for (let radix = 2; radix <= 16; radix++) {
      for (let k = 0; k < 20; k++) {
        const d = randomDigits(rand, 1 + Math.floor(rand() * 30), radix);
        expect(digitsOf(valueOf(d, radix), radix)).toEqual(d);
      }
    }
    expect(digitsOf(0)).toEqual([0]);
    expect(digitsOf(255, 16)).toEqual([15, 15]);
    expect(formatDigits([15, 10, 3])).toBe('FA3');
    expect(valueOf([...PI_100].map(Number))).toBe(BigInt(PI_100));
  });
});

describe('convolution and carrying', () => {
  it('multiplies in every base: carrying the convolution gives the BigInt product', () => {
    const rand = seeded(2);
    for (let radix = 2; radix <= 16; radix++) {
      for (let k = 0; k < 40; k++) {
        const a = randomDigits(rand, 1 + Math.floor(rand() * 12), radix);
        const b = randomDigits(rand, 1 + Math.floor(rand() * 12), radix);
        const carries = normalize(convolve(a, b), radix);
        expect(valueOf(writtenDigits(carries), radix), `${formatDigits(a)} × ${formatDigits(b)} base ${radix}`)
          .toBe(valueOf(a, radix) * valueOf(b, radix));
        carries.forEach(c => { expect(c.digit).toBeLessThan(radix); expect(c.total).toBe(c.count + c.carryIn); });
        // The leftover carry is always a single digit, so the written answer is the digits and nothing more.
        expect(carries[carries.length - 1]!.carryOut).toBeLessThan(radix);
      }
    }
  });

  it('multiplies 100- and 200-digit numbers exactly', () => {
    const rand = seeded(3);
    const cases: [number[], number[]][] = [
      [[...PI_100].map(Number), [...E_100].map(Number)],
      [new Array<number>(200).fill(9), new Array<number>(200).fill(9)],
      [randomDigits(rand, 150, 10), randomDigits(rand, 200, 10)],
    ];
    for (const [a, b] of cases) {
      expect(valueOf(writtenDigits(normalize(convolve(a, b), 10)))).toBe(valueOf(a) * valueOf(b));
    }
    // 200 nines squared: the largest count of any place is 200 × 81.
    expect(Math.max(...convolve(cases[1]![0], cases[1]![1]))).toBe(200 * 81);
  });

  it('never carries for polynomials: the counts are the coefficients', () => {
    const rand = seeded(4);
    for (let k = 0; k < 100; k++) {
      const p = randomDigits(rand, 1 + Math.floor(rand() * 6), 16), q = randomDigits(rand, 1 + Math.floor(rand() * 6), 16);
      const carries = normalize(convolve(p, q), null);
      carries.forEach(c => { expect(c.carryIn).toBe(0); expect(c.carryOut).toBe(0); expect(c.digit).toBe(c.count); });
      expect(writtenDigits(carries)).toEqual(polyProduct(p, q));
    }
    // (2x² + 3x + 1)(x + 4) = 2x³ + 11x² + 13x + 4
    expect(writtenDigits(normalize(convolve([2, 3, 1], [1, 4]), null))).toEqual([2, 11, 13, 4]);
  });
});

describe('reading and writing operands', () => {
  it('reads digits in a base, ignoring separators', () => {
    expect(parseDigits('1 0_1,1', 2)).toEqual([1, 0, 1, 1]);
    expect(parseDigits('ff', 16)).toEqual([15, 15]);
    expect(parseDigits('12', 2)).toBeNull();
    expect(parseDigits('', 10)).toBeNull();
    expect(parseDigits('-5', 10)).toBeNull();
  });

  it.each([
    ['2x^2 + 3x + 1', [2, 3, 1]],
    ['2x²+3x+1', [2, 3, 1]],
    ['x + 4', [1, 4]],
    ['1 + x', [1, 1]],
    ['x^3', [1, 0, 0, 0]],
    ['3x^2 + 3x^2', [6, 0, 0]],
    ['2*x + 1', [2, 1]],
    ['2, 3, 1', [2, 3, 1]],
    ['7', [7]],
    ['12X + 11', [12, 11]],
  ])('reads the polynomial %s', (text, coefficients) => {
    expect(parsePoly(text)).toEqual(coefficients);
  });

  it.each(['2x - 1', '-x', 'y + 1', 'x^', '', '+', '2x^2 +', 'x^99'])('rejects %j as a polynomial', text => {
    expect(parsePoly(text)).toBeNull();
  });

  it('writes polynomials with superscripts, or in ASCII for the input box', () => {
    expect(formatPoly([2, 11, 13, 4])).toBe('2x³ + 11x² + 13x + 4');
    expect(formatPoly([1, 0, 1])).toBe('x² + 1');
    expect(formatPoly([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe('x¹⁰');
    expect(formatPoly([0])).toBe('0');
    expect(formatPoly([2, 3, 1], true)).toBe('2x^2 + 3x + 1');
    for (const p of [[2, 3, 1], [1, 0, 7], [15, 0, 0, 1]]) expect(parsePoly(formatPoly(p))).toEqual(p);
    expect(operandText([2, 3, 1], { mode: 'poly' })).toBe('2x^2 + 3x + 1');
    expect(parseOperand('x + 4', 'poly', 10)).toEqual([1, 4]);
    expect(parseOperand('1A', 'base', 16)).toEqual([1, 10]);
    expect(parseOperand('1A', 'big', 16)).toBeNull(); // big numbers are base ten
  });
});

describe('per-mode limits', () => {
  it('keeps the decimal lesson at 1..9999', () => {
    expect(clampProblem({ mode: 'decimal', radix: 10, a: [1, 2, 3, 4, 5], b: [0] })).toEqual({ mode: 'decimal', radix: 10, a: [9, 9, 9, 9], b: [1] });
  });

  it('caps other bases at 8 digits of the base, and the base at 2..16', () => {
    const p = clampProblem({ mode: 'base', radix: 2, a: new Array<number>(12).fill(1), b: [0, 0, 1, 0] });
    expect(p.a).toEqual(new Array<number>(LIMITS.base.maxDigits).fill(1));
    expect(p.b).toEqual([1, 0]);
    expect(clampProblem({ ...EXAMPLES.base, radix: 40 }).radix).toBe(16);
    expect(clampProblem({ ...EXAMPLES.base, radix: 1 }).radix).toBe(2);
    expect(clampProblem({ mode: 'base', radix: 2, a: [3], b: [1] }).a).toEqual([1]); // a digit too large for the base
  });

  it('caps polynomials at degree 5 and coefficients at 15, and big numbers at 200 digits', () => {
    expect(clampProblem({ mode: 'poly', radix: null, a: [99, 0, 0], b: [0, 0] })).toEqual({ mode: 'poly', radix: null, a: [15, 0, 0], b: [1] });
    expect(clampProblem({ mode: 'poly', radix: null, a: [1, 2, 3, 4, 5, 6, 7], b: [1] }).a).toEqual([2, 3, 4, 5, 6, 7]);
    expect(clampProblem({ mode: 'big', radix: 10, a: new Array<number>(250).fill(3), b: [7] }).a).toEqual(new Array<number>(200).fill(9));
    expect(clampProblem({ mode: 'big', radix: 3, a: [7], b: [7] }).radix).toBe(10);
  });

  it('opens every mode on an example that is within its own limits', () => {
    for (const p of Object.values(EXAMPLES)) expect(clampProblem(p)).toEqual(p);
  });
});
