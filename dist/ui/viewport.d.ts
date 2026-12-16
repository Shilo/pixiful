/**
 * The editor's view of the document: the façade the workspace, the host controller and tests use.
 * It wires focused parts together (src/ui/render/):
 *
 * - `ViewModel`: zoom, pan, fit and device-pixel rounding (no DOM).
 * - `FrameSource`: the 1× JS composite (dirty rectangles only), host display pictures, the playback
 *   cache policy and the onion neighbours (no DOM).
 * - `ViewportInput`: pointer, wheel and pinch input and the host interaction lifecycle.
 * - `RenderBackend`: draws the pixel layer: `webgl2` on its own canvas under the top one (promoted in
 *   an idle task after a Canvas 2D first frame, or adopted at mount from a removed editor's spare
 *   context), `webgpu` likewise (loaded and created asynchronously: the next backend of the chain
 *   draws until it is ready, then it swaps in), or `canvas2d` on the top canvas itself (the
 *   fallback, and the stand-in after a context loss or a too-large document).
 * - `BackendLifecycle`: which backend draws and when it changes (creation, losses, a hidden page,
 *   parking out of view, fit), through one `GpuProvider` per GPU kind.
 * - `VectorPass`: the shared Canvas 2D overlays (ants, mirror axes, host overlays, cursor, rulers).
 *
 * The façade keeps the frame scheduler, the editor subscriptions, the resize and DPR watchers, the
 * per-frame theme read and the DOM contract (`data-view`, `--pixiful-art-*`, `data-art-room`).
 */
