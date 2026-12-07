/**
 * The editor's view of the document: the façade the workspace, the host controller and tests use.
 * It wires focused parts together (src/ui/render/):
 *
 * - `ViewModel`: zoom, pan, fit and device-pixel rounding (no DOM).
 * - `FrameSource`: the 1× JS composite (dirty rectangles only), host display pictures, the playback
 *   cache policy and the onion neighbours (no DOM).
 * - `ViewportInput`: pointer, wheel and pinch input and the host interaction lifecycle.
 * - `RenderBackend`: draws the pixel layer: `webgl2` on its own canvas under the top one (created
 *   synchronously at mount, so the first frame is already the GPU one), `webgpu` likewise (loaded
 *   and created asynchronously: the next backend of the chain draws until it is ready, then it
 *   swaps in), or `canvas2d` on the top canvas itself (the fallback, and the stand-in after a
 *   context loss or a too-large document).
 * - `VectorPass`: the shared Canvas 2D overlays (ants, mirror axes, host overlays, cursor, rulers).
 *
 * The façade keeps the frame scheduler, the editor subscriptions, the resize and DPR watchers, the
 * per-frame theme read and the DOM contract (`data-view`, `--pixiful-art-*`, `data-art-room`).
 */
import type { Rect } from "../core/index.js";
import type { Editor } from "../editor/editor.js";
import type { FitRoom } from "./fit.js";
import {
  backendChain, backOff, contextRegistry, effectiveRenderer, endBackOff, LossPolicy, OFFSCREEN_RELEASE_MS, PendingBackend, reserveContext, storedRenderer,
  unreserveContext, waitForContext, wantsWebGPU,
  type BackendKind, type GpuBackend, type Refusal, type RenderBackend, type RendererPreference,
} from "./render/backend.js";
import { Canvas2DBackend } from "./render/canvas2d.js";
import { releaseSpareContext, WebGL2Backend } from "./render/webgl2.js";
import { FrameSource, type ViewportDisplay } from "./render/frame-source.js";
import { ViewportInput, type ViewportInteractionBinding } from "./render/input.js";
import { makePlan, readPixelTheme } from "./render/plan.js";
import { PREDICTION_TTL_MS, VectorPass, type VectorStyle, type ViewportOverlayEntry } from "./render/vector.js";
import { nearestLevel, ViewModel, type FitMode, type ViewState } from "./render/view-model.js";

export type { ViewportDisplay } from "./render/frame-source.js";
export type { ViewportGesture, ViewportInteractionBinding, ViewportSample } from "./render/input.js";
export type { OverlayFrame, ViewportOverlayEntry } from "./render/vector.js";
export type { BackendKind, RendererPreference } from "./render/backend.js";

/** Test and diagnostic hook on the top canvas: reads composited screen pixels whatever the backend. */
export const READ_SCREEN = Symbol.for("pixiful.readScreen");

/** The stage counts as near the view this far outside it, so a GPU backend is back before it shows. */
const OFFSCREEN_MARGIN_PX = 200;

/** How long a stage stays out of view before its GPU backend is released (page-wide, host-tunable). */
function offscreenDelay(): number {
  const ms = contextRegistry().offscreenMs;
  return typeof ms === "number" && ms >= 0 ? ms : OFFSCREEN_RELEASE_MS;
}

/** True where the browser exposes WebGPU (`navigator.gpu`); whether it has an adapter is learned later. */
function hasWebGPU(): boolean {
  return !!(globalThis.navigator as { gpu?: unknown } | undefined)?.gpu;
}

/** Stands in while the page is hidden: holds no pixels and draws nothing until it is shown again. */
function idleBackend(vector: () => CanvasRenderingContext2D): RenderBackend {
  const none = () => {};
  return {
    kind: "canvas2d", sharesTopCanvas: true, onLost: null, onRestored: null,
    resize: none, setArt: none, uploadArt: none, setOnion: none, drawPixels: none, destroy: none, vectorContext: vector,
  };
}

/** Canvas 2D calls that can leave pixels on a canvas (clearing and state changes leave none). */
const INK_METHODS = ["fillRect", "strokeRect", "fill", "stroke", "fillText", "strokeText", "drawImage", "putImageData", "drawFocusIfNeeded"] as const;
const INK = Symbol("pixiful.ink");

/**
 * Marks a context so `ink` turns true whenever something may have been drawn on it (own-property
 * wrappers of the drawing calls, installed once per context). Host overlays draw through it too.
 */
function inkProbe(ctx: CanvasRenderingContext2D): { ink: boolean } {
  const slot = ctx as unknown as Record<symbol, { ink: boolean } | undefined>;
  const known = slot[INK];
  if (known) return known;
  const probe = { ink: true };
  slot[INK] = probe;
  const proto = Object.getPrototypeOf(ctx) as Record<string, unknown>;
  for (const name of INK_METHODS) {
    const fn = proto[name];
    if (typeof fn !== "function") continue;
    Object.defineProperty(ctx, name, {
      configurable: true, writable: true,
      value: function (this: CanvasRenderingContext2D, ...args: unknown[]) {
        probe.ink = true;
        return (fn as (...a: unknown[]) => unknown).apply(this, args);
      },
    });
  }
  return probe;
}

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

export class Viewport {
  /** Pixel grid: off by default, so a drawing reads first and per-pixel lines are opt-in. */
  grid = false;
  onViewChange: (() => void) | null = null;
  /**
   * The room (CSS px, stage-relative) the floating chrome leaves for the artwork: the box it stays
   * inside and the groups it stays clear of. Fit and centre place the artwork in it; the canvas
   * itself still spans the whole stage. `ignoreBottom` drops the bottom controls (tiny hosts) and
   * `ignoreSheet` a temporary sheet that may cover the artwork when dodging it leaves too little.
   */
  getRoom: (() => FitRoom) | null = null;
  onPan: ((dx: number, dy: number) => void) | null = null;
  /** Called for a quick tap with two or more fingers (touch only). */
  onMultiTap: ((fingers: number) => void) | null = null;
  /** Called when the canvas is touched during playback (the touch pauses and never paints). */
  onPlaybackTap: (() => void) | null = null;

