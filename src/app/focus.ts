// The focus channel: one partial product (or none) is "linked" at a time, and every view, the breakdown
// table and the "why" formula show it together. Sources call `focusCluster` on hover or keyboard focus;
// views subscribe. Pure: no DOM.

export type FocusListener = (id: string | null) => void;

export const createFocusChannel = () => {
  let current: string | null = null;
  const listeners = new Set<FocusListener>();
  return {
    get current() { return current; },
    /** Link the partial product `id`, or clear the link with `null`. Listeners hear only real changes. */
    focusCluster(id: string | null) {
      if (id === current) return;
      current = id;
      listeners.forEach(fn => fn(id));
    },
    /** Returns an unsubscribe function. */
    subscribe(fn: FocusListener) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
};

export type FocusChannel = ReturnType<typeof createFocusChannel>;
