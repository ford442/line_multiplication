// Pointer hover on the stick canvas: reports the partial product under the pointer so it links in every view.
// Dragging (orbit) never changes the link. Rebind when the stage swaps its canvas.
export type HoverInput = {
  /** The partial product under a point in canvas pixels, or null. */
  pick: (x: number, y: number) => string | null;
  active: () => boolean;
  onFocus: (id: string | null) => void;
};

export const createHover = ({ pick, active, onFocus }: HoverInput) => {
  let listeners: AbortController | null = null;
  return {
    bind(el: HTMLCanvasElement) {
      listeners?.abort();
      listeners = new AbortController();
      const { signal } = listeners;
      el.addEventListener('pointermove', e => {
        if (!active() || e.buttons) return;
        const r = el.getBoundingClientRect();
        onFocus(pick(e.clientX - r.left, e.clientY - r.top));
      }, { signal });
      el.addEventListener('pointerleave', () => onFocus(null), { signal });
    },
  };
};
