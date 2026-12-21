// The arithmetic every picture shares. Multiplying is convolving two digit (or coefficient) sequences: zone z
// collects every digit pair whose places add up to z. Carrying is only normalising that result to a base, so
// the same crossing picture multiplies numbers in any base and polynomials (which never carry). Pure: no DOM,
// no geometry, no rendering.

/** How the operands are read. Each mode has its own limits; `decimal` is the original 1..9999 lesson. */
export type Mode = 'decimal' | 'base' | 'poly' | 'big';
export const MODES: readonly Mode[] = ['decimal', 'base', 'poly', 'big'];
export const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);

export const MIN_RADIX = 2, MAX_RADIX = 16;
/** Per-mode limits. Line counts stay drawable: a digit (or coefficient) is a bundle of that many lines. */
export const LIMITS = {
  /** Whole numbers 1..9999, as the lesson always had. */
  decimal: { maxValue: 9999 },
  /** Up to 8 digits in base 2..16; a digit is at most radix − 1 lines (15 in hex). */
  base: { maxDigits: 8 },
  /** Degree ≤ 5, coefficients 0..15. */
  poly: { maxTerms: 6, maxCoefficient: 15 },
  /** Base-10 BigInt. 200 × 200 nines is the worst case: 3.24 million crossings (see plan.md). */
  big: { maxDigits: 200 },
} as const;

export type Problem = {
  mode: Mode;
  /** Carry base: 10 for `decimal` and `big`, 2..16 for `base`; null for polynomials, which never carry. */
  radix: number | null;
  /** Digits, or coefficients, most significant first: no leading zeros, never empty, never all zero. */
  a: number[];
  b: number[];
};

export const radixFor = (mode: Mode, radix: number): number | null =>
  mode === 'poly' ? null : mode === 'base' ? clampRadix(radix) : 10;

export const clampRadix = (r: number) => Math.min(Math.max(Math.round(r) || 10, MIN_RADIX), MAX_RADIX);

// ---------------------------------------------------------------- digits and values

/** Digits of a non-negative integer in `radix`, most significant first. Zero is `[0]`. */
export const digitsOf = (value: bigint | number, radix = 10): number[] => {
  let v = BigInt(value);
  if (v < 0n) v = -v;
  if (v === 0n) return [0];
  const r = BigInt(radix);
  const out: number[] = [];
  while (v > 0n) { out.push(Number(v % r)); v /= r; }
  return out.reverse();
};

/** The integer whose digits (most significant first) these are, in `radix`. */
export const valueOf = (digits: readonly number[], radix = 10): bigint => {
  const r = BigInt(radix);
  let v = 0n;
  for (const d of digits) v = v * r + BigInt(d);
  return v;
};

/** `radix ** zone` as an exact integer. */
export const placeValue = (radix: number, zone: number): bigint => BigInt(radix) ** BigInt(zone);

/**
 * The convolution itself: zone `z` (ones first) is the sum of `a_i × b_j` over digit pairs whose places add
 * to `z`. These are exactly the dot counts of the stick picture and the coefficients of a polynomial product.
 */
export const convolve = (a: readonly number[], b: readonly number[]): number[] => {
  const out = new Array<number>(a.length + b.length - 1).fill(0);
  const la = a.length, lb = b.length;
  for (let i = 0; i < la; i++) {
    const da = a[i]!;
    if (!da) continue;
    for (let j = 0; j < lb; j++) out[(la - 1 - i) + (lb - 1 - j)]! += da * b[j]!;
  }
  return out;
};

/** One column of the carry table. */
export type CarryStep = {
  zone: number; count: number; carryIn: number; total: number; digit: number; carryOut: number;
};

/**
 * Normalise zone counts (ones first) to `radix`, right to left: keep `total mod radix`, carry the rest.
 * With `radix` null (polynomials) nothing carries: every count is already its coefficient.
 */
