/**
 * The normalization pipeline every AI result goes through (ai-providers.md §5):
 * key out a plain background at full resolution, fit to the target size,
 * threshold alpha, snap to the document palette and clip to the mask. Pure:
 * no DOM, so it runs in Node tests. Pixels are straight RGBA; the Uint32 views
 * read them as 0xAABBGGRR (little-endian, as everywhere in Pixiful).
 */
import { nearestColor } from "../core/nearest-color.js";
import { withKey } from "./ai-error.js";
import type { AiMask, AiRaster, AiWarning } from "./types.js";

/** A 0xAABBGGRR view of a raster's pixels (copied only when the bytes are misaligned). */
export function pixels(r: AiRaster): Uint32Array {
  const d = r.data;
  return d.byteOffset % 4 ? new Uint32Array(d.slice().buffer, 0, r.width * r.height) : new Uint32Array(d.buffer, d.byteOffset, r.width * r.height);
}

export function raster(width: number, height: number, px: Uint32Array): AiRaster {
  return { width, height, data: new Uint8ClampedArray(px.buffer, px.byteOffset, width * height * 4) };
}

const quant = (c: number) => ((c & 0xf8) >> 3) | ((c & 0xf800) >> 6) | ((c & 0xf80000) >> 9);
const dist2 = (a: number, b: number) => {
  const dr = (a & 255) - (b & 255);
  const dg = ((a >>> 8) & 255) - ((b >>> 8) & 255);
  const db = ((a >>> 16) & 255) - ((b >>> 16) & 255);
  return dr * dr + dg * dg + db * db;
};

/** Background keying: tolerance (RGB distance) and the share of the border that must match. */
export const KEY_TOLERANCE = 24;
export const KEY_SHARE = 0.6;

/**
 * Makes a plain background transparent: the most common border color (RGB at
 * 5 bits) is flood-filled from every matching border pixel. Returns null when
 * less than 60% of the border matches it (no plain background).
 */
export function keyOutBackground(r: AiRaster): AiRaster | null {
  const { width: w, height: h } = r;
  const src = pixels(r);
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  const counts = new Map<number, number>();
  let top = -1;
  let topN = 0;
  for (const i of border) {
    const q = quant(src[i]!);
    const n = (counts.get(q) ?? 0) + 1;
    counts.set(q, n);
    if (n > topN) {
      topN = n;
      top = src[i]!;
    }
  }
  const tol = KEY_TOLERANCE * KEY_TOLERANCE;
  const near = (c: number) => c >>> 24 !== 0 && dist2(c, top) <= tol;
  const seeds = border.filter((i) => near(src[i]!));
  if (!border.length || seeds.length < border.length * KEY_SHARE) return null;
  const out = src.slice();
  const seen = new Uint8Array(w * h);
  const stack = seeds;
  for (const i of stack) seen[i] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    out[i] = 0;
    const x = i % w;
    const visit = (j: number) => {
      if (!seen[j] && near(src[j]!)) {
        seen[j] = 1;
        stack.push(j);
      }
    };
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }
  return raster(w, h, out);
}

/**
 * Fits a raster to w×h: crop to the target aspect (centered), then downscale
 * by dominant color per block, or upscale by nearest neighbor.
 */
