// Pure maths for the times-table circle. No DOM, no GPU.
//
// Point i of N sits at angle i / N turns. It is joined to point (i × multiplier) mod N. The WebGPU path
// evaluates the same formulas in `vs_circle` (shaders.wgsl); the Canvas 2D fallback calls these directly.
// Keep the three constants marked "mirrored" in sync with the shader.

export const MIN_POINTS = 2;
export const MAX_POINTS = 10_000;
export const DEFAULT_POINTS = 200;
export const MIN_MULTIPLIER = 2;
export const MAX_MULTIPLIER = 100;
export const DEFAULT_MULTIPLIER = 2;

/** Fraction of the half-extent the circle occupies, so it never touches the canvas edge. Mirrored. */
export const CIRCLE_MARGIN = 0.92;
/** Opacity is 1 up to ALPHA_REF points, then falls as (N / ALPHA_REF)^-ALPHA_POW, never below ALPHA_MIN. Mirrored. */
export const ALPHA_REF = 200;
export const ALPHA_POW = 0.85;
export const ALPHA_MIN = 0.02;
/** Hue of a zero-length chord and the hue sweep up to a diameter, in turns. Mirrored. */
export const HUE_BASE = 0.5;
export const HUE_SPAN = 0.58;

/** Everything the circle needs to draw one frame; this is all the GPU receives (one 16-byte uniform). */
export type CircleState = {
  multiplier: number;
  pointCount: number;
  /** Colour rotation in turns. Changing it re-tints without touching the geometry. */
  phase: number;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export const clampPointCount = (n: number) =>
  Number.isFinite(n) ? clamp(Math.round(n), MIN_POINTS, MAX_POINTS) : DEFAULT_POINTS;

export const clampMultiplier = (m: number) =>
  Number.isFinite(m) ? clamp(m, MIN_MULTIPLIER, MAX_MULTIPLIER) : DEFAULT_MULTIPLIER;

/**
 * Where segment i ends, in turns [0, 1): (i × multiplier) mod pointCount, as a fraction of the circle.
 * The integer part of the multiplier uses exact integer arithmetic, so integral multipliers land exactly
 * on points; only the fractional part goes through floating point. A fractional multiplier therefore
 * slides every endpoint smoothly between the neighbouring integer patterns (the cardioid morph).
 * Mirrors `vs_circle`.
 */
export const circleTurns = (i: number, multiplier: number, n: number) => {
  const whole = Math.floor(multiplier);
  const exact = (i * whole) % n;
  return ((exact + (multiplier - whole) * i) / n) % 1;
};

/** Segment length as a fraction of the diameter, 0..1. Drives the colour. */
export const chordLength = (i: number, multiplier: number, n: number) =>
  Math.sin(Math.PI * Math.abs(circleTurns(i, multiplier, n) - i / n));

/** Hue in turns for a chord: short chords cool, diameters warm, rotated by `phase`. Mirrors `vs_circle`. */
export const circleHue = (chord: number, phase: number) => HUE_BASE + HUE_SPAN * chord + phase;

/** Fully saturated hue (turns, any value) as [r, g, b] in 0..1, like every other colour in the app. Mirrors `hue` in WGSL. */
export const hueToRgb = (h: number): [number, number, number] => {
  const f = (k: number) => {
    const x = h + k;
    return Math.min(Math.max(Math.abs((x - Math.floor(x)) * 6 - 3) - 1, 0), 1);
  };
  return [f(0), f(2 / 3), f(1 / 3)];
};

/**
 * Per-segment opacity. Additive lines pile up, and total ink grows with N, so thin them as N grows to keep the
 * picture's overall brightness roughly constant instead of saturating into a flat disc. Mirrored.
 */
export const circleAlpha = (n: number) => Math.min(Math.max((n / ALPHA_REF) ** -ALPHA_POW, ALPHA_MIN), 1);

/** Final segment colour (pre-alpha), softened toward white so dense areas glow rather than clip to a hue. Mirrored. */
export const circleColor = (chord: number, phase: number): [number, number, number] => {
  const [r, g, b] = hueToRgb(circleHue(chord, phase));
  const t = 0.8;
  return [1 - t + r * t, 1 - t + g * t, 1 - t + b * t];
};

/**
 * Point-count slider mapping. Useful counts span two orders of magnitude (100 to 10,000), so a linear slider
 * would put everything interesting in a few pixels; the slider is logarithmic and the number box stays exact.
 */
export const POINTS_SLIDER_MAX = 1000;
export const pointsToSlider = (n: number) =>
  Math.round(Math.log(clampPointCount(n) / MIN_POINTS) / Math.log(MAX_POINTS / MIN_POINTS) * POINTS_SLIDER_MAX);
export const sliderToPoints = (v: number) =>
  clampPointCount(MIN_POINTS * (MAX_POINTS / MIN_POINTS) ** (v / POINTS_SLIDER_MAX));
