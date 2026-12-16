import type { Editor } from "../../editor/editor.js";
export interface ViewportOverlayEntry {
    order: number;
    seq: number;
    /** Drawn under the selection outline (a preview of pixels), not over it. */
    under?: boolean;
    render(v: OverlayFrame): void;
}
/** What an overlay draws with: a saved context plus the transforms of this frame. */
export interface OverlayFrame {
    ctx: CanvasRenderingContext2D;
    /** Device pixels per document pixel. */
    zoom: number;
    dpr: number;
    panX: number;
    panY: number;
    width: number;
    height: number;
}
/**
 * Marks a context so `ink` turns true whenever something may have been drawn on it (own-property
 * wrappers of the drawing calls, installed once per context). Host overlays draw through it too:
 * the façade clears the vector layer over a GPU canvas only when it holds ink.
 */
export declare function inkProbe(ctx: CanvasRenderingContext2D): {
    ink: boolean;
};
/** The view of the frame being drawn, in device px. */
export interface VectorView {
    zoom: number;
    dpr: number;
    panX: number;
    panY: number;
    width: number;
    height: number;
    /** Ruler strip sizes (0 when rulers are off). */
    insetX: number;
    insetY: number;
    showRulers: boolean;
}
export interface VectorStyle {
    /** A theme token from the stage's computed style for this frame. */
    token(name: string, fallback: string): string;
    fontFamily(): string;
}
export declare class VectorPass {
    private readonly editor;
    private overlays;
    /** Marching-ants dash phase (0 or 1). */
    antsOffset: number;
    /** True while a tool draws its own edge for the selection (Generate's results). */
    hideSelection: boolean;
    onHostError: ((err: unknown) => void) | null;
    private edges;
    constructor(editor: Editor);
    /** Adds a host overlay; returns its idempotent disposer (call `changed` to repaint). */
    addOverlay(entry: ViewportOverlayEntry, changed: () => void): () => void;
    clearOverlays(): void;
    draw(ctx: CanvasRenderingContext2D, v: VectorView, style: VectorStyle): void;
    /** Host overlays, in order, each in its own saved context so no state leaks into the next. */
    private drawOverlays;
    /** Accent guide lines along the symmetry axes while mirroring is on. */
    private drawMirrorAxes;
    /**
     * Host sessions: floating pixels that lie outside the piece's write boundary are not in the cel,
     * so they are drawn here, half transparent, to show what would not fit if placed now.
     */
    private drawFloatingOverhang;
    private drawSelection;
    private drawCursor;
    /**
     * Draft rulers. Like a weaving draft's threading strip (above) and
     * treadling strip (beside), each document column and row gets its own
     * cell once cells are big enough to count; the hovered column and row are
     * filled with the "current" color and carry their coordinate.
     */
    private drawRulers;
}
