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
    /** Shortest usable longest side, in room units: a rectangle fitting less counts only when none fits more. */
    minimum?: number;
}
/** CSS pixels the artwork's longest side needs to be usable. */
export declare const MIN_ART = 48;
/**
 * The panel-free rectangle to fit the artwork in.
 *
 * With a `target`, the safe area grows from the preferred center (the window's):
 * only the empty rectangles that contain it qualify, so the artwork always
 * covers the center and never escapes to a larger gap beside the panels (tall
 * artwork stays between the top and bottom bars rather than in a taller strip
 * off to one side). Among them, the largest fit wins unless a smaller one
 * lands more than CENTER_PER_PIXEL px nearer the preferred center, in plain
 * distance, for each pixel of its longest side it gives up: a centered
 * placement is not traded for a sliver of size (684 px pinned against the tool
 * rail loses to 683 px centered), and the choice moves smoothly rather than
 * jumping across the window when a panel changes the sizes by a pixel. A panel
 * moves or shrinks the artwork only when it would actually overlap it.
 * Remaining ties go to the larger fit, then the larger area. A rectangle that
 * misses the center competes too, but only when its artwork lands nearer the
 * center than in any rectangle around it: a band ending just short of the
 * center can win by being larger and at least as centered, never a larger gap
 * farther out.
 *
 * Only maximal empty rectangles compete: a part of one would fit smaller
 * artwork at a spot set by unrelated panels' edges. A rectangle is usable when
 * it fits at least MIN_SHARE of the largest fit anywhere, or a longest side of
 * MIN_ROOM_SHARE of the room's shorter side (a 192 px fit between bars in a
 * 400 px tall window is no sliver), and, if anything does, `minimum`. When no usable rectangle contains
 * the center (a panel covers it, or leaves only a sliver around it), the usable
 * rectangle whose artwork lands nearest the center wins instead, a pixel nearer
 * worth four pixels of size, so the artwork hugs that panel rather than
 * moving to a far edge or a taller gap between the bars.
 *
 * Without a target, the largest rectangle wins, equally large ones ranked by how
 * close their center is to the room's.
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
