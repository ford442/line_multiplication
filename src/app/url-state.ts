// Shareable URLs: `?a=47&b=36` for a problem (legacy `#47x36` still opens), `view=sticks|area|lattice|circle`
// for the picture (sticks, the default, is left out), `compare=` for a second picture beside it, and `m=&n=`
// for the times-table circle. Pure: each function takes and returns an href.
import { clampMultiplier, clampPointCount, DEFAULT_MULTIPLIER, DEFAULT_POINTS } from '../circle';

export const PROBLEM_VIEWS = ['sticks', 'area', 'lattice'] as const;
/** The pictures of one problem; they share the lesson and can sit side by side. */
export type ProblemView = typeof PROBLEM_VIEWS[number];
export type ViewName = ProblemView | 'circle';
export const VIEW_NAMES: readonly ViewName[] = [...PROBLEM_VIEWS, 'circle'];

export const isViewName = (v: unknown): v is ViewName => VIEW_NAMES.includes(v as ViewName);
export const isProblemView = (v: unknown): v is ProblemView => PROBLEM_VIEWS.includes(v as ProblemView);

export const DEFAULT_PROBLEM: readonly [number, number] = [23, 12];
const LEGACY_HASH = /^#(\d+)x(\d+)$/;

export type UrlState = {
  problem: [number, number];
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
  const problem: [number, number] =
    p.has('a') || p.has('b') ? [Number(p.get('a') ?? DEFAULT_PROBLEM[0]), Number(p.get('b') ?? DEFAULT_PROBLEM[1])]
      : legacy ? [Number(legacy[1]), Number(legacy[2])]
        : [DEFAULT_PROBLEM[0], DEFAULT_PROBLEM[1]];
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

/** Records the problem and drops a legacy `#AxB` hash, which would otherwise disagree with it. */
export const withProblem = (href: string, a: number, b: number) => {
  const url = new URL(href);
  url.searchParams.set('a', String(a));
  url.searchParams.set('b', String(b));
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