export function fitRaster(r: AiRaster, w: number, h: number): AiRaster {
  if (r.width === w && r.height === h) return { width: w, height: h, data: r.data.slice() };
  // Crop to the target aspect.
  let cw = r.width;
  let ch = r.height;
  if (cw * h > ch * w) cw = Math.max(1, Math.round((ch * w) / h));
  else ch = Math.max(1, Math.round((cw * h) / w));
  const cx = (r.width - cw) >> 1;
  const cy = (r.height - ch) >> 1;
  const src = pixels(r);
  const out = new Uint32Array(w * h);
  if (cw <= w && ch <= h) {
    for (let y = 0; y < h; y++) {
      const sy = cy + Math.floor((y * ch) / h);
      for (let x = 0; x < w; x++) out[y * w + x] = src[sy * r.width + cx + Math.floor((x * cw) / w)]!;
    }
    return raster(w, h, out);
  }
  const counts = new Map<number, { n: number; c: number }>();
  for (let ty = 0; ty < h; ty++) {
    const y0 = cy + Math.floor((ty * ch) / h);
    const y1 = Math.max(y0 + 1, cy + Math.floor(((ty + 1) * ch) / h));
    for (let tx = 0; tx < w; tx++) {
      const x0 = cx + Math.floor((tx * cw) / w);
      const x1 = Math.max(x0 + 1, cx + Math.floor(((tx + 1) * cw) / w));
      counts.clear();
      let opaque = 0;
      let clear = 0;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const c = src[y * r.width + x]!;
          if (c >>> 24 < 128) {
            clear++;
            continue;
          }
          opaque++;
          sr += c & 255;
          sg += (c >>> 8) & 255;
          sb += (c >>> 16) & 255;
          const q = quant(c);
          const e = counts.get(q);
          if (e) e.n++;
          else counts.set(q, { n: 1, c });
        }
      }
      if (clear > opaque) continue;
      const mean = Math.round(sr / opaque) | (Math.round(sg / opaque) << 8) | (Math.round(sb / opaque) << 16);
      let best: { n: number; c: number } | null = null;
      for (const e of counts.values()) {
        if (!best || e.n > best.n || (e.n === best.n && dist2(e.c, mean) < dist2(best.c, mean))) best = e;
      }
      out[ty * w + tx] = best!.c;
    }
  }
  return raster(w, h, out);
}

/**
 * Fits something new drawn on a larger (padded) canvas to w×h around its subject: the opaque
 * pixels of `found` (the result with its background keyed out). A subject that fits is cut out at
 * w×h around its center, moved inside the result where it can be; a larger one is framed whole at
 * the target's aspect (clear margins only when `clear`) and downscaled by dominant color.
 */
export function fitSubject(r: AiRaster, found: AiRaster, w: number, h: number, clear: boolean): AiRaster {
  const px = pixels(found);
  let x0 = r.width;
  let y0 = r.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < found.height; y++) {
    for (let x = 0; x < found.width; x++) {
      if (px[y * found.width + x]! >>> 24 < 128) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) return fitRaster(r, w, h);
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const s = Math.max(1, bw / w, bh / h);
  const fw = clear ? Math.max(bw, Math.round(w * s)) : Math.min(r.width, Math.max(bw, Math.round(w * s)));
  const fh = clear ? Math.max(bh, Math.round(h * s)) : Math.min(r.height, Math.max(bh, Math.round(h * s)));
  // Centered on the subject; inside the result when the frame fits in it.
  const place = (lo: number, size: number, frame: number, full: number) => {
    const at = lo + Math.floor((size - frame) / 2);
    return frame <= full ? Math.min(Math.max(0, at), full - frame) : at;
  };
  const fx = place(x0, bw, fw, r.width);
  const fy = place(y0, bh, fh, r.height);
  const src = pixels(r);
  const out = new Uint32Array(fw * fh);
  for (let y = Math.max(0, -fy); y < Math.min(fh, r.height - fy); y++) {
    for (let x = Math.max(0, -fx); x < Math.min(fw, r.width - fx); x++) out[y * fw + x] = src[(fy + y) * r.width + fx + x]!;
  }
  const frame = raster(fw, fh, out);
  return fw === w && fh === h ? frame : fitRaster(frame, w, h);
}

/** Alpha below 128 becomes 0 (and the pixel fully clear); the rest becomes 255. */
export function thresholdAlpha(r: AiRaster): AiRaster {
  const px = pixels(r).slice();
  for (let i = 0; i < px.length; i++) px[i] = px[i]! >>> 24 < 128 ? 0 : (px[i]! | 0xff000000) >>> 0;
  return raster(r.width, r.height, px);
}