  readonly view: ViewModel;
  private readonly source: FrameSource;
  private readonly vector: VectorPass;
  private readonly input: ViewportInput;
  private backend: RenderBackend;
  private readonly preference: RendererPreference;
  /**
   * The GPU backend while it holds a context: active, or standing by after a loss until a restore
   * (WebGL 2) or while the screen is too large for it. A lost WebGPU device is replaced, not kept.
   */
  private gpu: GpuBackend | null = null;
  /** WebGL 2 may be used: wanted, available and the top canvas is a transparent layer. */
  private gpuAllowed: boolean;
  /** WebGPU being loaded and created, to swap in when ready. */
  private readonly webgpuJob = new PendingBackend<GpuBackend>();
  /** WebGPU was refused here (no adapter, software adapter for auto) or lost too often. */
  private webgpuGivenUp = false;
  private readonly webgpuLoss = new LossPolicy();
  /** Why WebGPU is not in use (diagnostics), or null. */
  webgpuRefusal: Refusal | null = null;
  /** The editor drew with WebGPU when it was suspended: it goes straight back to it on resume. */
  private resumeWebGPU = false;
  /** The page is hidden or the stage has no size: the backends and their caches are released until it shows. */
  private suspended = false;
  /** The stage is scrolled out of view (IntersectionObserver), parked or about to be. */
  private offscreen = false;
  /**
   * Off screen for longer than `offscreenMs`: the GPU backend is released (Canvas 2D stands in,
   * keeping the picture on the top canvas) and idle prefetch stops, until the stage nears the view.
   */
  private parked = false;
  /** The GPU backend the editor drew with when it was parked, to take it back on return. */
  private parkedKind: BackendKind | null = null;
  private parkTimer = 0;
  private predictTimer = 0;
  /** Stops retrying WebGL 2 when a slot frees (set while refused for the page budget). */
  private stopWaiting: (() => void) | null = null;
  private io: IntersectionObserver | null = null;
  /** A WebGPU backend that became ready during a gesture: it swaps in when the gesture ends. */
  private heldWebGPU: GpuBackend | null = null;
  /** A GPU promotion (restore, fit) asked for during a gesture: tried when the gesture ends. */
  private deferTry = false;
  /** The stage has no size (`display: none` on it or an ancestor). */
  private zeroSize = false;
  private readonly contextKey: object;
  /** Why the GPU backend is not in use (diagnostics), or null. */
  gpuRefusal: Refusal | null = null;
  private readonly loss = new LossPolicy();
  private destroyed = false;
  private hostError: ((err: unknown) => void) | null = null;
  private frameReq = 0;
  private antsTimer = 0;
  private ro: ResizeObserver;
  private disposers: Array<() => void> = [];
  private dprCleanup: (() => void) | null = null;
  /** Computed style of the stage for the frame being drawn. */
  private css: CSSStyleDeclaration | null = null;
  /** The top canvas may hold pixels (over a GPU backend: the last frame's overlays): clear it first. */
  private vectorInk = true;

