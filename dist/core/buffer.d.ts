import type { Color } from "./color.js";
/** Reads aligned groups through the live mask's actual backing store. */
export declare function alignedMaskWords(mask: Uint8Array, size: number, clearTarget?: Uint32Array): Uint32Array | null;
export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}
/** Copies an in-bounds rectangle into packed rows. */
export declare function copyRows(data: Uint32Array, width: number, r: Rect, out?: Uint32Array<ArrayBuffer>): Uint32Array<ArrayBuffer>;
/** A width×height grid of packed RGBA colors. */
export declare class PixelBuffer {
    readonly width: number;
    readonly height: number;
    readonly data: Uint32Array<ArrayBuffer>;
    constructor(width: number, height: number, data?: Uint32Array<ArrayBuffer>);
    static fromRGBA(width: number, height: number, bytes: Uint8Array | Uint8ClampedArray): PixelBuffer;
    inBounds(x: number, y: number): boolean;
    get(x: number, y: number): Color;
    set(x: number, y: number, c: Color): void;
    clone(): PixelBuffer;
    /** RGBA byte view sharing memory with `data`. */
    bytes(): Uint8ClampedArray<ArrayBuffer>;
    isEmpty(): boolean;
    /** Copies `rect` (clipped to bounds) into a new buffer. */
    read(rect: Rect): Uint32Array<ArrayBuffer>;
    /** Writes a w×h block at x,y. Caller guarantees the rect is inside bounds. */
    write(rect: Rect, pixels: Uint32Array): void;
    /** Smallest rect containing every non-transparent pixel, or null. */
    contentBounds(): Rect | null;
}
export declare function clipRect(r: Rect, width: number, height: number): Rect;
export declare function unionRect(a: Rect | null, b: Rect): Rect;
/** Rect spanning two inclusive corner points. */
export declare function rectFromPoints(x0: number, y0: number, x1: number, y1: number): Rect;
