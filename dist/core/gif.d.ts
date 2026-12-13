/**
 * Minimal animated GIF89a encoder for pixel art. Independent implementation
 * of the public GIF89a specification (W3C/CompuServe, 1990).
 *
 * Pixel art rarely exceeds 255 colors, so the common path is lossless: one
 * global palette built from the exact colors used. Larger color counts fall
 * back to median-cut quantisation. Pixels with alpha < 128 become transparent
 * (GIF has 1-bit transparency).
 */
import { nearestColor } from "./nearest-color.js";
export { nearestColor };
import type { PixelDocument } from "./document.js";
export declare function documentToGif(doc: PixelDocument, opts?: {
    scale?: number;
    loop?: number;
}): Uint8Array;
export interface GifFrame {
    /** Packed RGBA pixels, width*height long. */
    data: Uint32Array;
    /** Frame duration in milliseconds. */
    duration: number;
}
export interface GifOptions {
    /** 0 = loop forever (default); n = play n+1 times. */
    loop?: number;
    /** Integer upscale applied while encoding (nearest neighbour). */
    scale?: number;
}
export declare function encodeGif(width: number, height: number, frames: GifFrame[], opts?: GifOptions): Uint8Array;
/** Median-cut quantisation of 0xBBGGRR colors. */
export declare function medianCut(colors: number[], max: number): number[];