  constructor(
    private readonly editor: Editor,
    readonly canvas: HTMLCanvasElement,
    private readonly stage: HTMLElement,
    opts: ViewportOptions = {},
  ) {
    this.view = new ViewModel({
      doc: () => this.editor.doc,
      getRoom: () => this.getRoom?.() ?? null,
      changed: () => {
        // A prediction is in document cells of the view it was made under.
        this.vector?.dropStalePrediction(this.view);
        this.request();
      },
      reported: () => this.onViewChange?.(),
    });
    this.view.showRulers = opts.showRulers ?? false;
    this.view.width = canvas.width;
    this.view.height = canvas.height;
    this.source = new FrameSource(editor);
    this.vector = new VectorPass(editor);
    this.preference = effectiveRenderer(opts.renderer, globalThis.location?.search, storedRenderer());
    this.contextKey = opts.contextKey ?? canvas;
    this.gpuAllowed = backendChain(this.preference).includes("webgl2") && typeof WebGL2RenderingContext !== "undefined";
    // A hidden page or a stage without size takes no context until it shows.
    const box = stage.getBoundingClientRect();
    this.zeroSize = box.width === 0 || box.height === 0;
    const asleep = this.zeroSize || document.visibilityState === "hidden";
    // An editor that drew with WebGPU before (a re-insert) goes back to it with Canvas 2D standing in:
    // it takes no WebGL context on the way.
    const drewWebGPU = hasWebGPU() && backendChain(this.preference).includes("webgpu") && !!contextRegistry().webgpu?.has(this.contextKey);
    this.resumeWebGPU = drewWebGPU && asleep;
    const gpu = this.gpuAllowed && !asleep && !drewWebGPU ? this.createGpu() : null;
    // WebGPU: explicit, or `auto` once WebGL 2 was refused (or may be, for an editor still asleep).
    // It loads in the background while the next backend of the chain draws, and swaps in when ready.
    const webgpu = drewWebGPU || wantsWebGPU(this.preference, gpu ? "webgl2" : "canvas2d", hasWebGPU());
    if (!webgpu && !hasWebGPU()) this.webgpuGivenUp = true;
    // Over a GPU canvas the top canvas is a transparent vector layer, and a context's alpha cannot
    // change later. Take it transparent when a GPU backend runs or may run (WebGPU once ready, WebGL 2
    // once the document or the page fits it; Canvas 2D standing in paints an opaque bed on it);
    // otherwise keep today's opaque canvas.
    if (gpu || webgpu || (this.gpuAllowed && (asleep || this.gpuRefusal === "texture-size"))) canvas.getContext("2d", { alpha: true });
    else this.gpuAllowed = false;
    this.suspended = asleep;
    this.source.setPrefetch(!asleep);
    // A GPU backend shows its canvas (an adopted spare context may have stood by hidden).
    gpu?.setVisible(true);
    this.backend = asleep ? idleBackend(() => this.canvas.getContext("2d")!) : gpu ?? this.makeCanvas2D();
    this.source.alloc(this.backend);
    stage.dataset.renderer = this.backend.kind;
    (canvas as unknown as Record<symbol, unknown>)[READ_SCREEN] = (x: number, y: number, w: number, h: number, presented?: boolean) => this.readScreen(x, y, w, h, presented);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(stage);
    // A DPR change (zoom, moving to another display) can leave the CSS box
    // unchanged, so ResizeObserver alone would miss it.
    const watchDpr = () => {
      const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      const onChange = () => {
        this.resize();
        watchDpr();
      };
      mq.addEventListener("change", onChange, { once: true });
      this.dprCleanup = () => mq.removeEventListener("change", onChange);
    };
    watchDpr();
    this.input = new ViewportInput(this, editor);
    const source = this.source;
    const off = [
      editor.events.on("pixels", ({ frameId, rect }) => {
        source.clearKept(this.backend);
        if (source.hasDisplay) {
          // A host composite may depend on any cel: redraw it whole.
          this.invalidate(null);
          return;
        }
        if (frameId !== editor.displayFrameId) {
          // Another frame shows only through the onion skin: rebuild the onion, not the artwork.
          if (editor.onionSkin) {
            source.dropOnion();
            this.request();
          }
          return;
        }
        this.invalidate(rect);
      }),
      editor.events.on("display", () => {
        this.input.invalidatePendingTap();
        source.dropOnion();
        this.invalidate(null);
      }),
      editor.events.on("overlay", () => {
        // A hover set by the keyboard crosshair (or anything but the pointer event that predicted)
        // ends the prediction.
        this.vector.dropStalePrediction(this.view);
        this.request();
      }),
      editor.events.on("history", () => source.clearKept(this.backend)),
      editor.events.on("frame", () => {
        this.input.invalidatePendingTap();
        source.dropOnion();
        this.invalidate(null);
      }),
      // The onion neighbours follow the active clip.
      editor.events.on("clip", () => {
        source.dropOnion();
        this.request();
      }),
      editor.events.on("state", () => {
        this.input.invalidatePendingTap();
        this.syncAnts();
        this.request();
      }),
      editor.events.on("document", () => {
        this.input.clearPendingTap();
        source.clearKept(this.backend);
        source.alloc(this.backend);
        this.request();
        this.view.fitted = false;
        this.fit();
        this.checkGpuFit();
      }),
    ];
    this.disposers.push(...off);
    // A hidden page sheds the GPU context and the render caches; they are rebuilt from the JS
    // composite when it is shown again (mobile browsers kill background tabs by memory footprint).
    const onVisibility = () => this.syncSuspend();
    document.addEventListener("visibilitychange", onVisibility);
    this.disposers.push(() => document.removeEventListener("visibilitychange", onVisibility));
    // Swaps to a better backend wait for the end of a gesture (a demotion never waits).
    this.input.onIdle = () => this.afterGesture();
    // The brush cursor leads the pointer by its predicted position (an overlay-only frame).
    // It is dated: once the pointer stops, a frame after the last prediction shows the real position.
    this.input.onPredict = (cell) => {
      this.vector.predict(cell, this.view, performance.now());
      this.request();
      clearTimeout(this.predictTimer);
      this.predictTimer = cell ? window.setTimeout(() => this.request(), PREDICTION_TTL_MS + 1) : 0;
    };
    // An editor scrolled out of view releases its GPU backend after a while (see `park`).
    if (typeof IntersectionObserver === "function") {
      this.io = new IntersectionObserver((entries) => this.onIntersection(entries[entries.length - 1]!), { rootMargin: `${OFFSCREEN_MARGIN_PX}px` });
      this.io.observe(stage);
    }
    this.resize();
    this.startWebGPU();
  }

  // ------------------------------------------------------------------ off screen

  private onIntersection(entry: IntersectionObserverEntry): void {
    // A stage without size is not intersecting either; that is `suspend`'s case.
    const off = !entry.isIntersecting && entry.boundingClientRect.width > 0 && entry.boundingClientRect.height > 0;
    if (off === this.offscreen || this.destroyed) return;
    this.offscreen = off;
    clearTimeout(this.parkTimer);
    this.parkTimer = 0;
    if (off) this.parkTimer = window.setTimeout(() => this.park(), offscreenDelay());
    else this.unpark();
  }

  /**
   * Off screen for `offscreenMs`: releases the GPU backend (its WebGL context and budget slot, or its
   * use of the shared WebGPU device) and the prefetched frames. Canvas 2D takes over in this same
   * task, so the top canvas keeps a complete picture: scrolling back never shows a blank frame,
   * even before the GPU backend returns. A gesture in progress keeps everything.
   */
  private park(): void {
    this.parkTimer = 0;
    if (this.parked || !this.offscreen || this.suspended || this.destroyed) return;
    if (this.input.busy) {
      this.parkTimer = window.setTimeout(() => this.park(), offscreenDelay());
      return;
    }
    this.parked = true;
    this.source.setPrefetch(false);
    const gpu = this.gpu;
    // A backend standing by (lost awaiting a restore, or held back for a too-large screen) counts
    // too: `tryGpu` decides on return whether it may be used.
    this.parkedKind = gpu ? gpu.kind : this.webgpuJob.pending || this.heldWebGPU ? "webgpu" : null;
    this.webgpuJob.cancel();
    this.dropHeld();
    if (!gpu) return;
    this.gpu = null;
    // A lost WebGL context awaiting its restore is released here: a new one on return counts as
    // that restore (one of its `LOSS_RETRIES`).
    if (gpu.kind === "webgl2" && this.loss.lost) this.loss.onRestored();
    // Its WebGL slot stays its own while it is away, unless a visible editor needs it (`acquireContext`).
    if (gpu.kind === "webgl2") reserveContext(this.contextKey);
    if (this.backend === gpu) this.install(this.makeCanvas2D());
    gpu.destroy();
  }

