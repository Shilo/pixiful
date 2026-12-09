/**
 * A caching compositor for display. It produces exactly the bytes of
 * `PixelDocument.composite` (test/unit/compositor.test.ts checks this against
 * the frozen reference), and remembers two things between calls so redraws
 * of large documents read less:
 *
 * - **Tile summaries.** For each cel, whether each 64 × 64 tile is empty,
 *   fully opaque or mixed. Empty tiles are skipped, and an opaque tile of a
 *   normal layer at full opacity hides every layer below it in that tile. A frame with one visible
 *   layer needs neither and is composited directly.
 * - **The composite below the active layer.** While the user paints on one
 *   layer, the layers under it do not change, so their composite is kept per
 *   tile and redraws fold only the active layer and the layers above it. A
 *   tile that is not current is filled when a call covers all of it; calls
 *   that cover part of it composite that part directly until those parts add
 *   up to a tile (then filling it costs no more than they did), so a thin
 *   stroke over a cache just rebuilt does not composite whole tiles.
 *
 * Both are invalidated by the document's own change events, precisely: a
 * pixel change marks the tiles it touched, a visibility, opacity or order
 * change is caught by comparing the layer stack, and any other structural
 * change drops everything. Like the viewport, it therefore assumes cel pixels
 * change only through the document's editing API (which emits events); export
 * and other one-off reads should keep using `PixelDocument.composite`.
 */
import { PixelBuffer, type Rect } from "./buffer.js";
import type { PixelDocument } from "./document.js";
/** Tile edge in pixels. */
export declare const COMPOSITOR_TILE = 64;
export declare class Compositor {
    readonly doc: PixelDocument;
    private summaries;
    private below;
    private readonly unsubscribe;
    private width;
    private height;
    constructor(doc: PixelDocument);
    /** Stops listening to the document and frees the caches. */
    dispose(): void;
    /** Forgets every cached summary and composite. */
    reset(): void;
    /**
     * Frees the below-active composite (a 4K one is 33 MB), for a hidden page; the next call with an
     * active layer rebuilds it tile by tile. The tile summaries (1 byte per tile per cel) stay.
     */
    releaseBelow(): void;
    /** True while a below-active composite is held (diagnostics and tests). */
    get holdsBelow(): boolean;
    private onChange;
    /** Marks the tiles of one cel that `rect` touches as changed. */
    invalidate(layerId: string, frameId: string, rect: Rect): void;
    private tilesX;
    /** The state of one tile of a cel, computed on first use. */
    private tileState;
    /**
     * Composites the visible layers of a frame into `out` over `rect` (the whole
     * frame when absent), exactly as `doc.composite(frameId, out, rect)` does.
     * With `activeLayerId`, the composite of the layers below that layer is kept
     * for the next call; pass null while frames change quickly (playback), where
     * keeping it would only cost a copy.
     */
    composite(frameId: string, out: PixelBuffer, rect?: Rect, activeLayerId?: string | null): PixelBuffer;
    /**
     * Composites like `composite` with no active layer, but leaves the below-active composite as it
     * is: for work on other frames (idle prefetch of the neighbors) that must not throw away the
     * cache the strokes on the shown frame use.
     */
    compositeAside(frameId: string, out: PixelBuffer, rect?: Rect): PixelBuffer;
    private run;
    /** Index of the first source at or above the active layer (0 when there is none, or nothing below it). */
    private splitAt;
    /** The below-active cache for these sources, emptied when the frame or the stack under the active layer changed. */
    private belowFor;
    /** Collects sources[from, to) that have pixels in tile t into `out`. */
    private nonEmpty;
}
