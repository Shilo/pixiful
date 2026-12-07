/**
 * Byte codecs shared by the project format and the Aseprite codec: base64 and
 * compression streams that never hold the main thread for long.
 *
 * Measured on a 3840x2160 cel (docs/research/stack-refactor/13-load-paths.md): the native
 * `Uint8Array.prototype.toBase64` is about 60 times faster than building a binary string for
 * `btoa`, and feeding a compression stream in slices, yielding between them, turns one long
 * task (about 0.5 s for a 4K cel at 1x) into short ones, so input and painting continue.
 */

type Base64Native = {
  toBase64?: (this: Uint8Array) => string;
};
type Base64Ctor = { fromBase64?: (s: string) => Uint8Array };

const nativeToBase64 = (Uint8Array.prototype as Base64Native).toBase64;
const nativeFromBase64 = (Uint8Array as unknown as Base64Ctor).fromBase64;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
let pairTable: Uint16Array | null = null;

/** Standard base64 with padding (RFC 4648 section 4), the same text `btoa` produces. */
export function toBase64(bytes: Uint8Array): string {
  return nativeToBase64 ? nativeToBase64.call(bytes) : toBase64Portable(bytes);
}

/**
 * Base64 without `toBase64`: 12 bits per table lookup into ASCII bytes, decoded in one
 * `TextDecoder` call (no per-character string building). Exported for tests.
 */
export function toBase64Portable(bytes: Uint8Array): string {
  if (!pairTable) {
    // Two output characters per 12-bit value, stored little endian so one 16-bit write emits both.
    pairTable = new Uint16Array(4096);
    for (let i = 0; i < 4096; i++) pairTable[i] = ALPHABET.charCodeAt(i >> 6) | (ALPHABET.charCodeAt(i & 63) << 8);
  }
  const table = pairTable;
  const n = bytes.length;
  const full = n - (n % 3);
  const out = new Uint8Array(((n + 2) / 3 | 0) * 4);
  const pairs = new Uint16Array(out.buffer, 0, out.length >> 1);
  let p = 0;
  for (let i = 0; i < full; i += 3) {
    const v = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    pairs[p++] = table[v >> 12]!;
    pairs[p++] = table[v & 4095]!;
  }
  // Uint16 stores are platform endian: the editor already requires little endian (assertLittleEndian).
  let o = p * 2;
  const rest = n - full;
  if (rest) {
    const v = (bytes[full]! << 16) | (rest === 2 ? bytes[full + 1]! << 8 : 0);
    out[o++] = ALPHABET.charCodeAt(v >> 18);
    out[o++] = ALPHABET.charCodeAt((v >> 12) & 63);
    out[o++] = rest === 2 ? ALPHABET.charCodeAt((v >> 6) & 63) : 61;
    out[o++] = 61;
  }
  return new TextDecoder().decode(out);
}

/**
 * Decodes base64 with the forgiving rules of `atob` (ASCII whitespace ignored, padding optional);
 * throws on anything else.
 */
export function fromBase64(text: string): Uint8Array {
  if (nativeFromBase64) return nativeFromBase64(text);
  return fromBase64Portable(text);
}

/** `atob` based decoding. Exported for tests. */
export function fromBase64Portable(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

type Pair = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };

/** Input slice written to a compression stream at a time. */
export const STREAM_SLICE_BYTES = 256 * 1024;
/** Main-thread time a stream may take before it yields to the event loop. */
const SLICE_MS = 8;

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/**
 * Lets pending input, rendering and other tasks run: continues in a new ordinary task.
 * Not `scheduler.yield()`: its continuations run ahead of rendering, so Chromium painted only
 * after about 100 ms of them (measured: 100 ms frames during a 4K autosave, 13-load-paths.md).
 */
export function yieldToEventLoop(): Promise<void> {
  if (typeof MessageChannel !== "undefined") {
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        resolve();
      };
      ch.port2.postMessage(null);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export class StreamLimitError extends Error {}

/**
 * Runs `data` through a (de)compression stream. The input is written in slices and the
 * function yields to the event loop whenever it has run for a few milliseconds, so a large
 * buffer never becomes one long task. With `expected`, the output is written into one buffer
 * of that size (no chunk list, no concatenation copy); more output than `limit` (default:
 * `expected`, else unbounded) cancels the stream and throws StreamLimitError. Stream errors
 * are rethrown as they are.
 */
export async function pipeBytes(
  data: Uint8Array,
  stream: Pair,
  opts: { expected?: number; limit?: number } = {},
): Promise<Uint8Array> {
  const limit = opts.limit ?? opts.expected ?? Infinity;
  // Allocated before writing starts: if it fails, no write is left waiting on a stream nobody reads.
  const fixed = opts.expected !== undefined ? new Uint8Array(opts.expected) : null;
  const writer = stream.writable.getWriter();
  let last = now();
  // Both sides are observed so a corrupt stream never leaves an unhandled rejection.
  const written = (async () => {
    for (let o = 0; o < data.length; o += STREAM_SLICE_BYTES) {
      await writer.write(data.subarray(o, Math.min(data.length, o + STREAM_SLICE_BYTES)) as Uint8Array<ArrayBuffer>);
      if (now() - last > SLICE_MS) {
        await yieldToEventLoop();
        last = now();
      }
    }
    await writer.close();
  })().catch(() => {});
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.length > limit) {
        await reader.cancel().catch(() => {});
        throw new StreamLimitError("The stream expands beyond its limit.");
      }
      if (fixed && total + value.length <= fixed.length) fixed.set(value, total);
      else chunks.push(value);
      total += value.length;
    }
  } finally {
    await writer.abort().catch(() => {});
    await written;
  }
  if (fixed && !chunks.length) return total === fixed.length ? fixed : fixed.subarray(0, total);
  const out = new Uint8Array(total);
  let o = 0;
  if (fixed) {
    const head = total - chunks.reduce((n, c) => n + c.length, 0);
    out.set(fixed.subarray(0, head));
    o = head;
  }
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
