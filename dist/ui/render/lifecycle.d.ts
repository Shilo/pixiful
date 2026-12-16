/**
 * The render backend lifecycle of one editor (ADR-0009): which backend draws, and when it changes.
 *
 * - Creation: a spare WebGL 2 context is adopted at mount; otherwise Canvas 2D draws the first
 *   frame and WebGL 2 is promoted in idle time after it is painted. WebGPU loads in the background
 *   (the backend drawing now stays until its device is ready, then it swaps in within the same task).
 * - Losses: a WebGL 2 context loss demotes to Canvas 2D at once and promotes back after a restore,
 *   at most `LOSS_RETRIES` times; a lost WebGPU device is replaced, then given up for WebGL 2.
 * - Suspend (hidden page, stage without size) and park (scrolled out of view for `offscreenMs`)
 *   release the GPU backend and take it back on show or return.
 * - Promotions (a restore, a return, a WebGPU device arriving) wait for the end of a gesture; a
 *   demotion never waits.
 * - Fit: a document larger than the GPU texture limit, or a screen larger than its drawing buffer,
 *   is shown with Canvas 2D until it fits again.
 *
 * What each GPU kind does with a released backend (a WebGL context kept spare or its slot
 * reserved, the shared WebGPU device) is its `GpuProvider`'s business. The façade (`Viewport`)
 * keeps the frame scheduler, drawing, the DOM contract and the view; it reaches this class through
 * `LifecycleHost` and feeds it resizes, visibility and intersection changes, new documents and
 * gesture ends.
 */
import { type BackendHost, type GpuBackend, type GpuProvider, type RenderBackend, type RendererPreference } from "./backend.js";
/** What the lifecycle needs from the façade. */
export interface LifecycleHost extends BackendHost {
    /** The document the backend must show (its size). */
    doc(): {
        width: number;
        height: number;
    };
    /** The screen (both canvases) in device px. */
    screen(): {
        width: number;
        height: number;
    };
    /** A stroke, host gesture, pan or pinch is in progress: promotions wait for `gestureEnded`. */
    busy(): boolean;
    /** Makes `backend` the one drawing: sizes it, hands it the composite as it is and drops a pending frame. */
    adopt(backend: RenderBackend): void;
    /** Draws a frame now. */
    draw(): void;
    /** Allows idle prefetch (shown) or stops it and frees what it holds. */
    setPrefetch(on: boolean): void;
    /** Frees the render caches and drops a pending frame (suspended). */
    releaseCaches(): void;
    /** Drops the playback frames `backend` keeps. */
    clearKept(backend: RenderBackend): void;
    /** A Canvas 2D backend can draw again: re-upload and redraw. */
    rebind(): void;
}
/** The backends one editor may use: null where the browser has none. */
export interface Providers {
    webgl2: GpuProvider<"webgl2", GpuBackend> | null;
    webgpu: GpuProvider<"webgpu", Promise<GpuBackend>> | null;
    canvas2d(): RenderBackend;
}
export interface LifecycleOptions {
    preference: RendererPreference;
    /** Names the editor in the page-wide registries across its own re-creation. */
    key: object;
    /** Replaces the browser's providers (tests). */
    providers?: Partial<Providers>;
    /** Schedules the first WebGL 2 promotion (tests). Default: idle time after the next frame is painted. */
    promote?: (fn: () => void) => void;
}
export declare class BackendLifecycle {
    #private;
    /** The backend drawing now (an idle stand-in while suspended). */
    backend: RenderBackend;
    /**
     * The GPU backend while it holds a context: active, or standing by after a loss until a restore
     * (WebGL 2) or while the screen is too large for it. A lost WebGPU device is replaced, not kept.
     */
    gpu: GpuBackend | null;
    /** The page is hidden or the stage has no size: the backends and their caches are released until it shows. */
    suspended: boolean;
    constructor(host: LifecycleHost, opts: LifecycleOptions);
    /** Starts WebGPU in the background when wanted (once the façade is wired and has drawn). */
    start(): void;
    /** The stage was resized (`zeroSize`: it has no size); true while suspended or when it resumed (and drew). */
    resized(zeroSize: boolean): boolean;
    /** The page's visibility changed. */
    visibilityChanged(): void;
    /** The stage left (`offscreen`) or neared the view. */
    intersection(offscreen: boolean): void;
    /** The end of a gesture: a WebGPU backend that became ready, or a promotion, happens now. */
    gestureEnded(): void;
    /** A document of another size: demote (and free the context) when it no longer fits a texture; promote when it fits again. */
    documentChanged(): void;
    /**
     * The screen was resized: the GPU cannot show a screen this large (its texture or viewport limit,
     * or the browser gave a smaller drawing buffer), so Canvas 2D shows it, and the GPU backend takes
     * over again once it fits. Returns true when it swapped (and so drew).
     */
    screenResized(): boolean;
    destroy(): void;
}