  /** Back near the view: the editor takes back the GPU backend it drew with when parked. */
  private unpark(): void {
    if (!this.parked || this.destroyed) return;
    this.parked = false;
    const kind = this.parkedKind;
    this.parkedKind = null;
    this.source.setPrefetch(!this.suspended);
    if (this.suspended) {
      // The page shows it again later: resume goes back to what it drew with.
      this.resumeWebGPU = kind === "webgpu";
      return;
    }
    // WebGPU editors go back to WebGPU without taking a WebGL context on the way.
    if (kind === "webgpu") this.startWebGPU();
    else if (kind === "webgl2") {
      this.tryGpu();
      // Taken back (the reservation ends with it), deferred to a gesture's end, or refused: not kept.
      if (!this.deferTry) unreserveContext(this.contextKey);
    }
  }

  /** The end of a gesture: a WebGPU backend that became ready, or a promotion, happens now. */
  private afterGesture(): void {
    const held = this.heldWebGPU;
    this.heldWebGPU = null;
    if (held) this.adoptWebGPU(held);
    if (this.deferTry) {
      this.deferTry = false;
      this.tryGpu();
    }
  }

  private dropHeld(): void {
    this.heldWebGPU?.destroy();
    this.heldWebGPU = null;
    this.deferTry = false;
  }

  private makeCanvas2D(): RenderBackend {
    const backend = new Canvas2DBackend(this.canvas);
    backend.onRestored = () => {
      this.source.rebind();
      this.request();
    };
    return backend;
  }

  /** Creates the WebGL 2 backend, or records why it cannot be used here (null). */
  private createGpu(): GpuBackend | null {
    const doc = this.editor.doc;
    try {
      const gpu = new WebGL2Backend({ canvas: this.canvas, stage: this.stage }, () => this.canvas.getContext("2d")!, {
        refuseCaveat: this.preference === "auto", registry: contextRegistry(), docWidth: doc.width, docHeight: doc.height, key: this.contextKey,
        inView: !this.offscreen,
      });
      gpu.onLost = () => this.gpuLost();
      gpu.onRestored = () => {
        this.loss.onRestored();
        this.tryGpu();
      };
      this.gpuRefusal = null;
      this.stopWaiting?.();
      this.stopWaiting = null;
      return (this.gpu = gpu);
    } catch (error) {
      this.gpuRefusal = (error as { reason?: Refusal }).reason ?? "unsupported";
      // Refused for the page budget: tried again whenever another editor frees a slot.
      if (this.gpuRefusal === "budget" && !this.stopWaiting) {
        this.stopWaiting = waitForContext(() => {
          if (this.gpuRefusal === "budget" && !this.gpu) this.tryGpu();
        });
      }
      return null;
    }
  }

  /** Swaps to the GPU backend when it may be used now (after a restore, or a document that fits again). */
  private tryGpu(): void {
    // A swap during a stroke would change the picture under the pen: it waits for the gesture's end.
    if (this.input?.busy) {
      this.deferTry = true;
      return;
    }
    // WebGPU on its way (a re-insert or show of a WebGPU editor): no WebGL context in between.
    if (!this.webgpuJob.pending) this.tryWebGL2();
    this.startWebGPU();
  }

  private tryWebGL2(): void {
    if (this.destroyed || this.suspended || this.parked || !this.gpuAllowed || document.visibilityState === "hidden") return;
    if (this.gpu && this.backend === this.gpu) return;
    const afterLoss = this.loss.lost;
    if (!this.loss.take(true)) return;
    const gpu = this.gpu ?? this.createGpu();
    if (!gpu) return;
    this.swap(gpu);
    // A restored context draws again: the page is no longer short of contexts.
    if (afterLoss && this.backend === gpu) endBackOff(contextRegistry());
  }

  /** True when this editor should be on WebGPU now: explicit, or `auto` without WebGL 2. */
  private wantsWebGPU(): boolean {
    const now = this.gpu?.kind ?? this.backend.kind;
    return !this.webgpuGivenUp && wantsWebGPU(this.preference, now === "webgl2" ? "webgl2" : "canvas2d", hasWebGPU());
  }

  /**
   * Loads and creates WebGPU in the background when wanted; the backend drawing now stays until it
   * is ready. Never awaited: the swap happens in the task that receives the backend.
   */
  private startWebGPU(): void {
    if (this.destroyed || this.suspended || this.parked || this.webgpuJob.pending || this.heldWebGPU || this.gpu?.kind === "webgpu") return;
    if (document.visibilityState === "hidden" || !this.wantsWebGPU()) return;
    const doc = this.editor.doc;
    this.webgpuJob.start(
      () => import("./render/webgpu.js").then((m) => m.createWebGPU({ canvas: this.canvas, stage: this.stage }, () => this.canvas.getContext("2d")!, {
        refuseFallback: this.preference === "auto", docWidth: doc.width, docHeight: doc.height,
      })),
      (gpu) => this.adoptWebGPU(gpu),
      (error) => this.webgpuFailed((error as { reason?: Refusal }).reason ?? "unsupported"),
    );
  }

