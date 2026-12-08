/**
 * Canvas 2D backend: draws the pixel layer on the top `.stage canvas` itself (one opaque canvas,
 * so the DOM and the overlay context are unchanged). The artwork is uploaded with `putImageData`
 * into a 1× offscreen canvas and drawn with smoothing disabled.
 *
 * Everything under the artwork (bed, artboard shadow, checker, onion) is cached in an offscreen
 * "base" canvas once a second frame shows the same view, size, theme values and onion. Later frames
 * blit it, then draw the artwork, grid and edge: hover, ants, cursor, host overlays and strokes skip
 * the shadow blur and the checker. The first frame of a view paints those layers straight onto the
 * screen: blitting a freshly painted screen-sized canvas cost 6–15 ms in WebKit (the source is
 * rasterized and copied at the blit), twice in a cold mount, and pans paint a new view each frame.
 * A `lean` backend (the WebGL 2 stand-in) draws every frame that way and keeps no screen-sized cache.
 * Caching the artwork too was measured: it only helps overlay-only frames, and repainting just a
 * dirty rectangle of it is not exact at fractional zoom (a clipped, scaled drawImage can sample the
 * neighbouring texel), so outside the strip path below the artwork is drawn whole.
 * Results: docs/research/stack-refactor/10-render-seam.md and 17-render-lifecycle.md.
 *
 * Exactness at fractional zoom >= 1: a scaled `drawImage` may paint a device pixel whose center
 * falls on a texel edge with the neighboring texel, so the pixel shown is not always the pixel a
 * click hits. There the artwork (and the onion) are drawn in strips instead (`StripMap`): each
 * visible document column, one texel wide, is stretched to the integer device columns the
 * hit-testing formula `floor((device + 0.5 - pan) / zoom)` gives it, into an intermediate canvas;
 * then each document row of that is stretched to its device rows. A one-texel source scaled to
 * whole device pixels has no edge to round, so every device pixel shows exactly its document pixel,
 * as on the GPU backends. The result is cached in a screen-sized canvas and redrawn only where the
 * artwork changed (a stroke redraws the strips it touched) or when the view changes. Below zoom 1 a
 * device pixel shows one of several document pixels anyway, and integer zoom is exact already.
 * Each strip is a `drawImage`, so strips are used only while at most `STRIP_MAX_RUNS` columns plus
 * rows are visible (a full redraw then stays near 1.5 ms); larger views keep the scaled drawImage.
 * Results: docs/research/stack-refactor/17-render-lifecycle.md.
 */
import type { Rect } from "../../core/index.js";
import type { OnionLayer, RenderBackend } from "./backend.js";
import { type FramePlan } from "./plan.js";
/** True when a plan's artwork is drawn in exact strips: fractional zoom of at least 1. */
export declare function stripZoom(zoom: number): boolean;
/**
 * The most visible document columns plus rows drawn in strips. Each is one `drawImage`, 5–7 µs
 * of raster in Chromium at an HD screen: 2000 strips added 14 ms to a full redraw, 465 added
 * 3.3 ms, 241 nothing measurable. 256 keep a full redraw within the 1.5 ms budget and cover a
 * fitted document up to 128 × 128. Beyond it the scaled `drawImage` is used (inexact by up to one
 * device pixel at pixel boundaries). Measured in 17-render-lifecycle.md.
 */
export declare const STRIP_MAX_RUNS = 256;
/** True when `plan` is drawn in exact strips (fractional zoom >= 1 and few enough strips). */
export declare function useStrips(plan: FramePlan): boolean;
/**
 * The device columns and rows of each visible document column and row under the hit-testing
 * formula, as runs: document column `c0 + i` covers device columns `[x[i], x[i + 1])`, row
 * `r0 + j` device rows `[y[j], y[j + 1])`.
 */
export declare class StripMap {
    c0: number;
    c1: number;
    r0: number;
    r1: number;
    x: Int32Array;
    y: Int32Array;
    constructor(plan: FramePlan);
    /** True when the map is for this view. */
    static same(a: FramePlan | null, b: FramePlan): boolean;
}
export declare class Canvas2DBackend implements RenderBackend {
    private readonly canvas;
    /** Creates offscreen canvases (a seam for DOM-free tests). */
    private readonly makeCanvas;
    readonly kind: "canvas2d";
    readonly sharesTopCanvas = true;
    onLost: (() => void) | null;
    onRestored: (() => void) | null;
    private readonly ctx;
    private readonly comp;
    private readonly compCtx;
    private compImage;
    private onion;
    private kept;
    /**
     * The cached layers under the artwork, the plan they were last painted for (null: repaint) and
     * whether `base` holds them (else they were painted straight onto the screen).
     */
    private readonly base;
    private readonly baseCtx;
    private basePlan;
    private baseCached;
    private onionChanged;
    private readonly offs;
    /**
     * Exact strip drawing (fractional zoom >= 1): the map and the view it is for, the screen-sized
     * artwork drawn in strips, the intermediate canvas of the column pass, and what of the artwork
     * changed since the strips were drawn (null: nothing).
     */
    private strips;
    private stripPlan;
    private exact;
    private inter;
    private artDirty;
    /** Disables strip drawing (the measured fallback and the old path, for comparisons). */
    stripsEnabled: boolean;
    /**
     * Draws every frame as a new view is drawn, straight onto the top canvas, and the strips without
     * their `exact` cache: no screen-sized cache is allocated. Set while this backend stands in for
     * WebGL 2 (`lifecycle.ts`), whose promotion follows within a few frames; cleared once it may draw
     * on. Chromium on Windows keeps a freed canvas's video memory counted in the GPU process, so caches
     * a stand-in allocated for its few frames would stay counted after the promotion
     * (docs/research/stack-refactor/18-before-after.md, "Blank editor GPU memory").
     */
    lean: boolean;
    constructor(canvas: HTMLCanvasElement, 
    /** Creates offscreen canvases (a seam for DOM-free tests). */
    makeCanvas?: () => HTMLCanvasElement);
    private forget;
    /** Frees the strip canvases (integer zoom, zoom below 1, destroy). */
    private freeStrips;
    /** The strip map of this view and the canvas of its column pass (strip-tall). */
    private mapStrips;
    /** Brings the strip-drawn artwork in `exact` up to date: all of it after a view change, else what changed. */
    private updateStrips;
    resize(width: number, height: number): void;
    setArt(bytes: Uint8ClampedArray, width: number, height: number): void;
    uploadArt(rect: Rect | null): void;
    /** The artwork changed in `rect` (null: all of it): the strips redraw it on the next frame. */
    private markArt;
    setOnion(layers: readonly OnionLayer[] | null): void;
    keepFrame(id: string): boolean;
    showFrame(id: string): boolean;
    dropFrames(): void;
    drawPixels(plan: FramePlan): void;
    /** Bed, artboard shadow, checker and onion (in `strips` when given): everything under the artwork. */
    private paintBase;
    /**
     * Artwork, pixel grid and edge hairline. `art` is the strip-drawn `exact` canvas (copied 1:1), or
     * the strips to draw the artwork with straight onto `ctx`, or null (a scaled drawImage).
     */
    private paintTop;
    vectorContext(): CanvasRenderingContext2D;
    destroy(): void;
}
