/**
 * The render backend seam. A backend draws the pixel layer (see `FramePlan`); the vector overlays
 * (floating overhang, selection ants, mirror axes, host overlays, cursor, rulers) are one shared
 * Canvas 2D pass on the top `.stage canvas`, which stays the input, focus and `role="application"`
 * element whatever the backend.
 *
 * - `canvas2d` draws the pixel layer on that same top canvas (one opaque canvas, DOM unchanged).
 * - A GPU backend (`webgl2`, `webgpu`) owns a second canvas inserted after the top one under
 *   `.stage` (inside an `aria-hidden` layer with `pointer-events: none` and a lower z-index); the top
 *   canvas then becomes a transparent vector layer that the façade clears each frame.
 *
 * The JS composite (`FrameSource`) stays the source of truth for every pixel: a backend only
 * receives straight-alpha RGBA bytes and never sends any back, so a lost context is rebuilt by
 * re-uploading everything.
 */
import type { Rect } from "../../core/index.js";
import type { FramePlan } from "./plan.js";
export type BackendKind = "canvas2d" | "webgl2" | "webgpu";
/** What a host or test asks for; `auto` picks the best backend this page supports. */
export type RendererPreference = "auto" | BackendKind;
export declare const RENDERER_PREFERENCES: readonly RendererPreference[];
/** One onion neighbour: the composited frame (straight RGBA, document size) and its opacity. */
export interface OnionLayer {
    bytes: Uint8ClampedArray;
    alpha: number;
}
export interface RenderBackend {
    readonly kind: BackendKind;
    /**
     * True when the backend draws on the top canvas itself, so the vector pass draws over its pixels
     * in the same context. False when it owns a canvas under the top one.
     */
    readonly sharesTopCanvas: boolean;
    /** Called by the backend when it loses its context (drawing is a no-op until `restored`). */
    onLost: (() => void) | null;
    /** Called by the backend once it can draw again; the façade re-uploads everything. */
    onRestored: (() => void) | null;
    /** Sizes the drawing surface in device px. A synchronous `drawPixels` must follow in the same task. */
    resize(width: number, height: number): void;
    /**
     * Binds the artwork: `bytes` is the full straight-alpha RGBA composite (document size) that later
     * uploads read from. Drops any previous artwork and kept frames.
     */
    setArt(bytes: Uint8ClampedArray, width: number, height: number): void;
    /** Uploads the bound composite: the whole of it (null) or one dirty rectangle. */
    uploadArt(rect: Rect | null): void;
    /** Onion neighbours drawn under the artwork, in order; null clears them. */
    setOnion(layers: readonly OnionLayer[] | null): void;
    /** Playback cache: keeps the uploaded artwork under `id`. Returns false when it cannot. */
    keepFrame?(id: string): boolean;
    /** Playback cache: shows a kept frame as the artwork. Returns false when `id` is not kept. */
    showFrame?(id: string): boolean;
    /** Playback cache: drops every kept frame. */
    dropFrames?(): void;
    /**
     * Draws the pixel layer for this plan with the artwork and onion as last uploaded. Called every
     * frame on the shared canvas; a backend with its own canvas may skip a frame whose plan and
     * uploads are unchanged. A backend may cache whatever the plan's values leave unchanged.
     */
    drawPixels(plan: FramePlan): void;
    /** The context the shared vector pass draws on (the top canvas). */
    vectorContext(): CanvasRenderingContext2D;
    destroy(): void;
}
/** A backend that owns a canvas under the top one (`sharesTopCanvas` false). */
export interface GpuBackend extends RenderBackend {
    /** True when a document of this size fits its maximum texture size. */
    fits(width: number, height: number): boolean;
    /**
     * True when a screen (drawing buffer) of this many device px fits: within the maximum texture
     * and viewport size, and not clamped by the browser when last sized.
     */
    fitsScreen(width: number, height: number): boolean;
    /** Shows its canvas, or hides it and frees its screen-sized buffer while Canvas 2D stands in. */
    setVisible(on: boolean): void;
    /**
     * Draws the last plan again into an offscreen buffer (nothing new is presented) and reads device
     * pixels of the pixel layer (opaque RGBA, top row first). For the test and diagnostic readback;
     * WebGPU can only read back asynchronously.
     */
    readPixels(x: number, y: number, width: number, height: number): Uint8Array | Promise<Uint8Array>;
    /**
     * Draws the last plan to its canvas again and reads the canvas itself back in the same task (through
     * the canvas format, alpha mode and color space, unlike `readPixels`). For tests.
     */
    readPresented(x: number, y: number, width: number, height: number): Uint8Array;
    /** The context or device was lost (it draws nothing). */
    readonly lost: boolean;
}
/** Why a GPU backend is released: the editor was removed, parked, suspended, or another backend replaced it. */
export type ReleaseReason = "remove" | "park" | "suspend" | "replaced";
/**
 * Creates and releases the GPU backends of one kind for one editor (`BackendLifecycle` in
 * `lifecycle.ts`): what a released backend leaves behind (a spare WebGL context, a reserved slot, the
 * shared WebGPU device) is the provider's policy. `C` is the backend (WebGL 2, created synchronously)
 * or a promise of it (WebGPU).
 */
