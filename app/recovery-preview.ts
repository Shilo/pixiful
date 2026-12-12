import { PixelBuffer } from "../src/core/buffer.js";
import { compositeOnto } from "../src/core/composite.js";
import type { PixelDocument } from "../src/core/document.js";

/** Nearest-neighbor sampling commutes with the per-pixel layer fold. Use the
 * same floor positions as scaleNearest, keeping just one small scratch layer. */
export function recoveryPreview(doc: PixelDocument): PixelBuffer {
  const frame = doc.frames[0]!.id;
  const scale = 192 / Math.max(doc.width, doc.height);
  if (scale >= 1) return doc.composite(frame);
  const w = Math.max(1, Math.round(doc.width * scale));
  const h = Math.max(1, Math.round(doc.height * scale));
  const out = new PixelBuffer(w, h);
  const data = new Uint32Array(w * h);
  const rect = { x: 0, y: 0, w, h };
  for (const source of doc.compositeSources(frame)) {
    for (let y = 0; y < h; y++) {
      const row = Math.floor(y * doc.height / h) * doc.width;
      for (let x = 0; x < w; x++) data[y * w + x] = source.data[row + Math.floor(x * doc.width / w)]!;
    }
    compositeOnto(out.data, w, rect, [{ ...source, data }]);
  }
  return out;
}
