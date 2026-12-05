/**
 * Fitting the artwork into the room the floating chrome leaves.
 *
 * The chrome is a handful of rectangles floating over the stage. Rather than
 * reserving a whole edge for each (which wastes the room beside them, and moves
 * the artwork whenever any group appears), the artwork is placed directly among
 * them: the largest crisp zoom at which it clears every group, as close to the
 * centre of the stage as that zoom allows. A group that opens away from the
 * artwork therefore leaves it exactly where it was.
 */
/** An axis-aligned rectangle: left, top, right, bottom. */
export interface Box {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}
/** What the artwork must stay inside of and clear of, in one coordinate space. */
export interface FitRoom {
    /** The artwork stays inside this box (the stage less its edge gutter). */
    bounds: Box;
    /** Groups the artwork must not touch, already grown by the gutter around them. */
    obstacles: Box[];
}
/**
 * The position of a `w` × `h` box inside `room` that clears every obstacle and
 * whose centre is nearest (`cx`, `cy`), or null when there is none.
 *
 * Distance is measured as a share of the room's width and height, the same
 * measure `fitInRoom` scores by. The free positions form a union of
 * rectangles, so the nearest one has each coordinate either at the ideal value
 * or on one of the edges an obstacle or the bounds impose: those are the only
 * candidates tried.
 */
export declare function place(room: FitRoom, w: number, h: number, cx: number, cy: number): {
    x: number;
    y: number;
} | null;
/**
 * The largest zoom from `levels` (ascending) at which a `width` × `height`
 * document fits the room, with its position. Fitting is monotonic (a smaller
 * artwork fits wherever a larger one did), so the levels are bisected. When
 * not even the smallest level fits, an exact fractional zoom is found instead.
 */
export declare function fitInRoom(room: FitRoom, width: number, height: number, levels: readonly number[], cx: number, cy: number): {
    zoom: number;
    x: number;
    y: number;
} | null;
/**
 * Zoom levels a fit may land on (device px per document px, ascending): every
 * multiple of `step` up to `max`, all crisp for pixel art. Below the first the fit is exact.
 * With `step` set to a whole device pixel ratio, document pixels also land on whole CSS
 * pixels, so pointer positions and the zoom label stay whole.
 */
export declare function fitLevels(max: number, step?: number): number[];
