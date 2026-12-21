// Place-value colours. One source for the GPU, Canvas 2D and CSS (`--zone-N`, written by `applyPalette`).
// The default palette is hue-only; the opt-in "safe" one is Okabe–Ito, chosen to stay distinguishable
// under the common colour-vision deficiencies, with luminance steps too.

export type Rgb = [number, number, number];
export type PaletteName = 'default' | 'safe';

export const PALETTES: Record<PaletteName, readonly Rgb[]> = {
  default: [
    [0.2, 0.85, 0.85], // ones       cyan
    [0.62, 0.42, 1.0], // tens       purple
    [1.0, 0.6, 0.2],   // hundreds   orange
    [0.25, 1.0, 0.45], // thousands  green
    [1.0, 0.25, 0.45], // 10k        red
    [0.3, 0.5, 1.0],   // 100k       blue
    [1.0, 0.3, 1.0],   // millions   magenta
    [0.9, 0.9, 0.25],  // 10M        yellow
  ],
  safe: [
    [0.34, 0.71, 0.91], // ones       sky blue
    [0.9, 0.62, 0.0],   // tens       orange
    [0.0, 0.68, 0.5],   // hundreds   bluish green
    [0.94, 0.89, 0.26], // thousands  yellow
    [0.84, 0.37, 0.0],  // 10k        vermillion
    [0.8, 0.47, 0.65],  // 100k       reddish purple
    [0.3, 0.55, 0.9],   // millions   blue
    [0.92, 0.92, 0.92], // 10M        light grey
  ],
};

/** Hand-picked colours per palette: enough for every place of a 4-digit × 4-digit decimal problem. */
export const ZONE_COUNT = PALETTES.default.length;
/**
 * Colours before the cycle repeats: the hand-picked ones, then as many generated. Higher places (other bases,
 * polynomials, big numbers) reuse them in order, so neighbouring places always differ and the CSS classes
 * `z0`…`z15` stay in step with the picture: a zone's class is `z{zoneIndex(zone)}`.
 */
export const ZONE_CYCLE = 16;

const hsl = (h: number, s: number, l: number): Rgb => {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)].map(v => Math.round(v * 1000) / 1000) as Rgb;
};

/** Generated colours: golden-angle hues at a fixed, dark-stage-friendly saturation and lightness. */
const generated = (name: PaletteName, i: number): Rgb => {
  if (name === 'safe') {
    // Okabe–Ito again, lightened, so the extra places stay in the colour-vision-safe hue set.
    const c = PALETTES.safe[i % ZONE_COUNT]!;
    return c.map(v => Math.round((v + (1 - v) * 0.45) * 1000) / 1000) as Rgb;
  }
  return hsl((i * 137.508 + 52) % 360, 0.85, 0.66);
};

const cycles: Record<PaletteName, readonly Rgb[]> = {
  default: [...PALETTES.default, ...Array.from({ length: ZONE_CYCLE - ZONE_COUNT }, (_, i) => generated('default', i))],
  safe: [...PALETTES.safe, ...Array.from({ length: ZONE_CYCLE - ZONE_COUNT }, (_, i) => generated('safe', i))],
};

let active: PaletteName = 'default';
export const activePalette = () => active;
export const setPalette = (name: PaletteName) => { active = name; };

/** Which of the ZONE_CYCLE colours (and CSS classes) a place value uses. Negative places use the first. */
export const zoneIndex = (z: number) => (z > 0 ? Math.floor(z) % ZONE_CYCLE : 0);

export const zoneColor = (z: number): Rgb => cycles[active][zoneIndex(z)]! as Rgb;

export const cssColor = (c: readonly number[], a = 1) =>
  `rgba(${Math.round(c[0]! * 255)}, ${Math.round(c[1]! * 255)}, ${Math.round(c[2]! * 255)}, ${a})`;

/** Publish the active palette as `--zone-0 … --zone-15` on `root` (and `data-palette`, for styling hooks). */
export const applyPalette = (root: HTMLElement) => {
  cycles[active].forEach((c, z) => root.style.setProperty(`--zone-${z}`, cssColor(c)));
  root.dataset.palette = active;
};