export const normalize = (counts: readonly number[], radix: number | null): CarryStep[] => {
  const out: CarryStep[] = [];
  let carry = 0;
  counts.forEach((count, zone) => {
    const total = count + carry;
    const digit = radix === null ? total : total % radix;
    const carryOut = radix === null ? 0 : Math.floor(total / radix);
    out.push({ zone, count, carryIn: carry, total, digit, carryOut });
    carry = carryOut;
  });
  return out;
};

/**
 * The digits the carry table writes, most significant first: the last carry (always one digit, since the
 * product has at most one more digit than there are zones) then each column's digit. Leading zeros dropped.
 */
export const writtenDigits = (carries: readonly CarryStep[]): number[] => {
  const digits = carries.map(c => c.digit).reverse();
  const top = carries[carries.length - 1]?.carryOut ?? 0;
  if (top) digits.unshift(top);
  return stripLeadingZeros(digits);
};

export const stripLeadingZeros = (digits: readonly number[]): number[] => {
  const first = digits.findIndex(d => d !== 0);
  return first < 0 ? [0] : digits.slice(first);
};

// ---------------------------------------------------------------- text

const DIGITS = '0123456789ABCDEF';
/** One digit as written in bases up to 16 (`A` = 10). */
export const digitChar = (d: number) => DIGITS[d] ?? String(d);
/** A digit in a picture: coefficients are plain numbers (12 stays 12); digits use `A`–`F` above 9. */
export const digitText = (d: number, radix: number | null) => (radix === null ? String(d) : digitChar(d));
export const formatDigits = (digits: readonly number[]) => digits.map(digitChar).join('');

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const superscript = (n: number) => String(n).split('').map(c => SUPERSCRIPT[Number(c)]).join('');

/** One term `c·x^k` (`6x²`, `x`, `4`), or `x²` alone when `coefficient` is null. */
export const formatTerm = (coefficient: number | null, power: number, ascii = false): string => {
  const x = power === 0 ? '' : power === 1 ? 'x' : ascii ? `x^${power}` : `x${superscript(power)}`;
  if (coefficient === null) return x || '1';
  if (!x) return String(coefficient);
  return coefficient === 1 ? x : `${coefficient}${x}`;
};

/** `2x² + 3x + 1` from coefficients, highest power first. Zero terms are skipped; the zero polynomial is `0`. */
export const formatPoly = (coefficients: readonly number[], ascii = false): string => {
  const top = coefficients.length - 1;
  const terms = coefficients.map((c, i) => (c ? formatTerm(c, top - i, ascii) : '')).filter(Boolean);
  return terms.length ? terms.join(' + ') : '0';
};

// ---------------------------------------------------------------- parsing

/** Digits in `radix` from text, ignoring spaces, commas and underscores. Null if anything else is in it. */
export const parseDigits = (text: string, radix: number): number[] | null => {
  const clean = text.replace(/[\s,_]/g, '').toUpperCase();
  if (!clean) return null;
  const out: number[] = [];
  for (const ch of clean) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= radix) return null;
    out.push(d);
  }
  return out;
};

const SUPERSCRIPT_DIGITS = new Map([...SUPERSCRIPT].map((c, i) => [c, String(i)]));
const TERM = /^(\d+)?\*?(x(?:\^(\d+))?)?$/;

/**
 * Coefficients, highest power first, from `2x^2 + 3x + 1` (also `2x²+3x+1`, `x + 4`, `3x^2 + 3x^2`) or a plain
 * list `2, 3, 1`. Only non-negative coefficients: a minus sign is not accepted (see plan.md for why). Null if
 * the text is not a polynomial in x.
 */
export const parsePoly = (text: string): number[] | null => {
  const flat = text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => `^${[...m].map(c => SUPERSCRIPT_DIGITS.get(c)).join('')}`)
    .replace(/[X]/g, 'x').replace(/[·×]/g, '*').replace(/\s+/g, '');
  if (!flat) return null;
  if (/^\d+(,\d+)*$/.test(flat)) return flat.split(',').map(Number);
  const byPower = new Map<number, number>();
  for (const term of flat.split('+')) {
    const m = TERM.exec(term);
    if (!term || !m || (!m[1] && !m[2])) return null;
    const power = !m[2] ? 0 : m[3] === undefined ? 1 : Number(m[3]);
    if (power > 64) return null;
    byPower.set(power, (byPower.get(power) ?? 0) + (m[1] === undefined ? 1 : Number(m[1])));
  }
  const top = Math.max(...byPower.keys());
  return Array.from({ length: top + 1 }, (_, i) => byPower.get(top - i) ?? 0);
};

