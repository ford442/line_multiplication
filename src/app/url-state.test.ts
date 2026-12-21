import { describe, expect, it } from 'vitest';
import { readUrl, withProblem, withView } from './url-state';

const BASE = 'https://example.test/line-multiplication/';

describe('url state', () => {
  it('reads problems from the query, the legacy hash, or the default', () => {
    expect(readUrl(`${BASE}?a=47&b=36`)).toEqual({ problem: [47, 36], view: 'sticks', compare: null });
    expect(readUrl(`${BASE}?a=5`).problem).toEqual([5, 12]);
    expect(readUrl(`${BASE}#105x24`).problem).toEqual([105, 24]);
    expect(readUrl(`${BASE}?a=7&b=8#105x24`).problem).toEqual([7, 8]);
    expect(readUrl(BASE)).toEqual({ problem: [23, 12], view: 'sticks', compare: null });
  });

  it('reads and clamps the circle view', () => {
    expect(readUrl(`${BASE}?view=circle&m=51.37&n=2000`).circle).toEqual({ multiplier: 51.37, pointCount: 2000 });
    expect(readUrl(`${BASE}?view=circle&m=999&n=1`).circle).toEqual({ multiplier: 100, pointCount: 2 });
    expect(readUrl(`${BASE}?view=circle`).circle).toEqual({ multiplier: 2, pointCount: 200 });
    expect(readUrl(`${BASE}?m=3&n=5`).circle).toBeUndefined();
  });

  it('writes the problem and drops a legacy hash', () => {
    expect(withProblem(`${BASE}#47x36`, 12, 3)).toBe(`${BASE}?a=12&b=3`);
    expect(withProblem(`${BASE}?view=circle&m=3&n=200#top`, 12, 3)).toBe(`${BASE}?view=circle&m=3&n=200&a=12&b=3#top`);
  });

  it('writes the circle view and removes it again', () => {
    const circle = withView(`${BASE}?a=12&b=3`, 'circle', { multiplier: 51.3749, pointCount: 2000 });
    expect(circle).toBe(`${BASE}?a=12&b=3&view=circle&m=51.37&n=2000`);
    expect(withView(circle, 'sticks', { multiplier: 2, pointCount: 200 })).toBe(`${BASE}?a=12&b=3`);
    expect(readUrl(circle)).toEqual({ problem: [12, 3], view: 'circle', compare: null, circle: { multiplier: 51.37, pointCount: 2000 } });
  });

  it('reads and writes the area and lattice views, and a comparison beside them', () => {
    expect(readUrl(`${BASE}?view=area`).view).toBe('area');
    expect(readUrl(`${BASE}?view=sticks`).view).toBe('sticks');
    expect(readUrl(`${BASE}?view=bogus`).view).toBe('sticks');
    expect(readUrl(`${BASE}?view=lattice&compare=sticks`)).toMatchObject({ view: 'lattice', compare: 'sticks' });
    expect(readUrl(`${BASE}?view=area&compare=area`).compare).toBeNull();
    expect(readUrl(`${BASE}?view=circle&compare=area`).compare).toBeNull();
    expect(readUrl(`${BASE}?compare=lattice`)).toMatchObject({ view: 'sticks', compare: 'lattice' });
    const c = { multiplier: 2, pointCount: 200 };
    expect(withView(`${BASE}?a=1&b=2`, 'area', c)).toBe(`${BASE}?a=1&b=2&view=area`);
    expect(withView(`${BASE}?a=1&b=2`, 'area', c, 'sticks')).toBe(`${BASE}?a=1&b=2&view=area&compare=sticks`);
    expect(withView(`${BASE}?a=1&b=2&view=area&compare=sticks`, 'sticks', c)).toBe(`${BASE}?a=1&b=2`);
    expect(withView(`${BASE}?view=area&compare=sticks`, 'circle', c, 'sticks')).toBe(`${BASE}?view=circle&m=2&n=200`);
    expect(withView(`${BASE}?view=circle&m=2&n=200`, 'lattice', c)).toBe(`${BASE}?view=lattice`);
  });
});
