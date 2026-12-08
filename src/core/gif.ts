/**
 * Minimal animated GIF89a encoder for pixel art. Independent implementation
 * of the public GIF89a specification (W3C/CompuServe, 1990).
 *
 * Pixel art rarely exceeds 255 colors, so the common path is lossless: one
 * global palette built from the exact colors used. Larger color counts fall
 * back to median-cut quantisation. Pixels with alpha < 128 become transparent
 * (GIF has 1-bit transparency).
 */
import type { Color } from "./color.js";

export interface GifFrame {
  /** Packed RGBA pixels, width*height long. */
  data: Uint32Array;
  /** Frame duration in milliseconds. */
  duration: number;
}

export interface GifOptions {
  /** 0 = loop forever (default); n = play n+1 times. */
  loop?: number;
  /** Integer upscale applied while encoding (nearest neighbour). */
  scale?: number;
}

export function encodeGif(width: number, height: number, frames: GifFrame[], opts: GifOptions = {}): Uint8Array {
  if (!frames.length) throw Object.assign(new Error("GIF needs at least one frame"), { key: "error.gif.noFrames" });
  const scale = Math.max(1, Math.floor(opts.scale ?? 1));
  const W = width * scale;
  const H = height * scale;
  if (W > 65535 || H > 65535) throw Object.assign(new RangeError("GIF dimensions exceed 65535"), { key: "error.gif.tooLarge" });

  // 1. Palette
  const opaque = (c: Color) => (c >>> 24) >= 128;
  const colorSet = new Set<number>();
  let hasTransparent = false;
  for (const f of frames) {
    for (let i = 0; i < f.data.length; i++) {
      const c = f.data[i]!;
      if (opaque(c)) colorSet.add(c & 0xffffff);
      else hasTransparent = true;
    }
  }
  const maxColors = hasTransparent ? 255 : 256;
  let palette = [...colorSet];
  let lookup: (rgb: number) => number;
  if (palette.length <= maxColors) {
    const map = new Map<number, number>();
    const offset = hasTransparent ? 1 : 0;
    palette.forEach((c, i) => map.set(c, i + offset));
    lookup = (rgb) => map.get(rgb)!;
  } else {
    palette = medianCut(palette, maxColors);
    const cache = new Map<number, number>();
    const offset = hasTransparent ? 1 : 0;
    lookup = (rgb) => {
      let idx = cache.get(rgb);
      if (idx === undefined) {
        idx = nearestColor(palette, rgb) + offset;
        cache.set(rgb, idx);
      }
      return idx;
    };
  }
  const entries = (hasTransparent ? 1 : 0) + palette.length;
  let sizeBits = 1;
  while (1 << sizeBits < Math.max(2, entries)) sizeBits++;
  const tableSize = 1 << sizeBits;

  const out = new ByteWriter();
  out.str("GIF89a");
  out.u16(W);
  out.u16(H);
  out.u8(0x80 | 0x70 | (sizeBits - 1));
  out.u8(0); // background index
  out.u8(0); // aspect
  // Global color table (index 0 = transparent slot when needed)
  const table = new Uint8Array(tableSize * 3);
  palette.forEach((c, i) => {
    const j = (i + (hasTransparent ? 1 : 0)) * 3;
    table[j] = c & 255;
    table[j + 1] = (c >>> 8) & 255;
    table[j + 2] = (c >>> 16) & 255;
  });
  out.bytes(table);

  if (frames.length > 1) {
    out.bytes([0x21, 0xff, 0x0b]);
    out.str("NETSCAPE2.0");
    out.bytes([0x03, 0x01]);
    out.u16(opts.loop ?? 0);
    out.u8(0);
  }

  const minCodeSize = Math.max(2, sizeBits);
  const indices = new Uint8Array(W * H);
  for (const f of frames) {
    // Graphic control extension: disposal 2 (restore to background) so
    // transparent pixels never reveal the previous frame.
    out.bytes([0x21, 0xf9, 0x04, (2 << 2) | (hasTransparent ? 1 : 0)]);
    out.u16(Math.max(2, Math.round(f.duration / 10)));
    out.u8(0);
    out.u8(0);
    // Image descriptor
    out.u8(0x2c);
    out.u16(0);
    out.u16(0);
    out.u16(W);
    out.u16(H);
    out.u8(0);
    for (let y = 0; y < H; y++) {
      const sy = (y / scale) | 0;
      for (let x = 0; x < W; x++) {
        const c = f.data[sy * width + ((x / scale) | 0)]!;
        indices[y * W + x] = opaque(c) ? lookup(c & 0xffffff) : 0;
      }
    }
    out.u8(minCodeSize);
    lzw(indices, minCodeSize, out);
  }
  out.u8(0x3b);
  return out.result();
}

