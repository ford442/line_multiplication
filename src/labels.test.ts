// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { buildGeometry } from './geometry';
import { createLabels } from './labels';
import type { Renderer, SceneState } from './renderer';

const scene: SceneState = {
  revealA: 1, revealB: 1, zonesShown: 3, focusZone: -1, focusAmt: 0,
  time: 0, yaw: 0, pitch: 0, zoom: 1,
};

describe('labels', () => {
  it('replaces labels and renders masked and carry-aware badge text', () => {
    const overlay = document.createElement('div');
    const labels = createLabels(overlay, { toScreen: vi.fn() } as unknown as Renderer);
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
    const labels = createLabels(overlay, { toScreen } as unknown as Renderer);
    const geo = buildGeometry(25, 25);
    labels.setGeometry(geo);
    labels.project(geo, { ...scene, revealA: 0.05, revealB: 1 });
    expect(overlay.querySelectorAll('.la.show')).toHaveLength(0);
    expect(overlay.querySelectorAll('.lb.show')).toHaveLength(2);
    expect(overlay.querySelectorAll('.zone-badge.show')).toHaveLength(1);
    expect(overlay.querySelectorAll('.zone-badge')[2]!.classList.contains('show')).toBe(true);
    const projected = overlay.querySelector<HTMLElement>('.lb')!;
    expect(projected.style.left).not.toBe('');
    expect(projected.style.top).not.toBe('');

    labels.project(geo, { ...scene, zonesShown: 2, focusZone: 1, focusAmt: 1 });
    const badges = overlay.querySelectorAll('.zone-badge');
    expect(badges[1]!.classList.contains('show')).toBe(true);
    expect(badges[1]!.classList.contains('focus')).toBe(true);
    expect(badges[2]!.classList.contains('show')).toBe(false);
    labels.project(geo, { ...scene, zonesShown: 1, focusZone: 1, focusAmt: 1 });
    expect(overlay.querySelectorAll('.zone-badge.show')).toHaveLength(0);
  });

  it('hides offscreen projections and handles a diagram with no dots', () => {
    const overlay = document.createElement('div');
    const labels = createLabels(overlay, { toScreen: () => null } as unknown as Renderer);
    const geo = buildGeometry(0, 0);
    labels.setGeometry(geo);
    labels.updateText(geo, true);
    labels.project(geo, scene);
    expect(overlay.querySelector('.zone-badge')!.textContent).toBe('0Ones dots');
    expect(overlay.querySelectorAll('.show')).toHaveLength(0);
  });
});
