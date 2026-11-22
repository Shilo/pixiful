import { PixelBuffer } from "./buffer.js";
import type { PixelDocument } from "./document.js";
import { encodeGif } from "./gif.js";
import { scaleNearest } from "./selection.js";

/** Flattened pixels of one frame, optionally upscaled (nearest neighbour). */
export function flattenFrame(doc: PixelDocument, frameId: string, scale = 1): PixelBuffer {
  const flat = doc.composite(frameId);
  return scale > 1 ? scaleNearest(flat, flat.width * scale, flat.height * scale) : flat;
}

export interface SpritesheetLayout {
  columns: number;
  rows: number;
  frameWidth: number;
  frameHeight: number;
}

/** Lays frames out left-to-right, top-to-bottom. Default: one row. */
export function spritesheet(doc: PixelDocument, opts: { columns?: number; scale?: number } = {}): { image: PixelBuffer; layout: SpritesheetLayout } {
  const n = doc.frames.length;
  const columns = Math.max(1, Math.min(n, opts.columns ?? n));
  const rows = Math.ceil(n / columns);
  const scale = Math.max(1, Math.floor(opts.scale ?? 1));
  const fw = doc.width * scale;
  const fh = doc.height * scale;
  const image = new PixelBuffer(fw * columns, fh * rows);
  doc.frames.forEach((f, i) => {
    const frame = flattenFrame(doc, f.id, scale);
    image.write({ x: (i % columns) * fw, y: Math.floor(i / columns) * fh, w: fw, h: fh }, frame.data);
  });
  return { image, layout: { columns, rows, frameWidth: fw, frameHeight: fh } };
}

export function documentToGif(doc: PixelDocument, opts: { scale?: number; loop?: number } = {}): Uint8Array {
  const frames = doc.frames.map((f) => ({ data: doc.composite(f.id).data, duration: f.duration }));
  return encodeGif(doc.width, doc.height, frames, opts);
}
