// The lesson's timeline: which steps there are, what the scene looks like at each, and how long it lingers.
// Words live in `src/lessons/`; this file holds no copy and no markup.
import type { Geometry } from './geometry';
import { type LessonView, type StepSpec, stepText, text } from './lessons';

// What the scene should look like at a given step. The renderers ease toward this.
export type SceneTarget = {
  revealA: number;     // 0..1 fraction of first-number lines drawn
  revealB: number;     // 0..1 fraction of second-number lines drawn
  zonesShown: number;  // zones [0, zonesShown) fully counted; fractional = counting in progress
  focusZone: number;   // zone to spotlight, -1 = none
  showAnswer: boolean;
};

export type Step = {
  /** What this step is; its words come from the lesson catalog, per view. */
  spec: StepSpec;
  target: SceneTarget;
  duration: number;    // ms the auto-player lingers
  /** number of carry columns visible in the breakdown table */
  columns: number;
  /** Counting speed in places per second; unset, each place takes longer the more dots it has. */
  zoneRate?: number;
};

/** Up to this many places the lesson counts one place per step; beyond it, every place in one sweep. */
export const STEP_PER_ZONE_LIMIT = 16;
/** How long the one-sweep count takes, in seconds, however many places there are. */
const SWEEP_SECONDS = 6;

/** The same steps drive every view: the sticks, the area model and the lattice reveal on one timeline. */
export const buildSteps = (g: Geometry): Step[] => {
  const steps: Step[] = [];
  const Z = g.zones.length;
  const base = { revealA: 0, revealB: 0, zonesShown: 0, focusZone: -1, showAnswer: false };

  steps.push({ spec: { kind: 'challenge' }, target: { ...base }, duration: 2200, columns: 0 });
  steps.push({ spec: { kind: 'draw-a' }, target: { ...base, revealA: 1 }, duration: 3200, columns: 0 });
  steps.push({ spec: { kind: 'draw-b' }, target: { ...base, revealA: 1, revealB: 1 }, duration: 3200, columns: 0 });
  // Many places sweep at a fixed total time, also when the learner jumps straight to the answer.
  const sweep = Z > STEP_PER_ZONE_LIMIT ? { zoneRate: Z / SWEEP_SECONDS } : {};
  if (Z > STEP_PER_ZONE_LIMIT) {
    steps.push({
      spec: { kind: 'count-all' },
      target: { ...base, revealA: 1, revealB: 1, zonesShown: Z },
      duration: 4000, columns: Z, ...sweep,
    });
  } else {
    g.carries.forEach((c, z) => {
      steps.push({
        spec: { kind: 'count', zone: z },
        target: { ...base, revealA: 1, revealB: 1, zonesShown: z + 1, focusZone: z },
        duration: 2600 + Math.min(c.count, 30) * 90,
        columns: z + 1,
      });
    });
  }
  steps.push({
    spec: { kind: 'answer' },
    target: { revealA: 1, revealB: 1, zonesShown: Z, focusZone: -1, showAnswer: true },
    duration: 4000, columns: Z, ...sweep,
  });
  return steps;
};

/** The caption of `step` in `view`. */
export const captionFor = (step: Step, geo: Geometry, view: LessonView) => stepText(step.spec, { geo, view });

/** The breakdown table's markup (escaped). */
export const renderBreakdown = (g: Geometry, columns: number, hideAnswer: boolean, view: LessonView = 'sticks'): string =>
  text().breakdown(g, { columns, hideAnswer, view }).value;
