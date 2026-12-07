/**
 * Image helpers the runtime hands every provider as `ctx.codec`: PNG and mask
 * encoding with nearest-neighbor scale and a centered transparent pad, base64
 * without a data: prefix, decoding and cropping. Encoding and decoding come
 * from the caller, so this module stays testable in Node.
 */
import { PixelBuffer } from "../core/buffer.js";
import { pixels } from "./ai-normalize.js";
import type { AiCodec, AiMask, AiRaster } from "./types.js";

export interface CodecIo {
  encodePng(buf: PixelBuffer | AiRaster): Promise<Blob>;
  decodeImage(b: Blob): Promise<AiRaster>;
}

type Size = { width: number; height: number };

/** Nearest-neighbor ×scale (sides rounded, at least 1), then centered on a transparent `pad` canvas. */
export function scaleAndPad(r: AiRaster, scale = 1, pad?: Size, fill = 0): AiRaster {
  const sw = Math.max(1, Math.round(r.width * scale));
  const sh = Math.max(1, Math.round(r.height * scale));
  const w = pad?.width ?? sw;
  const h = pad?.height ?? sh;
  const ox = (w - sw) >> 1;
  const oy = (h - sh) >> 1;
  const src = pixels(r);
  const out = new Uint32Array(w * h).fill(fill);
  for (let y = Math.max(0, oy); y < Math.min(h, oy + sh); y++) {
    const sy = Math.floor(((y - oy) * r.height) / sh);
    for (let x = Math.max(0, ox); x < Math.min(w, ox + sw); x++) {
      out[y * w + x] = src[sy * r.width + Math.floor(((x - ox) * r.width) / sw)]!;
    }
  }
  return { width: w, height: h, data: new Uint8ClampedArray(out.buffer) };
}

/** Copies a rectangle; pixels outside `r` are transparent. */
export function cropRaster(r: AiRaster, x: number, y: number, w: number, h: number): AiRaster {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    const sy = y + row;
    if (sy < 0 || sy >= r.height) continue;
    const x0 = Math.max(0, x);
    const x1 = Math.min(r.width, x + w);
    if (x1 > x0) out.set(r.data.subarray((sy * r.width + x0) * 4, (sy * r.width + x1) * 4), (row * w + x0 - x) * 4);
  }
  return { width: w, height: h, data: out };
}

const WHITE = 0xffffffff;
const BLACK = 0xff000000;

export function createCodec(io: CodecIo): AiCodec {
  return {
    png: (r, o = {}) => io.encodePng(scaleAndPad(r, o.scale, o.pad)),
    maskPng(m: AiMask, o) {
      // "white": white = change, opaque black = keep. "transparent": alpha 0 = change, opaque black = keep.
      const change = o.change === "white" ? WHITE : 0;
      const px = new Uint32Array(m.width * m.height);
      for (let i = 0; i < px.length; i++) px[i] = m.data[i] ? change : BLACK;
      const r = { width: m.width, height: m.height, data: new Uint8ClampedArray(px.buffer) };
      return io.encodePng(scaleAndPad(r, o.scale, o.pad, BLACK));
    },
    async base64(b) {
      const bytes = new Uint8Array(await b.arrayBuffer());
      let s = "";
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    },
    blob(base64, type = "image/png") {
      const s = atob(base64.replace(/^data:[^,]*,/, ""));
      const bytes = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
      return new Blob([bytes], { type });
    },
    decode: (b) => io.decodeImage(b),
    crop: cropRaster,
  };
}

/**
 * The codec over the browser's canvas encoder and decoder (src/io/browser.ts). The editor hands
 * them in, so the lazy AI code shares no module with the editor chunk but core.
 */
export function browserCodec(io: { encodePng(buf: PixelBuffer): Promise<Blob>; decodeImage(b: Blob): Promise<PixelBuffer> }): AiCodec {
  return createCodec({
    encodePng: (r) => io.encodePng(r instanceof PixelBuffer ? r : PixelBuffer.fromRGBA(r.width, r.height, r.data)),
    async decodeImage(b) {
      const p = await io.decodeImage(b);
      return { width: p.width, height: p.height, data: new Uint8ClampedArray(p.data.buffer, p.data.byteOffset, p.data.byteLength) };
    },
  });
}