  /**
   * Creating WebGPU failed. A device lost (or failing) after it was obtained counts as a loss: it is
   * asked again, at most `LOSS_RETRIES` times. No adapter or a refused (software) one gives up for
   * good; a too-large document is asked again once one fits. Giving up falls back to WebGL 2 when the
   * chain allows it.
   */
  private webgpuFailed(reason: Refusal): void {
    this.webgpuRefusal = reason;
    if (reason === "texture-size") return;
    if (reason === "lost") {
      // The loss is counted once: the new request takes its retry now, so adopting what it brings
      // takes none (`adoptWebGPU`).
      this.webgpuLoss.onLost();
      this.webgpuLoss.onRestored();
      if (this.webgpuLoss.take(true)) {
        this.startWebGPU();
        return;
      }
    }
    this.giveUpWebGPU();
  }

  /** WebGPU is not used again by this editor: WebGL 2 when the chain allows it, else Canvas 2D stays. */
  private giveUpWebGPU(): void {
    this.webgpuGivenUp = true;
    contextRegistry().webgpu?.delete(this.contextKey);
    // WebGL 2 was refused for good here (no WebGL 2, software rendering): stop asking for it on
    // every new document.
    if (!this.gpu && (this.gpuRefusal === "caveat" || this.gpuRefusal === "unsupported")) this.gpuAllowed = false;
    else this.tryGpu();
  }

  /**
   * WebGPU is ready: it becomes the active backend and draws in this same task (no blank frame),
   * then the backend that stood in is freed (its canvas, caches and any WebGL context). A screen
   * too large for it leaves it standing by under Canvas 2D (`install`, `checkGpuScreen`).
   */
  private adoptWebGPU(gpu: GpuBackend): void {
    if (this.destroyed || this.suspended || this.parked) {
      gpu.destroy();
      return;
    }
    // Its device was lost before it could draw (held during a stroke, or lost on the way): a loss.
    if (gpu.lost) {
      gpu.destroy();
      this.webgpuFailed("lost");
      return;
    }
    if (this.input.busy) {
      // Ready during a stroke: it swaps in when the gesture ends (`afterGesture`). A loss meanwhile
      // drops it and asks again, like a loss during creation.
      this.heldWebGPU?.destroy();
      this.heldWebGPU = gpu;
      gpu.onLost = () => {
        if (this.heldWebGPU !== gpu) return;
        this.heldWebGPU = null;
        gpu.destroy();
        this.webgpuFailed("lost");
      };
      return;
    }
    const { width, height } = this.editor.doc;
    const fits = gpu.fits(width, height);
    this.webgpuLoss.onRestored();
    if (!fits || !this.wantsWebGPU() || !this.webgpuLoss.take(document.visibilityState !== "hidden")) {
      if (!fits) this.webgpuRefusal = "texture-size";
      gpu.destroy();
      return;
    }
    gpu.onLost = () => this.webgpuLost(gpu);
    this.webgpuRefusal = null;
    (contextRegistry().webgpu ??= new WeakSet()).add(this.contextKey);
    const prev = this.backend;
    const old = this.gpu;
    this.gpu = gpu;
    this.install(gpu);
    if (prev !== old) prev.destroy();
    old?.destroy();
    // A WebGL 2 stand-in is not kept spare: an editor on WebGPU holds no WebGL context.
    if (old?.kind === "webgl2") releaseSpareContext(this.contextKey);
  }

  /**
   * The WebGPU device was lost: the next backend of the chain takes over at once, and a new device
   * is requested to come back, at most `LOSS_RETRIES` times (as WebGL 2 after a restore).
   */
  private webgpuLost(gpu: GpuBackend): void {
    if (this.gpu !== gpu) return;
    this.webgpuLoss.onLost();
    this.webgpuRefusal = "lost";
    this.gpu = null;
    if (this.backend === gpu) this.install((this.gpuAllowed && this.loss.take(true) ? this.createGpu() : null) ?? this.makeCanvas2D());
    gpu.destroy();
    // Counted here, once: the new request takes the retry (as for a loss during creation).
    this.webgpuLoss.onRestored();
    if (this.webgpuLoss.take(true)) this.startWebGPU();
    else this.giveUpWebGPU();
  }

  /**
   * A context loss we did not cause (eviction, GPU reset): Canvas 2D takes over at once, editors
   * that never had a context get none for a while, and the GPU backend is dropped when out of retries.
   */
  private gpuLost(): void {
    this.loss.onLost();
    this.gpuRefusal = "lost";
    backOff(contextRegistry());
    if (this.backend === this.gpu) this.swap(this.makeCanvas2D());
    if (this.loss.exhausted && this.gpu) {
      this.gpu.destroy();
      this.gpu = null;
      this.gpuAllowed = false;
      // Out of WebGL 2 retries: WebGPU when the chain has it (`auto`, or an explicit `webgpu`).
      this.startWebGPU();
    }
  }

  /** A document of another size: demote (and free the context) when it no longer fits a texture; promote when it fits again. */
  private checkGpuFit(): void {
    const gpu = this.gpu;
    const { width, height } = this.editor.doc;
    if (gpu && this.backend === gpu && !gpu.fits(width, height)) {
      if (gpu.kind === "webgpu") this.webgpuRefusal = "texture-size";
      else this.gpuRefusal = "texture-size";
      this.swap(this.makeCanvas2D());
      gpu.destroy();
      this.gpu = null;
    } else if (!gpu || gpu.kind !== "webgpu") this.tryGpu();
  }

  /**
   * The GPU cannot show a screen this large (its texture or viewport limit, or the browser gave a
   * smaller drawing buffer): Canvas 2D shows it, and the GPU backend takes over again once it fits.
   * Returns true when it swapped (and so drew).
   */
  private checkGpuScreen(): boolean {
    const gpu = this.gpu;
    if (!gpu || this.suspended) return false;
    const { width: w, height: h } = this.view;
    if (this.backend === gpu && !gpu.fitsScreen(w, h)) {
      this.gpuRefusal = "screen-size";
      this.swap(this.makeCanvas2D());
      return true;
    }
    const { width: dw, height: dh } = this.editor.doc;
    if (this.backend !== gpu && this.gpuRefusal === "screen-size" && gpu.fitsScreen(w, h) && gpu.fits(dw, dh)) {
      this.gpuRefusal = null;
      this.swap(gpu);
      return true;
    }
    return false;
  }

