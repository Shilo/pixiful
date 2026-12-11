/**
 * PNG without a canvas, so pixels are exact: a canvas premultiplies alpha (a semi-transparent color
 * comes back changed in every browser), Brave adds noise to every canvas read and write, and iOS
 * Safari draws nothing into a canvas over 16,777,216 pixels (4096 × 4096) while exports go up to
 * 64 MiB pixels. The encoder uses the Up filter (a row repeated by an export scale becomes zeros);
 * both directions use the browser's zlib.
 */
import { PixelBuffer } from "../core/index.js";
import { pipeBytes, yieldToEventLoop } from "../core/codec.js";
import { deflate } from "./aseprite/zlib.js";

let table: Uint32Array | undefined;

function crc32(parts: readonly Uint8Array[]): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = ~0;
  for (const p of parts) for (let i = 0; i < p.length; i++) c = table[(c ^ p[i]!) & 255]! ^ (c >>> 8);
  return ~c >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array<ArrayBuffer>[] {
  const head = new Uint8Array(8);
  const view = new DataView(head.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) head[4 + i] = type.charCodeAt(i);
  const tail = new Uint8Array(4);
  new DataView(tail.buffer).setUint32(0, crc32([head.subarray(4), data]));
  return [head, data as Uint8Array<ArrayBuffer>, tail];
}

export async function encodePngPortable(buf: PixelBuffer): Promise<Blob> {
  const { width, height } = buf;
  const px = buf.bytes();
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  let last = performance.now();
  for (let y = 0, o = 0; y < height; y++) {
    if (performance.now() - last > 8) {
      await yieldToEventLoop(); // a large export is never one long task
      last = performance.now();
    }
    const row = y * stride;
    if (y === 0) {
      raw.set(px.subarray(0, stride), 1);
    } else {
      raw[o] = 2; // Up
      for (let i = 0; i < stride; i++) raw[o + 1 + i] = (px[row + i]! - px[row - stride + i]!) & 255;
    }
    o += stride + 1;
  }
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA, deflate, adaptive filters, no interlace
  return new Blob([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    ...chunk("IHDR", ihdr),
    ...chunk("IDAT", await deflate(raw)),
    ...chunk("IEND", new Uint8Array(0)),
  ], { type: "image/png" });
}

type Pair = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };
const CHANNELS = [1, 0, 3, 1, 2, 0, 4]; // by color type: gray, -, RGB, palette, gray+alpha, -, RGBA
const ADAM7 = [0, 0, 8, 8, 4, 0, 8, 8, 0, 4, 4, 8, 2, 0, 4, 4, 0, 2, 2, 4, 1, 0, 2, 2, 0, 1, 1, 2]; // x0 y0 dx dy per pass

/**
 * Decodes a still PNG to straight RGBA: every color type and bit depth, interlacing, palette and
 * key transparency. 16-bit samples keep their high byte and color chunks (gAMA, iCCP…) are ignored,
 * as the canvas path does with colorSpaceConversion "none"; fully transparent pixels are 0,0,0,0.
 * Returns null for anything to leave to the browser: not a PNG, animated, larger than `maxSide`,
 * damaged (a bad critical-chunk CRC, truncated, or broken zlib), over 65,536 chunks, or no DecompressionStream.
 */
