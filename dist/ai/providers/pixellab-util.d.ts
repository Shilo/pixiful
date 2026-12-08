/**
 * PixelLab adapter helpers, kept out of the adapter's entry so the
 * `pixiful/ai/pixellab` subpath exports only the provider. Tests import them directly.
 */
import type { AiCost, AiRaster } from "../types.js";
import type { Size } from "../ai-image.js";
/** The smallest canvas ≥ `s` the endpoint accepts: sides ≥ min, multiples of step, square when a side is below `square`. */
export declare function padSize(s: Size, min: number, step?: number, square?: number): Size;
export type PixelLabUsage = {
    type?: string;
    usd?: number | null;
    generations?: number | null;
} | null | undefined;
/** Two runs' costs together (a run in parts); unknown when either kind is missing from one of them. */
export declare function addCost(a: AiCost | undefined, b: AiCost | undefined): AiCost | undefined;
/** A cost from PixelLab's `usage`. */
export declare function toCost(u: PixelLabUsage): AiCost | undefined;
/** `r` centered on a transparent `pad` canvas (as the codec pads). */
export declare function centered(r: AiRaster, pad: Size): AiRaster;
/**
 * Inpaint context: the picture (nearest-neighbor, fit to the window's height and at most twice its width, so the
 * whole stays within 3× the window as /pro-flash/capabilities allows) left of the window; `box` is the window in it.
 */
export declare function sideBySide(pic: AiRaster, win: AiRaster): {
    raster: {
        width: number;
        height: number;
        data: Uint8ClampedArray<ArrayBuffer>;
    };
    box: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
};
/** The longest side `img` may have to fit inside `box` on both sides (never more than it has: no upscale). */
export declare const inside: (img: Size, box: Size) => number;
/** `pic` fit inside `size` (nearest-neighbor, up or down, aspect kept) and centered on a transparent `size` canvas. */
export declare function fitted(pic: AiRaster, size: Size): AiRaster;
