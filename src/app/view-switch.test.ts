// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createViewSwitch, type ViewChange } from './view-switch';

let wide = true;
const mqListeners: (() => void)[] = [];

beforeEach(() => {
  wide = true; mqListeners.length = 0;
  vi.stubGlobal('matchMedia', () => ({ get matches() { return wide; }, addEventListener: (_: string, fn: () => void) => mqListeners.push(fn) }));
  document.body.removeAttribute('data-view'); document.body.removeAttribute('data-shown');
  document.body.innerHTML = `
    <div role="tablist">${['sticks', 'area', 'lattice', 'circle'].map(v => `<button id="view-${v}" role="tab" title="${v} view"></button>`).join('')}</div>
    <select id="compare-select"><option value="">none</option><option value="sticks">s</option><option value="area">a</option><option value="lattice">l</option></select>
    <main id="stage"></main><div id="pane-canvas"></div><div id="pane-area"></div><div id="pane-lattice"></div>`;
});

const setup = () => {
  const changes: ViewChange[] = [];
  const views = createViewSwitch(c => changes.push(c));
  return { views, changes };
};
const tab = (v: string) => document.getElementById(`view-${v}`)!;

describe('view tabs', () => {
  it('selects one tab, marks it, and tells the app', () => {
    const { views, changes } = setup();
    expect(document.body.dataset.shown).toBe('sticks');
    tab('area').click();
    expect(views.current).toBe('area');
    expect(document.body.dataset.view).toBe('area');
    expect(document.body.dataset.shown).toBe('area');
    expect(tab('area').getAttribute('aria-selected')).toBe('true');
    expect(tab('sticks').getAttribute('aria-selected')).toBe('false');
    expect((tab('area') as HTMLButtonElement).tabIndex).toBe(0);
    expect((tab('sticks') as HTMLButtonElement).tabIndex).toBe(-1);
    expect(document.getElementById('stage')!.getAttribute('aria-labelledby')).toBe('view-area');
    expect(changes).toEqual([{ view: 'area', compare: null }]);
    tab('area').click(); // no change, no event
    expect(changes).toHaveLength(1);
  });

  it('moves between tabs with the arrow keys, wrapping, Home and End', () => {
    const { views } = setup();
    const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    key(tab('sticks'), 'ArrowRight');
    expect(views.current).toBe('area');
    expect(document.activeElement).toBe(tab('area'));
    key(tab('area'), 'End');
    expect(views.current).toBe('circle');
    key(tab('circle'), 'ArrowRight');
    expect(views.current).toBe('sticks');
    key(tab('sticks'), 'ArrowLeft');
    expect(views.current).toBe('circle');
    key(tab('circle'), 'Home');
    expect(views.current).toBe('sticks');
  });
});

describe('compare side by side', () => {
  it('shows two pictures, primary first, only on wide screens', () => {
    const { views, changes } = setup();
    views.set('area');
    views.setCompare('sticks');
    expect(views.shown).toEqual(['area', 'sticks']);
    expect(document.body.dataset.shown).toBe('area sticks');
    expect(document.getElementById('pane-area')!.style.order).toBe('0');
    expect(document.getElementById('pane-canvas')!.style.order).toBe('1');
    expect(views.has('sticks')).toBe(true);
    expect(changes[changes.length - 1]).toEqual({ view: 'area', compare: 'sticks' });
    wide = false; mqListeners.forEach(fn => fn());
    expect(views.shown).toEqual(['area']);
    expect(document.body.dataset.shown).toBe('area');
    expect(views.compare).toBe('sticks'); // remembered for when the window widens
    wide = true; mqListeners.forEach(fn => fn());
    expect(document.body.dataset.shown).toBe('area sticks');
  });

  it('cannot compare a picture with itself, swaps when the compared one is chosen, and never pairs the circle', () => {
    const { views } = setup();
    views.setCompare('sticks');
    expect(views.compare).toBeNull();
    views.setCompare('lattice');
    views.set('lattice');
    expect(views.compare).toBe('sticks'); // swapped
    expect(views.shown).toEqual(['lattice', 'sticks']);
    views.set('circle');
    expect(views.shown).toEqual(['circle']);
    expect(document.body.dataset.shown).toBe('circle');
    const select = document.getElementById('compare-select') as HTMLSelectElement;
    views.set('area');
    expect(Array.from(select.options).find(o => o.value === 'area')!.disabled).toBe(true);
  });

  it('is driven by the select, and restore() does not notify', () => {
    const { views, changes } = setup();
    const select = document.getElementById('compare-select') as HTMLSelectElement;
    select.value = 'lattice'; select.dispatchEvent(new Event('change'));
    expect(views.compare).toBe('lattice');
    select.value = ''; select.dispatchEvent(new Event('change'));
    expect(views.compare).toBeNull();
    const n = changes.length;
    views.restore('area', 'area');
    expect(views.current).toBe('area');
    expect(views.compare).toBeNull();
    expect(changes).toHaveLength(n);
  });
});

describe('unavailable views', () => {
  it('disables a tab with its reason, ignores clicks on it and skips it with the arrow keys', () => {
    const { views, changes } = setup();
    views.setAvailability({ area: 'Too many digits for the area model.' });
    expect(tab('area').getAttribute('aria-disabled')).toBe('true');
    expect(tab('area').getAttribute('title')).toBe('Too many digits for the area model.');
    expect(views.isAvailable('area')).toBe(false);
    tab('area').click();
    expect(views.current).toBe('sticks');
    tab('sticks').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(views.current).toBe('lattice');
    expect((document.querySelector('#compare-select option[value="area"]') as HTMLOptionElement).disabled).toBe(true);
    changes.length = 0;
    views.setAvailability({});
    expect(tab('area').hasAttribute('aria-disabled')).toBe(false);
    expect(tab('area').getAttribute('title')).toBe('area view');
    expect(changes).toEqual([]);
  });

  it('falls back to the sticks when the view on screen becomes unavailable', () => {
    const { views, changes } = setup();
    tab('lattice').click();
    changes.length = 0;
    views.setAvailability({ lattice: 'Polynomials have no lattice.' });
    expect(views.current).toBe('sticks');
    expect(document.body.dataset.shown).toBe('sticks');
    expect(changes).toEqual([{ view: 'sticks', compare: null }]);
  });
});
