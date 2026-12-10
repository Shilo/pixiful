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
import {
  backendChain, backOff, contextRegistry, endBackOff, LossPolicy, OFFSCREEN_RELEASE_MS, PendingBackend, wantsWebGPU,
  type BackendHost, type BackendKind, type GpuBackend, type GpuProvider, type Refusal, type ReleaseReason, type RenderBackend, type RendererPreference,
} from "./backend.js";
import { Canvas2DBackend } from "./canvas2d.js";
import { browserIdle } from "./frame-source.js";
import { webgl2Provider } from "./webgl2.js";

/** What the lifecycle needs from the façade. */
export interface LifecycleHost extends BackendHost {
  /** The document the backend must show (its size). */
  doc(): { width: number; height: number };
  /** The screen (both canvases) in device px. */
  screen(): { width: number; height: number };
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

/** How long a stage stays out of view before its GPU backend is released (page-wide, host-tunable). */
function offscreenDelay(): number {
  const ms = contextRegistry().offscreenMs;
  return typeof ms === "number" && ms >= 0 ? ms : OFFSCREEN_RELEASE_MS;
}

const pageHidden = (): boolean => globalThis.document?.visibilityState === "hidden";

/** Stands in while suspended: holds no pixels and draws nothing until it is shown again. */
function idleBackend(vector: () => CanvasRenderingContext2D): RenderBackend {
  const none = () => {};
  return {
    kind: "canvas2d", sharesTopCanvas: true, onLost: null, onRestored: null,
    resize: none, setArt: none, uploadArt: none, setOnion: none, drawPixels: none, destroy: none, vectorContext: vector,
  };
}

/**
 * WebGPU, loaded as its own chunk on first use and created on the page's shared device. Only an
 * explicit `webgpu` preference uses it, so a fallback (software) adapter is accepted, as asked.
 */
function webgpuProvider(host: BackendHost, vector: () => CanvasRenderingContext2D): GpuProvider<"webgpu", Promise<GpuBackend>> {
  return {
    kind: "webgpu",
    create: (docWidth, docHeight) => import("./webgpu.js").then((m) => m.createWebGPU(host, vector, { refuseFallback: false, docWidth, docHeight })),
    release: (gpu) => gpu.destroy(),
  };
}

export class BackendLifecycle {
  /** The backend drawing now (an idle stand-in while suspended). */
  backend: RenderBackend;
  /**
   * The GPU backend while it holds a context: active, or standing by after a loss until a restore
   * (WebGL 2) or while the screen is too large for it. A lost WebGPU device is replaced, not kept.
   */
  gpu: GpuBackend | null = null;
  /** The page is hidden or the stage has no size: the backends and their caches are released until it shows. */
  suspended = false;
  #preference: RendererPreference;
  #key: object;
  #webgl2: Providers["webgl2"];
  #webgpu: Providers["webgpu"];
  #canvas2d: () => RenderBackend;
  /** WebGL 2 may be used: wanted, available and the top canvas is a transparent layer. */
  #gpuAllowed: boolean;
  /** WebGPU being loaded and created, to swap in when ready. */
  #webgpuJob = new PendingBackend<GpuBackend>();
  /** WebGPU was refused here (no adapter, software adapter for auto) or lost too often. */
  #webgpuGivenUp = false;
  #webgpuLoss = new LossPolicy();
  /** The editor drew with WebGPU when it was suspended: it goes straight back to it on resume. */
  #resumeWebGPU = false;
  /** The stage is scrolled out of view (IntersectionObserver), parked or about to be. */
  #offscreen = false;
  /**
   * Off screen for longer than `offscreenMs`: the GPU backend is released (Canvas 2D stands in,
   * keeping the picture on the top canvas) and idle prefetch stops, until the stage nears the view.
   */
  #parked = false;
  /** The GPU backend the editor drew with when it was parked, to take it back on return. */
  #parkedKind: BackendKind | null = null;
  #parkTimer: ReturnType<typeof setTimeout> | undefined;
  /** Stops retrying WebGL 2 when a slot frees (set while refused for the page budget). */
  #stopWaiting: (() => void) | null = null;
  /** A WebGPU backend that became ready during a gesture: it swaps in when the gesture ends. */
  #heldWebGPU: GpuBackend | null = null;
  /** A GPU promotion (restore, fit) asked for during a gesture: tried when the gesture ends. */
  #deferTry = false;
  /** A screen that fits the GPU again during a gesture: checked again at its end. */
  #screenRetry = false;
  /** The stage has no size (`display: none` on it or an ancestor). */
  #zeroSize: boolean;
  /** Why WebGL 2 is not in use, or null. */
  #gpuRefusal: Refusal | null = null;
  #loss = new LossPolicy();
  /**
   * A WebGL 2 promotion is scheduled (`promoteLater`): at mount without a spare context, when the
   * page shows again and when a parked editor returns. It does nothing for an editor parked, hidden
   * or removed by then (a parked one asks again on return, a hidden one on show).
   */
  #promoting = false;
  /** Counts the promotions scheduled: only the latest runs. */
  #promotion = 0;
  /** Runs a promotion after the next painted frame, in idle time (replaced in tests). */
  #schedule: (fn: () => void) => void;
  #destroyed = false;
  readonly #host: LifecycleHost;