import type { Rect } from "../core/index.js";
import type { Editor } from "../editor/editor.js";
import type { FitRoom } from "./fit.js";
import { type RendererPreference } from "./render/backend.js";
import { type ViewportDisplay } from "./render/frame-source.js";
import { type ViewportInteractionBinding } from "./render/input.js";
import { type ViewportOverlayEntry } from "./render/vector.js";
import { ViewModel, type FitMode, type ViewState } from "./render/view-model.js";
export type { ViewportDisplay } from "./render/frame-source.js";
export type { ViewportGesture, ViewportInteractionBinding, ViewportSample } from "./render/input.js";
export type { OverlayFrame, ViewportOverlayEntry } from "./render/vector.js";
export type { BackendKind, RendererPreference } from "./render/backend.js";
/** Test and diagnostic hook on the top canvas: reads composited screen pixels whatever the backend. */
export declare const READ_SCREEN: unique symbol;
export interface ViewportOptions {
    showRulers?: boolean;
    /**
     * Render backend preference. The `?pixiful-renderer=` page parameter overrides it; a
     * `pixiful-renderer` `localStorage` entry replaces only `auto` (or no preference).
     */
    renderer?: RendererPreference;
    /**
     * Names this editor in the page-wide WebGL context registry across its own re-creation (the
     * element's shadow root survives a re-insert), so back-off after an eviction does not take the
     * GPU away from an editor that already had it. Defaults to the canvas.
     */
    contextKey?: object;
}
export declare class Viewport {
    #private;
    private readonly editor;
    readonly canvas: HTMLCanvasElement;
    private readonly stage;
    /** Pixel grid: off by default, so a drawing reads first and per-pixel lines are opt-in. */
    grid: boolean;
    onViewChange: (() => void) | null;
    /**
     * The room (CSS px, stage-relative) the floating chrome leaves for the artwork: the box it stays
     * inside and the groups it stays clear of. Fit and centre place the artwork in it; the canvas
     * itself still spans the whole stage. `ignoreBottom` drops the bottom controls (tiny hosts) and
     * `ignoreSheet` a temporary sheet that may cover the artwork when dodging it leaves too little.
     */
    getRoom: (() => FitRoom) | null;
    onPan: ((dx: number, dy: number) => void) | null;
    /** Called for a quick tap with two or more fingers (touch only). */
    onMultiTap: ((fingers: number) => void) | null;
    /** Called when the canvas is touched during playback (the touch pauses and never paints). */
    onPlaybackTap: (() => void) | null;
    /** Asked on each primary press (mouse, pen or touch): true makes it inert. Panning and pinch still work. */
    inertInput: (() => boolean) | null;
    readonly view: ViewModel;
    private readonly source;
    private readonly vector;
    /** Which backend draws, and when it changes. */
    private readonly life;
    constructor(editor: Editor, canvas: HTMLCanvasElement, stage: HTMLElement, opts?: ViewportOptions);
    /** Device pixels per document pixel. */
    get zoom(): number;
    set zoom(z: number);
    /** The rendered origin, aligned to device pixels for drawing and hit testing. */
    get panX(): number;
    get panY(): number;
    /** Device pixel ratio the canvas is drawn at. */
    get dpr(): number;
    /** Local to this viewport (never saved with the document or sent to a host). */
    get showRulers(): boolean;
    set showRulers(on: boolean);
    get cssZoom(): number;
    get pixelGridReadable(): boolean;
    /**
     * Converts client (CSS) coordinates to document coordinates (fractional, pixel-edge based).
     * `rect` is the canvas's client rect when the caller already has it (one read per event).
     */
    toDoc(clientX: number, clientY: number, rect?: DOMRectReadOnly): {
        x: number;
        y: number;
    };
    /** Converts document coordinates (pixel edges) to client (CSS) coordinates. */
    toClient(x: number, y: number): {
        x: number;
        y: number;
    };
    /** Fit and center the artwork in the clear rectangle left by the panels. */
    fit(mode?: FitMode): void;
    /** Re-fits only if the user has not zoomed or panned themselves. */
    refit(): void;
    /** True when the fitted artwork still clears the chrome it was fitted around (measured now). */
    fitStillClear(): boolean;
    /** Repositions after ruler insets change, preserving the zoom of an adjusted view. */
    center(): void;
    actualSize(): void;
    /** Sets zoom keeping the document point under (ax, ay) device px fixed. */
    setZoom(z: number, ax?: number, ay?: number): void;
    /** The view as zoom (device px per document px), pan (device px) and device pixel ratio. */
    getView(): ViewState;
    /** Restores a view from `getView()`, converting it if the device pixel ratio changed since. */
    setView(v: ViewState): void;
    zoomStep(dir: 1 | -1, ax?: number, ay?: number): void;
    /** Reprojects the stationary pointer after a keyboard zoom changes the view. */
    refreshPointerHover(): void;
    panBy(dx: number, dy: number): void;
    /** Reports a view change to listeners. */
    reportView(): void;
    /** True while a tool draws its own edge for the selection (Generate's results). */
    get hideSelection(): boolean;
    set hideSelection(hide: boolean);
    /** Reports an error thrown by host code (overlay, display, interaction). */
    get onHostError(): ((err: unknown) => void) | null;
    set onHostError(fn: ((err: unknown) => void) | null);
    /** Shows a host picture instead of the source composite, or the source again with null. */
    setDisplay(display: ViewportDisplay | null): void;
    get hasDisplay(): boolean;
    /** Samples the same displayed composite used by the canvas for the filmstrip. */
    sampleDisplay(frameId: string, width: number, height: number): Uint8ClampedArray<ArrayBuffer> | undefined;
    /** Playback mode: hides the onion skin and caches each composited frame until any edit. */
    setPlaying(on: boolean): void;
    /** Ends raster input before a host display or target change, including a deferred touch tap. */
    cancelRasterGesture(): void;
    addOverlay(entry: ViewportOverlayEntry): () => void;
    /** Binds (or with null, unbinds) the active host interaction; any gesture in progress is cancelled. */
    setInteraction(binding: ViewportInteractionBinding | null, reason?: string): void;
    get interactionCursor(): string | null;
    get drawingWithMouse(): boolean;
    get gestureActive(): boolean;
    /** Ends a host gesture in progress with `cancel(reason)`, exactly once. */
    cancelHostGesture(reason: string): void;
    /** Marks a document rectangle (or with null, everything) as changed and schedules a frame. */
    invalidate(rect: Rect | null): void;
    /** Schedules one frame (at most one per animation frame). */
    request(): void;
    /** Draws one frame now: pixel layer through the backend, then the shared vector pass. */
    private draw;
    destroy(): void;
}