  /** Suspends or resumes to match the page's visibility and the stage's size; true while suspended or when it resumed. */
  private syncSuspend(): boolean {
    const want = this.zeroSize || document.visibilityState === "hidden";
    if (want === this.suspended || this.destroyed) return want;
    if (want) this.suspend();
    else this.resume();
    return true;
  }

  /** The page was hidden or the stage lost its size: release the GPU context, the backend caches and the playback cache. */
  private suspend(): void {
    if (this.suspended || this.destroyed) return;
    this.suspended = true;
    // A WebGPU backend becoming ready (or held for a gesture's end) is dropped and asked again on show.
    this.resumeWebGPU = this.gpu?.kind === "webgpu" || (!this.gpu && (this.webgpuJob.pending || !!this.heldWebGPU)) || (this.parked && this.parkedKind === "webgpu");
    this.webgpuJob.cancel();
    this.dropHeld();
    // The large render caches go too (below-active composite, prefetched frames, an onion in flight).
    this.source.releaseCaches();
    this.source.setPrefetch(false);
    if (this.frameReq) {
      cancelAnimationFrame(this.frameReq);
      this.frameReq = 0;
    }
    this.source.clearKept(this.backend);
    // A lost WebGL context awaiting its restore is released here, as when parked: a new one on show
    // counts as that restore (one of its `LOSS_RETRIES`).
    if (this.gpu?.kind === "webgl2" && this.loss.lost) this.loss.onRestored();
    if (this.backend !== this.gpu) this.backend.destroy();
    this.gpu?.destroy();
    // A suspended editor frees its context: none is kept spare for the next editor.
    if (this.gpu?.kind === "webgl2") releaseSpareContext(this.contextKey);
    this.gpu = null;
    this.backend = idleBackend(() => this.canvas.getContext("2d")!);
  }

  /** Shown again: recreate the backend and draw at once from the JS composite. */
  private resume(): void {
    if (!this.suspended || this.destroyed) return;
    this.suspended = false;
    // An editor that drew with WebGPU gets WebGPU back, with Canvas 2D standing in until its device
    // is ready: it takes no WebGL context that an editor drawing with WebGL 2 before may want back.
    const webgpu = this.resumeWebGPU;
    this.resumeWebGPU = false;
    if (this.parked) {
      // Still out of view: Canvas 2D keeps the picture; the GPU backend returns with the stage.
      if (webgpu) this.parkedKind = "webgpu";
      this.install(this.makeCanvas2D());
      return;
    }
    this.source.setPrefetch(true);
    const gpu = !webgpu && this.gpuAllowed && this.loss.take(true) ? this.createGpu() : null;
    this.install(gpu ?? this.makeCanvas2D());
    unreserveContext(this.contextKey);
    this.startWebGPU();
    // Out of view while the page was hidden (or since it was mounted there): the release that could
    // not happen while suspended is timed again.
    if (this.offscreen && !this.parkTimer) this.parkTimer = window.setTimeout(() => this.park(), offscreenDelay());
  }

  /**
   * Makes `next` the active backend and draws with it in this same task, so no blank frame is
   * shown: it gets the current composite as it is (no recomposite) and the current size.
   */
  private swap(next: RenderBackend): void {
    const prev = this.backend;
    if (prev === next) return;
    // A replaced Canvas 2D backend frees its caches; a GPU backend stands by for a restore.
    if (prev === this.gpu) this.gpu.setVisible(false);
    else prev.destroy();
    this.install(next);
  }

  private install(next: RenderBackend): void {
    const { width: w, height: h } = this.view;
    if (next === this.gpu) {
      this.gpu.setVisible(true);
      next.resize(w, h);
      if (!this.gpu.fitsScreen(w, h)) {
        // Too large a screen for it (or the browser clamped the drawing buffer): Canvas 2D shows it.
        this.gpuRefusal = "screen-size";
        this.gpu.setVisible(false);
        next = this.makeCanvas2D();
      }
    }
    this.backend = next;
    // The top canvas may still hold the picture of the backend before (Canvas 2D).
    this.vectorInk = true;
    if (!next.sharesTopCanvas) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    next.resize(w, h);
    this.source.adopt(next);
    this.stage.dataset.renderer = next.kind;
    if (this.frameReq) {
      cancelAnimationFrame(this.frameReq);
      this.frameReq = 0;
    }
    this.draw();
  }

  /**
   * Composited screen pixels (straight RGBA, device px) as the page shows them: the vector layer
   * over the GPU canvas, or the one Canvas 2D canvas. For tests and diagnostics.
   */
  private readScreen(x: number, y: number, w: number, h: number, presented = false): Uint8ClampedArray | Promise<Uint8ClampedArray> {
    const top = this.backend.vectorContext().getImageData(x, y, w, h).data;
    if (this.backend !== this.gpu) return top;
    const over = (under: Uint8Array) => {
      for (let i = 0; i < top.length; i += 4) {
        const a = top[i + 3]! / 255;
        for (let c = 0; c < 3; c++) top[i + c] = Math.round(top[i + c]! * a + under[i + c]! * (1 - a));
        top[i + 3] = 255;
      }
      return top;
    };
    // WebGPU reads back asynchronously (the pixels of this frame, drawn again offscreen).
    // `presented`: the GPU canvas itself, as the browser shows it (format, alpha mode, color space).
    const under = presented ? this.gpu.readPresented(x, y, w, h) : this.gpu.readPixels(x, y, w, h);
    return under instanceof Uint8Array ? over(under) : under.then(over);
  }

