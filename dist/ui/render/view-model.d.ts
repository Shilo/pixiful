/**
 * The view transform: zoom, pan, fit, centre and device-pixel rounding. Pure state and math with no
 * DOM, so it runs in unit tests. The `Viewport` façade owns one and feeds it the stage size, the
 * device pixel ratio and the room the floating chrome leaves (in CSS px).
 */
import { type FitRoom } from "../fit.js";
/** Zoom levels in device pixels per document pixel. */
export declare const LEVELS: number[];
export type FitMode = "exact" | "whole-pixels";
export interface ViewState {
    zoom: number;
    panX: number;
    panY: number;
    dpr: number;
    userAdjusted: boolean;
    fitMode: FitMode;
}
/** Ruler sizes in css px: threading strip height and treadling strip width. */
export declare const RULER_Y = 18;
export declare const RULER_X = 26;
/** CSS px: the widest the first-run caption under the artwork gets (its longest text, with room to spare). */
export declare const CAPTION_WIDTH = 320;
export declare function nearestLevel(z: number): number;
export interface ViewModelHooks {
    /** Document size in document pixels. */
    doc(): {
        width: number;
        height: number;
    };
    /** Room (CSS px, stage-relative) the floating chrome leaves for the artwork. */
    getRoom(): FitRoom | null;
    /** The view changed: repaint. */
    changed(): void;
    /** The view changed in a way listeners report (fit, zoom, the first pan). */
    reported(): void;
}
export declare class ViewModel {
    private readonly hooks;
    /** Device pixels per document pixel. */
    zoom: number;
    originX: number;
    originY: number;
    /** Device pixel ratio the canvas is drawn at. */
    dpr: number;
    /** Backing-store size of the canvas in device pixels. */
    width: number;
    height: number;
    /** Local to this viewport (never saved with the document or sent to a host). */
    showRulers: boolean;
    /** True once the user zoomed or panned; until then resizes keep the art fitted. */
    userAdjusted: boolean;
    fitMode: FitMode;
    fitted: boolean;
    /** Room (device px) measured by the last fit or centre; drawing reads it instead of measuring per frame. */
    lastRoom: FitRoom | null;
    private fittedRoom?;
    constructor(hooks: ViewModelHooks);
    /** The rendered origin, aligned to device pixels for drawing and hit testing. */
    get panX(): number;
    get panY(): number;
    get cssZoom(): number;
    get pixelGridReadable(): boolean;
    get insetX(): number;
    get insetY(): number;
    /** Canvas device pixels (relative to the canvas box) to document coordinates (fractional, pixel-edge based). */
    deviceToDoc(dx: number, dy: number): {
        x: number;
        y: number;
    };
    /** Document coordinates (pixel edges) to canvas device pixels. */
    docToDevice(x: number, y: number): {
        x: number;
        y: number;
    };
    /**
     * Applies a new backing size and device pixel ratio. Returns true when the canvas must be resized
     * (and repainted in the same callback). Keeps the centre document point fixed for an adjusted view.
     */
    resize(w: number, h: number, dpr: number): boolean;
    /** Room (device px) for the artwork, clear of rulers and floating chrome. */
    room(): FitRoom;
    /** Fit and center the artwork in the clear rectangle left by the panels. */
    fit(mode?: FitMode): void;
    private get stageCenter();
    /** The artwork as the safe area is chosen for it: centered on the stage, usable at MIN_ART CSS px. */
    private fitTarget;
    private applyFit;
    /** Re-fits only if the user has not zoomed or panned themselves. */
    refit(): void;
    /** Undo and redo can change the canvas size (a resize or crop): a fitted view follows it. */
    followDocSize(): void;
    /** True when the fitted artwork still clears the chrome it was fitted around (measured now). */
    fitStillClear(): boolean;
    /** Repositions after ruler insets change, preserving the zoom of an adjusted view. */
    center(): void;
    /**
     * Device px between the artwork's bottom and the first group or edge below the first-run caption
     * (centred under the artwork, up to CAPTION_WIDTH wide), from the room cached by the last fit.
     */
    roomBelow(dw: number, dh: number): number;
    /** Sets zoom keeping the document point under (ax, ay) device px fixed. Returns false when unchanged. */
    setZoom(z: number, ax?: number, ay?: number): boolean;
    /** The next manual zoom level from the current zoom in a direction, if any. */
    stepLevel(dir: 1 | -1): number | undefined;
    /** The view as zoom (device px per document px), pan (device px) and device pixel ratio. */
    getView(): ViewState;
    /** Restores a view from `getView()`, converting it if the device pixel ratio changed since. */
    setView(v: ViewState): void;
    panBy(dx: number, dy: number): void;
    /** Moves the unrounded origin (device px); the first manual move is reported. */
    panTo(x: number, y: number): void;
}
