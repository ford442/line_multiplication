// Opt-in profiling (`?perf` in the URL) for the measurements in plan.md and verify_perf.py. Off, every call is
// a pass-through. On, timings are kept in `window.__perf` (milliseconds) and shown as performance measures in
// the browser's profiler: geometry build, model upload, CPU time per frame and, where the adapter offers
// `timestamp-query`, GPU time of the stick pass (`gpu-pass`: no samples means the adapter has no timer).

export type PerfSamples = Record<string, number[]>;
export type Perf = {
  readonly enabled: boolean;
  /** Run `fn`, recording how long it took under `name`. */
  time<T>(name: string, fn: () => T): T;
  record(name: string, ms: number): void;
};

declare global {
  interface Window { __perf?: { samples: PerfSamples; counts: Record<string, number> } }
}

/** Keep the most recent samples only: a long session must not grow without bound. */
const MAX_SAMPLES = 600;

export const perfRequested = (href: string) => new URL(href).searchParams.has('perf');

export const createPerf = (enabled: boolean): Perf => {
  if (!enabled) return { enabled, time: (_name, fn) => fn(), record() {} };
  const samples: PerfSamples = {};
  const counts: Record<string, number> = {}; // every sample ever recorded, including those dropped from `samples`
  window.__perf = { samples, counts };
  const record = (name: string, ms: number) => {
    counts[name] = (counts[name] ?? 0) + 1;
    const list = (samples[name] ??= []);
    list.push(ms);
    if (list.length > MAX_SAMPLES) list.shift();
  };
  return {
    enabled,
    record,
    time(name, fn) {
      const t0 = performance.now();
      try { return fn(); } finally {
        const t1 = performance.now();
        record(name, t1 - t0);
        performance.measure?.(name, { start: t0, end: t1 });
      }
    },
  };
};
