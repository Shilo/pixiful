/// <reference lib="webworker" />
/**
 * Cel compression off the UI thread (src/core/codec-pool.ts). Receives a buffer (transferred),
 * runs it through deflate-raw or inflate-raw (project cels) or zlib deflate (Aseprite cels), and
 * replies with the result (transferred). Same streams and output as the main-thread path.
 */
import { pipeBytes, StreamLimitError } from "./codec.js";

export interface CodecJob {
  id: number;
  /** deflate and inflate: raw deflate (project cels); zlib: deflate with the zlib wrapper (Aseprite cels). */
  op: "deflate" | "inflate" | "zlib";
  bytes: Uint8Array<ArrayBuffer>;
  /** inflate: exact output size; more output is an error. */
  expected?: number;
}

export type CodecReply =
  | { id: number; ok: true; bytes: Uint8Array<ArrayBuffer> }
  /**
   * `data`: the input itself is damaged (or expands beyond `expected`, `limit`), so the main thread
   * would fail the same way. Otherwise the failure is this worker's (out of memory, a stream that
   * cannot be made) and the main thread runs the job again.
   */
  | { id: number; ok: false; limit: boolean; data: boolean; message: string }
  /** Sent once on start: workers run here, so the pool may start the rest. */
  | { ready: true };

(self as unknown as Worker).postMessage({ ready: true } satisfies CodecReply);

type Pair = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };

self.onmessage = async (e: MessageEvent<CodecJob>) => {
  const { id, op, bytes, expected } = e.data;
  const post = (msg: CodecReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(msg, transfer);
  // Only inflating can meet damaged data: a stream error (a TypeError) or too much output. Anything
  // else, and any failure to make the stream or a buffer, is the worker's and not the data's.
  let reading = false;
  try {
    const stream = (op === "inflate" ? new DecompressionStream("deflate-raw")
      : new CompressionStream(op === "zlib" ? "deflate" : "deflate-raw")) as unknown as Pair;
    reading = op === "inflate";
    const out = (await pipeBytes(bytes, stream, op === "inflate" ? { expected } : {})) as Uint8Array<ArrayBuffer>;
    reading = false;
    // Transfer only a buffer the result owns entirely; otherwise copy it out.
    const own = out.byteOffset === 0 && out.byteLength === out.buffer.byteLength ? out : out.slice();
    post({ id, ok: true, bytes: own }, [own.buffer]);
  } catch (err) {
    const limit = err instanceof StreamLimitError;
    const data = reading && (limit || err instanceof TypeError);
    post({ id, ok: false, limit, data, message: err instanceof Error ? err.message : String(err) });
  }
};
