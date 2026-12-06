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
/** The artwork a safe area is chosen for: its size and the point it prefers to center on. */
export interface FitTarget {
    width: number;
    height: number;
    /** Preferred center; the room's center when omitted. */
    center?: {
        x: number;
        y: number;
    };
    /**
     * The scale the caller will actually use for an exact fit (Fit to whole pixels
     * floors it). It must never decrease as the scale grows. Snapped fits tie
     * only when they are equal.
     */
    snap?: (scale: number) => number;
    /** Room units per CSS pixel (the device pixel ratio when the room is in device pixels); 1 when omitted. */
    pixel?: number;
}
/**
 * The panel-free rectangle to fit the artwork in.
 *
 * With a `target`, the rectangles that fit the artwork largest qualify, so a
 * panel shrinks or moves the artwork only when it would actually overlap it.
 * Fits within NEAR_FIT of the largest, or less than NEAR_PIXELS CSS px short of
 * it on small artwork, are close enough to compete on centering, so a centered
 * placement is not traded for a sliver of size (684 px pinned against the tool
 * rail over 683 px centered, or 73 px squeezed between the top bars of a
 * 320×200 embed over 72 px centered below them). A smaller one wins only by landing more than
 * CENTER_PER_PIXEL px nearer the preferred center, in plain distance, for each
 * pixel of its longest side it gives up; any real gain in size still wins.
 * Remaining ties go to the larger fit, then the larger area. Without a target,
 * the largest rectangle wins, equally large ones ranked by how close their
 * center is to the room's.
 */
export declare function findSafeArea({ bounds: b, obstacles }: FitRoom, target?: FitTarget): Box | null;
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
