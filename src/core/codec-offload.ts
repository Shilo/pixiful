/**
 * Entry to the compression worker pool (src/core/codec-pool.ts) for the project format and the
 * Aseprite codec. The pool is a lazy chunk, loaded on the first large cel. Kept apart from
 * codec.ts because the worker itself imports codec.ts, and the pool inlines the worker.
 */
import type { CodecJob } from "./codec.worker.js";

/** Cels at least this large (raw bytes; 512x512) compress and inflate in the worker pool when it runs. */
export const POOL_MIN_BYTES = 1 << 20;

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
