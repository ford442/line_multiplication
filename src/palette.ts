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

export const ZONE_COUNT = PALETTES.default.length;

let active: PaletteName = 'default';
export const activePalette = () => active;
export const setPalette = (name: PaletteName) => { active = name; };

export const zoneColor = (z: number): Rgb => {
  const colors = PALETTES[active];
  return colors[Math.min(Math.max(z, 0), colors.length - 1)]! as Rgb;
};

export const cssColor = (c: readonly number[], a = 1) =>
  `rgba(${Math.round(c[0]! * 255)}, ${Math.round(c[1]! * 255)}, ${Math.round(c[2]! * 255)}, ${a})`;

/** Publish the active palette as `--zone-0 … --zone-7` on `root` (and `data-palette`, for styling hooks). */
export const applyPalette = (root: HTMLElement) => {
  PALETTES[active].forEach((c, z) => root.style.setProperty(`--zone-${z}`, cssColor(c)));
  root.dataset.palette = active;
};
