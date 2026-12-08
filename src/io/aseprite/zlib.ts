/** zlib (RFC 1950) streams through the browser's built-in compression. */
import { pipeBytes } from "../../core/codec.js";
import { inPool, POOL_MIN_BYTES } from "../../core/codec-offload.js";
import { AsepriteFormatError } from "./errors.js";
import { keyed } from "../../index.js";

type Pair = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };

/**
 * Inflates up to `expected` bytes. Aseprite reads leniently to the end of the
 * chunk, so junk after a complete stream is accepted once enough bytes came out.
 */
export async function inflate(data: Uint8Array, expected: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw keyed(new AsepriteFormatError("This browser cannot read Aseprite files (no DecompressionStream)."), "error.aseprite.cannotRead");
  const out = new Uint8Array(expected);
  let n = 0;
  const stream = new DecompressionStream("deflate") as unknown as Pair;
  const writer = stream.writable.getWriter();
  const written = writer.write(data as Uint8Array<ArrayBuffer>).then(() => writer.close()).catch(() => {});
  const reader = stream.readable.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = Math.min(value.length, expected - n);
      out.set(value.subarray(0, take), n);
      n += take;
      if (n >= expected) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } catch {
    if (n < expected) throw keyed(new AsepriteFormatError("This Aseprite file is damaged (a cel could not be decompressed)."), "error.aseprite.celCompressed");
  }
  await written;
  if (n < expected) throw keyed(new AsepriteFormatError("This Aseprite file is damaged (a cel has too few pixels)."), "error.aseprite.celTooFewPixels");
  return out;
}


/** Deflates in slices that yield to the event loop (src/core/codec.ts), so a large sprite never freezes input. */
export async function deflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined") throw keyed(new Error("This browser cannot write Aseprite files (no CompressionStream)."), "error.aseprite.cannotWrite");
  return pipeBytes(data, new CompressionStream("deflate") as unknown as Pair);
}

export { POOL_MIN_BYTES as LARGE_CEL_BYTES };

let onThisThread: Promise<unknown> = Promise.resolve();

/**
 * Deflates a large cel (LARGE_CEL_BYTES or more) in the compression worker pool
 * (src/core/codec-pool.ts), so several cels compress at once on other cores. `make` builds the
 * bytes when a worker takes the job (the buffer is transferred), so only as many copies exist as
 * workers run. Where workers do not run, cels deflate here one at a time, each built only when
 * its turn comes. The output is the same zlib stream either way.
 */
export async function deflateLarge(make: () => Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined") throw keyed(new Error("This browser cannot write Aseprite files (no CompressionStream)."), "error.aseprite.cannotWrite");
  const pooled = await inPool("zlib", () => {
    const b = make();
    return (b.byteOffset === 0 && b.buffer instanceof ArrayBuffer && b.byteLength === b.buffer.byteLength ? b : b.slice()) as Uint8Array<ArrayBuffer>;
  });
  if (pooled) return pooled;
  const turn = onThisThread.then(() => deflate(make()));
  onThisThread = turn.catch(() => {});
  return turn;
}
