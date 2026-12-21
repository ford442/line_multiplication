// GPU time of one render pass, from `timestamp-query`. Profiling only (`?perf`): it reads two timestamps back
// with mapAsync, and skips frames while a readback is still in flight rather than queueing them.

export type GpuTimer = {
  /** Timestamp writes for this frame's pass, or undefined while the last readback is pending. */
  begin(): GPURenderPassTimestampWrites | undefined;
  /** After the pass: resolve the timestamps into the readback buffer (only if this frame was armed). */
  end(enc: GPUCommandEncoder): void;
  /** After submit: read them back and report the pass time in milliseconds. */
  collect(): void;
  destroy(): void;
};

export const createGpuTimer = (device: GPUDevice, report: (ms: number) => void, label: string): GpuTimer => {
  const querySet = device.createQuerySet({ label, type: 'timestamp', count: 2 });
  const resolve = device.createBuffer({ label, size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const read = device.createBuffer({ label, size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const writes: GPURenderPassTimestampWrites = { querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
  let busy = false, armed = false;
  return {
    begin() { armed = !busy; return armed ? writes : undefined; },
    end(enc) {
      if (!armed) return;
      enc.resolveQuerySet(querySet, 0, 2, resolve, 0);
      enc.copyBufferToBuffer(resolve, 0, read, 0, 16);
    },
    collect() {
      if (!armed) return;
      armed = false; busy = true;
      read.mapAsync(GPUMapMode.READ).then(() => {
        const [t0, t1] = new BigUint64Array(read.getMappedRange());
        if (t0 !== undefined && t1 !== undefined && t1 >= t0) report(Number(t1 - t0) / 1e6);
        read.unmap();
        busy = false;
      }, () => { busy = false; }); // device lost or destroyed: nothing to report
    },
    destroy() { querySet.destroy(); resolve.destroy(); read.destroy(); },
  };
};
