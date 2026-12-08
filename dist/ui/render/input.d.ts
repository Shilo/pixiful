/**
 * Pointer, wheel and pinch input on the top `.stage canvas`, plus the host interaction lifecycle.
 * Turns events into document coordinates through the façade's `toDoc` and routes them to the
 * editor, the view model or the bound host interaction. Draws nothing.
 */
import type { Editor } from "../../editor/editor.js";
import { type ViewModel } from "./view-model.js";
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
/** What the input router needs from the `Viewport` façade. */
export interface InputOwner {
    readonly canvas: HTMLCanvasElement;
    readonly view: ViewModel;
    request(): void;
    /** Reports a view change to listeners (`onViewChange`). */
    reportView(): void;
    fit(): void;
    setZoom(z: number, ax?: number, ay?: number): void;
    zoomStep(dir: 1 | -1, ax?: number, ay?: number): void;
    panBy(dx: number, dy: number): void;
    /** `rect`: the canvas's client rect, when the caller has already read it. */
    toDoc(clientX: number, clientY: number, rect?: DOMRectReadOnly): {
        x: number;
        y: number;
    };
    readonly onMultiTap: ((fingers: number) => void) | null;
    readonly onPlaybackTap: (() => void) | null;
    readonly onHostError: ((err: unknown) => void) | null;
}
export declare class ViewportInput {
    private readonly owner;
    private readonly editor;
    private pointers;
    private hoverClient;
    /** True while a pen's eraser end (or eraser button) drives a temporary Eraser. */
    private penEraser;
    private panning;
    private middleClick;
    private pinch;
    /**
     * A touch gesture with two or more fingers that has not moved yet: when every
     * finger lifts quickly it was a tap (two fingers undo, three redo, four toggle zen mode).
     */
    private multiTap;
    private drawingPointer;
    /** Pointer type of the stroke in progress (a pen owns the canvas until it lifts). */
    private drawingType;
    /** A one-finger Fill or Eyedropper tap waits for pointer-up, so a second finger can still claim a pinch. */
    private pendingTap;
    private interaction;
    private hostGesture;
    private pinchAccum;
    private disposers;
    constructor(owner: InputOwner, editor: Editor);
    /** Ends raster input before a host display or target change, including a deferred touch tap. */
    cancelRasterGesture(): void;
    /** Binds (or with null, unbinds) the active host interaction; any gesture in progress is cancelled. */
    setInteraction(binding: ViewportInteractionBinding | null, reason?: string): void;
    get interactionCursor(): string | null;
    get gestureActive(): boolean;
    /** True while a pointer gesture is under way: a stroke, a host gesture, a pan or a pinch. */
    get busy(): boolean;
    /** Called once input is no longer `busy` after a pointer ends (the façade's deferred swaps). */
    onIdle: (() => void) | null;
    /**
     * Receives the document cell the pointer is predicted to reach by the next frame
     * (PointerEvent.getPredictedEvents), or null: the brush cursor and footprint preview only.
     * Painted pixels and `editor.hover` always use the real events.
     */
    onPredict: ((cell: {
        x: number;
        y: number;
    } | null) => void) | null;
    private predicted;
    /**
     * Runs after the stroke's own work on every move, so it is kept short: only a brush cursor shows
     * the prediction (other tools skip the browser call), only the last predicted event is read, and
     * a prediction of the hovered cell counts as none.
     */
    private predict;
    /** Ends a host gesture in progress with `cancel(reason)`, exactly once. */
    cancelHostGesture(reason: string): void;
    clearMiddleClick(): void;
    /** A new document drops a deferred touch tap. */
    clearPendingTap(): void;
    /** Reprojects the stationary pointer after a keyboard zoom changes the view. */
    refreshPointerHover(): void;
    invalidatePendingTap(): void;
    destroy(): void;
    private safe;
    private sample;
    private input;
    /**
     * The canvas's client rect, read once per event handled here: a move converts each coalesced
     * sample, the prediction and the hover, and a read after the handler's own DOM writes (the
     * status coordinates) would force a layout. Outside a handler every call reads afresh.
     */
    private rect;
    private handling;
    private canvasRect;
    private toDoc;
    private bind;
    /** The zoom when a Safari trackpad pinch began (null: none, or a touch pinch the pointers handle). */
    private gestureZoom;
}
