/**
 * The editor's view of the document: the façade the workspace, the host controller and tests use.
 * It wires focused parts together (src/ui/render/):
 *
 * - `ViewModel`: zoom, pan, fit and device-pixel rounding (no DOM).
 * - `FrameSource`: the 1× JS composite (dirty rectangles only), host display pictures, the playback
 *   cache policy and the onion neighbours (no DOM).
 * - `ViewportInput`: pointer, wheel and pinch input and the host interaction lifecycle.
 * - `RenderBackend`: draws the pixel layer (`canvas2d` today; GPU backends plug in behind it).
 * - `VectorPass`: the shared Canvas 2D overlays (ants, mirror axes, host overlays, cursor, rulers).
 *
 * The façade keeps the frame scheduler, the editor subscriptions, the resize and DPR watchers, the
 * per-frame theme read and the DOM contract (`data-view`, `--pixiful-art-*`, `data-art-room`).
 */
import type { Rect } from "../core/index.js";
import type { Editor } from "../editor/editor.js";
import type { FitRoom } from "./fit.js";
import { chooseBackend, rendererOverride, type BackendKind, type RenderBackend, type RendererPreference } from "./render/backend.js";
import { Canvas2DBackend } from "./render/canvas2d.js";
import { FrameSource, type ViewportDisplay } from "./render/frame-source.js";
import { ViewportInput, type ViewportInteractionBinding } from "./render/input.js";
import { makePlan, readPixelTheme } from "./render/plan.js";
import { VectorPass, type VectorStyle, type ViewportOverlayEntry } from "./render/vector.js";
import { nearestLevel, ViewModel, type FitMode, type ViewState } from "./render/view-model.js";

export type { ViewportDisplay } from "./render/frame-source.js";
export type { ViewportGesture, ViewportInteractionBinding, ViewportSample } from "./render/input.js";
export type { OverlayFrame, ViewportOverlayEntry } from "./render/vector.js";
export type { BackendKind, RendererPreference } from "./render/backend.js";

export interface ViewportOptions {
  showRulers?: boolean;
  /** Render backend preference; the `?pixiful-renderer=` page parameter overrides it. */
  renderer?: RendererPreference;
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
  /** Called for a quick tap with two or three fingers (touch only). */
  onMultiTap: ((fingers: number) => void) | null = null;
  /** Called when the canvas is touched during playback (the touch pauses and never paints). */
  onPlaybackTap: (() => void) | null = null;

  readonly view: ViewModel;
  private readonly source: FrameSource;
  private readonly vector: VectorPass;
  private readonly input: ViewportInput;
  private backend: RenderBackend;
  private hostError: ((err: unknown) => void) | null = null;
  private frameReq = 0;
  private antsTimer = 0;
  private ro: ResizeObserver;
  private disposers: Array<() => void> = [];
  private dprCleanup: (() => void) | null = null;
  /** Computed style of the stage for the frame being drawn. */
  private css: CSSStyleDeclaration | null = null;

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
    this.backend = this.createBackend(chooseBackend(rendererOverride(globalThis.location?.search) ?? opts.renderer));
    this.source.alloc(this.backend);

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
      editor.events.on("overlay", () => this.request()),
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
      }),
    ];
    this.disposers.push(...off);
    this.resize();
  }

  private createBackend(kind: BackendKind): RenderBackend {
    // Only Canvas 2D exists today (see chooseBackend); GPU backends will load with import() and
    // fall back along backendChain() when creation fails.
    void kind;
    const backend = new Canvas2DBackend(this.canvas);
    backend.onRestored = () => {
      this.source.rebind();
      this.request();
    };
    return backend;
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

  /** Converts client (CSS) coordinates to document coordinates (fractional, pixel-edge based). */
  toDoc(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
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
    if (!this.view.resize(w, h, dpr)) {
      this.request();
      return;
    }
    this.backend.resize(w, h);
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
    this.frameReq = requestAnimationFrame(() => {
      this.frameReq = 0;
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

    this.vector.draw(backend.vectorContext(), {
      zoom: v.zoom, dpr: v.dpr, panX, panY, width: W, height: H, insetX: v.insetX, insetY: v.insetY, showRulers: v.showRulers,
    }, this.style);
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
    this.dprCleanup?.();
    for (const d of this.disposers) d();
    this.disposers = [];
    this.source.dispose();
    this.backend.destroy();
  }
}
