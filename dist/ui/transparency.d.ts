import type { Rect } from "../core/index.js";
/** Size of a checker cell in artwork pixels. Tiny sprites still show both tones. */
export declare function checkerStep(width: number, height: number): number;
export declare function artworkCheckerSize(width: number, height: number, cell?: number): string;
/**
 * The CSS checker tile (two cells by two, `alternate` on the diagonal from the top right) as an SVG
 * image. Previews draw the checker with it, not a conic-gradient: GPU rasterization evaluates a conic
 * gradient's hard stops along its rays imprecisely, so cell edges jog by a device pixel inside a cell.
 */
export declare function checkerImage(alternate: string): string;
/** Draw only the visible part of an artwork-aligned checker on the viewport. */
export declare function paintChecker(ctx: CanvasRenderingContext2D, visible: Rect, originX: number, originY: number, cell: number, base: string, alternate: string): void;
/** Keep preview pixels transparent. CSS scales the checker with the original artwork, even when sampled. */
export declare function paintArtworkPreview(canvas: HTMLCanvasElement, image: ImageData | {
    width: number;
    height: number;
}, artworkWidth: number, artworkHeight: number, cell?: number): void;
