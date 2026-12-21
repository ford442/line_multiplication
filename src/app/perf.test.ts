// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { createPerf, perfRequested } from './perf';

describe('opt-in profiling', () => {
  it('is requested by ?perf only', () => {
    expect(perfRequested('https://x.test/line-multiplication/?perf&a=12')).toBe(true);
    expect(perfRequested('https://x.test/line-multiplication/?a=12')).toBe(false);
  });

  it('passes through and records nothing when off', () => {
    delete window.__perf;
    const perf = createPerf(false);
    expect(perf.time('geometry', () => 42)).toBe(42);
    perf.record('frame', 1);
    expect(window.__perf).toBeUndefined();
  });

  it('keeps the latest 600 samples per measure, including timed calls that throw', () => {
    const perf = createPerf(true);
    for (let i = 0; i < 700; i++) perf.record('frame', i);
    expect(window.__perf!.samples.frame).toHaveLength(600);
    expect(window.__perf!.samples.frame![0]).toBe(100);
    expect(window.__perf!.counts.frame).toBe(700);
    expect(() => perf.time('geometry', () => { throw new Error('bad'); })).toThrow('bad');
    expect(window.__perf!.samples.geometry).toHaveLength(1);
    expect(window.__perf!.samples.geometry![0]).toBeGreaterThanOrEqual(0);
  });
});
