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
import { effectiveRenderer, storedRenderer, type RendererPreference } from "./render/backend.js";
import { FrameSource, type ViewportDisplay } from "./render/frame-source.js";
import { ViewportInput, type ViewportInteractionBinding } from "./render/input.js";
import { BackendLifecycle } from "./render/lifecycle.js";
import { makePlan, readPixelTheme } from "./render/plan.js";
import { checkerImage } from "./transparency.js";
import { inkProbe, VectorPass, type VectorStyle, type ViewportOverlayEntry } from "./render/vector.js";
import { nearestLevel, ViewModel, type FitMode, type ViewState } from "./render/view-model.js";

export type { ViewportDisplay } from "./render/frame-source.js";
export type { ViewportGesture, ViewportInteractionBinding, ViewportSample } from "./render/input.js";
export type { OverlayFrame, ViewportOverlayEntry } from "./render/vector.js";
export type { BackendKind, RendererPreference } from "./render/backend.js";

/** Test and diagnostic hook on the top canvas: reads composited screen pixels whatever the backend. */
export const READ_SCREEN = Symbol.for("pixiful.readScreen");

/** The stage counts as near the view this far outside it, so a GPU backend is back before it shows. */
const OFFSCREEN_MARGIN_PX = 200;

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
  /** Asked on each primary press (mouse, pen or touch): true makes it inert. Panning and pinch still work. */
  inertInput: (() => boolean) | null = null;

  readonly view: ViewModel;
  private readonly source: FrameSource;
  private readonly vector: VectorPass;
  #input: ViewportInput;
  /** Which backend draws, and when it changes. */
  private readonly life: BackendLifecycle;
  #hostError: ((err: unknown) => void) | null = null;
  #frameReq = 0;
  /** Set by destroy: no frame is scheduled after it (a late request would draw into released backends). */
  #dead = false;
  /** The document size the backends were last checked against (a resize or crop changes it in place). */
  #docWidth = 0;
  #docHeight = 0;
  #antsTimer = 0;
  #io: IntersectionObserver | null = null;
  #ro: ResizeObserver;
  #disposers: Array<() => void> = [];
  #dprCleanup: (() => void) | null = null;
  /** Computed style of the stage for the frame being drawn. */
  #css: CSSStyleDeclaration | null = null;
  /** The checker color of the previews' CSS checker tile, as last set. */
  #checkerColor = "";
  /** The top canvas may hold pixels (over a GPU backend: the last frame's overlays): clear it first. */
  #vectorInk = true;

  constructor(
    private readonly editor: Editor,
    readonly canvas: HTMLCanvasElement,
    private readonly stage: HTMLElement,
    opts: ViewportOptions = {},
  ) {
    this.view = new ViewModel({
      doc: () => this.editor.doc,
      getRoom: () => this.getRoom?.() ?? null,
      changed: () => this.request(),
      reported: () => this.onViewChange?.(),
    });
    this.view.showRulers = opts.showRulers ?? false;
    this.view.width = canvas.width;
    this.view.height = canvas.height;
    this.source = new FrameSource(editor);
    this.vector = new VectorPass(editor);
    const source = this.source;
    this.life = new BackendLifecycle({
      canvas, stage,
      doc: () => this.editor.doc,
      screen: () => this.view,
      busy: () => !!this.#input?.busy,
      adopt: (b) => {
        const { width: w, height: h } = this.view;
        // The top canvas may still hold the picture of the backend before (Canvas 2D).
        this.#vectorInk = true;
        if (!b.sharesTopCanvas) {
          // A new bitmap even at the same size: Chromium then drops the buffers Canvas 2D presented
          // on it (three screen-sized ones after the mount's stand-in frames); the transparent layer
          // gets one again when this adoption's frame clears it (18-before-after.md, "Blank editor
          // GPU memory").
          if (canvas.width === w && canvas.height === h) canvas.width = 0;
          canvas.width = w;
          canvas.height = h;
        }
        b.resize(w, h);
        source.adopt(b);
        stage.dataset.renderer = b.kind;
        this.#cancelFrame();
      },
      draw: () => this.draw(),
      setPrefetch: (on) => source.setPrefetch(on),
      releaseCaches: () => {
        source.releaseCaches();
        this.#cancelFrame();
      },
      clearKept: (b) => source.clearKept(b),
      rebind: () => {
        source.rebind();
        this.request();
      },
    }, { preference: effectiveRenderer(opts.renderer, globalThis.location?.search, storedRenderer()), key: opts.contextKey ?? canvas });
    source.alloc(this.life.backend);
    stage.dataset.renderer = this.life.backend.kind;
    (canvas as unknown as Record<symbol, unknown>)[READ_SCREEN] = (x: number, y: number, w: number, h: number, presented?: boolean) => this.#readScreen(x, y, w, h, presented);

    this.#ro = new ResizeObserver(() => this.#resize());
    this.#ro.observe(stage);
    // A DPR change (zoom, moving to another display) can leave the CSS box
    // unchanged, so ResizeObserver alone would miss it.
    const watchDpr = () => {
      const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      const onChange = () => {
        this.#resize();
        watchDpr();
      };
      mq.addEventListener("change", onChange, { once: true });
      this.#dprCleanup = () => mq.removeEventListener("change", onChange);
    };
    watchDpr();
    this.#input = new ViewportInput(this, editor);
    const off = [
      editor.events.on("pixels", ({ frameId, rect }) => {
        source.clearKept(this.life.backend);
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
        this.#input.invalidatePendingTap();
        source.dropOnion();
        this.invalidate(null);
      }),
      editor.events.on("overlay", () => this.request()),
      editor.events.on("history", () => source.clearKept(this.life.backend)),
      editor.events.on("frame", () => {
        this.#input.invalidatePendingTap();
        source.dropOnion();
        this.invalidate(null);
      }),
      // The onion neighbours follow the active clip.
      editor.events.on("clip", () => {
        source.dropOnion();
        this.request();
      }),
      editor.events.on("state", () => {
        this.#input.invalidatePendingTap();
        this.#syncAnts();
        this.view.followDocSize();
        // A resize or crop (or its undo) is a new size for the GPU's texture limit, like a new document.
        this.#checkDocSize();
        this.request();
      }),
      editor.events.on("document", () => {
        this.#input.clearPendingTap();
        source.clearKept(this.life.backend);
        this.#checkDocSize(true);
        this.request();
        this.view.fitted = false;
        this.fit();
      }),
    ];
    this.#disposers.push(...off);
    // A hidden page sheds the GPU context and the render caches; they are rebuilt from the JS
    // composite when it is shown again (mobile browsers kill background tabs by memory footprint).
    const onVisibility = () => this.life.visibilityChanged();
    document.addEventListener("visibilitychange", onVisibility);
    this.#disposers.push(() => document.removeEventListener("visibilitychange", onVisibility));
    // Swaps to a better backend wait for the end of a gesture (a demotion never waits).
    this.#input.onIdle = () => this.life.gestureEnded();
    // An editor scrolled out of view releases its GPU backend after a while (`BackendLifecycle.intersection`).
    if (typeof IntersectionObserver === "function") {
      this.#io = new IntersectionObserver((entries) => {
        const { isIntersecting, boundingClientRect: r } = entries[entries.length - 1]!;
        // A stage without size is not intersecting either; that is the lifecycle's suspend case.
        this.life.intersection(!isIntersecting && r.width > 0 && r.height > 0);
      }, { rootMargin: `${OFFSCREEN_MARGIN_PX}px` });
      this.#io.observe(stage);
    }
    this.#resize();
    this.#docWidth = editor.doc.width;
    this.#docHeight = editor.doc.height;
    this.life.start();
  }

  /**
   * Composited screen pixels (straight RGBA, device px) as the page shows them: the vector layer
   * over the GPU canvas, or the one Canvas 2D canvas. For tests and diagnostics.
   */
  #readScreen(x: number, y: number, w: number, h: number, presented = false): Uint8ClampedArray | Promise<Uint8ClampedArray> {
    const { backend, gpu } = this.life;
    const top = backend.vectorContext().getImageData(x, y, w, h).data;
    if (!gpu || backend !== gpu) return top;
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
    const under = presented ? gpu.readPresented(x, y, w, h) : gpu.readPixels(x, y, w, h);
    return under instanceof Uint8Array ? over(under) : under.then(over);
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
    this.#input.clearMiddleClick();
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
    this.#input.refreshPointerHover();
  }

  panBy(dx: number, dy: number): void {
    this.view.panBy(dx, dy);
  }

  /** Reports a view change to listeners. */
  reportView(): void {
    this.onViewChange?.();
  }

  #resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const r = this.stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    const changed = this.view.resize(w, h, dpr);
    // Suspended (hidden page, no size), or just resumed and drawn at this size.
    if (this.life.resized(r.width === 0 || r.height === 0)) return;
    if (!changed) {
      this.request();
      return;
    }
    // Both canvases are sized here and drawn below, in the same task.
    const backend = this.life.backend;
    if (!backend.sharesTopCanvas) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    backend.resize(w, h);
    // A screen too large for the GPU (or fitting again) swaps backends, which draws.
    if (this.life.screenResized()) return;
    // Resizing clears the bitmap: repaint in this same frame, so no blank frame is presented.
    this.#cancelFrame();
    this.draw();
  }

  /**
   * A new document, or a size change (always for a new document): the composite is reallocated at
   * the new size, unbound, and only then may the lifecycle demote or promote. A backend it swaps in
   * adopts the new composite (never a recomposite of the old size), and a GPU backend whose textures
   * cannot hold it is let go before it is ever given it.
   */
  #checkDocSize(always = false): void {
    const { width, height } = this.editor.doc;
    if (!always && width === this.#docWidth && height === this.#docHeight) return;
    this.#docWidth = width;
    this.#docHeight = height;
    this.source.alloc(null);
    this.life.documentChanged();
  }

  // ------------------------------------------------------------------ host hooks

  /** True while a tool draws its own edge for the selection (Generate's results). */
  get hideSelection(): boolean {
    return this.vector.hideSelection;
  }

  set hideSelection(hide: boolean) {
    if (this.vector.hideSelection === hide) return;
    this.vector.hideSelection = hide;
    this.request();
  }

  /** Reports an error thrown by host code (overlay, display, interaction). */
  get onHostError(): ((err: unknown) => void) | null {
    return this.#hostError;
  }
  set onHostError(fn: ((err: unknown) => void) | null) {
    this.#hostError = fn;
    this.source.onHostError = fn;
    this.vector.onHostError = fn;
  }

  /** Shows a host picture instead of the source composite, or the source again with null. */
  setDisplay(display: ViewportDisplay | null): void {
    this.source.setDisplay(display, this.life.backend);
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
    this.source.setPlaying(on, this.life.backend);
    this.request();
  }

  /** Ends raster input before a host display or target change, including a deferred touch tap. */
  cancelRasterGesture(): void {
    this.#input.cancelRasterGesture();
  }

  addOverlay(entry: ViewportOverlayEntry): () => void {
    return this.vector.addOverlay(entry, () => this.request());
  }

  /** Binds (or with null, unbinds) the active host interaction; any gesture in progress is cancelled. */
  setInteraction(binding: ViewportInteractionBinding | null, reason = "tool-change"): void {
    this.#input.setInteraction(binding, reason);
  }

  get interactionCursor(): string | null {
    return this.#input.interactionCursor;
  }

  get drawingWithMouse(): boolean {
    return this.#input.drawingWithMouse;
  }

  get gestureActive(): boolean {
    return this.#input.gestureActive;
  }

  /** Ends a host gesture in progress with `cancel(reason)`, exactly once. */
  cancelHostGesture(reason: string): void {
    this.#input.cancelHostGesture(reason);
  }

  // ------------------------------------------------------------------ rendering

  /** Marks a document rectangle (or with null, everything) as changed and schedules a frame. */
  invalidate(rect: Rect | null): void {
    this.source.invalidate(rect);
    this.request();
  }

  #cancelFrame(): void {
    if (this.#frameReq) {
      cancelAnimationFrame(this.#frameReq);
      this.#frameReq = 0;
    }
  }

  /** Schedules one frame (at most one per animation frame). */
  request(): void {
    if (this.#frameReq || this.#dead) return;
    this.#frameReq = requestAnimationFrame((now) => {
      this.#frameReq = 0;
      this.source.noteFrame(now);
      this.draw();
    });
  }

  #style: VectorStyle = {
    token: (name, fallback) => this.#token(name, fallback),
    fontFamily: () => (this.#css ?? getComputedStyle(this.stage)).fontFamily,
  };

  #token(name: string, fallback: string): string {
    return (this.#css ?? getComputedStyle(this.stage)).getPropertyValue(name).trim() || fallback;
  }

  /** Draws one frame now: pixel layer through the backend, then the shared vector pass. */
  private draw(): void {
    if (this.life.suspended) return;
    const backend = this.life.backend;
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
    this.#css = css;
    const plan = makePlan({
      width: W, height: H, dpr: v.dpr, zoom: v.zoom, panX, panY, docWidth: doc.width, docHeight: doc.height,
      grid: this.grid, onion: source.onionWanted, theme: readPixelTheme(css.backgroundColor, (n, f) => this.#token(n, f)),
    });
    backend.drawPixels(plan);
    if (plan.theme.checkB !== this.#checkerColor) {
      // Thumbnails and previews draw their CSS checker from the same theme read (see checkerImage).
      this.#checkerColor = plan.theme.checkB;
      ((this.stage.closest(".app") ?? this.stage) as HTMLElement).style.setProperty("--pixiful-checker-image", checkerImage(plan.theme.checkB));
    }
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
      if (this.#vectorInk || probe.ink) ctx.clearRect(0, 0, W, H);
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
    }, this.#style);
    if (layer) this.#vectorInk = inkProbe(ctx).ink;
    // A time-sliced recomposite continues in the next frame.
    if (source.busy) this.request();
  }

  #syncAnts(): void {
    const want = !!this.editor.selection && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (want && !this.#antsTimer) {
      // Stepped, not eased: the ants advance one dash every 240 ms.
      this.#antsTimer = window.setInterval(() => {
        this.vector.antsOffset = (this.vector.antsOffset + 1) % 2;
        this.request();
      }, 240);
    } else if (!want && this.#antsTimer) {
      clearInterval(this.#antsTimer);
      this.#antsTimer = 0;
    }
  }

  destroy(): void {
    this.#dead = true;
    this.#input.destroy();
    this.vector.clearOverlays();
    this.source.setDisplay(null, null);
    cancelAnimationFrame(this.#frameReq);
    clearInterval(this.#antsTimer);
    this.#ro.disconnect();
    this.#io?.disconnect();
    this.#dprCleanup?.();
    for (const d of this.#disposers) d();
    this.#disposers = [];
    this.source.dispose();
    this.life.destroy();
    delete (this.canvas as unknown as Record<symbol, unknown>)[READ_SCREEN];
  }
}