export async function decodePngPortable(bytes: Uint8Array, maxSide: number): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (typeof DecompressionStream === "undefined" || bytes.length < 33 || v.getUint32(0) !== 0x89504e47 || v.getUint32(4) !== 0x0d0a1a0a) return null;
  let w = 0, h = 0, depth = 0, type = 0, interlace = 0;
  let plte: Uint8Array | undefined, trns: Uint8Array | undefined;
  const idat: Uint8Array[] = [];
  let idatLen = 0;
  // At most 65,536 chunks (a real PNG has a few hundred at most), so a file of millions of tiny chunks
  // goes to the browser instead of holding the main thread here.
  for (let o = 8, chunks = 0; o + 12 <= bytes.length; chunks++) {
    if (chunks > 0xffff) return null;
    const len = v.getUint32(o), t = String.fromCharCode(...bytes.subarray(o + 4, o + 8)), d = bytes.subarray(o + 8, o + 8 + len);
    if (d.length < len || o + 12 + len > bytes.length) return null;
    // A critical chunk (uppercase first letter) whose CRC does not match is damage: the browser's.
    if (t.charCodeAt(0) < 97 && crc32([bytes.subarray(o + 4, o + 8 + len)]) !== v.getUint32(o + 8 + len)) return null;
    if (t === "IHDR") {
      if (len !== 13 || d[10] || d[11]) return null;
      [w, h, depth, type, interlace] = [v.getUint32(o + 8), v.getUint32(o + 12), d[8]!, d[9]!, d[12]!];
    }
    else if (t === "PLTE") plte = d;
    else if (t === "tRNS") trns = d;
    else if (t === "IDAT") {
      idat.push(d);
      idatLen += len;
    }
    else if (t === "IEND") break;
    // Animated, possibly rotated by EXIF, or a critical chunk this decoder does not know: the browser's.
    else if (t === "acTL" || t === "eXIf" || t.charCodeAt(0) < 97) return null;
    o += 12 + len;
  }
  const ch = CHANNELS[type] ?? 0;
  const deep = depth === 16;
  if (!w || !h || w > maxSide || h > maxSide || !ch || !idat.length || interlace > 1 || ![1, 2, 4, 8, 16].includes(depth) || (type === 3 ? !plte || deep : depth < 8 && type !== 0)) return null;
  const bpp = Math.max(1, (ch * depth) >> 3); // the filters' byte distance
  const passes = interlace ? 7 : 1;
  const size = (p: number) => {
    const [x0, y0, dx, dy] = interlace ? ADAM7.slice(p * 4, p * 4 + 4) : [0, 0, 1, 1];
    const pw = Math.ceil((w - x0!) / dx!), ph = Math.ceil((h - y0!) / dy!);
    return { x0: x0!, y0: y0!, dx: dx!, dy: dy!, pw, ph, stride: Math.ceil((pw * ch * depth) / 8) };
  };
  let rawLen = 0;
  for (let p = 0; p < passes; p++) {
    const s = size(p);
    if (s.pw > 0 && s.ph > 0) rawLen += s.ph * (s.stride + 1);
  }
  // Deflate never grows data by more than a few bytes per 16 KiB block: much more compressed data is damage.
  if (idatLen > rawLen * 1.01 + 65536) return null;
  const z = new Uint8Array(idatLen);
  idat.reduce((o, d) => (z.set(d, o), o + d.length), 0);
  let raw: Uint8Array;
  try {
    raw = await pipeBytes(z, new DecompressionStream("deflate") as unknown as Pair, { expected: rawLen });
  } catch {
    return null;
  }
  if (raw.length < rawLen) return null;
  const out = new Uint8ClampedArray(w * h * 4);
  const max = (1 << Math.min(depth, 8)) - 1;
  // Key transparency (gray or RGB), compared at full depth; a tRNS of the wrong length is ignored, as libpng does.
  const key = trns && (type === 0 || type === 2) && trns.length >= ch * 2 ? [0, 2, 4].slice(0, ch).map((i) => (trns![i]! << 8) | trns![i + 1]!) : undefined;
  let pos = 0;
  let last = performance.now();
  for (let p = 0; p < passes; p++) {
    const { x0, y0, dx, dy, pw, ph, stride } = size(p);
    if (pw <= 0 || ph <= 0) continue;
    let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
    for (let y = 0; y < ph; y++, pos += stride) {
      if (performance.now() - last > 8) {
        await yieldToEventLoop(); // a large image is never one long task
        last = performance.now();
      }
      const f = raw[pos++]!;
      if (f > 4) return null;
      unfilter(f, raw.subarray(pos, pos + stride), cur, prev, bpp);
      const row = ((y0 + y * dy) * w + x0) * 4;
      if (type === 6 && !deep && !interlace) {
        // The common case: the row is already RGBA.
        out.set(cur, row);
        for (let o = row; o < row + stride; o += 4) if (!out[o + 3]) out[o] = out[o + 1] = out[o + 2] = 0;
      } else {
        const step = deep ? 2 : 1;
        for (let x = 0, o = row; x < pw; x++, o += dx * 4) {
          const k = x * ch * step; // this pixel's first sample (its high byte at 16 bits)
          let r: number, g: number, b: number, a = 255;
          if (depth < 8) {
            const s = (cur[(x * depth) >> 3]! >> (8 - depth - ((x * depth) & 7))) & max;
            if (type === 3) {
              if (s * 3 + 2 >= plte!.length) return null;
              r = plte![s * 3]!; g = plte![s * 3 + 1]!; b = plte![s * 3 + 2]!;
              if (trns && s < trns.length) a = trns[s]!;
            } else {
              r = g = b = Math.round((s * 255) / max);
              if (key && s === key[0]) a = 0;
            }
          } else if (type === 3) {
            const i = cur[k]!;
            if (i * 3 + 2 >= plte!.length) return null;
            r = plte![i * 3]!; g = plte![i * 3 + 1]!; b = plte![i * 3 + 2]!;
            if (trns && i < trns.length) a = trns[i]!;
          } else if (ch < 3) {
            r = g = b = cur[k]!;
            if (ch === 2) a = cur[k + step]!;
            else if (key && fullSample(cur, k, deep) === key[0]) a = 0;
          } else {
            r = cur[k]!; g = cur[k + step]!; b = cur[k + 2 * step]!;
            if (ch === 4) a = cur[k + 3 * step]!;
            else if (key && fullSample(cur, k, deep) === key[0] && fullSample(cur, k + step, deep) === key[1] && fullSample(cur, k + 2 * step, deep) === key[2]) a = 0;
          }
          if (a) {
            out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
          }
        }
      }
      const t = prev;
      prev = cur;
      cur = t;
    }
  }
  return { width: w, height: h, data: out };
}