export interface GpuProvider<K extends "webgl2" | "webgpu", C> {
    readonly kind: K;
    /** Creates a backend for a document of this size; throws (or rejects with) `BackendRefused`. */
    create(docWidth: number, docHeight: number, inView: boolean): C;
    /** Frees `gpu` (created by this provider) for `why`. */
    release(gpu: GpuBackend, why: ReleaseReason): void;
    /** Ends the slot kept for this editor while it was parked (WebGL 2). */
    unreserve?(): void;
    /** Calls `retry` whenever a slot is freed, until the returned function is called (WebGL 2's page budget). */
    waitForSlot?(retry: () => void): () => void;
}
export interface BackendHost {
    /** The top `.stage canvas`: input, focus, `data-view`, and the vector layer. */
    canvas: HTMLCanvasElement;
    stage: HTMLElement;
}
/** Backends built into this version. */
export declare const AVAILABLE_BACKENDS: readonly BackendKind[];
/** Why a GPU backend was not used. */
export type Refusal = "unsupported" | "caveat" | "texture-size" | "screen-size" | "budget" | "lost";
/** Thrown when a GPU backend cannot be used here; the façade uses the next backend of its chain. */
export declare class BackendRefused extends Error {
    readonly kind: BackendKind;
    readonly reason: Refusal;
    constructor(kind: BackendKind, reason: Refusal);
}
/**
 * The fallback chain for a preference: `auto` gives the auto order; an explicit backend gives itself
 * and what follows it in `webgpu → webgl2 → canvas2d`; limited to the `available` backends and
 * always ending with `canvas2d`.
 */
export declare function backendChain(preference?: RendererPreference, available?: readonly BackendKind[]): BackendKind[];
/**
 * The backend to use for a preference: the first of its chain that `refuse` does not refuse
 * (`refuse` returns why a backend cannot be used now, or null). Canvas 2D is never refused.
 */
export declare function chooseBackend(preference?: RendererPreference, refuse?: (kind: BackendKind) => Refusal | null, available?: readonly BackendKind[]): BackendKind;
/**
 * How an editor starts, given the backend it could create synchronously (`now`: WebGL 2 or Canvas 2D,
 * the first of its chain without WebGPU): true when it should also create WebGPU in the background
 * and swap to it once its device is ready. An explicit `webgpu` always does; `auto` only when WebGL 2
 * was refused. `hasWebGPU` is false where the browser has no `navigator.gpu`.
 */
export declare function wantsWebGPU(preference: RendererPreference, now: BackendKind, hasWebGPU: boolean, available?: readonly BackendKind[]): boolean;
/**
 * The asynchronous creation of a backend that swaps in when ready (WebGPU). Each `start` gets a
 * ticket; `cancel` (page hidden, editor removed, a newer start) voids it, so a backend that arrives
 * late is destroyed instead of shown. Never waits for the GPU itself.
 */
