import { describe, expect, it } from 'vitest';
import { buildGeometry } from '../geometry';
import { createCanvasStickView } from './stick-canvas';
import { cameraFor, DEFAULT_ORBIT, DOT_BUDGET, drawsEveryDot, stickModel, type StickScene } from './sticks';

/** A 2D context that counts the calls that cost time: fills, strokes and path segments. */
const fakeSurface = () => {
  const calls = { fill: 0, stroke: 0, arc: 0, moveTo: 0 };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => {
      if (k in calls) return () => { calls[k as keyof typeof calls]++; };
      if (k === 'createRadialGradient') return () => ({ addColorStop() {} });
      return t[k] ?? (() => {});
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  const canvas = { clientWidth: 1000, clientHeight: 900 } as HTMLCanvasElement;
  return { calls, surface: { canvas, ctx: ctx as unknown as CanvasRenderingContext2D, dpr: 1 } };
};

const scene = (g: ReturnType<typeof buildGeometry>): StickScene => ({
  revealA: 1, revealB: 1, zonesShown: g.zones.length, focusZone: -1, focusAmt: 0, time: 0,
  viewProj: cameraFor(g, DEFAULT_ORBIT, 1000 / 900),
});

describe('Canvas 2D stick view', () => {
  it('draws every dot of a small problem, with one stroke per line set', () => {
    const g = buildGeometry(47, 36);
    const { calls, surface } = fakeSurface();
    const view = createCanvasStickView(surface);
    view.setModel(stickModel(g));
    view.render(scene(g));
    expect(calls.stroke).toBe(2);
    expect(calls.arc).toBe(g.dotCount);
    expect(calls.fill).toBe(g.dotCount);
  });

  it('over its dot budget draws one patch per digit pair, filled once per place', () => {
    const g = buildGeometry('9'.repeat(200), '9'.repeat(200)); // 3.24M dots, 40,000 pairs, 399 places
    expect(drawsEveryDot(g, DOT_BUDGET.canvas)).toBe(false);
    const { calls, surface } = fakeSurface();
    const view = createCanvasStickView(surface);
    view.setModel(stickModel(g));
    view.render(scene(g));
    expect(calls.arc).toBe(0);
    expect(calls.stroke).toBe(2);
    expect(calls.fill).toBe(g.zones.length);
    expect(calls.moveTo).toBe(g.lines.length + g.clusters.length);

    // Halfway through the count only the counted places are filled.
    calls.fill = 0;
    view.render({ ...scene(g), zonesShown: 10.5 });
    expect(calls.fill).toBe(11);
  });
});