/** A sample at full depth, for comparing with the tRNS key. */
function fullSample(cur: Uint8Array, k: number, deep: boolean): number {
  return deep ? (cur[k]! << 8) | cur[k + 1]! : cur[k]!;
}

/**
 * A still PNG (decodePngPortable) or a GIF's first frame (src/io/gif-decode.ts, loaded on the
 * first GIF) as a PixelBuffer, without a canvas: a canvas premultiplies alpha (a semi-transparent
 * color comes back changed) and gets noise in Brave. Null leaves the file to the browser.
 */
export async function decodeExactBlob(blob: Blob, maxSide: number, onTooLarge?: (width: number, height: number) => never): Promise<PixelBuffer | null> {
  // Check dimensions before any decoder can allocate the image, including the browser fallback.
  const header = await blob.slice(0, 24).arrayBuffer().catch(() => null);
  if (!header || header.byteLength < 10) return null;
  const v = new DataView(header);
  const gif = v.getUint32(0) === 0x47494638 && (v.getUint16(4) === 0x3761 || v.getUint16(4) === 0x3961);
  const png = header.byteLength >= 24 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a && v.getUint32(12) === 0x49484452;
  if (!gif && !png) return null;
  const width = gif ? v.getUint16(6, true) : v.getUint32(16);
  const height = gif ? v.getUint16(8, true) : v.getUint32(20);
  if (width > maxSide || height > maxSide) return onTooLarge?.(width, height) ?? null;
  try {
    if (gif) {
      const g = await (await import("./gif-decode.js")).decodeGifPortable(new Uint8Array(await blob.arrayBuffer()), maxSide);
      return g && new PixelBuffer(g.width, g.height, new Uint32Array(g.data.buffer as ArrayBuffer)); // no copy
    }
    if (typeof DecompressionStream === "undefined") return null;
    const r = await decodePngPortable(new Uint8Array(await blob.arrayBuffer()), maxSide);
    return r && new PixelBuffer(r.width, r.height, new Uint32Array(r.data.buffer as ArrayBuffer)); // no copy
  } catch {
    return null;
  }
}

function unfilter(f: number, src: Uint8Array, cur: Uint8Array, prev: Uint8Array, bpp: number): void {
  const n = src.length;
  if (f === 0) cur.set(src);
  else if (f === 1) for (let i = 0; i < n; i++) cur[i] = src[i]! + (i >= bpp ? cur[i - bpp]! : 0);
  else if (f === 2) for (let i = 0; i < n; i++) cur[i] = src[i]! + prev[i]!;
  else if (f === 3) for (let i = 0; i < n; i++) cur[i] = src[i]! + (((i >= bpp ? cur[i - bpp]! : 0) + prev[i]!) >> 1);
  else
    for (let i = 0; i < n; i++) {
      const a = i >= bpp ? cur[i - bpp]! : 0, b = prev[i]!, c = i >= bpp ? prev[i - bpp]! : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      cur[i] = src[i]! + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
    }
}