function lzw(indices: Uint8Array, minCodeSize: number, out: ByteWriter): void {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  let codeSize = minCodeSize + 1;
  let maxCode = (1 << codeSize) - 1;
  let next = eoi + 1;
  let clearFlag = false;
  const dict = new Map<number, number>();

  // Sub-block packer
  const block = new Uint8Array(255);
  let blockLen = 0;
  let acc = 0;
  let accBits = 0;
  const flushByte = (b: number) => {
    block[blockLen++] = b;
    if (blockLen === 255) {
      out.u8(255);
      out.bytes(block);
      blockLen = 0;
    }
  };
  const output = (code: number) => {
    acc |= code << accBits;
    accBits += codeSize;
    while (accBits >= 8) {
      flushByte(acc & 255);
      acc >>>= 8;
      accBits -= 8;
    }
    if (clearFlag) {
      codeSize = minCodeSize + 1;
      maxCode = (1 << codeSize) - 1;
      clearFlag = false;
    } else if (next > maxCode) {
      codeSize++;
      maxCode = codeSize === 12 ? 4096 : (1 << codeSize) - 1;
    }
  };

  output(clear);
  let prefix = indices[0]!;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]!;
    const key = prefix * 256 + k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    output(prefix);
    prefix = k;
    if (next < 4096) {
      dict.set(key, next++);
    } else {
      dict.clear();
      next = eoi + 1;
      clearFlag = true;
      output(clear);
    }
  }
  output(prefix);
  output(eoi);
  if (accBits > 0) flushByte(acc & 255);
  if (blockLen) {
    out.u8(blockLen);
    out.bytes(block.subarray(0, blockLen));
  }
  out.u8(0);
}

class ByteWriter {
  private buf = new Uint8Array(4096);
  private len = 0;
  private ensure(n: number) {
    if (this.len + n <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.len + n) cap *= 2;
    const nb = new Uint8Array(cap);
    nb.set(this.buf.subarray(0, this.len));
    this.buf = nb;
  }
  u8(v: number) {
    this.ensure(1);
    this.buf[this.len++] = v & 255;
  }
  u16(v: number) {
    this.u8(v);
    this.u8(v >>> 8);
  }
  str(s: string) {
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i));
  }
  bytes(b: ArrayLike<number>) {
    this.ensure(b.length);
    this.buf.set(b as ArrayLike<number>, this.len);
    this.len += b.length;
  }
  result(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

/** Median-cut quantisation of 0xBBGGRR colors. */
export function medianCut(colors: number[], max: number): number[] {
  type Box = number[];
  const ch = (c: number, i: number) => (c >>> (i * 8)) & 255;
  const range = (box: Box) => {
    let best = 0;
    let bestRange = -1;
    for (let i = 0; i < 3; i++) {
      let lo = 255;
      let hi = 0;
      for (const c of box) {
        const v = ch(c, i);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (hi - lo > bestRange) {
        bestRange = hi - lo;
        best = i;
      }
    }
    return { channel: best, size: bestRange };
  };
  let boxes: Box[] = [colors];
  while (boxes.length < max) {
    let pick = -1;
    let pickSize = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      const { size } = range(b);
      if (size > pickSize) {
        pickSize = size;
        pick = i;
      }
    });
    if (pick < 0) break;
    const box = boxes[pick]!;
    const { channel } = range(box);
    box.sort((a, b) => ch(a, channel) - ch(b, channel));
    const mid = box.length >> 1;
    boxes = [...boxes.slice(0, pick), box.slice(0, mid), box.slice(mid), ...boxes.slice(pick + 1)];
  }
  return boxes.map((b) => {
    let r = 0;
    let g = 0;
    let bl = 0;
    for (const c of b) {
      r += c & 255;
      g += (c >>> 8) & 255;
      bl += (c >>> 16) & 255;
    }
    const n = b.length;
    return Math.round(r / n) | (Math.round(g / n) << 8) | (Math.round(bl / n) << 16);
  });
}

/** Index of the palette entry (0xBBGGRR) closest to `rgb` (0xBBGGRR), by weighted RGB distance. */
export function nearestColor(palette: readonly number[], rgb: number): number {
  let best = 0;
  let bestD = Infinity;
  const r = rgb & 255;
  const g = (rgb >>> 8) & 255;
  const b = (rgb >>> 16) & 255;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i]!;
    const dr = r - (p & 255);
    const dg = g - ((p >>> 8) & 255);
    const db = b - ((p >>> 16) & 255);
    const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
