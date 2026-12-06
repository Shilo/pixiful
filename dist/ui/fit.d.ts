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
/** Largest panel-free rectangle, with equally large candidates ranked by proximity to center. */
export declare function findSafeArea({ bounds: b, obstacles }: FitRoom): Box | null;
/** Largest scale that fits both axes without changing the document's aspect ratio. */
export declare function fitScale(area: Box, width: number, height: number): number;
/** Place a fitted size as close to the preferred center as the area allows. */
export declare function positionInArea(area: Box, width: number, height: number, center?: {
    x: number;
    y: number;
}): {
    x: number;
    y: number;
};
/** Fit and place artwork in a chosen area at or below the supplied scale. */
export declare function fitInArea(area: Box, width: number, height: number, maxZoom?: number): {
    zoom: number;
    x: number;
    y: number;
};