  /** The render backend in use. */
  get renderer(): BackendKind {
    return this.backend.kind;
  }

  // ------------------------------------------------------------------ view

  /** Device pixels per document pixel. */
  get zoom(): number { return this.view.zoom; }
  set zoom(z: number) { this.view.zoom = z; }
  /** The rendered origin, aligned to device pixels for drawing and hit testing. */
  get panX(): number { return this.view.panX; }
  get panY(): number { return this.view.panY; }
  /** Device pixel ratio the canvas is drawn at. */
  get dpr(): number { return this.view.dpr; }
  /** Local to this viewport (never saved with the document or sent to a host). */
  get showRulers(): boolean { return this.view.showRulers; }
  set showRulers(on: boolean) { this.view.showRulers = on; }
  get cssZoom(): number { return this.view.cssZoom; }
  get pixelGridReadable(): boolean { return this.view.pixelGridReadable; }

  /**
   * Converts client (CSS) coordinates to document coordinates (fractional, pixel-edge based).
   * `rect` is the canvas's client rect when the caller already has it (one read per event).
   */
  toDoc(clientX: number, clientY: number, rect?: DOMRectReadOnly): { x: number; y: number } {
    const r = rect ?? this.canvas.getBoundingClientRect();
    return this.view.deviceToDoc((clientX - r.left) * this.view.dpr, (clientY - r.top) * this.view.dpr);
  }

  /** Converts document coordinates (pixel edges) to client (CSS) coordinates. */
  toClient(x: number, y: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    const p = this.view.docToDevice(x, y);
    return { x: r.left + p.x / this.view.dpr, y: r.top + p.y / this.view.dpr };
  }

  /** Fit and center the artwork in the clear rectangle left by the panels. */
  fit(mode: FitMode = "exact"): void {
    this.view.fit(mode);
  }

  /** Re-fits only if the user has not zoomed or panned themselves. */
  refit(): void {
    this.view.refit();
  }

  /** True when the fitted artwork still clears the chrome it was fitted around (measured now). */
  fitStillClear(): boolean {
    return this.view.fitStillClear();
  }

  /** Repositions after ruler insets change, preserving the zoom of an adjusted view. */
  center(): void {
    this.view.center();
  }

  actualSize(): void {
    this.setZoom(nearestLevel(this.view.dpr));
  }

  /** Sets zoom keeping the document point under (ax, ay) device px fixed. */
  setZoom(z: number, ax?: number, ay?: number): void {
    this.input.clearMiddleClick();
    this.view.setZoom(z, ax, ay);
  }

  /** The view as zoom (device px per document px), pan (device px) and device pixel ratio. */
  getView(): ViewState {
    return this.view.getView();
  }

  /** Restores a view from `getView()`, converting it if the device pixel ratio changed since. */
  setView(v: ViewState): void {
    this.view.setView(v);
  }

  zoomStep(dir: 1 | -1, ax?: number, ay?: number): void {
    const next = this.view.stepLevel(dir);
    if (next !== undefined) this.setZoom(next, ax, ay);
  }

  /** Reprojects the stationary pointer after a keyboard zoom changes the view. */
  refreshPointerHover(): void {
    this.input.refreshPointerHover();
  }

  panBy(dx: number, dy: number): void {
    this.view.panBy(dx, dy);
  }

  /** Reports a view change to listeners. */
  reportView(): void {
    this.onViewChange?.();
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const r = this.stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    this.zeroSize = r.width === 0 || r.height === 0;
    const changed = this.view.resize(w, h, dpr);
    // Suspended (hidden page, no size), or just resumed and drawn at this size.
    if (this.syncSuspend()) return;
    if (!changed) {
      this.request();
      return;
    }
    // Both canvases are sized here and drawn below, in the same task.
    if (!this.backend.sharesTopCanvas) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.backend.resize(w, h);
    // A screen too large for the GPU (or fitting again) swaps backends, which draws.
    if (this.checkGpuScreen()) return;
    // Resizing clears the bitmap: repaint in this same frame, so no blank frame is presented.
    if (this.frameReq) {
      cancelAnimationFrame(this.frameReq);
      this.frameReq = 0;
    }
    this.draw();
  }

  // ------------------------------------------------------------------ host hooks

  /** Reports an error thrown by host code (overlay, display, interaction). */
  get onHostError(): ((err: unknown) => void) | null {
    return this.hostError;
  }
  set onHostError(fn: ((err: unknown) => void) | null) {
    this.hostError = fn;
    this.source.onHostError = fn;
    this.vector.onHostError = fn;
  }

  /** Shows a host picture instead of the source composite, or the source again with null. */
  setDisplay(display: ViewportDisplay | null): void {
    this.source.setDisplay(display, this.backend);
    this.request();
  }

  get hasDisplay(): boolean {
    return this.source.hasDisplay;
  }

  /** Samples the same displayed composite used by the canvas for the filmstrip. */
  sampleDisplay(frameId: string, width: number, height: number): Uint8ClampedArray<ArrayBuffer> | undefined {
    return this.source.sampleDisplay(frameId, width, height);
  }

  /** Playback mode: hides the onion skin and caches each composited frame until any edit. */
  setPlaying(on: boolean): void {
    if (on === this.source.playing) return;
    this.source.setPlaying(on, this.backend);
    this.request();
  }

  /** Ends raster input before a host display or target change, including a deferred touch tap. */
  cancelRasterGesture(): void {
    this.input.cancelRasterGesture();
  }

  addOverlay(entry: ViewportOverlayEntry): () => void {
    return this.vector.addOverlay(entry, () => this.request());
  }

  /** Binds (or with null, unbinds) the active host interaction; any gesture in progress is cancelled. */
  setInteraction(binding: ViewportInteractionBinding | null, reason = "tool-change"): void {
    this.input.setInteraction(binding, reason);
  }

