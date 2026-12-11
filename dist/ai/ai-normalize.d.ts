import type { AiMask, AiRaster, AiWarning } from "./types.js";
/** A 0xAABBGGRR view of a raster's pixels (copied only when the bytes are misaligned). */
export declare function pixels(r: AiRaster): Uint32Array;
export declare function raster(width: number, height: number, px: Uint32Array): AiRaster;
/** Background keying: tolerance (RGB distance) and the share of the border that must match. */
export declare const KEY_TOLERANCE = 24;
export declare const KEY_SHARE = 0.6;
/**
 * Makes a plain background transparent: the most common border color (RGB at
 * 5 bits) is flood-filled from every matching border pixel. Returns null when
 * less than 60% of the border matches it (no plain background).
 */
export declare function keyOutBackground(r: AiRaster): AiRaster | null;
/**
 * Fits a raster to w×h: crop to the target aspect (centered), then downscale
 * by dominant color per block, or upscale by nearest neighbor.
 */
export declare function fitRaster(r: AiRaster, w: number, h: number): AiRaster;
/**
 * Fits something new drawn on a larger (padded) canvas to w×h around its subject: the opaque
 * pixels of `found` (the result with its background keyed out). A subject that fits is cut out at
 * w×h around its center, moved inside the result where it can be; a larger one is framed whole at
 * the target's aspect (clear margins only when `clear`) and downscaled by dominant color.
 */
export declare function fitSubject(r: AiRaster, found: AiRaster, w: number, h: number, clear: boolean): AiRaster;
/** Alpha below 128 becomes 0 (and the pixel fully clear); the rest becomes 255. */
export declare function thresholdAlpha(r: AiRaster): AiRaster;
/** Snaps every opaque pixel to the nearest palette color (packed 0xAABBGGRR; alpha ignored). */
export declare function snapToPalette(r: AiRaster, palette: readonly number[]): AiRaster;
/** Pixels outside the mask (0) become transparent. */
export declare function clipToMask(r: AiRaster, mask: AiMask): AiRaster;
/** For a box edit kept as a new layer: pixels identical to the source become transparent. */
export declare function changesOnly(r: AiRaster, source: AiRaster): AiRaster;
export declare function isEmpty(r: AiRaster): boolean;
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
export declare function normalize(input: AiRaster, o: NormalizeOptions): {
    raster: AiRaster;
    warnings: AiWarning[];
    keyed?: boolean;
};
