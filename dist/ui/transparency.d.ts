import type { Rect } from "../core/index.js";
/** Size of a checker cell in artwork pixels. Tiny sprites still show both tones. */
export declare function checkerStep(width: number, height: number): number;
export declare function artworkCheckerSize(width: number, height: number, cell?: number): string;
/** Draw only the visible part of an artwork-aligned checker on the viewport. */
export declare function paintChecker(ctx: CanvasRenderingContext2D, visible: Rect, originX: number, originY: number, cell: number, base: string, alternate: string): void;
/** Keep preview pixels transparent. CSS scales the checker with the original artwork, even when sampled. */
export declare function paintArtworkPreview(canvas: HTMLCanvasElement, image: ImageData | {
    width: number;
    height: number;
}, artworkWidth: number, artworkHeight: number, cell?: number): void;
