/**
 * A PNG encoder without a canvas, for images larger than a canvas may be: iOS Safari draws nothing
 * into a canvas over 16,777,216 pixels (4096 × 4096), yet exports go up to 64 MiB pixels.
 * Rows use the Up filter (a row repeated by an export scale becomes zeros) and the browser's zlib.
 */
import type { PixelBuffer } from "../core/index.js";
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
  for (let y = 0, o = 0; y < height; y++) {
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
