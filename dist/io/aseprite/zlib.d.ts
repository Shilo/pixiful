import { POOL_MIN_BYTES } from "../../core/codec-offload.js";
/**
 * Inflates up to `expected` bytes. Aseprite reads leniently to the end of the
 * chunk, so junk after a complete stream is accepted once enough bytes came out.
 */
export declare function inflate(data: Uint8Array, expected: number): Promise<Uint8Array>;
/** Deflates in slices that yield to the event loop (src/core/codec.ts), so a large sprite never freezes input. */
export declare function deflate(data: Uint8Array): Promise<Uint8Array>;
export { POOL_MIN_BYTES as LARGE_CEL_BYTES };
/**
 * Deflates a large cel (LARGE_CEL_BYTES or more) in the compression worker pool
 * (src/core/codec-pool.ts), so several cels compress at once on other cores. `make` builds the
 * bytes when a worker takes the job (the buffer is transferred), so only as many copies exist as
 * workers run. Where workers do not run, cels deflate here one at a time, each built only when
 * its turn comes. The output is the same zlib stream either way.
 */
export declare function deflateLarge(make: () => Uint8Array): Promise<Uint8Array>;
