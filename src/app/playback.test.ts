import { describe, expect, it, vi } from 'vitest';
import { buildGeometry } from '../geometry';
import { buildSteps } from '../lesson';
import { approach, createPlayback, easeToward, type Reveal } from './playback';

const blank = (): Reveal => ({ revealA: 0, revealB: 0, zonesShown: 0, focusZone: -1, focusAmt: 0 });

const setup = (hide = false) => {
  const geo = buildGeometry(47, 36);
  const steps = buildSteps(geo);
  const reveal = blank();
  const onStep = vi.fn(), onPlaying = vi.fn();
  const pb = createPlayback(reveal, s => s.length - (hide ? 2 : 1), { onStep, onPlaying });
  return { geo, steps, reveal, pb, onStep, onPlaying };
};

/** Run frames of 1/60 s until `tick` reports nothing moving, or the time budget runs out. */
const runUntilIdle = (tick: (dt: number) => boolean, seconds = 120) => {
  let t = 0;
  while (tick(1 / 60) && t < seconds) t += 1 / 60;
  return t;
};

describe('approach / easeToward', () => {
  it('moves by at most one step and never overshoots', () => {
    expect(approach(0, 1, 0.3)).toBeCloseTo(0.3);
    expect(approach(0.9, 1, 0.3)).toBe(1);
    expect(approach(1, 0, 0.3)).toBeCloseTo(0.7);
    expect(approach(0.1, 0, 0.3)).toBe(0);
  });

  it('settles exactly on a step target', () => {
    const { geo, steps } = setup();
    const r = blank();
    const last = steps[steps.length - 1]!;
    let settled = false;
    for (let i = 0; i < 6000 && !settled; i++) settled = easeToward(r, last, geo.zones, 1 / 60);
    expect(settled).toBe(true);
    expect(r).toMatchObject({ revealA: last.target.revealA, revealB: last.target.revealB, zonesShown: last.target.zonesShown });
  });
});

describe('playback', () => {
  it('autoplays through every step and stops at the end', () => {
    const { steps, pb, onStep, onPlaying } = setup();
    pb.load(steps, buildGeometry(47, 36).zones, true);
    expect(pb.index).toBe(0);
    expect(onPlaying).toHaveBeenLastCalledWith(true);
    runUntilIdle(dt => pb.tick(dt));
    expect(pb.index).toBe(steps.length - 1);
    expect(pb.playing).toBe(false);
    expect(onStep.mock.calls.map(c => c[0])).toEqual(steps.map((_, i) => i));
    expect(pb.tick(1 / 60)).toBe(false); // idle: the loop may stop
  });

  it('stays on a step without autoplay, but still animates toward it', () => {
    const { geo, steps, pb, reveal } = setup();
    pb.load(steps, geo.zones, false);
    pb.goTo(2);
    expect(pb.tick(1 / 60)).toBe(true);
    runUntilIdle(dt => pb.tick(dt));
    expect(pb.index).toBe(2);
    expect(reveal.revealA).toBe(steps[2]!.target.revealA);
  });

  it('rewinds the drawing instantly when stepping back', () => {
    const { geo, steps, pb, reveal } = setup();
    pb.load(steps, geo.zones, false);
    pb.goTo(steps.length - 1);
    runUntilIdle(dt => pb.tick(dt));
    pb.goTo(1);
    expect(reveal.revealB).toBeLessThanOrEqual(steps[1]!.target.revealB);
    expect(reveal.zonesShown).toBeLessThanOrEqual(steps[1]!.target.zonesShown);
  });

  it('clamps to maxStep, so a quiz cannot reach the answer early', () => {
    const { geo, steps, pb } = setup(true);
    pb.load(steps, geo.zones, true);
    pb.goTo(99);
    expect(pb.index).toBe(steps.length - 2);
    runUntilIdle(dt => pb.tick(dt));
    expect(pb.index).toBe(steps.length - 2);
    expect(pb.playing).toBe(false);
  });

  it('toggle restarts from the beginning when pressed at the end', () => {
    const { geo, steps, pb, reveal } = setup();
    pb.load(steps, geo.zones, false);
    pb.goTo(steps.length - 1);
    runUntilIdle(dt => pb.tick(dt));
    pb.toggle();
    expect(pb.index).toBe(0);
    expect(pb.playing).toBe(true);
    expect(reveal.revealA).toBe(0);
  });
});
