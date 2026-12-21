// Lesson playback: which step is current, and easing the scene toward that step's target. No DOM.
import type { Step } from '../lesson';
import type { ZoneInfo } from '../geometry';

/** The animated part of the stick scene. */
export type Reveal = { revealA: number; revealB: number; zonesShown: number; focusZone: number; focusAmt: number };

/** Seconds to draw a whole set of lines. */
const LINE_SECONDS = 1.6;
/** How long the auto-player lingers on a settled step, as a fraction of the step's duration. */
const LINGER = 0.55;

export const approach = (v: number, target: number, step: number) =>
  (v < target ? Math.min(v + step, target) : Math.max(v - step, target));

/**
 * Moves `r` one frame of `dt` seconds toward `step`'s target. Lines grow at a fixed rate, dots are counted
 * slower in crowded zones, and the focus spotlight eases exponentially. Returns true once everything is there.
 */
export const easeToward = (r: Reveal, step: Step, zones: readonly ZoneInfo[], dt: number, instant = false) => {
  const t = step.target;
  if (instant) { // reduced motion: the scene is simply at the step's state
    Object.assign(r, { revealA: t.revealA, revealB: t.revealB, zonesShown: t.zonesShown, focusAmt: t.focusZone >= 0 ? 1 : 0 });
    return true;
  }
  r.revealA = approach(r.revealA, t.revealA, dt / LINE_SECONDS);
  r.revealB = approach(r.revealB, t.revealB, dt / LINE_SECONDS);
  const zc = zones[Math.floor(r.zonesShown)]?.count ?? 1;
  r.zonesShown = approach(r.zonesShown, t.zonesShown, step.zoneRate ? dt * step.zoneRate : dt / (0.5 + Math.min(zc, 30) * 0.06));
  const focusTarget = t.focusZone >= 0 ? 1 : 0;
  r.focusAmt += (focusTarget - r.focusAmt) * Math.min(dt * 5, 1);
  if (Math.abs(r.focusAmt - focusTarget) < 0.01) r.focusAmt = focusTarget;
  return r.revealA === t.revealA && r.revealB === t.revealB && r.zonesShown === t.zonesShown && r.focusAmt === focusTarget;
};

export const resetReveal = (r: Reveal) => Object.assign(r, { revealA: 0, revealB: 0, zonesShown: 0, focusZone: -1, focusAmt: 0 });

export type PlaybackEvents = {
  /** The current step changed (or was re-entered); `prev` is the step before. */
  onStep: (index: number, prev: number) => void;
  onPlaying: (playing: boolean) => void;
};

/**
 * Step engine for one lesson. `maxStep` can hide trailing steps (the quiz hides the answer until solved).
 * `tick` advances the animation and, while playing, moves on once a step has settled and lingered. With
 * reduced motion a step is shown at once (no easing); the auto-player still waits out its linger time, so
 * the learner can read before it moves on.
 */
export const createPlayback = (
  reveal: Reveal,
  maxStep: (steps: readonly Step[]) => number,
  events: PlaybackEvents,
  /** True while the user prefers reduced motion: steps snap into place instead of animating. */
  reducedMotion: () => boolean = () => false,
) => {
  let steps: readonly Step[] = [];
  let zones: readonly ZoneInfo[] = [];
  let index = 0;
  let playing = false;
  let advancing = false;
  let settledFor = 0;

  const limit = () => Math.max(maxStep(steps), 0);

  const goTo = (i: number) => {
    const prev = index;
    index = Math.min(Math.max(i, 0), limit());
    const step = steps[index];
    if (!step) return;
    // Stepping backwards rewinds the drawing instantly.
    if (index < prev) {
      reveal.revealA = Math.min(reveal.revealA, step.target.revealA);
      reveal.revealB = Math.min(reveal.revealB, step.target.revealB);
      reveal.zonesShown = Math.min(reveal.zonesShown, step.target.zonesShown);
    }
    if (step.target.focusZone >= 0) reveal.focusZone = step.target.focusZone;
    settledFor = 0;
    advancing = true;
    events.onStep(index, prev);
  };

  const setPlaying = (p: boolean) => {
    playing = p;
    if (!p) advancing = false;
    events.onPlaying(p);
  };

  return {
    get index() { return index; },
    get playing() { return playing; },
    get steps() { return steps; },
    get maxStep() { return limit(); },
    /** Start a new lesson from an empty scene at step 0. */
    load(next: readonly Step[], nextZones: readonly ZoneInfo[], autoplay: boolean) {
      steps = next; zones = nextZones;
      resetReveal(reveal);
      index = 0;
      goTo(0);
      setPlaying(autoplay);
    },
    goTo,
    setPlaying,
    /** Rewind the drawing (keeping the focus target) and replay from the first step. */
    restart() {
      Object.assign(reveal, { revealA: 0, revealB: 0, zonesShown: 0, focusAmt: 0 });
      goTo(0);
      setPlaying(true);
    },
    /** Play/pause; pressing play at the end starts over. */
    toggle() {
      if (!playing && index >= limit()) {
        Object.assign(reveal, { revealA: 0, revealB: 0, zonesShown: 0 });
        goTo(0);
      }
      setPlaying(!playing);
    },
    /** One frame. Returns true while anything is still moving or waiting to auto-advance. */
    tick(dt: number) {
      const step = steps[index];
      if (!step || !(playing || advancing)) return false;
      const settled = easeToward(reveal, step, zones, dt, reducedMotion());
      if (settled) advancing = false;
      if (playing && settled) {
        settledFor += dt * 1000;
        if (settledFor > step.duration * LINGER) {
          if (index < limit()) goTo(index + 1);
          else setPlaying(false);
        }
      }
      return playing || advancing;
    },
  };
};

export type Playback = ReturnType<typeof createPlayback>;
