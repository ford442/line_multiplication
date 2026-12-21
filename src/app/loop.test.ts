// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLoop } from './loop';

let queue: FrameRequestCallback[] = [];
let visibility: DocumentVisibilityState = 'visible';
/** Run the frames queued so far at time `now`. */
const flush = (now: number) => { const q = queue; queue = []; q.forEach(cb => cb(now)); };

beforeEach(() => {
  queue = [];
  visibility = 'visible';
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queue.push(cb); return queue.length; });
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('render loop', () => {
  it('renders on request and stops once the frame reports it is idle', () => {
    let animating = 3;
    const frame = vi.fn(() => --animating > 0);
    const loop = createLoop(frame);
    expect(queue).toHaveLength(0); // nothing until asked
    loop.request(); loop.request();
    expect(queue).toHaveLength(1); // requests coalesce
    for (let t = 0; t < 10; t++) flush(t * 16);
    expect(frame).toHaveBeenCalledTimes(3);
    expect(queue).toHaveLength(0);
  });

  it('starts from dt = 0 after idling and caps long frames', () => {
    const dts: number[] = [];
    let frames = 0;
    const loop = createLoop((_now, dt) => { dts.push(dt); return ++frames < 3; });
    loop.request();
    flush(1000); flush(1016); flush(3000);
    loop.request(); flush(9000);
    expect(dts[0]).toBe(0);
    expect(dts[1]).toBeCloseTo(0.016);
    expect(dts[2]).toBe(0.1);
    expect(dts[3]).toBe(0);
  });

  it('does not schedule while hidden and resumes when visible', () => {
    const frame = vi.fn(() => false);
    const loop = createLoop(frame);
    visibility = 'hidden';
    loop.request();
    expect(queue).toHaveLength(0);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    flush(0);
    expect(frame).toHaveBeenCalledTimes(1);
  });

  it('keeps going after a frame throws, reporting each distinct error once', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    let n = 0;
    const loop = createLoop(() => { if (++n < 4) throw new Error('boom'); return false; });
    loop.request();
    for (let t = 0; t < 6; t++) flush(t * 16);
    expect(n).toBe(4);
    expect(error).toHaveBeenCalledTimes(1);
  });
});
