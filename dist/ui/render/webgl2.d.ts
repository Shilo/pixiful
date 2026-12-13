/**
 * WebGL 2 backend. The lifecycle (`lifecycle.ts`) creates it in an idle task after a Canvas 2D first
 * frame, because a first context is slow to create in some engines, or at mount when a removed
 * editor's spare context can be adopted (about 1 ms). One full-screen triangle paints the whole
 * pixel layer: bed, analytic artboard shadow, checker, onion, artwork, pixel grid and edge hairline.
 * The vector overlays stay on the top canvas, which becomes transparent above this one.
 *
 * Exactness: the composite is uploaded as straight RGBA8 (not sRGB) with no premultiplication and
 * no color conversion, read with `texelFetch` and written to an opaque (`alpha: false`) drawing
 * buffer, and `mix(base, art, 1.0)` is the art color, so opaque artwork reaches the screen byte for
 * byte. The document pixel under each device pixel comes from lookup tables computed in JS with the
 * hit-testing formula `floor((device + 0.5 - pan) / zoom)`, so the pixel painted is the pixel a
 * click hits at every zoom (Canvas 2D's scaled `drawImage` can pick a neighbour at fractional zoom).
 *
 * Its canvas sits in a closed shadow root of an `aria-hidden`, `pointer-events: none` layer after
 * the top canvas, so `.stage canvas` still names only the input canvas. Results:
 * docs/research/stack-refactor/11-webgl2-backend.md.
 */
import type { Rect } from "../../core/index.js";
import { type BackendHost, type ContextRegistry, type GpuBackend, type GpuProvider, type OnionLayer } from "./backend.js";
import { type FramePlan } from "./plan.js";
export interface WebGL2Options {
    /** Refuse software rendering (`failIfMajorPerformanceCaveat`): true for `auto`. */
    refuseCaveat: boolean;
    registry: ContextRegistry;
    /** The document size the backend must be able to show. */
    docWidth: number;
    docHeight: number;
    /** Names the editor across re-created backends, for the registry's back-off (default: this backend). */
    key?: object;
    /** The editor is in view: it may take over a slot kept for an editor scrolled away (default true). */
    inView?: boolean;
}
export declare class WebGL2Backend implements GpuBackend {
    #private;
    readonly kind: "webgl2";
    readonly sharesTopCanvas = false;
    onLost: (() => void) | null;
    onRestored: (() => void) | null;
    readonly maxTextureSize: number;
    private readonly layer;
    /** The context or device was lost: it draws nothing until restored (WebGL 2) or replaced. */
    lost: boolean;
    /** `vector` gets the top canvas's 2D context (taken on first use, so the façade sets its attributes). */
    constructor(host: BackendHost, vector: () => CanvasRenderingContext2D, opts: WebGL2Options);
    fits(width: number, height: number): boolean;
    fitsScreen(width: number, height: number): boolean;
    resize(width: number, height: number): void;
    setVisible(on: boolean): void;
    setArt(bytes: Uint8ClampedArray, width: number, height: number): void;
    uploadArt(rect: Rect | null): void;
    setOnion(layers: readonly OnionLayer[] | null): void;
    keepFrame(id: string): boolean;
    showFrame(id: string): boolean;
    dropFrames(): void;
    drawPixels(plan: FramePlan): void;
    /** Draws the last plan to the canvas again and reads it back in this same task, as presented (tests). */
    readPresented(x: number, y: number, width: number, height: number): Uint8Array;
    readPixels(x: number, y: number, width: number, height: number): Uint8Array;
    vectorContext(): CanvasRenderingContext2D;
    /**
     * Frees the context, or with `keep` (an editor removed; see `webgl2Provider`) keeps it for the
     * next editor (see `keepSpare`) when it works and has its program built, unless the page is hidden
     * (a hidden page frees its GPU memory), one is kept already, or its canvas stands by hidden
     * (shrunk to 1 × 1 under Canvas 2D, for a screen too large for it).
     */
    destroy(keep?: boolean): void;
}
/**
 * How long (ms) the context of a removed editor stays spare. Creating a context and building the
 * program, then losing the context on removal, cost about 3.3 ms of main thread per editor in
 * Chromium on Windows (getContext 1.7, link 0.9, loseContext 0.7); an editor mounted within this
 * time takes the spare instead (hosts like PixelDoll mount editors on demand).
 * docs/research/stack-refactor/18-before-after.md, "WebGL 2 warm mount".
 */
export declare const SPARE_CONTEXT_MS = 5000;
/** Loses the spare context now and frees its slot (its timeout, a hidden page, tests). */
export declare function releaseSpareContext(): void;
/**
 * WebGL 2 for one editor (`key` names it in the page-wide registry). It owns the spare and
 * reservation policy: only a removed editor's context may be kept spare; a parked editor's slot
 * is reserved for its return (before the context is freed, so the slot is never free in between);
 * a suspended editor, and a stand-in that WebGPU or Canvas 2D replaced, keep nothing.
 */
export declare function webgl2Provider(host: BackendHost, vector: () => CanvasRenderingContext2D, refuseCaveat: boolean, key: object): GpuProvider<"webgl2", GpuBackend>;
