/**
 * The pixel layer of one frame as plain data: what every render backend draws under the vector
 * overlays (bed, artboard shadow, checker, onion, artwork, pixel grid, edge hairline). Pure, so the
 * math and the invalidation rules run in unit tests.
 */
import type { Rect } from "../../core/index.js";
/** CSS px: the smallest a checker cell may look when the artwork is zoomed out. */
export declare const CHECKER_MIN_CSS = 8;
/** Theme colors the pixel layer uses, as the CSS strings read from the stage. */
export interface PixelTheme {
    bed: string;
    checkA: string;
    checkB: string;
    shadow: string;
    grid: string;
    edge: string;
}
export declare const THEME_TOKENS: {
    readonly checkA: readonly ["--pixiful-canvas-check-a", "#ccc"];
    readonly checkB: readonly ["--pixiful-canvas-check-b", "#aaa"];
    readonly shadow: readonly ["--pixiful-artboard-shadow-color", "rgba(0,0,0,0.38)"];
    readonly grid: readonly ["--pixiful-grid", "rgba(0, 0, 0, 0.18)"];
    readonly edge: readonly ["--pixiful-canvas-edge", "rgba(0, 0, 0, 0.18)"];
};
/** Reads the pixel-layer theme through `token(name, fallback)`; `bed` is the stage background color. */
export declare function readPixelTheme(bed: string, token: (name: string, fallback: string) => string): PixelTheme;
export interface FramePlan {
    /** Canvas backing size in device px. */
    width: number;
    height: number;
    dpr: number;
    /** Device px per document px, and the rounded pan (device px). */
    zoom: number;
    panX: number;
    panY: number;
    docWidth: number;
    docHeight: number;
    /** Checker cell size in device px (a whole number of document px times zoom). */
    checkerCell: number;
    /** Draw the pixel grid (on and readable at this zoom). */
    grid: boolean;
    /** Draw the onion image under the artwork. */
    onion: boolean;
    shadowBlur: number;
    shadowOffsetY: number;
    /** Width of the edge hairline outside the artwork, in device px. */
    edge: number;
    theme: PixelTheme;
}
export interface PlanInput {
    width: number;
    height: number;
    dpr: number;
    zoom: number;
    panX: number;
    panY: number;
    docWidth: number;
    docHeight: number;
    grid: boolean;
    onion: boolean;
    theme: PixelTheme;
}
export declare function gridReadable(zoom: number, dpr: number): boolean;
/**
 * Checker cell in document px: a whole number of artwork pixels anchored to the document origin.
 * Eight artwork pixels give a coarse check on small sprites; at low magnification the cell grows by
 * whole multiples to keep the pattern readable and bound the number of squares to paint.
 */
export declare function checkerCellDoc(docWidth: number, docHeight: number, zoom: number, dpr: number): number;
export declare function makePlan(p: PlanInput): FramePlan;
/** The visible part of the artwork in device px (may be empty: x1 <= x0 or y1 <= y0). */
export declare function visibleArt(p: FramePlan): {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
};
/** True when two plans paint the same pixel layer (given the same artwork and onion). */
export declare function samePixels(a: FramePlan | null, b: FramePlan): boolean;
/** Union of two rectangles. */
export declare function unionRect(a: Rect | null, b: Rect): Rect;