export declare class PendingBackend<T extends {
    destroy(): void;
}> {
    private ticket;
    /** True while a creation is in flight. */
    pending: boolean;
    /**
     * Starts `create`. `ready` gets the backend unless the ticket was voided (then it is destroyed);
     * `failed` gets the error of a creation that was not voided.
     */
    start(create: () => Promise<T>, ready: (backend: T) => void, failed: (error: unknown) => void): void;
    cancel(): void;
}
/** True when a `width` × `height` document fits a GPU texture of at most `max` px per side. */
export declare function fitsTexture(max: number, width: number, height: number): boolean;
/**
 * True for a renderer string that names no GPU: Chromium's `RENDERER` ("WebKit WebGL") and older
 * Firefox's ("Mozilla"). Only then is `WEBGL_debug_renderer_info` worth asking for (Firefox
 * deprecates it with a console warning and reports the sanitized name in `RENDERER` itself).
 */
export declare function genericRenderer(name: string): boolean;
/** True for a WebGL renderer string of a software rasterizer (SwiftShader, llvmpipe, WARP). */
export declare function softwareRenderer(name: string): boolean;
/**
 * Live WebGL contexts all Pixiful editors on a page may hold together. The browser caps a page at
 * about 16 (8 reported on some Android devices), host contexts included, and evicts the oldest,
 * which is usually the host's. Hidden and disconnected editors hold none, so this counts visible ones,
 * plus a removed editor's context kept as a spare for a few seconds (`webgl2.ts`), which gives its
 * slot up to any editor that needs one.
 */
export declare const DEFAULT_CONTEXT_BUDGET = 2;
/**
 * The page-wide registry of live WebGL contexts. It is stored on `globalThis` under a
 * `Symbol.for` key, so every copy of Pixiful on the page (separate bundles, versions) shares it.
 * A host may lower or raise `budget` before mounting editors. The optional fields are added on
 * first use, so a registry a host created as `{ budget, live, backoff }` works.
 */
export interface ContextRegistry {
    budget: number;
    readonly live: Set<object>;
    /**
     * Set after a context was lost that Pixiful did not release (an eviction signal): editors that
     * never held a context get none until a restore succeeds or `BACKOFF_QUIET_MS` pass quietly.
     */
    backoff: boolean;
    /** When the last eviction signal came (`performance.now()` ms). */
    backoffAt?: number;
    /** Editors (by a key that outlives a re-insert) that held a context: back-off does not apply to them. */
    held?: WeakSet<object>;
    /**
     * Editors (by the same key) that drew with WebGPU: a re-insert goes back to WebGPU with Canvas 2D
     * standing in, taking no WebGL context on the way. Not about WebGL contexts: page-wide lifecycle
     * state (`BackendLifecycle`) kept here because this is the one registry every copy of Pixiful on
     * the page shares, and it decides whether a re-inserted editor asks for a WebGL context at all.
     */
    webgpu?: WeakSet<object>;
    /**
     * How long (ms) an editor's stage stays scrolled out of view before it parks (releases its GPU
     * backend, `BackendLifecycle`); `OFFSCREEN_RELEASE_MS` when absent. Page-wide, for every backend
     * kind, and kept here for the same reason as `webgpu`. Hosts and tests may change it.
     */
    offscreenMs?: number;
    /**
     * Slots kept for editors (by key) whose context was released while scrolled out of view, oldest
     * first. An editor in view that needs a slot takes one back (`acquireContext`).
     */
    reserved?: Set<object>;
    /** Called (in a microtask) when a slot is freed: editors refused for the budget try again. */
    waiting?: Set<() => void>;
    /**
     * Spare contexts (`webgl2.ts`) by their slot in `live`, oldest first: each counts against the
     * budget, and the function loses it when an editor needs the slot (`acquireContext`).
     */
    spares?: Map<object, () => void>;
}
/** Default of `ContextRegistry.offscreenMs`: long enough that scrolling past an editor keeps its GPU backend. */
export declare const OFFSCREEN_RELEASE_MS = 3000;
/** How long after the last eviction signal editors that never held a context keep using Canvas 2D. */
export declare const BACKOFF_QUIET_MS = 60000;
export declare const CONTEXT_REGISTRY_KEY: unique symbol;
export declare function contextRegistry(scope?: object): ContextRegistry;
/**
 * Takes one context slot for `owner`; false when the page budget is spent, or while backing off
 * for an editor that never held one. `key` names the editor across its own re-creation (a hidden
 * page or a re-insert builds a new backend); it defaults to `owner`. Idempotent.
 *
 * Slots kept for editors scrolled out of view (`reserveContext`) count as taken, except by their own
 * editor, and except for an editor in view (`inView`): visible editors win, and take the oldest
 * reservation over (that editor competes again when it returns).
 */
