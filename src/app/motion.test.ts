import { describe, expect, it, vi } from 'vitest';
import { createMotion, REDUCED_MOTION_QUERY } from './motion';

const fakeWindow = (matches: boolean) => {
  const listeners: (() => void)[] = [];
  const mql = { matches, addEventListener: (_: string, fn: () => void) => listeners.push(fn) };
  const win = { matchMedia: vi.fn(() => mql) } as unknown as Window;
  return { win, mql, fire: () => listeners.forEach(fn => fn()) };
};

describe('motion preference', () => {
  it('reads prefers-reduced-motion live and reports changes', () => {
    const { win, mql, fire } = fakeWindow(false);
    const onChange = vi.fn();
    const motion = createMotion(onChange, win);
    expect(win.matchMedia).toHaveBeenCalledWith(REDUCED_MOTION_QUERY);
    expect(motion.reduced).toBe(false);
    mql.matches = true; fire();
    expect(motion.reduced).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('defaults to full motion when matchMedia is unavailable', () => {
    expect(createMotion(() => {}, {} as Window).reduced).toBe(false);
  });
});
