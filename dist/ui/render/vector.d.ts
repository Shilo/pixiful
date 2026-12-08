import type { Editor } from "../../editor/editor.js";
export interface ViewportOverlayEntry {
    order: number;
    seq: number;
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
/** The view of the frame being drawn, in device px. */
/**
 * How long a predicted cursor position is drawn after the event it came from: about one frame, so
 * the cursor settles on the real position once the pointer stops.
 */
export declare const PREDICTION_TTL_MS = 24;
/**
 * Marks a context so `ink` turns true whenever something may have been drawn on it (own-property
 * wrappers of the drawing calls, installed once per context). Host overlays draw through it too:
 * the façade clears the vector layer over a GPU canvas only when it holds ink.
 */
export declare function inkProbe(ctx: CanvasRenderingContext2D): {
    ink: boolean;
};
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
    onHostError: ((err: unknown) => void) | null;
    private edges;
    /**
     * The cell the pointer is predicted to reach (getPredictedEvents), drawn in place of the hovered
     * cell by the brush cursor and footprint preview only, with the hover and view it was made for
     * and when (`performance.now()`).
     */
    private prediction;
    constructor(editor: Editor);
    /** The predicted cell (null: none, the cursor is on the hovered cell). */
    get predicted(): {
        x: number;
        y: number;
    } | null;
    /** Records a prediction made from the pointer event that set the current hover (null clears it). */
    predict(cell: {
        x: number;
        y: number;
    } | null, v: Pick<VectorView, "panX" | "panY" | "zoom">, now: number): void;
    /**
     * Drops a prediction the hover or the view has moved away from: a keyboard crosshair, a zoom or
     * pan, a refreshed hover. Returns true when it dropped one.
     */
    dropStalePrediction(v: Pick<VectorView, "panX" | "panY" | "zoom">): boolean;
    /**
     * The cell the brush cursor is drawn on: the prediction while it is current and at most
     * `PREDICTION_TTL_MS` old (so the cursor settles on the real position once the pointer stops),
     * else the hovered cell.
     */
    cursorCell(v: Pick<VectorView, "panX" | "panY" | "zoom">, now: number): {
        x: number;
        y: number;
    } | null;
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
