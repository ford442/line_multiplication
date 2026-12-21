// Shareable URLs: `?a=47&b=36` for a problem (legacy `#47x36` still opens), plus `view=circle&m=&n=` for
// the times-table circle. Pure: each function takes and returns an href.
import { clampMultiplier, clampPointCount, DEFAULT_MULTIPLIER, DEFAULT_POINTS } from '../circle';

export type ViewName = 'sticks' | 'circle';

export const DEFAULT_PROBLEM: readonly [number, number] = [23, 12];
const LEGACY_HASH = /^#(\d+)x(\d+)$/;

export type UrlState = {
  problem: [number, number];
  view: ViewName;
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
  if (p.get('view') !== 'circle') return { problem, view: 'sticks' };
  return {
    problem,
    view: 'circle',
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

/** Records the circle view and its values, or removes them for the stick view. */
export const withView = (href: string, view: ViewName, circle: { multiplier: number; pointCount: number }) => {
  const url = new URL(href);
  if (view === 'circle') {
    url.searchParams.set('view', 'circle');
    url.searchParams.set('m', String(+circle.multiplier.toFixed(2)));
    url.searchParams.set('n', String(circle.pointCount));
  } else {
    ['view', 'm', 'n'].forEach(k => url.searchParams.delete(k));
  }
  return url.href;
};

export const replaceUrl = (href: string) => history.replaceState(null, '', href);
