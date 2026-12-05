import { PixelBuffer } from "./buffer.js";
import type { PixelDocument } from "./document.js";
/** Flattened pixels of one frame, optionally upscaled (nearest neighbour). */
export declare function flattenFrame(doc: PixelDocument, frameId: string, scale?: number): PixelBuffer;
export interface SpritesheetLayout {
    columns: number;
    rows: number;
    frameWidth: number;
    frameHeight: number;
}
/** Browser limits a single exported image must respect. */
export declare const MAX_EXPORT_AXIS = 16384;
export declare const MAX_EXPORT_PIXELS: number;
/**
 * Default sprite-sheet columns: one row when that fits the browser limits at 1x,
 * otherwise a near-square grid. Shared by the export dialog, scale limits and encoding.
 */
export declare function sheetColumns(doc: Pick<PixelDocument, "width" | "height" | "frames">, columns?: number): number;
/** Lays frames out left-to-right, top-to-bottom. Default columns: see `sheetColumns`. */
export declare function spritesheet(doc: PixelDocument, opts?: {
    columns?: number;
    scale?: number;
}): {
    image: PixelBuffer;
    layout: SpritesheetLayout;
};
export declare function documentToGif(doc: PixelDocument, opts?: {
    scale?: number;
    loop?: number;
}): Uint8Array;
