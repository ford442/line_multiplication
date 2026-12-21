// The sidebar's view switch. `body[data-view]` shows the `.sticks-only` or `.circle-only` elements.
import type { ViewName } from './url-state';

export const createViewSwitch = (onChange: (view: ViewName) => void) => {
  let view: ViewName = 'sticks';
  const buttons: Record<ViewName, HTMLElement> = {
    sticks: document.getElementById('view-sticks')!,
    circle: document.getElementById('view-circle')!,
  };
  const set = (v: ViewName) => {
    if (v === view) return;
    view = v;
    document.body.dataset.view = v;
    (Object.keys(buttons) as ViewName[]).forEach(k => buttons[k].setAttribute('aria-pressed', String(k === v)));
    onChange(v);
  };
  buttons.sticks.addEventListener('click', () => set('sticks'));
  buttons.circle.addEventListener('click', () => set('circle'));
  return { get current() { return view; }, set };
};
