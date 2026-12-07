// Bench-only test documents for the large-document (HD and 4K) render study.
// Uses the real JS compositor from the built library (/dist/core.js, run
// `npm run build:lib` first), so "JS composite + upload" variants pay exactly
// what Pixiful pays today.
import { PixelDocument } from "/dist/core.js";

/** Layer opacities by index: some layers are translucent as a whole, not only per pixel. */
export const LAYER_OPACITY = [1, 0.8, 1, 0.6, 1, 0.9, 0.5, 1];

/** "1920x1080" or 256 -> [w, h] */
export function parseSize(doc) {
  if (typeof doc === "number") return [doc, doc];
  const [w, h] = String(doc).split("x").map(Number);
  return [w, h || w];
}

/**
 * Photographic-like full-coverage opaque base (smooth gradients plus grain),
 * then partial layers: about 40% coverage in soft-edged bands, half of it
 * opaque and half translucent.
 * @returns {Uint32Array}
 */
export function fillLayer(data, w, h, index, seed = 1) {
  let s = (seed * 2654435761 + index * 97) >>> 0;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0);
  if (index === 0) {
    for (let y = 0; y < h; y++) {
      const gy = (y * 255) / h;
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const g = rnd();
        const gx = (x * 255) / w;
        const r = (gx * 0.7 + gy * 0.3 + (g & 15)) | 0;
        const gg = (128 + 100 * Math.sin((x + y) * 0.003) + ((g >>> 4) & 15)) | 0;
        const b = (255 - gy * 0.8 + ((g >>> 8) & 15)) | 0;
        data[i] = 0xff000000 | (Math.min(255, b) << 16) | (Math.min(255, Math.max(0, gg)) << 8) | Math.min(255, r);
      }
    }
    return data;
  }
  const period = 96 + index * 17;
  for (let y = 0; y < h; y++) {
    for (let x = 0, i = y * w; x < w; x++, i++) {
      const band = ((x + index * 31) % period) + ((y * (index + 1)) % period);
      if (band > period * 0.8) {
        data[i] = 0;
        continue;
      }
      const g = rnd();
      const a = band < period * 0.4 ? 255 : 40 + (g >>> 24) % 200;
      data[i] = ((a << 24) | (g & 0xffffff)) >>> 0;
    }
  }
  return data;
}

const cache = new Map();
/**
 * A PixelDocument with `layers` layers of one frame, cached per page so
 * setup does not regenerate 4K content every round.
 */
export function layeredDoc(w, h, layers) {
  const key = `${w}x${h}x${layers}`;
  let entry = cache.get(key);
  if (entry) return entry;
  const doc = new PixelDocument({ width: w, height: h, maxLiveBytes: 2 ** 31 });
  for (let i = 1; i < layers; i++) doc.addLayer();
  const frameId = doc.frames[0].id;
  doc.layers.forEach((l, i) => {
    l.opacity = LAYER_OPACITY[i % LAYER_OPACITY.length];
    fillLayer(doc.cel(l.id, frameId).data, w, h, i);
  });
  entry = { doc, frameId, layers: doc.layers.map((l) => ({ id: l.id, opacity: l.opacity, cel: doc.cel(l.id, frameId) })) };
  cache.set(key, entry);
  return entry;
}

export function clearDocs() {
  cache.clear();
}

// ------------------------------------------------- integer reference compositor
// src/core/blend.ts blendNormal (Aseprite, integer math). The GPU compositing
// prototypes implement this exactly; Pixiful's normal layers use the float
// blendOver instead (src/core/color.ts), so exactness is reported against both.
const mul = (a, b) => {
  const t = a * b + 0x80;
  return ((t >> 8) + t) >> 8;
};
export function blendNormal(B, S, op) {
  if (!(B >>> 24)) return ((S & 0xffffff) | (mul(S >>> 24, op) << 24)) >>> 0;
  if (!(S >>> 24)) return B;
  const Sa = mul(S >>> 24, op);
  const Ba = B >>> 24;
  const Ra = Sa + Ba - mul(Ba, Sa);
  const f = (b, s) => b + Math.trunc(((s - b) * Sa) / Ra);
  return ((Ra << 24) | (f((B >>> 16) & 255, (S >>> 16) & 255) << 16) | (f((B >>> 8) & 255, (S >>> 8) & 255) << 8) | f(B & 255, S & 255)) >>> 0;
}
/** Integer composite of the layer stack into a new Uint32Array. */
export function compositeInteger(entry, w, h) {
  const out = new Uint32Array(w * h);
  for (const l of entry.layers) {
    const op = Math.round(l.opacity * 255);
    const src = l.cel.data;
    for (let i = 0; i < out.length; i++) if (src[i]) out[i] = blendNormal(out[i], src[i], op);
  }
  return out;
}
