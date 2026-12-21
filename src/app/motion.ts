// `prefers-reduced-motion`: read at call time so it follows the OS setting while the page is open.
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export type Motion = { readonly reduced: boolean };

export const createMotion = (onChange: () => void = () => {}, win: Pick<Window, 'matchMedia'> = window): Motion => {
  const mql = win.matchMedia?.(REDUCED_MOTION_QUERY);
  mql?.addEventListener?.('change', onChange);
  return { get reduced() { return !!mql?.matches; } };
};
