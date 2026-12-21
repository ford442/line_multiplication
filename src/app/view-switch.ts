// The sidebar's view tabs and the optional side-by-side comparison. `body[data-shown]` lists the pictures on
// screen (space separated); CSS shows each `.sticks-only`, `.area-only`, `.lattice-only`, `.circle-only`, `.grid-only`
// (area or lattice) and `.problem-only` (anything but the circle) element accordingly. Switching changes
// only what is shown: the problem, the lesson step and the device are untouched. A problem can make a grid
// picture unavailable (too many boxes, or a polynomial lattice): its tab is disabled and, if it was showing, the
// stick picture takes its place.
import { isProblemView, PROBLEM_VIEWS, type ProblemView, type ViewName, VIEW_NAMES } from './url-state';

/** Side by side needs room: below this width the comparison is ignored (and its control hidden by CSS). */
export const WIDE_QUERY = '(min-width: 1280px)';

export type ViewChange = { view: ViewName; compare: ProblemView | null };

const PANES: Record<ViewName, string> = { sticks: 'pane-canvas', circle: 'pane-canvas', area: 'pane-area', lattice: 'pane-lattice' };

export const createViewSwitch = (onChange: (change: ViewChange) => void) => {
  let view: ViewName = 'sticks';
  let compare: ProblemView | null = null;
  /** Why each unavailable view is unavailable; absent = available. */
  let unavailable: Partial<Record<ViewName, string>> = {};
  const usable = (v: ViewName) => !unavailable[v];
  const wide = matchMedia(WIDE_QUERY);
  const tabs = Object.fromEntries(VIEW_NAMES.map(v => [v, document.getElementById(`view-${v}`)!])) as Record<ViewName, HTMLElement>;
  const select = document.getElementById('compare-select') as HTMLSelectElement | null;
  const stage = document.getElementById('stage');

  /** The pictures on screen, primary first. */
  const shown = (): ViewName[] => (view !== 'circle' && compare && wide.matches ? [view, compare] : [view]);

  const render = () => {
    const list = shown();
    document.body.dataset.view = view;
    document.body.dataset.shown = list.join(' ');
    VIEW_NAMES.forEach(v => {
      const on = v === view;
      tabs[v].setAttribute('aria-selected', String(on));
      tabs[v].tabIndex = on ? 0 : -1;
      const why = unavailable[v];
      tabs[v].dataset.title ??= tabs[v].title; // the tab's own title, kept while a reason replaces it
      if (why) { tabs[v].setAttribute('aria-disabled', 'true'); tabs[v].title = why; } else {
        tabs[v].removeAttribute('aria-disabled');
        tabs[v].title = tabs[v].dataset.title;
      }
    });
    stage?.setAttribute('aria-labelledby', `view-${view}`);
    new Set(Object.values(PANES)).forEach(id => document.getElementById(id)?.style.removeProperty('order'));
    list.forEach((v, i) => { const pane = document.getElementById(PANES[v]); if (pane) pane.style.order = String(i); });
    if (select) {
      select.value = compare ?? '';
      Array.from(select.options).forEach(o => { o.disabled = o.value === view || (isProblemView(o.value) && !usable(o.value)); });
    }
  };

  const changed = () => { render(); onChange({ view, compare }); };

  const set = (v: ViewName) => {
    if (v === view || !usable(v)) return;
    if (compare === v) compare = view === 'circle' ? null : view; // picking the compared view swaps the two
    view = v;
    changed();
  };
  const setCompare = (c: ProblemView | null) => {
    const next = c === view || (c && !usable(c)) ? null : c;
    if (next === compare) return;
    compare = next;
    changed();
  };

  VIEW_NAMES.forEach((v, i) => {
    tabs[v].addEventListener('click', () => set(v));
    tabs[v].addEventListener('keydown', e => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'Home' ? -i : e.key === 'End' ? VIEW_NAMES.length - 1 - i : 0;
      if (!step) return;
      e.preventDefault();
      // Move past disabled tabs in the direction of travel.
      const dir = Math.sign(step) || 1, len = VIEW_NAMES.length;
      let k = (i + step + len) % len;
      for (let n = 0; n < len && !usable(VIEW_NAMES[k]!); n++) k = (k + dir + len) % len;
      const target = VIEW_NAMES[k]!;
      set(target);
      tabs[target].focus();
    });
  });
  select?.addEventListener('change', () => setCompare(isProblemView(select.value) ? select.value : null));
  wide.addEventListener('change', changed);

  render();
  return {
    get current() { return view; },
    get compare() { return compare; },
    /** What is on screen now (the circle never has a companion; narrow screens show one picture). */
    get shown(): readonly ViewName[] { return shown(); },
    has: (v: ViewName) => shown().includes(v),
    set,
    setCompare,
    /**
     * Mark views unavailable for the current problem, with the reason (shown on the tab). If the view or the
     * comparison on screen became unavailable, the sticks take its place and `onChange` is called.
     */
    setAvailability(reasons: Partial<Record<ViewName, string>>) {
      unavailable = { ...reasons };
      const moved = !usable(view) || (compare !== null && !usable(compare));
      if (!usable(view)) view = 'sticks';
      if (compare !== null && (!usable(compare) || compare === view)) compare = null;
      if (moved) changed(); else render();
    },
    isAvailable: usable,
    /** Apply a view from the URL without notifying (the app has not started yet). */
    restore(v: ViewName, c: ProblemView | null) { view = v; compare = c === v ? null : c; render(); },
    problemViews: PROBLEM_VIEWS,
  };
};

export type ViewSwitch = ReturnType<typeof createViewSwitch>;
