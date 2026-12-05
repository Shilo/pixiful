/**
 * Canvas 2D viewport. The document is composited at 1× into an offscreen
 * canvas (only dirty regions are recomposited), then drawn to screen with
 * smoothing disabled at an integer number of device pixels per document
 * pixel, so every pixel is the same size and edges stay crisp.
 */
import { type Rect } from "../core/index.js";
import type { Editor } from "../editor/editor.js";
import { type FitRoom } from "./fit.js";
/** Checker size in artwork pixels, with smaller checks for tiny documents. */
export declare function checkerStep(width: number, height: number): number;
/** Which surface shows through transparent artwork: the editor theme, or a fixed light/dark. */
export type CanvasBackdrop = "theme" | "light" | "dark";
export interface ViewportOptions {
    showRulers?: boolean;
}
/** A pointer sample in both coordinate spaces (see the host API types for the public shape). */
export interface ViewportSample {
    documentX: number;
    documentY: number;
    clientX: number;
    clientY: number;
    pointerId: number;
    pointerType: string;
    button: number;
    buttons: number;
    pressure: number;
    shiftKey: boolean;
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    timeStamp: number;
}
export interface ViewportGesture {
    update(samples: readonly ViewportSample[]): void;
    commit(sample: ViewportSample): void;
    cancel(reason: string): void;
}
/** A host interaction bound to the viewport (the controller supplies `begin`/`hover` wrappers). */
export interface ViewportInteractionBinding {
    begin(sample: ViewportSample): ViewportGesture | undefined;
    hover?(sample: ViewportSample | null): void;
    cursor?: string;
}
/** Host-supplied picture shown instead of the default source composite. */
export interface ViewportDisplay {
    render(frameId: string): {
        width: number;
        height: number;
        data: Uint8ClampedArray | Uint8Array;
    };
}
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
export declare class Viewport {
    private readonly editor;
    readonly canvas: HTMLCanvasElement;
    private readonly stage;
    /** Device pixels per document pixel. */
    zoom: number;
    /** Device-pixel position of the document origin inside the canvas. */
    panX: number;
    panY: number;
    /** Pixel grid: off by default, so a drawing reads first and per-pixel lines are opt-in. */
    grid: boolean;
    /** Local to this viewport (never saved with the document or sent to a host). */
    backdrop: CanvasBackdrop;
    showRulers: boolean;
    onViewChange: (() => void) | null;
    /**
     * The room (CSS px, stage-relative) the floating chrome leaves for the artwork: the box it stays
     * inside and the groups it stays clear of. Fit and centre place the artwork in it; the canvas
     * itself still spans the whole stage. `ignoreBottom` drops the bottom controls (tiny hosts) and
     * `ignoreSheet` a temporary sheet that may cover the artwork when dodging it leaves too little.
     */
    getRoom: ((ignoreBottom?: boolean, ignoreSheet?: boolean) => FitRoom) | null;
    onPan: ((dx: number, dy: number) => void) | null;
    private ctx;
    private comp;
    private compCanvas;
    private compCtx;
    private compImage;
    private onionCanvas;
    /** During playback: onion skin is suppressed and composited frames are cached (bounded). */
    private playCache;
    private static readonly PLAY_CACHE_BYTES;
    /** Playback mode: hides the onion skin and caches each composited frame until any edit. */
    setPlaying(on: boolean): void;
    /** Device pixel ratio the canvas is drawn at. */
    dpr: number;
    private frameReq;
    private dirtyAll;
    private dirtyRect;
    private antsOffset;
    private antsTimer;
    private ro;
    private pointers;
    /** True while a pen's eraser end (or eraser button) drives a temporary Eraser. */
    private penEraser;
    private panning;
    private middleClick;
    private pinch;
    /**
     * A touch gesture with two or more fingers that has not moved yet: when every
     * finger lifts quickly it was a tap (two fingers undo, three redo).
     */
    private multiTap;
    /** Called for a quick tap with two or three fingers (touch only). */
    onMultiTap: ((fingers: number) => void) | null;
    private drawingPointer;
    /** Pointer type of the stroke in progress (a pen owns the canvas until it lifts). */
    private drawingType;
    /** Room (device px) measured by the last fit or centre; drawing reads it instead of measuring per frame. */
    private lastRoom;
    /** A one-finger Fill or Eyedropper tap waits for pointer-up, so a second finger can still claim a pinch. */
    private pendingTap;
    private fitted;
    private lastZoom;
    /** True once the user zoomed or panned; until then resizes keep the art fitted. */
    private userAdjusted;
    private disposers;
    private dprCleanup;
    /** Host presentation: when set, the canvas shows this picture instead of the source composite. */
    private display;
    private overlays;
    private interaction;
    private hostGesture;
    /** Called when the canvas is touched during playback (the touch pauses and never paints). */
    onPlaybackTap: (() => void) | null;
    /** Reports an error thrown by host code (overlay, display, interaction). */
    onHostError: ((err: unknown) => void) | null;
    constructor(editor: Editor, canvas: HTMLCanvasElement, stage: HTMLElement, opts?: ViewportOptions);
    /** Sets the transparency backdrop for this viewport only and repaints. */
    setBackdrop(mode: CanvasBackdrop): void;
    get cssZoom(): number;
    get pixelGridReadable(): boolean;
    private get insetX();
    private get insetY();
    /** Converts client (CSS) coordinates to document coordinates (fractional, pixel-edge based). */
    toDoc(clientX: number, clientY: number): {
        x: number;
        y: number;
    };
    /** Converts document coordinates (pixel edges) to client (CSS) coordinates. */
    toClient(x: number, y: number): {
        x: number;
        y: number;
    };
    /** Shows a host picture instead of the source composite, or the source again with null. */
    setDisplay(display: ViewportDisplay | null): void;
    /** Ends raster input before a host display or target change, including a deferred touch tap. */
    cancelRasterGesture(): void;
    get hasDisplay(): boolean;
    /** Samples the same displayed composite used by the canvas for the filmstrip. */
    sampleDisplay(frameId: string, width: number, height: number): Uint8ClampedArray<ArrayBuffer> | undefined;
    private displayPicture;
    addOverlay(entry: ViewportOverlayEntry): () => void;
    /** Binds (or with null, unbinds) the active host interaction; any gesture in progress is cancelled. */
    setInteraction(binding: ViewportInteractionBinding | null, reason?: string): void;
    get interactionCursor(): string | null;
    get gestureActive(): boolean;
    /** Ends a host gesture in progress with `cancel(reason)`, exactly once. */
    cancelHostGesture(reason: string): void;
    private safe;
    private sample;
    private resize;
    /** Room (device px) for the artwork, clear of rulers and floating chrome. */
    private room;
    /** The point the artwork is centred on: the middle of the room's bounds. */
    private static middle;
    /**
     * Largest crisp zoom at which the whole document clears the chrome, as near the centre as it can
     * sit. A group that opens away from the artwork leaves it where it was.
     */
    fit(ignoreBottom?: boolean): void;
    /** Re-fits only if the user has not zoomed or panned themselves. */
    refit(): void;
    /** True when the fitted artwork still clears the chrome it was fitted around (measured now). */
    fitStillClear(): boolean;
    /** Set when the last fit had to overlap the bottom controls (tiny hosts); centring uses the same area. */
    private fitOverBottom;
    /** Set when the last fit let a temporary sheet cover the artwork; centring uses the same area. */
    private fitOverSheet;
    /** Places the artwork at the current zoom where it clears the chrome nearest the centre. */
    center(): void;
    /**
     * Device px between the artwork's bottom and the first group or edge below the first-run caption
     * (centred under the artwork, up to CAPTION_WIDTH wide), from the room cached by the last fit.
     */
    private roomBelow;
    actualSize(): void;
    /** Sets zoom keeping the document point under (ax, ay) device px fixed. */
    setZoom(z: number, ax?: number, ay?: number): void;
    /** The view as zoom (device px per document px), pan (device px) and device pixel ratio. */
    getView(): {
        zoom: number;
        panX: number;
        panY: number;
        dpr: number;
        userAdjusted: boolean;
    };
    /** Restores a view from `getView()`, converting it if the device pixel ratio changed since. */
    setView(v: {
        zoom: number;
        panX: number;
        panY: number;
        dpr: number;
        userAdjusted: boolean;
    }): void;
    zoomStep(dir: 1 | -1, ax?: number, ay?: number): void;
    panBy(dx: number, dy: number): void;
    private allocComposite;
    invalidate(rect: Rect | null): void;
    request(): void;
    private updateComposite;
    private onion;
    private draw;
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
    private syncAnts;
    private input;
    private invalidatePendingTap;
    private bindInput;
    private pinchAccum;
    /** Computed style of the stage for the frame being drawn. */
    private css;
    private token;
    destroy(): void;
}
