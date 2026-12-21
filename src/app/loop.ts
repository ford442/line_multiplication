/** Longest step one frame may take, so a stall or a long idle never makes animations jump. */
const MAX_DT = 0.1;

/**
 * One requestAnimationFrame scheduler that renders on demand. `request()` asks for a frame; `frame` returns
 * true while it is animating and wants the next one. Nothing runs while the page is hidden; becoming visible
 * again requests a frame. A frame that throws is reported once per distinct message and retried next frame.
 */
export const createLoop = (frame: (now: number, dt: number) => boolean, doc: Document = document) => {
  let scheduled = false;
  let last = -1; // -1: the next frame starts from rest (dt = 0)
  let lastError = '';

  const tick = (now: number) => {
    scheduled = false;
    const dt = last < 0 ? 0 : Math.min(Math.max((now - last) / 1000, 0), MAX_DT);
    last = now;
    let again: boolean;
    try {
      again = frame(now, dt);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== lastError) { lastError = msg; console.error('Frame failed:', e); }
      again = true;
    }
    if (again) request();
    else last = -1;
  };

  const request = () => {
    if (scheduled || doc.visibilityState === 'hidden') return;
    scheduled = true;
    requestAnimationFrame(tick);
  };

  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') return;
    last = -1; // time spent hidden is not animation time
    request();
  });

  return { request };
};
