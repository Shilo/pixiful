/**
 * WebGPU backend, loaded lazily (its own chunk) and created asynchronously: the editor draws with
 * the next backend of its chain until the device and pipeline are ready, then swaps (viewport.ts).
 * It paints the same pixel layer as WebGL 2 with the same shader in WGSL: bed, analytic artboard
 * shadow, checker, onion, artwork, pixel grid and edge hairline, from the same uniform block and
 * device-pixel lookup (`gpu-shared.ts`).
 *
 * Exactness: the composite is written as straight `rgba8unorm` (not sRGB) with `writeTexture`, read
 * with `textureLoad` (no sampler, no filtering) and written to an `alphaMode: "opaque"` canvas in a
 * non-sRGB 8-bit format, so opaque artwork reaches the screen byte for byte. The document pixel under
 * each device pixel comes from the hit-testing formula through the lookup texture, as in WebGL 2.
 *
 * One `GPUDevice` serves every editor on the page, whatever copy of Pixiful created it: it lives in
 * a registry at `globalThis[Symbol.for("pixiful.webgpu-device")]`. WebGPU has no per-page context
 * cap, so WebGPU editors do not count against the WebGL budget. The device is destroyed once no
 * editor uses it: at once while the page is hidden, after `DEVICE_IDLE_MS` otherwise (a re-inserted
 * editor reuses it). A lost device demotes every editor on it at once (`onLost`).
 *
 * Nothing here waits for the GPU in the frame path; only the test and diagnostic readback
 * (`readPixels`) awaits `mapAsync`. Results: docs/research/stack-refactor/15-webgpu-backend.md.
 */
import type { Rect } from "../../core/index.js";
import { type BackendHost, type GpuBackend, type OnionLayer } from "./backend.js";
import { type FramePlan } from "./plan.js";
/** What every editor on the page shares: the device and what its adapter reported. */
export interface SharedDevice {
    device: GPUDevice;
    /** A fallback (software) adapter: refused for `auto`. */
    fallback: boolean;
    /** `maxTextureDimension2D` of the device (the adapter's own limit is requested). */
    maxTexture: number;
    /** The canvas format the browser prefers (8-bit, non-sRGB). */
    format: GPUTextureFormat;
}
/**
 * The page-wide device registry, stored on `globalThis` under a `Symbol.for` key so every copy of
 * Pixiful on the page (separate bundles, versions) shares one device.
 */
export interface DeviceRegistry {
    /** The device being requested or in use; null before the first request and after a loss. */
    request: Promise<SharedDevice> | null;
    /** Editors (and backends being created) that use the device. */
    readonly users: Set<object>;
    /** The pending idle release, if any. */
    timer: ReturnType<typeof setTimeout> | null;
}
export declare const DEVICE_REGISTRY_KEY: unique symbol;
/** How long an unused device is kept while the page is visible (a re-inserted editor reuses it). */
export declare const DEVICE_IDLE_MS = 10000;
export declare function deviceRegistry(scope?: object): DeviceRegistry;
/** The browser's WebGPU entry point, or null where there is none. */
export declare function webgpuApi(): GPU | null;
/**
 * Takes the shared device for `owner`, requesting it on first use. Rejects with a `BackendRefused`
 * when there is no adapter; a failed request is forgotten so a later one can try again.
 */
export declare function acquireDevice(owner: object, gpu?: GPU | null, reg?: DeviceRegistry): Promise<SharedDevice>;
/**
 * Gives `owner`'s use of the device back. The last user lets the device go: at once when `hidden`
 * (the page is in the background), else after `DEVICE_IDLE_MS` unless an editor takes it again.
 */
export declare function releaseDevice(owner: object, reg?: DeviceRegistry, hidden?: boolean): void;
export interface WebGPUOptions {
    /** Refuse a fallback (software) adapter: true for `auto`. */
    refuseFallback: boolean;
    /** The document size the backend must be able to show. */
    docWidth: number;
    docHeight: number;
    gpu?: GPU | null;
    registry?: DeviceRegistry;
}
/**
 * Creates the WebGPU backend once the shared device and its pipeline are ready. Rejects with a
 * `BackendRefused` (unsupported, caveat for a refused fallback adapter, texture-size for a document
 * past `maxTextureDimension2D`, lost) and then holds nothing: no device use, no canvas. A screen
 * past it is the façade's to handle (`fitsScreen`: Canvas 2D shows it while WebGPU stands by).
 */
export declare function createWebGPU(host: BackendHost, vector: () => CanvasRenderingContext2D, opts: WebGPUOptions): Promise<WebGPUBackend>;
export declare class WebGPUBackend implements GpuBackend {
    private readonly pipeline;
    private readonly owner;
    private readonly registry;
    readonly kind: "webgpu";
    readonly sharesTopCanvas = false;
    onLost: (() => void) | null;
    onRestored: (() => void) | null;
    readonly maxTextureSize: number;
    private readonly device;
    private readonly layer;
    private readonly canvas;
    private readonly context;
    private readonly vector;
    private vectorCtx;
    private readonly uniforms;
    private readonly ubo;
    private readonly empty;
    private readonly emptyInt;
    private group;
    private art;
    /** The texture shown as the artwork: `art`, or a kept playback frame. */
    private shown;
    private onion;
    private onionAlpha;
    private map;
    private readonly lookup;
    private kept;
    private bytes;
    private docW;
    private docH;
    /** The context or device was lost: it draws nothing until restored (WebGL 2) or replaced. */
    lost: boolean;
    private destroyed;
    /** The last plan drawn, and whether anything changed since (null plan: draw). */
    private plan;
    private dirty;
    private readback;
    /** Packs narrow dirty rectangles for `writeTexture` (grown as needed, kept between strokes). */
    private scratch;
    constructor(host: BackendHost, vector: () => CanvasRenderingContext2D, shared: SharedDevice, pipeline: GPURenderPipeline, owner: object, registry: DeviceRegistry);
    /** The device was lost or reported an error: drawing stops and the façade demotes (`onLost`). */
    private fail;
    fits(width: number, height: number): boolean;
    /** The canvas texture and the lookup (as wide as the longer side) are limited per side alike. */
    fitsScreen(width: number, height: number): boolean;
    private texture;
    /** Drops every texture (the device is gone or the backend is destroyed). */
    private forget;
    resize(width: number, height: number): void;
    setVisible(on: boolean): void;
    private show;
    setArt(bytes: Uint8ClampedArray, width: number, height: number): void;
    uploadArt(rect: Rect | null): void;
    setOnion(layers: readonly OnionLayer[] | null): void;
    keepFrame(id: string): boolean;
    showFrame(id: string): boolean;
    dropFrames(): void;
    /** The column and row lookup (`DeviceMap`), uploaded when the view changes. */
    private updateMap;
    private bindGroup;
    drawPixels(plan: FramePlan): void;
    /** Draws the plan into `target`, whose pixel (0, 0) is screen pixel (x0, y0). Submits; never waits. */
    private encode;
    /** Draws the last plan to the canvas again and reads it back in this same task, as presented (tests). */
    readPresented(x: number, y: number, width: number, height: number): Uint8Array;
    readPixels(x: number, y: number, width: number, height: number): Promise<Uint8Array>;
    vectorContext(): CanvasRenderingContext2D;
    destroy(): void;
}
