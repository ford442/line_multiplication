// Orbit camera input for the stick diagram: drag to orbit, wheel to zoom, double-click to reset.
import { DEFAULT_ORBIT, type Orbit } from '../views/sticks';

const MIN_PITCH = 0.35, MAX_PITCH = 1.52, MIN_ZOOM = 0.5, MAX_ZOOM = 4;

export type OrbitInput = {
  orbit: Orbit;
  /** Overlay that hides its labels (class `orbiting`) while the camera moves. */
  overlay: HTMLElement;
  /** Input is ignored (and the wheel scrolls the page) while this is false. */
  active: () => boolean;
  /** The orbit changed; redraw. */
  onChange: () => void;
};

export const createOrbitControls = ({ orbit, overlay, active, onChange }: OrbitInput) => {
  let drag: { x: number; y: number; yaw: number; pitch: number } | null = null;
  let snapTimer = 0;
  let listeners: AbortController | null = null;

  /** Labels jump with discrete camera moves (wheel, reset); hide them briefly so they do not trail. */
  const snapOverlay = () => {
    clearTimeout(snapTimer);
    overlay.classList.add('orbiting');
    snapTimer = window.setTimeout(() => { if (!drag) overlay.classList.remove('orbiting'); }, 250);
  };

  const reset = () => {
    snapOverlay();
    Object.assign(orbit, DEFAULT_ORBIT);
    onChange();
  };

  /** Listen on `el`, dropping listeners from any previous canvas. */
  const bind = (el: HTMLCanvasElement) => {
    listeners?.abort();
    listeners = new AbortController();
    const { signal } = listeners;
    drag = null;
    el.addEventListener('pointerdown', e => {
      if (!active() || !e.isPrimary || e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, yaw: orbit.yaw, pitch: orbit.pitch };
      el.setPointerCapture(e.pointerId);
      document.body.classList.add('dragged');
      overlay.classList.add('orbiting');
    }, { signal });
    el.addEventListener('pointermove', e => {
      if (!drag) return;
      orbit.yaw = drag.yaw - (e.clientX - drag.x) * 0.006;
      orbit.pitch = Math.min(Math.max(drag.pitch + (e.clientY - drag.y) * 0.005, MIN_PITCH), MAX_PITCH);
      onChange();
    }, { signal });
    const endDrag = () => { drag = null; overlay.classList.remove('orbiting'); };
    el.addEventListener('pointerup', endDrag, { signal });
    el.addEventListener('pointercancel', endDrag, { signal });
    el.addEventListener('lostpointercapture', endDrag, { signal });
    el.addEventListener('wheel', e => {
      if (!active()) return; // let the page scroll
      e.preventDefault();
      snapOverlay();
      orbit.zoom = Math.min(Math.max(orbit.zoom * Math.exp(-e.deltaY * 0.0012), MIN_ZOOM), MAX_ZOOM);
      onChange();
    }, { passive: false, signal });
    el.addEventListener('dblclick', () => { if (active()) reset(); }, { signal });
  };

  return { bind, reset };
};
