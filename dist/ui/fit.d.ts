/** Rectangle geometry shared by panel docking and artwork fitting. */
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
 * relative measure on both axes. The free positions form a union of
 * rectangles, so the nearest one has each coordinate either at the ideal value
 * or on one of the edges an obstacle or the bounds impose: those are the only
 * candidates tried.
 */
export declare function place(room: FitRoom, w: number, h: number, cx: number, cy: number): {
    x: number;
    y: number;
} | null;
/** Pick a clear rectangle by the artwork it can hold, then center inside it. */
export declare function fitInSafeArea({ bounds: b, obstacles }: FitRoom, width: number, height: number, maxZoom?: number): {
    zoom: number;
    x: number;
    y: number;
    area: Box;
} | null;