  constructor(host: LifecycleHost, opts: LifecycleOptions) {
    this.#host = host;
    const { canvas, stage } = host;
    const vector = () => canvas.getContext("2d")!;
    this.#preference = opts.preference;
    this.#key = opts.key;
    const chain = backendChain(this.#preference);
    const p = opts.providers ?? {};
    this.#webgl2 = p.webgl2 !== undefined ? p.webgl2 : typeof WebGL2RenderingContext !== "undefined" ? webgl2Provider(host, vector, this.#preference === "auto", opts.key) : null;
    this.#webgpu = p.webgpu !== undefined ? p.webgpu : (globalThis.navigator as { gpu?: unknown } | undefined)?.gpu ? webgpuProvider(host, vector) : null;
    this.#canvas2d = p.canvas2d ?? (() => new Canvas2DBackend(canvas));
    this.#gpuAllowed = chain.includes("webgl2") && !!this.#webgl2;
    // A hidden page or a stage without size takes no context until it shows.
    const box = stage.getBoundingClientRect();
    this.#zeroSize = box.width === 0 || box.height === 0;
    const asleep = this.#zeroSize || pageHidden();
    // An editor that drew with WebGPU before (a re-insert) goes back to it with Canvas 2D standing in:
    // it takes no WebGL context on the way.
    const drewWebGPU = !!this.#webgpu && chain.includes("webgpu") && !!contextRegistry().webgpu?.has(this.#key);
    this.#resumeWebGPU = drewWebGPU && asleep;
    // WebGL 2 now when a removed editor's context is spare (adopting it costs about 1 ms), else it is
    // promoted after the first frame; a sleeping editor creates it on show.
    const promoting = this.#gpuAllowed && !asleep && !drewWebGPU;
    const gpu = promoting && this.#hasSpare() ? this.#createGpu() : null;
    // WebGPU, when asked for by name: it loads in the background while the next backend of the chain
    // draws, and swaps in when ready.
    const webgpu = drewWebGPU || wantsWebGPU(this.#preference, !!this.#webgpu);
    if (!webgpu && !this.#webgpu) this.#webgpuGivenUp = true;
    // Over a GPU canvas the top canvas is a transparent vector layer, and a context's alpha cannot
    // change later. Take it transparent when a GPU backend may run (Canvas 2D standing in paints an
    // opaque bed on it); otherwise keep today's opaque canvas.
    if (this.#gpuAllowed || webgpu) canvas.getContext("2d", { alpha: true });
    this.suspended = asleep;
    host.setPrefetch(!asleep);
    // A GPU backend shows its canvas (an adopted spare context may have stood by hidden).
    gpu?.setVisible(true);
    this.backend = asleep ? idleBackend(vector) : gpu ?? this.#makeCanvas2D(promoting);
    this.#schedule = opts.promote ?? ((fn: () => void) => requestAnimationFrame(() => browserIdle()(fn)));
    if (promoting && !gpu) this.#promoteLater();
  }

  /** True when a removed editor's WebGL 2 context is spare and this editor could adopt it now. */
  #hasSpare(): boolean {
    const provider = this.#webgl2;
    return provider?.hasSpare ? provider.hasSpare() : !!contextRegistry().spares?.size;
  }

  /**
   * Schedules a WebGL 2 promotion: Canvas 2D draws now (the mount's first frame, the first frame
   * after the page shows, the picture a parked editor kept) and WebGL 2 swaps in afterwards, because
   * creating a context blocks the main thread (30–40 ms for a page's first in Firefox and WebKit,
   * 80–100 ms on a phone). It runs in idle time after the next frame is painted (a frame callback runs
   * before its paint), so pending input goes first; without `requestIdleCallback` (Safari) 50 ms
   * later. A gesture in progress puts it off again. Refused for good (software rendering, no
   * WebGL 2), the editor never asks again; refused for the budget, it waits for a slot. `returning`:
   * the editor had WebGL 2 before (a slot may be kept for it), so the promotion ends that slot too.
   */
  #promoteLater(returning = false): void {
    // One run per request: an earlier one still scheduled (hidden and shown again) does nothing.
    const turn = ++this.#promotion;
    this.#promoting = true;
    const promote = (): void => {
      if (turn !== this.#promotion || !this.#promoting || this.#destroyed) return;
      // The stand-in may draw on (a gesture puts the promotion off, or it is refused or parked by
      // now): it builds its caches. Replaced by WebGL 2 below, it draws no more frames.
      if (this.backend instanceof Canvas2DBackend) this.backend.lean = false;
      if (this.#host.busy()) return this.#schedule(promote);
      this.#promoting = false;
      this.#tryGpu();
      if (this.#gpuRefusal === "caveat" || this.#gpuRefusal === "unsupported") this.#gpuAllowed = false;
      // A slot kept for this editor's return was taken back with the context, or has no use now.
      // Parked or hidden by now, it took none: the slot stays kept for its return.
      if (returning && !this.#parked && !this.suspended) this.#webgl2?.unreserve?.();
    };
    this.#schedule(promote);
  }

  /** Starts WebGPU in the background when wanted (once the façade is wired and has drawn). */
  start(): void {
    this.#startWebGPU();
  }

  // ------------------------------------------------------------------ inputs from the façade

  /** The stage was resized (`zeroSize`: it has no size); true while suspended or when it resumed (and drew). */
  resized(zeroSize: boolean): boolean {
    this.#zeroSize = zeroSize;
    return this.#syncSuspend();
  }

  /** The page's visibility changed. */
  visibilityChanged(): void {
    this.#syncSuspend();
  }

  /** The stage left (`offscreen`) or neared the view. */
  intersection(offscreen: boolean): void {
    if (offscreen === this.#offscreen || this.#destroyed) return;
    this.#offscreen = offscreen;
    clearTimeout(this.#parkTimer);
    this.#parkTimer = undefined;
    if (offscreen) this.#parkTimer = setTimeout(() => this.#park(), offscreenDelay());
    else this.#unpark();
  }

  /** The end of a gesture: a WebGPU backend that became ready, or a promotion, happens now. */
  gestureEnded(): void {
    const held = this.#heldWebGPU;
    this.#heldWebGPU = null;
    if (held) this.#adoptWebGPU(held);
    if (this.#deferTry) {
      this.#deferTry = false;
      this.#tryGpu();
    }
    if (this.#screenRetry) {
      this.#screenRetry = false;
      this.screenResized();
    }
  }

  /** A document of another size: demote (and free the context) when it no longer fits a texture; promote when it fits again. */
  documentChanged(): void {
    const gpu = this.gpu;
    const { width, height } = this.#host.doc();
    if (gpu && this.backend === gpu && !gpu.fits(width, height)) {
      if (gpu.kind === "webgl2") this.#gpuRefusal = "texture-size";
      this.#swap(this.#makeCanvas2D());
      this.#release(gpu, "replaced");
      this.gpu = null;
    } else if (!this.#promoting && (!gpu || gpu.kind !== "webgpu")) this.#tryGpu();
  }

  /**
   * The screen was resized: the GPU cannot show a screen this large (its texture or viewport limit,
   * or the browser gave a smaller drawing buffer), so Canvas 2D shows it, and the GPU backend takes
   * over again once it fits. Returns true when it swapped (and so drew).
   */
  screenResized(): boolean {
    const gpu = this.gpu;
    if (!gpu || this.suspended) return false;
    const { width: w, height: h } = this.#host.screen();
    if (this.backend === gpu && !gpu.fitsScreen(w, h)) {
      this.#gpuRefusal = "screen-size";
      this.#swap(this.#makeCanvas2D());
      return true;
    }
    const { width: dw, height: dh } = this.#host.doc();
    if (this.backend !== gpu && this.#gpuRefusal === "screen-size" && gpu.fitsScreen(w, h) && gpu.fits(dw, dh)) {
      // A swap during a stroke would change the picture under the pen: it waits for the gesture's end.
      if (this.#host.busy()) {
        this.#screenRetry = true;
        return false;
      }
      this.#gpuRefusal = null;
      this.#swap(gpu);
      return true;
    }
    return false;
  }

  destroy(): void {
    this.#webgl2?.unreserve?.();
    clearTimeout(this.#parkTimer);
    this.#stopWaiting?.();
    this.#dropHeld();
    this.#destroyed = true;
    this.#webgpuJob.cancel();
    if (this.backend !== this.gpu) this.backend.destroy();
    // Frees the WebGL context (or keeps it spare for the next editor) and its slot in the page
    // budget, or this editor's use of the shared WebGPU device (a reconnect mounts a new viewport).
    if (this.gpu) this.#release(this.gpu, "remove");
    this.gpu = null;
  }

  // ------------------------------------------------------------------ off screen

  /**
   * Off screen for `offscreenMs`: releases the GPU backend (its WebGL context, its slot kept for its
   * return, or its use of the shared WebGPU device) and the prefetched frames. Canvas 2D takes over
   * in this same task, so the top canvas keeps a complete picture: scrolling back never shows a
   * blank frame, even before the GPU backend returns. A gesture in progress keeps everything.
   */
  #park(): void {
    this.#parkTimer = undefined;
    if (this.#parked || !this.#offscreen || this.suspended || this.#destroyed) return;
    if (this.#host.busy()) {
      this.#parkTimer = setTimeout(() => this.#park(), offscreenDelay());
      return;
    }
    this.#parked = true;
    this.#host.setPrefetch(false);
    const gpu = this.gpu;
    // A backend standing by (lost awaiting a restore, or held back for a too-large screen) counts
    // too: `tryGpu` decides on return whether it may be used.
    // An editor still waiting for a slot of the page budget, or for a document its textures can hold,
    // asks again on its return (a slot freed or a size change while it was parked was not acted on).
    const retry = this.#gpuRefusal === "budget" || this.#gpuRefusal === "texture-size";
    this.#parkedKind = gpu ? gpu.kind : this.#webgpuJob.pending || this.#heldWebGPU ? "webgpu"
      : this.#promoting || (this.#gpuAllowed && retry) ? "webgl2" : null;
    this.#webgpuJob.cancel();
    this.#dropHeld();
    if (!gpu) return;
    this.gpu = null;
    this.#releaseLost(gpu);
    if (this.backend === gpu) this.#install(this.#makeCanvas2D());
    this.#release(gpu, "park");
  }

  /** Back near the view: the editor takes back the GPU backend it drew with when parked. */
  #unpark(): void {
    if (!this.#parked || this.#destroyed) return;
    this.#parked = false;
    const kind = this.#parkedKind;
    this.#parkedKind = null;
    this.#host.setPrefetch(!this.suspended);
    if (this.suspended) {
      // The page shows it again later: resume goes back to what it drew with.
      this.#resumeWebGPU = kind === "webgpu";
      return;
    }
    // WebGPU editors go back to WebGPU without taking a WebGL context on the way.
    if (kind === "webgpu") this.#startWebGPU();
    else if (kind === "webgl2") this.#returnToWebGL2();
  }

  /**
   * A parked editor takes WebGL 2 back on its return to view. A spare context is adopted at once
   * (about 1 ms); otherwise creating one would block the scroll, so Canvas 2D keeps drawing and the
   * promotion follows it (`promoteLater`), where the slot kept for this editor ends too: taken back
   * with the context, or of no use once refused.
   */
  #returnToWebGL2(): void {
    if (!this.#gpuAllowed) return void this.#webgl2?.unreserve?.();
    if (!this.#hasSpare()) return this.#promoteLater(true);
    this.#tryGpu();
    // Taken back (the reservation ends with it), deferred to a gesture's end, or refused: not kept.
    if (!this.#deferTry) this.#webgl2?.unreserve?.();
  }

  /**
   * A lost WebGL context awaiting its restore is released (parked or suspended): a new one later
   * counts as that restore (one of its `LOSS_RETRIES`).
   */
  #releaseLost(gpu: GpuBackend): void {
    if (gpu.kind === "webgl2" && this.#loss.lost) this.#loss.onRestored();
  }

  #dropHeld(): void {
    if (this.#heldWebGPU) this.#release(this.#heldWebGPU, "replaced");
    this.#heldWebGPU = null;
    this.#deferTry = false;
  }

  #release(gpu: GpuBackend, why: ReleaseReason): void {
    (gpu.kind === "webgl2" ? this.#webgl2 : this.#webgpu)!.release(gpu, why);
  }

  /** `standIn`: until the WebGL 2 promotion, drawn without its screen-sized caches (`Canvas2DBackend.lean`). */
  #makeCanvas2D(standIn = false): RenderBackend {
    const backend = this.#canvas2d();
    if (standIn && backend instanceof Canvas2DBackend) backend.lean = true;
    backend.onRestored = () => this.#host.rebind();
    return backend;
  }

  // ------------------------------------------------------------------ WebGL 2

  /** Creates the WebGL 2 backend, or records why it cannot be used here (null). */
  #createGpu(): GpuBackend | null {
    const { width, height } = this.#host.doc();
    const provider = this.#webgl2!;
    try {
      const gpu = provider.create(width, height, !this.#offscreen);
      gpu.onLost = () => this.#gpuLost();
      gpu.onRestored = () => {
        this.#loss.onRestored();
        this.#tryGpu();
      };
      this.#gpuRefusal = null;
      this.#stopWaiting?.();
      this.#stopWaiting = null;
      return (this.gpu = gpu);
    } catch (error) {
      this.#gpuRefusal = (error as { reason?: Refusal }).reason ?? "unsupported";
      // Asked in view and refused: a slot kept for this editor's return (parked) has no use now, and
      // would only turn away editors out of view.
      provider.unreserve?.();
      // Refused for the page budget: tried again whenever another editor frees a slot.
      if (this.#gpuRefusal === "budget" && !this.#stopWaiting && provider.waitForSlot) {
        this.#stopWaiting = provider.waitForSlot(() => {
          if (this.#gpuRefusal === "budget" && !this.gpu) this.#tryGpu();
        });
      }
      return null;
    }
  }

  /** Swaps to the GPU backend when it may be used now (after a restore, or a document that fits again). */
  #tryGpu(): void {
    // A swap during a stroke would change the picture under the pen: it waits for the gesture's end.
    if (this.#host.busy()) {
      this.#deferTry = true;
      return;
    }
    // WebGPU on its way (a re-insert or show of a WebGPU editor): no WebGL context in between.
    if (!this.#webgpuJob.pending) this.#tryWebGL2();
    this.#startWebGPU();
  }

  #tryWebGL2(): void {
    if (this.#destroyed || this.suspended || this.#parked || !this.#gpuAllowed || pageHidden()) return;
    if (this.gpu && this.backend === this.gpu) return;
    // A backend standing by (lost, or held back for the screen) may not hold a document that changed
    // size meanwhile: it is let go, and a new one is asked for (which refuses a size it cannot hold).
    const { width, height } = this.#host.doc();
    if (this.gpu && !this.gpu.fits(width, height)) {
      const gpu = this.gpu;
      this.gpu = null;
      this.#releaseLost(gpu);
      this.#release(gpu, "replaced");
    }
    const afterLoss = this.#loss.lost;
    if (!this.#loss.take(true)) return;
    const gpu = this.gpu ?? this.#createGpu();
    if (!gpu) return;
    this.#swap(gpu);
    // A restored context draws again: the page is no longer short of contexts.
    if (afterLoss && this.backend === gpu) endBackOff(contextRegistry());
  }

  /**
   * A context loss we did not cause (eviction, GPU reset): Canvas 2D takes over at once, editors
   * that never had a context get none for a while, and the GPU backend is dropped when out of retries.
   */
  #gpuLost(): void {
    this.#loss.onLost();
    this.#gpuRefusal = "lost";
    backOff(contextRegistry());
    if (this.backend === this.gpu) this.#swap(this.#makeCanvas2D());
    if (this.#loss.exhausted && this.gpu) {
      this.#release(this.gpu, "replaced");
      this.gpu = null;
      this.#gpuAllowed = false;
      // Out of WebGL 2 retries: WebGPU when it was asked for by name (an explicit `webgpu` that fell back).
      this.#startWebGPU();
    }
  }

  // ------------------------------------------------------------------ WebGPU

  /** True when this editor should be on WebGPU now: asked for by name, and not given up. */
  #wantsWebGPU(): boolean {
    return !this.#webgpuGivenUp && wantsWebGPU(this.#preference, !!this.#webgpu);
  }

  /**
   * Loads and creates WebGPU in the background when wanted; the backend drawing now stays until it
   * is ready. Never awaited: the swap happens in the task that receives the backend.
   */
  #startWebGPU(): void {
    if (this.#destroyed || this.suspended || this.#parked || this.#webgpuJob.pending || this.#heldWebGPU || this.gpu?.kind === "webgpu") return;
    if (pageHidden() || !this.#wantsWebGPU()) return;
    const { width, height } = this.#host.doc();
    const provider = this.#webgpu!;
    this.#webgpuJob.start(
      () => provider.create(width, height, !this.#offscreen),
      (gpu) => this.#adoptWebGPU(gpu),
      (error) => this.#webgpuFailed((error as { reason?: Refusal }).reason ?? "unsupported"),
    );
  }

  /**
   * Creating WebGPU failed. A device lost (or failing) after it was obtained counts as a loss: it is
   * asked again, at most `LOSS_RETRIES` times. No adapter or a refused (software) one gives up for
   * good; a too-large document is asked again once one fits. Giving up falls back to WebGL 2 when the
   * chain allows it.
   */
  #webgpuFailed(reason: Refusal): void {
    if (reason === "texture-size") return;
    if (reason === "lost") {
      // The loss is counted once: the new request takes its retry now, so adopting what it brings
      // takes none (`adoptWebGPU`).
      this.#webgpuLoss.onLost();
      this.#webgpuLoss.onRestored();
      if (this.#webgpuLoss.take(true)) {
        this.#startWebGPU();
        return;
      }
    }
    this.#giveUpWebGPU();
  }

  /** WebGPU is not used again by this editor: WebGL 2 when the chain allows it, else Canvas 2D stays. */
  #giveUpWebGPU(): void {
    this.#webgpuGivenUp = true;
    contextRegistry().webgpu?.delete(this.#key);
    // WebGL 2 was refused for good here (no WebGL 2, software rendering): stop asking for it on
    // every new document.
    if (!this.gpu && (this.#gpuRefusal === "caveat" || this.#gpuRefusal === "unsupported")) this.#gpuAllowed = false;
    else this.#tryGpu();
  }

  /**
   * WebGPU is ready: it becomes the active backend and draws in this same task (no blank frame),
   * then the backend that stood in is freed (its canvas, caches and any WebGL context, which is not
   * kept spare: an editor on WebGPU holds none). A screen too large for it leaves it standing by
   * under Canvas 2D (`install`, `screenResized`).
   */
  #adoptWebGPU(gpu: GpuBackend): void {
    if (this.#destroyed || this.suspended || this.#parked) {
      this.#release(gpu, "replaced");
      return;
    }
    // Its device was lost before it could draw (held during a stroke, or lost on the way): a loss.
    if (gpu.lost) {
      this.#release(gpu, "replaced");
      this.#webgpuFailed("lost");
      return;
    }
    if (this.#host.busy()) {
      // Ready during a stroke: it swaps in when the gesture ends (`gestureEnded`). A loss meanwhile
      // drops it and asks again, like a loss during creation.
      if (this.#heldWebGPU) this.#release(this.#heldWebGPU, "replaced");
      this.#heldWebGPU = gpu;
      gpu.onLost = () => {
        if (this.#heldWebGPU !== gpu) return;
        this.#heldWebGPU = null;
        this.#release(gpu, "replaced");
        this.#webgpuFailed("lost");
      };
      return;
    }
    const { width, height } = this.#host.doc();
    const fits = gpu.fits(width, height);
    this.#webgpuLoss.onRestored();
    if (!fits || !this.#wantsWebGPU() || !this.#webgpuLoss.take(!pageHidden())) {
      this.#release(gpu, "replaced");
      return;
    }
    gpu.onLost = () => this.#webgpuLost(gpu);
    (contextRegistry().webgpu ??= new WeakSet()).add(this.#key);
    const prev = this.backend;
    const old = this.gpu;
    this.gpu = gpu;
    this.#install(gpu);
    if (prev !== old) prev.destroy();
    if (old) this.#release(old, "replaced");
  }

  /**
   * The WebGPU device was lost: the next backend of the chain takes over at once, and a new device
   * is requested to come back, at most `LOSS_RETRIES` times (as WebGL 2 after a restore).
   */
  #webgpuLost(gpu: GpuBackend): void {
    if (this.gpu !== gpu) return;
    this.#webgpuLoss.onLost();
    this.gpu = null;
    if (this.backend === gpu) this.#install((this.#gpuAllowed && this.#loss.take(true) ? this.#createGpu() : null) ?? this.#makeCanvas2D());
    this.#release(gpu, "replaced");
    // Counted here, once: the new request takes the retry (as for a loss during creation).
    this.#webgpuLoss.onRestored();
    if (this.#webgpuLoss.take(true)) this.#startWebGPU();
    else this.#giveUpWebGPU();
  }

  // ------------------------------------------------------------------ suspend

  /** Suspends or resumes to match the page's visibility and the stage's size; true while suspended or when it resumed. */
  #syncSuspend(): boolean {
    const want = this.#zeroSize || pageHidden();
    if (want === this.suspended || this.#destroyed) return want;
    if (want) this.#suspend();
    else this.#resume();
    return true;
  }

  /** The page was hidden or the stage lost its size: release the GPU context, the backend caches and the playback cache. */
  #suspend(): void {
    this.suspended = true;
    // A WebGPU backend becoming ready (or held for a gesture's end) is dropped and asked again on show.
    this.#resumeWebGPU = this.gpu?.kind === "webgpu" || (!this.gpu && (this.#webgpuJob.pending || !!this.#heldWebGPU)) || (this.#parked && this.#parkedKind === "webgpu");
    this.#webgpuJob.cancel();
    this.#dropHeld();
    // The large render caches go too (below-active composite, prefetched frames, an onion in flight).
    this.#host.releaseCaches();
    this.#host.setPrefetch(false);
    this.#host.clearKept(this.backend);
    if (this.backend !== this.gpu) this.backend.destroy();
    if (this.gpu) {
      this.#releaseLost(this.gpu);
      // A suspended editor frees its context: none is kept spare for the next editor.
      this.#release(this.gpu, "suspend");
    }
    this.gpu = null;
    this.backend = idleBackend(() => this.#host.canvas.getContext("2d")!);
  }

  /**
   * Shown again: draw at once from the JS composite with Canvas 2D, and take the GPU backend back
   * after that frame (`promoteLater`), so the first frame never waits for a context.
   */
  #resume(): void {
    this.suspended = false;
    // An editor that drew with WebGPU gets WebGPU back, with Canvas 2D standing in until its device
    // is ready: it takes no WebGL context that an editor drawing with WebGL 2 before may want back.
    const webgpu = this.#resumeWebGPU;
    this.#resumeWebGPU = false;
    if (this.#parked) {
      // Still out of view: Canvas 2D keeps the picture; the GPU backend returns with the stage.
      if (webgpu) this.#parkedKind = "webgpu";
      this.#install(this.#makeCanvas2D());
      return;
    }
    this.#host.setPrefetch(true);
    // A spare context is adopted now (about 1 ms); creating one waits for the promotion, and the
    // stand-in for the few frames before it keeps no screen-sized caches (lean).
    const webgl2 = !webgpu && this.#gpuAllowed;
    const gpu = webgl2 && this.#hasSpare() && this.#loss.take(true) ? this.#createGpu() : null;
    const later = webgl2 && !gpu;
    this.#install(gpu ?? this.#makeCanvas2D(later));
    if (later) this.#promoteLater(true);
    else this.#webgl2?.unreserve?.();
    this.#startWebGPU();
    // Out of view while the page was hidden (or since it was mounted there): the release that could
    // not happen while suspended is timed again.
    if (this.#offscreen && !this.#parkTimer) this.#parkTimer = setTimeout(() => this.#park(), offscreenDelay());
  }

  // ------------------------------------------------------------------ swaps

  /**
   * Makes `next` the active backend and draws with it in this same task, so no blank frame is
   * shown: it gets the current composite as it is (no recomposite) and the current size.
   */
  #swap(next: RenderBackend): void {
    const prev = this.backend;
    if (prev === next) return;
    // A replaced Canvas 2D backend frees its caches; a GPU backend stands by for a restore.
    if (prev === this.gpu) this.gpu.setVisible(false);
    else prev.destroy();
    this.#install(next);
  }

  #install(next: RenderBackend): void {
    const { width: w, height: h } = this.#host.screen();
    const gpu = this.gpu;
    if (next === gpu) {
      gpu.setVisible(true);
      next.resize(w, h);
      if (!gpu.fitsScreen(w, h)) {
        // Too large a screen for it (or the browser clamped the drawing buffer): Canvas 2D shows it.
        this.#gpuRefusal = "screen-size";
        gpu.setVisible(false);
        next = this.#makeCanvas2D();
      }
    }
    this.backend = next;
    this.#host.adopt(next);
    this.#host.draw();
  }
}
