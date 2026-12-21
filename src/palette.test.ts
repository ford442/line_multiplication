// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { activePalette, applyPalette, cssColor, PALETTES, setPalette, ZONE_COUNT, ZONE_CYCLE, zoneColor, zoneIndex } from './palette';
import { createPaletteSetting } from './app/palette-setting';

afterEach(() => { setPalette('default'); localStorage.clear(); });

/** Relative luminance (WCAG) of a 0..1 sRGB colour. */
const lum = ([r, g, b]: readonly number[]) => {
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
};

describe('zone palettes', () => {
  it('has a colour for every place value in both palettes', () => {
    expect(PALETTES.default).toHaveLength(ZONE_COUNT);
    expect(PALETTES.safe).toHaveLength(ZONE_COUNT);
  });

  it('switches what zoneColor returns and cycles places beyond the generated colours', () => {
    const before = zoneColor(0);
    setPalette('safe');
    expect(activePalette()).toBe('safe');
    expect(zoneColor(0)).not.toEqual(before);
    expect(zoneColor(ZONE_COUNT - 1)).toEqual(PALETTES.safe[ZONE_COUNT - 1]);
    expect(zoneColor(ZONE_CYCLE + 3)).toEqual(zoneColor(3));
    expect(zoneColor(-3)).toEqual(PALETTES.safe[0]);
    expect([zoneIndex(-1), zoneIndex(0), zoneIndex(15), zoneIndex(16), zoneIndex(398)]).toEqual([0, 0, 15, 0, 14]);
  });

  it.each(['default', 'safe'] as const)('generates %s colours past the hand-picked ones: distinct, readable, neighbours differ', name => {
    setPalette(name);
    const all = Array.from({ length: ZONE_CYCLE }, (_, z) => zoneColor(z));
    expect(all.slice(0, ZONE_COUNT)).toEqual(PALETTES[name]);
    expect(new Set(all.map(c => c.join())).size).toBe(ZONE_CYCLE);
    all.forEach(c => { expect(lum(c)).toBeGreaterThan(0.1); c.forEach(v => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }); });
    for (let z = 1; z < 40; z++) expect(zoneColor(z)).not.toEqual(zoneColor(z - 1));
  });

  it('the safe palette is not hue-only: neighbouring places differ clearly in lightness or hue, all readable on dark', () => {
    const safe = PALETTES.safe;
    safe.forEach(c => expect(lum(c)).toBeGreaterThan(0.1)); // readable on the near-black stage
    // Okabe–Ito distinct colours: no two places share a colour
    expect(new Set(safe.map(c => c.join())).size).toBe(ZONE_COUNT);
    // adjacent places alternate light and dark, so grey-scale (and most colour-vision types) still tell them apart
    const diffs = safe.slice(1).map((c, i) => Math.abs(lum(c) - lum(safe[i]!)));
    expect(diffs.filter(d => d > 0.05).length).toBeGreaterThanOrEqual(5);
  });

  it('publishes the active palette as CSS variables', () => {
    setPalette('safe');
    applyPalette(document.documentElement);
    expect(document.documentElement.style.getPropertyValue('--zone-0')).toBe(cssColor(PALETTES.safe[0]!));
    expect(document.documentElement.style.getPropertyValue('--zone-15')).toBe(cssColor(zoneColor(15)));
    expect(document.documentElement.dataset.palette).toBe('safe');
  });
});

describe('palette setting', () => {
  it('applies the saved choice, and saves a change', () => {
    localStorage.setItem('line-multiplication.palette', 'safe');
    const box = document.createElement('input'); box.type = 'checkbox';
    let changed = 0;
    createPaletteSetting(box, () => changed++);
    expect(box.checked).toBe(true);
    expect(activePalette()).toBe('safe');
    box.checked = false; box.dispatchEvent(new Event('change'));
    expect(activePalette()).toBe('default');
    expect(localStorage.getItem('line-multiplication.palette')).toBe('default');
    expect(changed).toBe(1);
  });
});