  get interactionCursor(): string | null {
    return this.input.interactionCursor;
  }

  get gestureActive(): boolean {
    return this.input.gestureActive;
  }

  /** Ends a host gesture in progress with `cancel(reason)`, exactly once. */
  cancelHostGesture(reason: string): void {
    this.input.cancelHostGesture(reason);
  }

  // ------------------------------------------------------------------ rendering

  /** Marks a document rectangle (or with null, everything) as changed and schedules a frame. */
  invalidate(rect: Rect | null): void {
    this.source.invalidate(rect);
    this.request();
  }

  /** Schedules one frame (at most one per animation frame). */
  request(): void {
    if (this.frameReq) return;
    this.frameReq = requestAnimationFrame((now) => {
      this.frameReq = 0;
      this.source.noteFrame(now);
      this.draw();
    });
  }

  private readonly style: VectorStyle = {
    token: (name, fallback) => this.token(name, fallback),
    fontFamily: () => (this.css ?? getComputedStyle(this.stage)).fontFamily,
  };

  private token(name: string, fallback: string): string {
    return (this.css ?? getComputedStyle(this.stage)).getPropertyValue(name).trim() || fallback;
  }

  /** Draws one frame now: pixel layer through the backend, then the shared vector pass. */
  private draw(): void {
    if (this.suspended) return;
    const backend = this.backend;
    const source = this.source;
    source.update(backend);
    source.updateOnion(backend);
    const v = this.view;
    const doc = this.editor.doc;
    const W = v.width;
    const H = v.height;
    const panX = v.panX;
    const panY = v.panY;
    // One computed-style read per frame; every token comes from it. A backend repaints its
    // cached pixel layer only when a value differs, so host style overrides still apply.
    const css = getComputedStyle(this.stage);
    this.css = css;
    const plan = makePlan({
      width: W, height: H, dpr: v.dpr, zoom: v.zoom, panX, panY, docWidth: doc.width, docHeight: doc.height,
      grid: this.grid, onion: source.onionWanted, theme: readPixelTheme(css.backgroundColor, (n, f) => this.token(n, f)),
    });
    backend.drawPixels(plan);
    const ctx = backend.vectorContext();
    const layer = !backend.sharesTopCanvas;
    if (layer) {
      // The top canvas is the transparent vector layer over the GPU canvas. It is cleared only when
      // something was drawn on it since the last clear (the last frame, or a host overlay drawing
      // between frames): a frame that draws nothing there (a pan, a stroke without a cursor) then
      // leaves the layer untouched, so the browser does not re-present a screen-sized transparent
      // canvas (3 million device px on a phone at DPR 3).
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const probe = inkProbe(ctx);
      if (this.vectorInk || probe.ink) ctx.clearRect(0, 0, W, H);
      probe.ink = false;
    }

    const dw = doc.width * v.zoom;
    const dh = doc.height * v.zoom;
    const viewAttr = `${panX},${panY},${v.zoom},${v.dpr},${W},${H}`;
    if (this.canvas.dataset.view !== viewAttr) this.canvas.dataset.view = viewAttr;
    // The first-run caption sits under the artboard when there is room for it.
    const artX = `${Math.round((panX + dw / 2) / v.dpr)}px`;
    const artBottom = `${Math.round((panY + dh) / v.dpr)}px`;
    const room = v.roomBelow(dw, dh) / v.dpr; // room cached by the last fit, not measured per frame
    const st = this.stage.style;
    if (st.getPropertyValue("--pixiful-art-x") !== artX) st.setProperty("--pixiful-art-x", artX);
    if (st.getPropertyValue("--pixiful-art-bottom") !== artBottom) st.setProperty("--pixiful-art-bottom", artBottom);
    const low = room < 40 || panX < 0 || panX + dw > W ? "low" : "ok";
    if (this.stage.dataset.artRoom !== low) this.stage.dataset.artRoom = low;

    this.vector.draw(ctx, {
      zoom: v.zoom, dpr: v.dpr, panX, panY, width: W, height: H, insetX: v.insetX, insetY: v.insetY, showRulers: v.showRulers,
    }, this.style);
    if (layer) this.vectorInk = inkProbe(ctx).ink;
    // A time-sliced recomposite continues in the next frame.
    if (source.busy) this.request();
  }

  private syncAnts(): void {
    const want = !!this.editor.selection && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (want && !this.antsTimer) {
      // Stepped, not eased: the ants advance one dash every 240 ms.
      this.antsTimer = window.setInterval(() => {
        this.vector.antsOffset = (this.vector.antsOffset + 1) % 2;
        this.request();
      }, 240);
    } else if (!want && this.antsTimer) {
      clearInterval(this.antsTimer);
      this.antsTimer = 0;
    }
  }

  destroy(): void {
    this.input.destroy();
    this.vector.clearOverlays();
    this.source.setDisplay(null, null);
    cancelAnimationFrame(this.frameReq);
    clearInterval(this.antsTimer);
    this.ro.disconnect();
    this.io?.disconnect();
    unreserveContext(this.contextKey);
    clearTimeout(this.parkTimer);
    clearTimeout(this.predictTimer);
    this.stopWaiting?.();
    this.dropHeld();
    this.dprCleanup?.();
    for (const d of this.disposers) d();
    this.disposers = [];
    this.source.dispose();
    this.destroyed = true;
    this.webgpuJob.cancel();
    if (this.backend !== this.gpu) this.backend.destroy();
    // Frees the WebGL context and its slot in the page budget, or this editor's use of the shared
    // WebGPU device (a reconnect mounts a new viewport).
    this.gpu?.destroy();
    this.gpu = null;
    delete (this.canvas as unknown as Record<symbol, unknown>)[READ_SCREEN];
  }
}
