/** zlib (RFC 1950) streams through the browser's built-in compression. */
import { AsepriteFormatError } from "./errors.js";

type Pair = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };

/**
 * Inflates up to `expected` bytes. Aseprite reads leniently to the end of the
 * chunk, so junk after a complete stream is accepted once enough bytes came out.
 */
export async function inflate(data: Uint8Array, expected: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new AsepriteFormatError("This browser cannot read Aseprite files (no DecompressionStream).");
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
    if (n < expected) throw new AsepriteFormatError("This Aseprite file is damaged (a cel could not be decompressed).");
  }
  await written;
  if (n < expected) throw new AsepriteFormatError("This Aseprite file is damaged (a cel has too few pixels).");
  return out;
}

export async function deflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined") throw new Error("This browser cannot write Aseprite files (no CompressionStream).");
  const stream = new CompressionStream("deflate") as unknown as Pair;
  const writer = stream.writable.getWriter();
  const written = writer.write(data as Uint8Array<ArrayBuffer>).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  await written;
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
