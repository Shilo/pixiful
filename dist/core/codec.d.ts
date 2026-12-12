/**
 * Byte codecs shared by the project format and the Aseprite codec: base64 and
 * compression streams that never hold the main thread for long.
 *
 * Measured on a 3840x2160 cel (docs/research/stack-refactor/13-load-paths.md): the native
 * `Uint8Array.prototype.toBase64` is about 60 times faster than building a binary string for
 * `btoa`, and feeding a compression stream in slices, yielding between them, turns one long
 * task (about 0.5 s for a 4K cel at 1x) into short ones, so input and painting continue.
 */
/** Standard base64 with padding (RFC 4648 section 4), the same text `btoa` produces. */
export declare function toBase64(bytes: Uint8Array): string;
/**
 * Base64 without `toBase64`: 12 bits per table lookup into ASCII bytes, decoded in one
 * `TextDecoder` call (no per-character string building). Exported for tests.
 */
export declare function toBase64Portable(bytes: Uint8Array): string;
/**
 * Decodes base64 with the forgiving rules of `atob` (ASCII whitespace ignored, padding optional);
 * throws on anything else.
 */
export declare function fromBase64(text: string): Uint8Array;
/** `atob` based decoding. Exported for tests. */
export declare function fromBase64Portable(text: string): Uint8Array;
type Pair = {
    readable: ReadableStream<Uint8Array>;
    writable: WritableStream<Uint8Array>;
};
/** Input slice written to a compression stream at a time. */
export declare const STREAM_SLICE_BYTES: number;
/**
 * Lets pending input, rendering and other tasks run: continues in a new ordinary task.
 * Not `scheduler.yield()`: its continuations run ahead of rendering, so Chromium painted only
 * after about 100 ms of them (measured: 100 ms frames during a 4K autosave, 13-load-paths.md).
 */
export declare function yieldToEventLoop(): Promise<void>;
export declare class StreamLimitError extends Error {
}
/**
 * Runs `data` through a (de)compression stream. The input is written in slices and the
 * function yields to the event loop whenever it has run for a few milliseconds, so a large
 * buffer never becomes one long task. With `expected`, the output is written into one buffer
 * of that size (no chunk list, no concatenation copy); more output than `limit` (default:
 * `expected`, else unbounded) cancels the stream and throws StreamLimitError. Stream errors
 * are rethrown as they are.
 */
export declare function pipeBytes(data: Uint8Array, stream: Pair, opts?: {
    expected?: number;
    limit?: number;
}): Promise<Uint8Array>;
export {};