export declare function acquireContext(owner: object, reg?: ContextRegistry, key?: object, now?: number, inView?: boolean): boolean;
/**
 * Keeps a slot for the editor named `key` while it is scrolled out of view: its context is
 * released (GPU memory, the browser's context count), and only an editor in view takes the slot
 * over, so it gets WebGL 2 back when it returns unless a visible editor needed it. Ended by its next
 * `acquireContext`, `unreserveContext`, or another editor taking it over.
 */
export declare function reserveContext(key: object, reg?: ContextRegistry): void;
export declare function unreserveContext(key: object, reg?: ContextRegistry): void;
export declare function releaseContext(owner: object, reg?: ContextRegistry): void;
/**
 * Takes a free slot for a spare context (`webgl2.ts`); false when the budget is spent. `lose` is
 * called when an editor needs the slot; otherwise `takeSpareSlot` or `releaseContext` end it.
 */
export declare function holdSpare(slot: object, lose: () => void, reg?: ContextRegistry): boolean;
/** Frees a spare context's slot for the editor adopting the context, which takes it at once. */
export declare function takeSpareSlot(slot: object, reg?: ContextRegistry): void;
/** Calls `retry` whenever a slot is freed, until the returned function is called. */
export declare function waitForContext(retry: () => void, reg?: ContextRegistry): () => void;
/** Records an eviction signal: editors that never held a context use Canvas 2D for a while. */
export declare function backOff(reg?: ContextRegistry, now?: number): void;
/** A lost context was restored and drawn with again: the page is no longer short of contexts. */
export declare function endBackOff(reg?: ContextRegistry): void;
/** How many times an editor takes its GPU backend back after a context loss and restore. */
export declare const LOSS_RETRIES = 2;
/**
 * Context-loss policy of one editor. A loss demotes to Canvas 2D at once; a restore promotes back
 * only while the page is visible (a hidden page waits until it is shown), at most `LOSS_RETRIES`
 * times. After that, or after a loss without a restore, the GPU backend is never used again.
 */
export declare class LossPolicy {
    lost: boolean;
    private restored;
    retriesLeft: number;
    onLost(): void;
    onRestored(): void;
    /** True when the GPU backend may be used now; consumes a retry when it ends a loss. */
    take(visible: boolean): boolean;
    /** True when the GPU backend can never be used again (release its context). */
    get exhausted(): boolean;
}
/** Reads a renderer preference from a string (option, attribute or `?pixiful-renderer=`); unknown values mean `auto`. */
export declare function parseRenderer(value: string | null | undefined): RendererPreference | undefined;
/**
 * The page-wide test and support override: `?pixiful-renderer=<value>` in the page URL, else a
 * `pixiful-renderer` entry in `localStorage` (`stored`), when present and valid.
 */
export declare function rendererOverride(search: string | undefined, stored?: string | null): RendererPreference | undefined;
/**
 * The preference an editor uses. The URL parameter (an explicit support switch for one page load)
 * beats everything; a host's explicit `option` beats the `localStorage` entry, which only replaces
 * `auto` or a missing option.
 */
export declare function effectiveRenderer(option: RendererPreference | undefined, search: string | undefined, stored?: string | null): RendererPreference;
/** Reads `localStorage["pixiful-renderer"]`, or null where storage is unavailable. */
export declare function storedRenderer(): string | null;
