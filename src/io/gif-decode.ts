/**
 * The first frame of a GIF without a canvas, so its pixels are exact (Brave adds noise to every
 * canvas read, and Firefox's resistFingerprinting returns random pixels). Loaded on the first GIF
 * open only. Matches Chromium: the image is the logical screen, pixels outside the frame and the
 * transparent index are 0,0,0,0, and an index past the palette is opaque black. Returns null for
 * anything to leave to the browser, where browsers disagree or the file is damaged: no palette,
 * a frame past the screen, a zero screen, bad LZW data or too few pixels.
 */
import { yieldToEventLoop } from "../core/codec.js";

export async function decodeGifPortable(bytes: Uint8Array, maxSide: number): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> {
  const n = bytes.length;
  const u16 = (o: number) => bytes[o]! | (bytes[o + 1]! << 8);
  const sig = String.fromCharCode(...bytes.subarray(0, 6));
  if (n < 13 || (sig !== "GIF89a" && sig !== "GIF87a")) return null;
  const sw = u16(6), sh = u16(8), flags = bytes[10]!;
  if (!sw || !sh || sw > maxSide || sh > maxSide) return null;
  let o = 13;
  let global: Uint8Array | undefined;
  if (flags & 128) global = bytes.subarray(o, (o += 3 << ((flags & 7) + 1)));
  let trans = -1;
  while (o < n) {
    const b = bytes[o++]!;
    if (b === 0x21) {
      // An extension: only the graphic control block matters (its transparent index). Chromium
      // refuses one of the wrong length, so that file is the browser's.
      const label = bytes[o++]!;
      if (label === 0xf9) {
        if (bytes[o] !== 4) return null;
        trans = bytes[o + 1]! & 1 ? bytes[o + 4]! : -1;
      }
      while (o < n && bytes[o]) o += bytes[o]! + 1;
      o++;
    } else if (b === 0x2c) {
      const x = u16(o), y = u16(o + 2), w = u16(o + 4), h = u16(o + 6), f = bytes[o + 8]!;
      o += 9;
      const pal = f & 128 ? bytes.subarray(o, (o += 3 << ((f & 7) + 1))) : global;
      if (!pal || !w || !h || x + w > sw || y + h > sh || o >= n) return null;
      const colors = new Uint32Array(256).fill(0xff000000); // little-endian ABGR: opaque black
      for (let i = 0; i * 3 + 2 < pal.length; i++) colors[i] = 0xff000000 | (pal[i * 3 + 2]! << 16) | (pal[i * 3 + 1]! << 8) | pal[i * 3]!;
      if (trans >= 0) colors[trans] = 0;
      const idx = await lzw(bytes, o, w * h);
      if (!idx) return null;
      const out = new Uint32Array(sw * sh);
      // Interlaced rows come in four passes: every 8th from 0, every 8th from 4, every 4th from 2, every 2nd from 1.
      const interlaced = (f & 64) !== 0;
      for (let r = 0, pass = 0, row = 0, step = interlaced ? 8 : 1; r < h; r++) {
        for (let i = 0, d = (y + row) * sw + x, s = r * w; i < w; i++) out[d + i] = colors[idx[s + i]!]!;
        row += step;
        while (interlaced && row >= h && pass < 3) {
          row = [4, 2, 1][pass]!;
          step = [8, 4, 2][pass++]!;
        }
      }
      return { width: sw, height: sh, data: new Uint8ClampedArray(out.buffer) };
    } else return null; // the trailer or junk before any image
  }
  return null;
}

/** LZW-decodes the image data at `o` into exactly `count` indices, or null if damaged or short. */
async function lzw(bytes: Uint8Array, o: number, count: number): Promise<Uint8Array | null> {
  const min = bytes[o++]!;
  if (min < 2 || min > 8) return null;
  const clear = 1 << min;
  const prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  for (let i = 0; i < clear; i++) suffix[i] = i;
  const out = new Uint8Array(count);
  let size = min + 1, next = clear + 2, prev = -1, bits = 0, nb = 0, pos = 0, block = 0, last = performance.now();
  for (let k = 0; ; k++) {
    if (!(k & 4095) && performance.now() - last > 8) {
      await yieldToEventLoop(); // a large image is never one long task
      last = performance.now();
    }
    while (nb < size) {
      // The data ended without an end code: complete only if every pixel came.
      if (!block && (o >= bytes.length || !(block = bytes[o++]!))) return pos >= count ? out : null;
      if (o >= bytes.length) return null;
      bits |= bytes[o++]! << nb;
      nb += 8;
      block--;
    }
    const code = bits & ((1 << size) - 1);
    bits >>>= size;
    nb -= size;
    if (code === clear) {
      size = min + 1;
      next = clear + 2;
      prev = -1;
      continue;
    }
    if (code === clear + 1) return pos >= count ? out : null;
    if (code > next || (code === next && prev < 0)) return null;
    let c = code === next ? prev : code, sp = 0;
    while (c >= clear) {
      stack[sp++] = suffix[c]!;
      c = prefix[c]!;
    }
    stack[sp++] = c;
    if (code === next) {
      // KwKwK: the new string is the previous one plus its own first index.
      stack.copyWithin(1, 0, sp++);
      stack[0] = c;
    }
    if (prev >= 0 && next < 4096) {
      prefix[next] = prev;
      suffix[next] = c;
      next++;
      if (next === 1 << size && size < 12) size++;
    }
    while (sp && pos < count) out[pos++] = stack[--sp]!;
    prev = code;
  }
}
