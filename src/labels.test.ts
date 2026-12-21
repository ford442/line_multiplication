// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { buildGeometry } from './geometry';
import { createLabels } from './labels';
import type { Reveal } from './app/playback';

const scene: Reveal = { revealA: 1, revealB: 1, zonesShown: 3, focusZone: -1, focusAmt: 0 };

describe('labels', () => {
  it('replaces labels and renders masked and carry-aware badge text', () => {
    const overlay = document.createElement('div');
    const labels = createLabels(overlay);
    const geo = buildGeometry(25, 25);
    labels.setGeometry(geo);
    expect(Array.from(overlay.querySelectorAll('.digit-label'), el => el.textContent))
      .toEqual(['2', '5', '2', '5']);
    labels.updateText(geo, true);
    const badges = () => Array.from(overlay.querySelectorAll('.zone-badge'), el => el.textContent);
    expect(badges()).toEqual(['25Ones dots', '20Tens dots', '4Hundreds dots']);
    labels.updateText(geo, false);
    expect(badges()).toEqual(['25 → 5Ones, carry 2', '22 → 2Tens, carry 2 (20 + 2)', '6Hundreds (4 + 2)']);
    labels.setGeometry(buildGeometry(3, 4));
    expect(overlay.querySelectorAll('.digit-label')).toHaveLength(2);
    expect(overlay.querySelectorAll('.zone-badge')).toHaveLength(1);
  });

  it('projects only revealed labels and the focused or highest visible zone', () => {
    const overlay = document.createElement('div');
    const toScreen = vi.fn((x: number, y: number) => ({ x: x + 100, y: y + 100 }));
    const labels = createLabels(overlay);
    const geo = buildGeometry(25, 25);
    labels.setGeometry(geo);
    labels.project(geo, { ...scene, revealA: 0.05, revealB: 1 }, toScreen);
    expect(overlay.querySelectorAll('.la.show')).toHaveLength(0);
    expect(overlay.querySelectorAll('.lb.show')).toHaveLength(2);
    expect(overlay.querySelectorAll('.zone-badge.show')).toHaveLength(1);
    expect(overlay.querySelectorAll('.zone-badge')[2]!.classList.contains('show')).toBe(true);
    const projected = overlay.querySelector<HTMLElement>('.lb')!;
    expect(projected.style.left).not.toBe('');
    expect(projected.style.top).not.toBe('');

    labels.project(geo, { ...scene, zonesShown: 2, focusZone: 1, focusAmt: 1 }, toScreen);
    const badges = overlay.querySelectorAll('.zone-badge');
    expect(badges[1]!.classList.contains('show')).toBe(true);
    expect(badges[1]!.classList.contains('focus')).toBe(true);
    expect(badges[2]!.classList.contains('show')).toBe(false);
    labels.project(geo, { ...scene, zonesShown: 1, focusZone: 1, focusAmt: 1 }, toScreen);
    expect(overlay.querySelectorAll('.zone-badge.show')).toHaveLength(0);
  });

  it('hides offscreen projections and handles a diagram with no dots', () => {
    const overlay = document.createElement('div');
    const labels = createLabels(overlay);
    const toScreen = () => null;
    const geo = buildGeometry(0, 0);
    labels.setGeometry(geo);
    labels.updateText(geo, true);
    labels.project(geo, scene, toScreen);
    expect(overlay.querySelector('.zone-badge')!.textContent).toBe('0Ones dots');
    expect(overlay.querySelectorAll('.show')).toHaveLength(0);
  });

  it('rings and picks the partial product under the pointer once its place is counted', () => {
    const overlay = document.createElement('div');
    const labels = createLabels(overlay);
    const geo = buildGeometry(47, 36);
    labels.setGeometry(geo);
    const rings = () => Array.from(overlay.querySelectorAll('.cluster-ring'));
    expect(rings()).toHaveLength(4); // one per partial product with dots
    const toScreen = (x: number, y: number) => ({ x: 400 + x * 40, y: 300 + y * 40 });
    labels.project(geo, { ...scene, zonesShown: 1 }, toScreen);
    const ones = geo.clusters.find(c => c.id === 'p0x0')!, hundreds = geo.clusters.find(c => c.id === 'p1x1')!;
    const at = (c: { cx: number; cy: number }) => [400 + c.cx * 40, 300 + c.cy * 40] as const;
    expect(labels.pick(...at(ones))).toBe('p0x0');
    expect(labels.pick(...at(hundreds))).toBeNull(); // not counted yet
    expect(labels.pick(5000, 5000)).toBeNull();
    labels.project(geo, scene, toScreen);
    expect(labels.pick(...at(hundreds))).toBe('p1x1');
    labels.setLinked('p1x1');
    labels.project(geo, scene, toScreen);
    const linked = rings().filter(r => r.classList.contains('linked'));
    expect(linked).toHaveLength(1);
    expect(parseFloat((linked[0] as HTMLElement).style.left)).toBeCloseTo(at(hundreds)[0], 2);
    expect(parseFloat((linked[0] as HTMLElement).style.width)).toBeGreaterThan(20);
    labels.setLinked(null);
    expect(rings().some(r => r.classList.contains('linked'))).toBe(false);
  });
});
