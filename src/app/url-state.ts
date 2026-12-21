// Shareable URLs: `?a=47&b=36` for a problem (legacy `#47x36` still opens), `view=sticks|area|lattice|circle`
// for the picture (sticks, the default, is left out), `compare=` for a second picture beside it, and `m=&n=`
// for the times-table circle. Other number modes add `mode=`: `?mode=base&radix=2&a=1011&b=110`,
// `?mode=poly&a=2,3,1&b=1,4` (coefficients, highest power first), `?mode=big&a=3141…&b=2718…`.
// Pure: each function takes and returns an href.
import { clampMultiplier, clampPointCount, DEFAULT_MULTIPLIER, DEFAULT_POINTS } from '../circle';
import { clampProblem, decimalProblem, EXAMPLES, formatDigits, isMode, parseOperand, type Problem } from '../convolution';

export const PROBLEM_VIEWS = ['sticks', 'area', 'lattice'] as const;
/** The pictures of one problem; they share the lesson and can sit side by side. */
export type ProblemView = typeof PROBLEM_VIEWS[number];
export type ViewName = ProblemView | 'circle';
export const VIEW_NAMES: readonly ViewName[] = [...PROBLEM_VIEWS, 'circle'];

export const isViewName = (v: unknown): v is ViewName => VIEW_NAMES.includes(v as ViewName);
export const isProblemView = (v: unknown): v is ProblemView => PROBLEM_VIEWS.includes(v as ProblemView);

export const DEFAULT_PROBLEM: Readonly<Problem> = EXAMPLES.decimal;
const LEGACY_HASH = /^#(\d+)x(\d+)$/;

export type UrlState = {
  /** Already within its mode's limits. */
  problem: Problem;
  view: ViewName;
  /** A second picture shown beside `view` on wide screens; never with the circle. */
  compare: ProblemView | null;
  /** Only when the URL asks for the circle view. */
  circle?: { multiplier: number; pointCount: number };
};

export const readUrl = (href: string): UrlState => {
  const url = new URL(href);
  const p = url.searchParams;
  const legacy = url.hash.match(LEGACY_HASH);
  const mode = p.get('mode');
  let problem: Problem;
  if (isMode(mode) && mode !== 'decimal') {
    const radix = Number(p.get('radix') ?? EXAMPLES[mode].radix ?? 10);
    const example = clampProblem({ ...EXAMPLES[mode], radix });
    const read = (key: 'a' | 'b') => (p.has(key) ? parseOperand(p.get(key)!, mode, example.radix ?? 10) : null) ?? example[key];
    problem = clampProblem({ mode, radix: example.radix, a: read('a'), b: read('b') });
  } else {
    const [a0, b0] = [Number(formatDigits(DEFAULT_PROBLEM.a)), Number(formatDigits(DEFAULT_PROBLEM.b))];
    problem = p.has('a') || p.has('b') ? decimalProblem(Number(p.get('a') ?? a0), Number(p.get('b') ?? b0))
      : legacy ? decimalProblem(Number(legacy[1]), Number(legacy[2]))
        : decimalProblem(a0, b0);
  }
  const asked = p.get('view');
  const view: ViewName = isViewName(asked) ? asked : 'sticks';
  const wanted = p.get('compare');
  const compare = view !== 'circle' && isProblemView(wanted) && wanted !== view ? wanted : null;
  if (view !== 'circle') return { problem, view, compare };
  return {
    problem,
    view,
    compare: null,
    circle: {
      multiplier: clampMultiplier(p.has('m') ? Number(p.get('m')) : DEFAULT_MULTIPLIER),
      pointCount: clampPointCount(p.has('n') ? Number(p.get('n')) : DEFAULT_POINTS),
    },
  };
};

/** An operand in the URL: digits, or comma-separated coefficients (no characters that need escaping). */
const operandParam = (digits: readonly number[], p: Problem) => (p.mode === 'poly' ? digits.join(',') : formatDigits(digits));

/** Records the problem and drops a legacy `#AxB` hash, which would otherwise disagree with it. */
export const withProblem = (href: string, p: Problem) => {
  const url = new URL(href);
  const q = url.searchParams;
  if (p.mode === 'decimal') q.delete('mode'); else q.set('mode', p.mode);
  if (p.mode === 'base') q.set('radix', String(p.radix)); else q.delete('radix');
  q.set('a', operandParam(p.a, p));
  q.set('b', operandParam(p.b, p));
  if (LEGACY_HASH.test(url.hash)) url.hash = '';
  return url.href;
};

/** Records the view (and its comparison, or the circle's values), or removes them for the default stick view. */
export const withView = (
  href: string, view: ViewName, circle: { multiplier: number; pointCount: number }, compare: ProblemView | null = null,
) => {
  const url = new URL(href);
  const q = url.searchParams;
  if (view === 'sticks') q.delete('view'); else q.set('view', view);
  if (view === 'circle') {
    q.set('m', String(+circle.multiplier.toFixed(2)));
    q.set('n', String(circle.pointCount));
  } else {
    q.delete('m'); q.delete('n');
  }
  if (compare && view !== 'circle' && compare !== view) q.set('compare', compare); else q.delete('compare');
  return url.href;
};

export const replaceUrl = (href: string) => history.replaceState(null, '', href);
