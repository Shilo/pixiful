/**
 * Entry to the compression worker pool (src/core/codec-pool.ts) for the project format and the
 * Aseprite codec. The pool is a lazy chunk, loaded on the first large cel. Kept apart from
 * codec.ts because the worker itself imports codec.ts, and the pool inlines the worker.
 */
import type { CodecJob } from "./codec.worker.js";
/** Cels at least this large (raw bytes; 512x512) compress and inflate in the worker pool when it runs. */
export declare const POOL_MIN_BYTES: number;
/**
 * Cel jobs one save or load runs at once. Each main-thread compression stream holds about 230 KB of
 * zlib state, so starting every cel of a project with thousands of small cels at once took
 * hundreds of MB; four keep the pool busy (it has at most four workers) and the memory flat.
 */
export declare const CEL_JOBS = 4;
export interface Lanes {
    run<T>(job: () => Promise<T>): Promise<T>;
    /** Jobs not yet started reject with "Cancelled" (callers have stopped waiting for them). */
    cancel(): void;
}
/**
 * Runs at most `width` jobs at once, in the order given. One failed job fails the whole save or load,
 * so it cancels the jobs not yet started, as `cancel` does.
 */
export declare function lanes(width?: number): Lanes;
/**
 * Runs a job in the compression worker pool. `bytes` is called when a worker takes the job and must
 * return a buffer the pool may transfer (detach). Resolves null when workers are unavailable here,
 * so the caller runs the job on this thread.
 */
export declare function inPool(op: CodecJob["op"], bytes: () => Uint8Array<ArrayBuffer>, expected?: number): Promise<Uint8Array | null>;
