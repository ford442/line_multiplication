// Times-table circle state: the panel's values, the multiplier sweep animation, and its share URL.
import { type CircleState, DEFAULT_MULTIPLIER, DEFAULT_POINTS, MAX_MULTIPLIER, MIN_MULTIPLIER } from '../circle';
import { createCircleControls } from '../controls';

/** Colour drift while sweeping, in turns per second. */
const PHASE_RATE = 0.02;

/** Moves the multiplier one frame, bouncing between the limits so the morph never jumps. Returns the new direction. */
export const sweep = (c: CircleState, dir: number, speed: number, dt: number) => {
  let m = c.multiplier + dir * speed * dt;
  if (m >= MAX_MULTIPLIER) { m = MAX_MULTIPLIER; dir = -1; } else if (m <= MIN_MULTIPLIER) { m = MIN_MULTIPLIER; dir = 1; }
  c.multiplier = m;
  c.phase = (c.phase + dt * PHASE_RATE) % 1;
  return dir;
};

export type CircleModeEvents = {
  /** A value changed that the URL records (debounced by the caller). */
  onUrlChange: () => void;
  /** Redraw. */
  onChange: () => void;
};

export const createCircleMode = (events: CircleModeEvents) => {
  const state: CircleState = { multiplier: DEFAULT_MULTIPLIER, pointCount: DEFAULT_POINTS, phase: 0 };
  let animating = false, dir = 1, speed = 0.5;

  const setAnimating = (on: boolean) => {
    const wasOn = animating;
    animating = on;
    controls.setAnimating(on);
    if (wasOn && !on) events.onUrlChange(); // record where the sweep stopped
    events.onChange();
  };

  const controls = createCircleControls(document.getElementById('circle-controls')!, document.getElementById('circle-readout')!, state, {
    onMultiplier: m => { state.multiplier = m; setAnimating(false); events.onUrlChange(); },
    onPoints: n => { state.pointCount = n; events.onUrlChange(); events.onChange(); },
    onAnimate: setAnimating,
    onSpeed: v => { speed = v; },
  });

  return {
    state,
    /** Values from a shared URL. */
    restore(multiplier: number, pointCount: number) {
      state.multiplier = multiplier; state.pointCount = pointCount;
      controls.setValues(state);
    },
    /** One frame. Returns true while the sweep is running. */
    tick(dt: number) {
      if (!animating) return false;
      dir = sweep(state, dir, speed, dt);
      controls.setValues(state);
      return true;
    },
  };
};
