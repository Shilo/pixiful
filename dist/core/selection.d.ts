import { PixelBuffer, type Rect } from "./buffer.js";
/** A selection is a per-pixel mask plus its bounding box. */
export declare class Selection {
    readonly width: number;
    readonly height: number;
    readonly mask: Uint8Array;
    readonly bounds: Rect;
    constructor(width: number, height: number, mask: Uint8Array, bounds: Rect);
    static rect(width: number, height: number, rect: Rect): Selection | null;
    static all(width: number, height: number): Selection;
    /** Contiguous same-colour region ("magic wand"). */
    static wand(buf: PixelBuffer, x: number, y: number, global?: boolean): Selection | null;
    contains(x: number, y: number): boolean;
    invert(): Selection | null;
    static fromMask(width: number, height: number, mask: Uint8Array): Selection | null;
    /** Extracts selected pixels of `buf` as a bounds-sized buffer (unselected → transparent). */
    extract(buf: PixelBuffer): PixelBuffer;
    /** Outline segments in document pixel coordinates, for "marching ants". */
    edges(): Array<[number, number, number, number]>;
}
export declare function flipHorizontal(src: PixelBuffer): PixelBuffer;
export declare function flipVertical(src: PixelBuffer): PixelBuffer;
/** Rotates 90° clockwise. */
export declare function rotateClockwise(src: PixelBuffer): PixelBuffer;
/** Nearest-neighbour scale. */
export declare function scaleNearest(src: PixelBuffer, w: number, h: number): PixelBuffer;