/** Snaps every opaque pixel to the nearest palette color (packed 0xAABBGGRR; alpha ignored). */
export function snapToPalette(r: AiRaster, palette: readonly number[]): AiRaster {
  const px = pixels(r).slice();
  const rgb = palette.filter((c) => c >>> 24 !== 0).map((c) => c & 0xffffff);
  if (!rgb.length) return raster(r.width, r.height, px);
  const memo = new Map<number, number>();
  for (let i = 0; i < px.length; i++) {
    const c = px[i]!;
    if (c >>> 24 === 0) continue;
    const key = c & 0xffffff;
    let m = memo.get(key);
    if (m === undefined) memo.set(key, (m = rgb[nearestColor(rgb, key)]!));
    px[i] = ((c & 0xff000000) | m) >>> 0;
  }
  return raster(r.width, r.height, px);
}

/** Pixels outside the mask (0) become transparent. */
export function clipToMask(r: AiRaster, mask: AiMask): AiRaster {
  const px = pixels(r).slice();
  for (let i = 0; i < px.length; i++) if (!mask.data[i]) px[i] = 0;
  return raster(r.width, r.height, px);
}

/** For a box edit kept as a new layer: pixels identical to the source become transparent. */
export function changesOnly(r: AiRaster, source: AiRaster): AiRaster {
  const px = pixels(r).slice();
  const s = pixels(source);
  for (let i = 0; i < px.length; i++) if (px[i] === s[i] || (px[i]! >>> 24 === 0 && s[i]! >>> 24 === 0)) px[i] = 0;
  return raster(r.width, r.height, px);
}

export function isEmpty(r: AiRaster): boolean {
  const px = pixels(r);
  for (let i = 0; i < px.length; i++) if (px[i]! >>> 24) return false;
  return true;
}

export interface NormalizeOptions {
  readonly width: number;
  readonly height: number;
  /** Fit already declared by the provider. */
  readonly fit: "exact" | "resample" | "subject";
  /** Key out a plain background when wanted (`request.background === "transparent"`). */
  readonly transparent: boolean;
  /** The model has no native transparency: always try keying. */
  readonly keyAlways: boolean;
  readonly mask?: AiMask;
  /** Who made it, for warnings. */
  readonly label: string;
}

/**
 * Steps 1–3 and 5 of the pipeline (palette snapping is separate so a result
 * can be re-snapped without a new request). `keyed` says whether a background
 * key-out was tried (absent when not) and found one.
 */
export function normalize(input: AiRaster, o: NormalizeOptions): { raster: AiRaster; warnings: AiWarning[]; keyed?: boolean } {
  const warnings: AiWarning[] = [];
  let r = input;
  let keyed: boolean | undefined;
  let fit = o.fit;
  if (fit === "exact" && (r.width !== o.width || r.height !== o.height)) {
    fit = "resample";
    warnings.push(withKey({ code: "resized", message: `${o.label} returned ${r.width}×${r.height} instead of ${o.width}×${o.height}, so Pixiful scaled it.` },
      "aiCore.warning.resized", { provider: o.label, gotWidth: r.width, gotHeight: r.height, width: o.width, height: o.height }));
  }
  if (o.transparent && (o.keyAlways || !hasClearPixel(r))) {
    const out = keyOutBackground(r);
    keyed = !!out;
    if (out) r = out;
    else warnings.push(withKey({ code: "background", message: "No plain background to remove." }, "aiCore.warning.noBackground"));
  }
  // A padded create: placed around what was drawn, found with its background keyed out (above, or here when opaque).
  if (fit === "subject") {
    const found = hasClearPixel(r) ? r : keyOutBackground(r);
    r = found ? fitSubject(r, found, o.width, o.height, o.transparent) : fitRaster(r, o.width, o.height);
  }
  if (fit === "resample") r = fitRaster(r, o.width, o.height);
  r = thresholdAlpha(r);
  if (o.mask) r = clipToMask(r, o.mask);
  return { raster: r, warnings, ...(keyed !== undefined && { keyed }) };
}

function hasClearPixel(r: AiRaster): boolean {
  const px = pixels(r);
  for (let i = 0; i < px.length; i++) if (px[i]! >>> 24 < 255) return true;
  return false;
}
