/**
 * Integer rasterisation primitives. Every function emits whole pixels only:
 * nothing here is anti-aliased, by design.
 */
import { PixelBuffer, type Rect } from "./buffer.js";
import type { Color } from "./color.js";
export type Plot = (x: number, y: number) => void;
/** Bresenham line, inclusive of both endpoints. */
export declare function line(x0: number, y0: number, x1: number, y1: number, plot: Plot): void;
/** Points of a Bresenham line as a flat array. */
export declare function linePoints(x0: number, y0: number, x1: number, y1: number): Array<[number, number]>;
/**
 * Constrains (x1,y1) so the segment from (x0,y0) snaps to 0°, 45° or 90°,
 * the conventional Shift-drag behaviour for lines.
 */
export declare function snapLine(x0: number, y0: number, x1: number, y1: number): [number, number];
/** Rectangle outline or fill spanning two inclusive corners. */
export declare function rectangle(x0: number, y0: number, x1: number, y1: number, filled: boolean, plot: Plot): void;
/**
 * Ellipse inscribed in the inclusive rectangle (x0,y0)-(x1,y1).
 * Alois Zingl's integer algorithm ("A Rasterizing Algorithm for Drawing
 * Curves", 2012), which handles even and odd diameters without gaps.
 * The algorithm is described in the paper; this is an independent
 * implementation.
 */
export declare function ellipse(x0: number, y0: number, x1: number, y1: number, filled: boolean, plot: Plot): void;
/** Offsets covered by a brush of `size` pixels, centred on the pointer pixel. */
export declare function brushFootprint(size: number, shape: "square" | "round"): Array<[number, number]>;
export interface FillOptions {
    /** Fill every pixel of the start color, not only the connected region. */
    global?: boolean;
    /** Optional mask restricting which pixels may change (1 = editable). */
    mask?: Uint8Array | null;
    /** Optional rectangular limit, intersected with the mask if supplied. */
    bounds?: Rect;
}
/**
 * Scanline flood fill. Returns the bounding rect of changed pixels, or null
 * when nothing changed. Matching is exact: pixel art has no "close enough".
 */
export declare function floodFill(buf: PixelBuffer, sx: number, sy: number, color: Color, opts?: FillOptions): Rect | null;
/**
 * Removes the corner pixel of L-shaped steps in a freehand path
 * ("pixel-perfect" strokes). Operates on a list of points; returns indices
 * to drop. Applied incrementally by the pencil tool.
 */
export declare function isLCorner(a: [number, number], b: [number, number], c: [number, number]): boolean;
