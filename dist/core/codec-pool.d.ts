import type { CodecJob } from "./codec.worker.js";
export declare class PoolUnavailable extends Error {
}
/**
 * Deflates or inflates in a worker. `bytes` is called when a worker takes the job and must return a
 * buffer the pool may transfer (detach). Rejects with PoolUnavailable when workers do not run.
 */
export declare function run(op: CodecJob["op"], bytes: () => Uint8Array<ArrayBuffer>, expected?: number): Promise<Uint8Array>;
