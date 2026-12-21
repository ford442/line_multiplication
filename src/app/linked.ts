// Applies the focus channel to the page. Any element with `data-pid="p1x2"` (a partial product: chips in
// the table and formula, cells of the area and lattice views) is *linked* while that product is focused;
// any element with `data-z="2"` (a breakdown column) is *zone-linked*. Hovering or focusing a `data-pid`
// element, with mouse or keyboard, drives the channel; so does `Escape`.
import type { FocusChannel } from './focus';

const LINKED = 'linked', ZONE_LINKED = 'zone-linked', ACTIVE = 'has-link';

/** Zone of a partial product id (`p{placeA}x{placeB}`). */
export const zoneOfId = (id: string) => {
  const m = /^p(\d+)x(\d+)$/.exec(id);
  return m ? Number(m[1]) + Number(m[2]) : -1;
};

export const bindLinked = (root: Document | HTMLElement, focus: FocusChannel) => {
  const doc = (root as Node).nodeType === 9 ? (root as Document) : root.ownerDocument!;
  const scope: ParentNode = root;
  const body = doc.body;

  const apply = (id: string | null) => {
    const zone = id ? zoneOfId(id) : -1;
    scope.querySelectorAll<HTMLElement>('[data-pid]').forEach(el => el.classList.toggle(LINKED, el.getAttribute('data-pid') === id));
    scope.querySelectorAll<HTMLElement>('[data-z]').forEach(el => el.classList.toggle(ZONE_LINKED, Number(el.getAttribute('data-z')) === zone));
    body.classList.toggle(ACTIVE, id !== null);
  };
  const idOf = (e: Event) => (e.target as Element | null)?.closest('[data-pid]')?.getAttribute('data-pid') ?? null;
  const into = (e: Event) => { const id = idOf(e); if (id) focus.focusCluster(id); };
  const outOf = (e: Event) => { if (idOf(e)) focus.focusCluster(null); };

  const listen = (type: string, fn: (e: Event) => void) => root.addEventListener(type, fn);
  listen('mouseover', into); listen('mouseout', outOf);
  listen('focusin', into); listen('focusout', outOf);
  listen('keydown', e => { if ((e as KeyboardEvent).key === 'Escape') focus.focusCluster(null); });

  const unsubscribe = focus.subscribe(apply);
  return {
    /** Re-apply the current link to freshly rendered markup. */
    refresh: () => apply(focus.current),
    dispose: unsubscribe,
  };
};
