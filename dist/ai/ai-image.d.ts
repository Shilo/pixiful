/**
 * Image sizing shared by the general-image adapters (OpenAI, Gemini) and the
 * AI SDK bridge: the nearest common aspect ratio and the ≤ 1024 px source fit.
 * Not an entry: tests import these helpers directly.
 */
import type { AiMask, AiRaster } from "./types.js";
export type Size = {
    width: number;
    height: number;
};
/** Aspect ratios general image models commonly accept. */
export declare const RATIOS: readonly ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
/** The ratio in `ratios` closest to width:height (by log distance). */
export declare function chooseRatio(width: number, height: number, ratios?: readonly string[]): string;
/**
 * A source for a general image model: longest side ≤ `max`. Larger sources are box-downscaled by
 * the integer factor `k` (each box becomes its most common color, so pixel art keeps hard edges);
 * smaller ones keep their pixels (`k` 1) and get an integer nearest-neighbor `scale` that stays ≤ `max`.
 */
export declare function fitSource(r: AiRaster, max?: number): {
    raster: AiRaster;
    scale: number;
    k: number;
};
/** A mask shrunk by the same factor as its source: a box may change if any pixel in it may. */
export declare function fitMask(m: AiMask, k: number): AiMask;
