/**
 * Layer compositing kernels. They produce exactly the bytes of the plain
 * per-pixel fold (`blendOver` for normal layers, the layer's blend function
 * otherwise; test/reference/composite-reference.ts keeps that definition and
 * test/unit/composite.test.ts compares the two), only faster:
 *
 * - `blendOver` is inlined with the same floating-point operations in the same
 *   order, with its per-alpha terms read from tables built once per opacity.
 * - `Math.round` becomes `round` below, which is exact for every value the
 *   blend can produce and about twice as fast in V8.
 * - A source pixel whose effective alpha reaches 1 is copied, and one over a
 *   transparent backdrop keeps its color and takes its alpha from a table
 *   (s × sa / sa is within 2 ulps of the integer s, so it rounds back to s).
 * - Blend-mode layers skip the blend function over a transparent backdrop,
 *   where every built-in mode is Aseprite's normal blend.
 */
import type { Rect } from "./buffer.js";
import type { BlendFunction } from "./document.js";

/** A cel to composite: its pixels (document-sized), opacity 0..1, and blend function (null for normal). */
export interface CompositeSource {
  readonly data: Uint32Array;
  readonly opacity: number;
  readonly blend: BlendFunction | null;
}

/**
 * Blend functions that, over a backdrop of alpha 0, return the source color
 * with alpha `mul(srcAlpha, opacity)` (Aseprite's `blendNormal`). The built-in
 * blend modes register here; any other installed function is always called.
 */
export const NORMAL_OVER_TRANSPARENT = new WeakSet<BlendFunction>();

/** The largest double below 0.5, the one input where floor(x + 0.5) rounds up but Math.round does not. */
const BELOW_HALF = 0.49999999999999994;

/**
 * @internal `Math.round(x)` for 0 <= x < 2^31. x + 0.5 is exact, or rounds without
 * crossing an integer, for every such x except BELOW_HALF, whose sum rounds
 * to 1.
 */
export const round = (x: number): number => (x === BELOW_HALF ? 0 : (x + 0.5) | 0);

/**
 * Per source alpha: skip it (no effect), copy it (effective alpha 1), or blend
 * it. UNIT blends too, and over an opaque backdrop its result alpha
 * `oa = sa + 1 * (1 - sa)` is exactly 1, so the division by oa drops out.
 */
const SKIP = 0, COPY = 1, BLEND = 2, UNIT = 3;

interface NormalTable {
  /** Per source alpha: SKIP, COPY, BLEND or UNIT. */
  readonly mode: Uint8Array;
  /** (a / 255) * opacity, exactly as `blendOver` computes it. */
  readonly sa: Float64Array;
  /** 1 - sa */
  readonly k: Float64Array;
  /** Result alpha over a transparent backdrop, already shifted to bits 24..31. */
  readonly over0: Int32Array;
}

/** backdrop alpha / 255, as `blendOver` computes it. */
const DA = new Float64Array(256);
for (let a = 0; a < 256; a++) DA[a] = a / 255;

const normalTables = new Map<number, NormalTable>();
function normalTable(opacity: number): NormalTable {
  let t = normalTables.get(opacity);
  if (t) return t;
  const mode = new Uint8Array(256), sa = new Float64Array(256), k = new Float64Array(256), over0 = new Int32Array(256);
  for (let a = 0; a < 256; a++) {
    const s = (a / 255) * opacity;
    sa[a] = s;
    k[a] = 1 - s;
    mode[a] = s <= 0 ? SKIP : s >= 1 ? COPY : s + DA[255]! * k[a]! === 1 ? UNIT : BLEND;
    over0[a] = (Math.round(s * 255) & 255) << 24;
  }
  t = { mode, sa, k, over0 };
  if (normalTables.size >= 64) normalTables.clear();
  normalTables.set(opacity, t);
  return t;
}

const mulTables = new Map<number, Int32Array>();
/** mul(a, op255) << 24 for every alpha a (pixman's MUL_UN8). */
function mulTable(op255: number): Int32Array {
  let t = mulTables.get(op255);
  if (t) return t;
  t = new Int32Array(256);
  for (let a = 0; a < 256; a++) {
    const m = a * op255 + 0x80;
    t[a] = ((((m >> 8) + m) >> 8) & 255) << 24;
  }
  mulTables.set(op255, t);
  return t;
}

