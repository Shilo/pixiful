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
export declare const NORMAL_OVER_TRANSPARENT: WeakSet<BlendFunction>;
/**
 * @internal `Math.round(x)` for 0 <= x < 2^31. x + 0.5 is exact, or rounds without
 * crossing an integer, for every such x except BELOW_HALF, whose sum rounds
 * to 1.
 */
export declare const round: (x: number) => number;
/**
 * Composites `sources` (bottom to top) onto `dst` over `r`. `dst` already holds
 * the backdrop (transparent for a plain composite). Every array is `w` pixels
 * wide; `r` must lie inside them.
 */
export declare function compositeOnto(dst: Uint32Array, w: number, r: Rect, sources: readonly CompositeSource[]): void;
/** Composites `sources` (bottom to top) into `dst` over `r`, replacing what `r` held. */
export declare function compositeInto(dst: Uint32Array, w: number, r: Rect, sources: readonly CompositeSource[]): void;
