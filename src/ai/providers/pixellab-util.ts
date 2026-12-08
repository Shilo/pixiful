/**
 * PixelLab adapter helpers, kept out of the adapter's entry so the
 * `pixiful/ai/pixellab` subpath exports only the provider. Tests import them directly.
 */
import type { AiCost, AiRaster } from "../types.js";
import type { Size } from "../ai-image.js";

const up = (n: number, step: number) => Math.ceil(n / step) * step;

/** The smallest canvas ≥ `s` the endpoint accepts: sides ≥ min, multiples of step, square when a side is below `square`. */
export function padSize(s: Size, min: number, step = 1, square = 0): Size {
  let width = up(Math.max(min, s.width), step);
  let height = up(Math.max(min, s.height), step);
  if (Math.min(width, height) < square) width = height = Math.max(width, height);
  return { width, height };
}

export type PixelLabUsage = { type?: string; usd?: number | null; generations?: number | null } | null | undefined;

/** Two runs' costs together (a run in parts); unknown when either kind is missing from one of them. */
export function addCost(a: AiCost | undefined, b: AiCost | undefined): AiCost | undefined {
  if (!a || !b) return a ?? b;
  if (typeof a.usd === "number" && typeof b.usd === "number") return { usd: Math.round((a.usd + b.usd) * 1e6) / 1e6 };
  if (a.units && b.units && a.units.unit === b.units.unit) return { units: { amount: a.units.amount + b.units.amount, unit: a.units.unit } };
  return undefined;
}

/** A cost from PixelLab's `usage`. */
export function toCost(u: PixelLabUsage): AiCost | undefined {
  if (!u) return undefined;
  if (u.type === "generations" && typeof u.generations === "number") return { units: { amount: u.generations, unit: "generations" } };
  if (typeof u.usd === "number") return { usd: u.usd };
  return undefined;
}

/** `r` centered on a transparent `pad` canvas (as the codec pads). */
export function centered(r: AiRaster, pad: Size): AiRaster {
  const data = new Uint8ClampedArray(pad.width * pad.height * 4);
  const ox = (pad.width - r.width) >> 1;
  const oy = (pad.height - r.height) >> 1;
  for (let y = 0; y < r.height; y++) data.set(r.data.subarray(y * r.width * 4, (y + 1) * r.width * 4), ((y + oy) * pad.width + ox) * 4);
  return { width: pad.width, height: pad.height, data };
}

/**
 * Inpaint context: the picture (nearest-neighbor, fit to the window's height and at most twice its width, so the
 * whole stays within 3× the window as /pro-flash/capabilities allows) left of the window; `box` is the window in it.
 */
export function sideBySide(pic: AiRaster, win: AiRaster) {
  const W = win.width;
  const H = win.height;
  const k = Math.min(H / pic.height, (2 * W) / pic.width);
  const pw = Math.max(1, Math.round(pic.width * k));
  const ph = Math.max(1, Math.round(pic.height * k));
  const w = pw + W;
  const oy = (H - ph) >> 1;
  const data = new Uint8ClampedArray(w * H * 4);
  for (let y = 0; y < ph; y++) {
    const sy = Math.floor((y * pic.height) / ph);
    for (let x = 0; x < pw; x++) {
      const i = (sy * pic.width + Math.floor((x * pic.width) / pw)) * 4;
      data.set(pic.data.subarray(i, i + 4), ((y + oy) * w + x) * 4);
    }
  }
  for (let y = 0; y < H; y++) data.set(win.data.subarray(y * W * 4, (y + 1) * W * 4), (y * w + pw) * 4);
  return { raster: { width: w, height: H, data }, box: { x: pw, y: 0, width: W, height: H } };
}

/** The longest side `img` may have to fit inside `box` on both sides (never more than it has: no upscale). */
export const inside = (img: Size, box: Size) => Math.max(1, Math.min(Math.max(img.width, img.height), Math.floor(Math.min(box.width / img.width, box.height / img.height) * Math.max(img.width, img.height))));

/** `pic` fit inside `size` (nearest-neighbor, up or down, aspect kept) and centered on a transparent `size` canvas. */
export function fitted(pic: AiRaster, size: Size): AiRaster {
  const k = Math.min(size.width / pic.width, size.height / pic.height);
  const w = Math.max(1, Math.min(size.width, Math.round(pic.width * k)));
  const h = Math.max(1, Math.min(size.height, Math.round(pic.height * k)));
  const ox = (size.width - w) >> 1;
  const oy = (size.height - h) >> 1;
  const data = new Uint8ClampedArray(size.width * size.height * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.floor((y * pic.height) / h);
    for (let x = 0; x < w; x++) {
      const i = (sy * pic.width + Math.floor((x * pic.width) / w)) * 4;
      data.set(pic.data.subarray(i, i + 4), ((y + oy) * size.width + x + ox) * 4);
    }
  }
  return { width: size.width, height: size.height, data };
}