/** Folds one normal layer onto `dst` over `r` (both arrays `w` pixels wide). */
function normalOver(dst: Uint32Array, src: Uint32Array, w: number, r: Rect, opacity: number): void {
  const { mode, sa: SA, k: K, over0 } = normalTable(opacity);
  for (let y = r.y, yEnd = r.y + r.h; y < yEnd; y++) {
    let i = y * w + r.x;
    const end = i + r.w;
    if (opacity === 1) {
      // Copy an opaque prefix in groups. Stop checking after the first mixed group.
      while (i + 8 <= end && (src[i]! & src[i + 1]! & src[i + 2]! & src[i + 3]! & src[i + 4]! & src[i + 5]! & src[i + 6]! & src[i + 7]!) >>> 24 === 255) {
        for (let j = 0; j < 8; j++) dst[i + j] = src[i + j]!;
        i += 8;
      }
    }
    for (; i < end; i++) {
      const s = src[i]!;
      if (s === 0) {
        // Skip transparent runs eight pixels per test.
        while (i + 8 < end && (src[i + 1]! | src[i + 2]! | src[i + 3]! | src[i + 4]! | src[i + 5]! | src[i + 6]! | src[i + 7]! | src[i + 8]!) === 0) i += 8;
        continue;
      }
      const a = s >>> 24;
      const d = dst[i]!;
      const dA = d >>> 24;
      // Over opaque artwork, one formula handles every source alpha, including
      // opaque pixels interspersed with translucent ones.
      if (opacity === 1 && dA === 255) {
        // Round (src * a + dst * (255 - a)) / 255 exactly. No half ties are
        // possible. Even after rounding, red and blue fit separate 16-bit lanes.
        const rb = Math.imul(s & 0xff00ff, a) + Math.imul(d & 0xff00ff, 255 - a) + 0x800080;
        const g = ((s >>> 8) & 255) * a + ((d >>> 8) & 255) * (255 - a) + 128;
        dst[i] = 0xff000000 | (((rb + ((rb >>> 8) & 0xff00ff)) >>> 8) & 0xff00ff) | ((g + (g >>> 8)) & 0xff00);
        continue;
      }
      const m = mode[a]!;
      if (m === COPY) {
        dst[i] = s;
        continue;
      }
      if (m === SKIP) continue;
      if (dA === 0) {
        dst[i] = (s & 0xffffff) | over0[a]!;
        continue;
      }
      const sa = SA[a]!, k = K[a]!;
      if (dA === 255 && m === UNIT) {
        // da = 1, so d * da * k is d * k and oa is 1.
        const r0 = round((s & 255) * sa + (d & 255) * k);
        const g0 = round(((s >>> 8) & 255) * sa + ((d >>> 8) & 255) * k);
        const b0 = round(((s >>> 16) & 255) * sa + ((d >>> 16) & 255) * k);
        dst[i] = 0xff000000 | ((b0 & 255) << 16) | ((g0 & 255) << 8) | (r0 & 255);
        continue;
      }
      // blendOver, inlined: same operations, same order.
      const da = DA[dA]!;
      const oa = sa + da * k;
      const r0 = round(((s & 255) * sa + (d & 255) * da * k) / oa);
      const g0 = round((((s >>> 8) & 255) * sa + ((d >>> 8) & 255) * da * k) / oa);
      const b0 = round((((s >>> 16) & 255) * sa + ((d >>> 16) & 255) * da * k) / oa);
      dst[i] = ((round(oa * 255) & 255) << 24) | ((b0 & 255) << 16) | ((g0 & 255) << 8) | (r0 & 255);
    }
  }
}

/** Writes one normal layer over a transparent backdrop into `dst` over `r`, without reading `dst`. */
function normalFirst(dst: Uint32Array, src: Uint32Array, w: number, r: Rect, opacity: number): void {
  if (opacity === 1) {
    // Every pixel keeps its value (over0[a] is a << 24 at full opacity), except that a fully
    // transparent one becomes 0: no table lookups (an opened image, a single-layer document).
    for (let y = r.y, yEnd = r.y + r.h; y < yEnd; y++) {
      for (let i = y * w + r.x, end = i + r.w; i < end; i++) {
        const s = src[i]!;
        dst[i] = s >>> 24 === 0 ? 0 : s;
      }
    }
    return;
  }
  const { mode, over0 } = normalTable(opacity);
  for (let y = r.y, yEnd = r.y + r.h; y < yEnd; y++) {
    for (let i = y * w + r.x, end = i + r.w; i < end; i++) {
      const s = src[i]!;
      const m = mode[s >>> 24]!;
      dst[i] = m === COPY ? s : s === 0 || m === SKIP ? 0 : (s & 0xffffff) | over0[s >>> 24]!;
    }
  }
}

/** Folds one blend-mode layer onto `dst` over `r`. */
function blendOverRect(dst: Uint32Array, src: Uint32Array, w: number, r: Rect, blend: BlendFunction, opacity: number): void {
  const op255 = Math.round(opacity * 255);
  const fast = NORMAL_OVER_TRANSPARENT.has(blend) ? mulTable(op255) : null;
  for (let y = r.y, yEnd = r.y + r.h; y < yEnd; y++) {
    for (let i = y * w + r.x, end = i + r.w; i < end; i++) {
      const s = src[i]!;
      if (s === 0) {
        while (i + 8 < end && (src[i + 1]! | src[i + 2]! | src[i + 3]! | src[i + 4]! | src[i + 5]! | src[i + 6]! | src[i + 7]! | src[i + 8]!) === 0) i += 8;
        continue;
      }
      const d = dst[i]!;
      if (fast && d >>> 24 === 0) dst[i] = (s & 0xffffff) | fast[s >>> 24]!;
      else dst[i] = blend(d, s, op255);
    }
  }
}

/**
 * Composites `sources` (bottom to top) onto `dst` over `r`. `dst` already holds
 * the backdrop (transparent for a plain composite). Every array is `w` pixels
 * wide; `r` must lie inside them.
 */
export function compositeOnto(dst: Uint32Array, w: number, r: Rect, sources: readonly CompositeSource[]): void {
  for (const s of sources) {
    if (s.opacity <= 0) continue;
    if (s.blend) blendOverRect(dst, s.data, w, r, s.blend, s.opacity);
    else normalOver(dst, s.data, w, r, s.opacity);
  }
}

/** Composites `sources` (bottom to top) into `dst` over `r`, replacing what `r` held. */
export function compositeInto(dst: Uint32Array, w: number, r: Rect, sources: readonly CompositeSource[]): void {
  const first = sources.findIndex((s) => s.opacity > 0);
  const base = sources[first];
  if (!base || base.blend) {
    for (let y = r.y; y < r.y + r.h; y++) dst.fill(0, y * w + r.x, y * w + r.x + r.w);
    compositeOnto(dst, w, r, sources);
    return;
  }
  normalFirst(dst, base.data, w, r, base.opacity);
  compositeOnto(dst, w, r, sources.slice(first + 1));
}