/** Read one operand typed into the problem box, before limits are applied. Null if it cannot be read. */
export const parseOperand = (text: string, mode: Mode, radix: number): number[] | null =>
  mode === 'poly' ? parsePoly(text) : parseDigits(text, mode === 'base' ? clampRadix(radix) : 10);

/** An operand as the problem box shows it (ASCII, so it can be edited back). */
export const operandText = (digits: readonly number[], p: Pick<Problem, 'mode'>) =>
  p.mode === 'poly' ? formatPoly(digits, true) : formatDigits(digits);

// ---------------------------------------------------------------- limits

const clampDigits = (digits: readonly number[], max: number) => digits.map(d => Math.min(Math.max(Math.floor(d) || 0, 0), max));

/** One operand within its mode's limits. Empty or zero becomes 1; too large becomes the largest allowed. */
const clampOperand = (digits: readonly number[], mode: Mode, radix: number | null): number[] => {
  switch (mode) {
    case 'decimal': {
      const v = Number(valueOf(clampDigits(digits, 9)));
      return digitsOf(Math.min(Math.max(v || 1, 1), LIMITS.decimal.maxValue));
    }
    case 'poly': {
      const c = stripLeadingZeros(clampDigits(digits, LIMITS.poly.maxCoefficient)).slice(-LIMITS.poly.maxTerms);
      const kept = stripLeadingZeros(c);
      return kept.every(d => d === 0) ? [1] : kept;
    }
    default: {
      const r = radix ?? 10;
      const max = mode === 'big' ? LIMITS.big.maxDigits : LIMITS.base.maxDigits;
      const d = stripLeadingZeros(clampDigits(digits, r - 1));
      if (d.length > max) return new Array<number>(max).fill(r - 1);
      return d.every(x => x === 0) ? [1] : d;
    }
  }
};

/** The problem within its mode's limits (radix included). */
export const clampProblem = (p: Problem): Problem => {
  const radix = radixFor(p.mode, p.radix ?? 10);
  return { mode: p.mode, radix, a: clampOperand(p.a, p.mode, radix), b: clampOperand(p.b, p.mode, radix) };
};

/** A decimal-mode problem from two numbers: floored, below 1 becomes 1, above 9999 becomes 9999. */
export const decimalProblem = (a: number, b: number): Problem => {
  const op = (n: number) => digitsOf(Math.min(Math.max(Math.floor(n) || 1, 1), LIMITS.decimal.maxValue));
  return { mode: 'decimal', radix: 10, a: op(a), b: op(b) };
};

export const sameProblem = (p: Problem, q: Problem) =>
  p.mode === q.mode && p.radix === q.radix && p.a.join() === q.a.join() && p.b.join() === q.b.join();

/** First 100 digits of π and of e: the big-number example. */
export const PI_100 = '3141592653589793238462643383279502884197169399375105820974944592307816406286208998628034825342117067';
export const E_100 = '2718281828459045235360287471352662497757247093699959574966967627724076630353547594571382178525166427';

/** What each mode opens with when it is picked. */
export const EXAMPLES: Record<Mode, Problem> = {
  decimal: { mode: 'decimal', radix: 10, a: [2, 3], b: [1, 2] },
  base: { mode: 'base', radix: 2, a: [1, 0, 1, 1], b: [1, 1, 0] },
  poly: { mode: 'poly', radix: null, a: [2, 3, 1], b: [1, 4] },
  big: { mode: 'big', radix: 10, a: [...PI_100].map(Number), b: [...E_100].map(Number) },
};
