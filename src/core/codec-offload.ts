/**
 * Entry to the compression worker pool (src/core/codec-pool.ts) for the project format and the
 * Aseprite codec. The pool is a lazy chunk, loaded on the first large cel. Kept apart from
 * codec.ts because the worker itself imports codec.ts, and the pool inlines the worker.
 */
import type { CodecJob } from "./codec.worker.js";

/** Cels at least this large (raw bytes; 512x512) compress and inflate in the worker pool when it runs. */
export const POOL_MIN_BYTES = 1 << 20;

/**
 * Cel jobs one save or load runs at once. Each main-thread compression stream holds about 230 KB of
 * zlib state, so starting every cel of a project with thousands of small cels at once took
 * hundreds of MB; four keep the pool busy (it has at most four workers) and the memory flat.
 */
export const CEL_JOBS = 4;

export interface Lanes {
  run<T>(job: () => Promise<T>): Promise<T>;
  /** Jobs not yet started reject with "Cancelled" (callers have stopped waiting for them). */
  cancel(): void;
}

/**
 * Runs at most `width` jobs at once, in the order given. One failed job fails the whole save or load,
 * so it cancels the jobs not yet started, as `cancel` does.
 */
export function lanes(width = CEL_JOBS): Lanes {
  let running = 0;
  let cancelled = false;
  const waiting: Array<() => void> = [];
  return {
    async run(job) {
      if (running < width) running++;
      else await new Promise<void>((go) => waiting.push(go)); // a finishing job hands over its lane
      try {
        if (cancelled) throw Error("Cancelled");
        return await job();
      } catch (e) {
        cancelled = true;
        throw e;
      } finally {
        const next = waiting.shift();
        if (next) next();
        else running--;
      }
    },
    cancel() {
      cancelled = true;
    },
  };
}

let poolModule: Promise<typeof import("./codec-pool.js") | null> | null = null;

/**
 * Runs a job in the compression worker pool. `bytes` is called when a worker takes the job and must
 * return a buffer the pool may transfer (detach). Resolves null when workers are unavailable here,
 * so the caller runs the job on this thread.
 */
export async function inPool(op: CodecJob["op"], bytes: () => Uint8Array<ArrayBuffer>, expected?: number): Promise<Uint8Array | null> {
  if (typeof Worker === "undefined") return null;
  poolModule ??= import("./codec-pool.js").catch(() => null);
  const pool = await poolModule;
  if (!pool) return null;
  try {
    return await pool.run(op, bytes, expected);
  } catch (e) {
    if (e instanceof pool.PoolUnavailable) return null;
    throw e;
  }
}
