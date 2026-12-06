/**
 * Canvas 2D viewport. The document is composited at 1× into an offscreen
 * canvas (only dirty regions are recomposited), then drawn to screen with
 * smoothing disabled at an integer number of device pixels per document
 * pixel, so every pixel is the same size and edges stay crisp.
 */
import { PixelBuffer, alpha, toHex, type Rect } from "../core/index.js";
import { Compositor } from "../core/compositor.js";
import type { Editor, PointerInput } from "../editor/editor.js";
import { findSafeArea, fitInArea, fitScale, place, positionInArea, type Box, type FitRoom } from "./fit.js";
import { checkerStep, paintChecker } from "./transparency.js";

/** Zoom levels in device pixels per document pixel. */
const LEVELS = [0.125, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128];

type FitMode = "exact" | "whole-pixels";
interface ViewState {
  zoom: number;
  panX: number;
  panY: number;
  dpr: number;
  userAdjusted: boolean;
  fitMode: FitMode;
}
/** CSS px: the smallest a checker cell may look when the artwork is zoomed out. */
const CHECKER_MIN_CSS = 8;
/** Ruler sizes in css px: threading strip height and treadling strip width. */
const RULER_Y = 18;
const RULER_X = 26;
/** CSS px: below this on both sides, a fit lets a temporary sheet cover the artwork rather than dodge it. */
/** CSS px: the widest the first-run caption under the artwork gets (its longest text, with room to spare). */
const CAPTION_WIDTH = 320;

export interface ViewportOptions {
  showRulers?: boolean;
}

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

/** Host-supplied picture shown instead of the default source composite. */
export interface ViewportDisplay {
  render(frameId: string): { width: number; height: number; data: Uint8ClampedArray | Uint8Array };
}

export interface ViewportOverlayEntry {
  order: number;
  seq: number;
  render(v: OverlayFrame): void;
}

/** What an overlay draws with: a saved context plus the transforms of this frame. */
export interface OverlayFrame {
  ctx: CanvasRenderingContext2D;
  /** Device pixels per document pixel. */
  zoom: number;
  dpr: number;
  panX: number;
  panY: number;
  width: number;
  height: number;
}

export class Viewport {
  /** Device pixels per document pixel. */
  zoom = 8;
  // Keep the view transform precise so zooming back in cannot magnify rounding errors.
  private originX = 0;
  private originY = 0;
  /** The rendered origin, aligned to device pixels for drawing and hit testing. */
  get panX(): number { return Math.round(this.originX); }
  get panY(): number { return Math.round(this.originY); }
  /** Pixel grid: off by default, so a drawing reads first and per-pixel lines are opt-in. */
  grid = false;
  /** Local to this viewport (never saved with the document or sent to a host). */
  showRulers: boolean;
  onViewChange: (() => void) | null = null;
  /**
   * The room (CSS px, stage-relative) the floating chrome leaves for the artwork: the box it stays
   * inside and the groups it stays clear of. Fit and centre place the artwork in it; the canvas
   * itself still spans the whole stage. `ignoreBottom` drops the bottom controls (tiny hosts) and
   * `ignoreSheet` a temporary sheet that may cover the artwork when dodging it leaves too little.
   */
  getRoom: (() => FitRoom) | null = null;
  onPan: ((dx: number, dy: number) => void) | null = null;

  private ctx: CanvasRenderingContext2D;
  private comp: PixelBuffer;
  /** Composites the shown frame, caching what lets redraws of large documents read less. */
  private compositor: Compositor;
  /** A full recomposite in progress (see continueRecomposite). */
  private recomposite: { frameId: string; row: number } | null = null;
  /** True until the composite canvas first shows a complete picture of this document. */
  private compFresh = true;
  /** Time a full recomposite may take per animation frame before it continues in the next. */
  private static readonly RECOMPOSITE_BUDGET_MS = 12;
  private compCanvas: HTMLCanvasElement;
  private compCtx: CanvasRenderingContext2D;
  private compImage: ImageData;
  private onionCanvas: HTMLCanvasElement | null = null;
  /** During playback: onion skin is suppressed and composited frames are cached (bounded). */
  private playCache: Map<string, HTMLCanvasElement> | null = null;
  private static readonly PLAY_CACHE_BYTES = 64 * 1024 * 1024;

  /** Playback mode: hides the onion skin and caches each composited frame until any edit. */
  setPlaying(on: boolean): void {
    if (on === !!this.playCache) return;
    this.playCache = on ? new Map() : null;
    this.onionCanvas = null;
    this.invalidate(null);
  }
  /** Device pixel ratio the canvas is drawn at. */
  dpr = 1;
  private frameReq = 0;
  private dirtyAll = true;
  private dirtyRect: Rect | null = null;
  private antsOffset = 0;
  private antsTimer = 0;
  private ro: ResizeObserver;
  private pointers = new Map<number, { x: number; y: number; type: string; t: number; x0: number; y0: number }>();
  private hoverClient: { x: number; y: number } | null = null;
  /** True while a pen's eraser end (or eraser button) drives a temporary Eraser. */
  private penEraser = false;
  private panning: { x: number; y: number; px: number; py: number; middle: boolean; moved: boolean } | null = null;
  private middleClick: { x: number; y: number; time: number } | null = null;
  private pinch: { dist: number; zoom: number; cx: number; cy: number; sx: number; sy: number; active: boolean } | null = null;
  /**
   * A touch gesture with two or more fingers that has not moved yet: when every
   * finger lifts quickly it was a tap (two fingers undo, three redo).
   */
  private multiTap: { fingers: number; start: number; moved: boolean } | null = null;
  /** Called for a quick tap with two or three fingers (touch only). */
  onMultiTap: ((fingers: number) => void) | null = null;
  private drawingPointer: number | null = null;
  /** Pointer type of the stroke in progress (a pen owns the canvas until it lifts). */
  private drawingType = "";
  /** Room (device px) measured by the last fit or centre; drawing reads it instead of measuring per frame. */
  private lastRoom: FitRoom | null = null;
  /** A one-finger Fill or Eyedropper tap waits for pointer-up, so a second finger can still claim a pinch. */
  private pendingTap: {
    id: number;
    input: PointerInput;
    tool: "fill" | "picker";
    layerId: string;
    frameId: string;
  } | null = null;
  private fitted = false;
  /** True once the user zoomed or panned; until then resizes keep the art fitted. */
  private userAdjusted = false;
  private fitMode: FitMode = "exact";
  private disposers: Array<() => void> = [];
  private dprCleanup: (() => void) | null = null;
  /** Host presentation: when set, the canvas shows this picture instead of the source composite. */
  private display: ViewportDisplay | null = null;
  private overlays: ViewportOverlayEntry[] = [];
  private interaction: ViewportInteractionBinding | null = null;
  private hostGesture: { pointerId: number; gesture: ViewportGesture } | null = null;
  /** Called when the canvas is touched during playback (the touch pauses and never paints). */
  onPlaybackTap: (() => void) | null = null;
  /** Reports an error thrown by host code (overlay, display, interaction). */
  onHostError: ((err: unknown) => void) | null = null;

  constructor(
    private readonly editor: Editor,
    readonly canvas: HTMLCanvasElement,
    private readonly stage: HTMLElement,
    opts: ViewportOptions = {},
  ) {
    this.showRulers = opts.showRulers ?? false;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D is not available.");
    this.ctx = ctx;
    this.compCanvas = document.createElement("canvas");
    this.compCtx = this.compCanvas.getContext("2d", { willReadFrequently: false })!;
    this.comp = new PixelBuffer(1, 1);
    this.compImage = new ImageData(1, 1);
    this.compositor = new Compositor(editor.doc);
    this.allocComposite();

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
    this.bindInput();
    const off = [
      editor.events.on("pixels", ({ frameId, rect }) => {
        this.playCache?.clear();
        if (this.display) {
          // A host composite may depend on any cel: redraw it whole.
          this.invalidate(null);
          return;
        }
        if (frameId !== editor.displayFrameId) {
          if (editor.onionSkin) this.invalidate(null);
          return;
        }
        this.invalidate(rect);
      }),
      editor.events.on("display", () => {
        this.invalidatePendingTap();
        this.onionCanvas = null;
        this.invalidate(null);
      }),
      editor.events.on("overlay", () => this.request()),
      editor.events.on("history", () => this.playCache?.clear()),
      editor.events.on("frame", () => {
        this.invalidatePendingTap();
        this.onionCanvas = null;
        this.invalidate(null);
      }),
      // The onion neighbours follow the active clip.
      editor.events.on("clip", () => {
        this.onionCanvas = null;
        this.invalidate(null);
      }),
      editor.events.on("state", () => {
        this.invalidatePendingTap();
        this.syncAnts();
        this.request();
      }),
      editor.events.on("document", () => {
        this.pendingTap = null;
        this.playCache?.clear();
        this.compositor.dispose();
        this.compositor = new Compositor(editor.doc);
        this.allocComposite();
        this.fitted = false;
        this.fit();
      }),
    ];
    this.disposers.push(...off);
    this.resize();
  }

  // ------------------------------------------------------------------ geometry

  get cssZoom(): number {
    return this.zoom / this.dpr;
  }

  get pixelGridReadable(): boolean {
    return this.zoom >= 6 * Math.max(1, this.dpr * 0.75);
  }

  private get insetX(): number {
    return this.showRulers ? Math.round(RULER_X * this.dpr) : 0;
  }
  private get insetY(): number {
    return this.showRulers ? Math.round(RULER_Y * this.dpr) : 0;
  }

  /** Converts client (CSS) coordinates to document coordinates (fractional, pixel-edge based). */
  toDoc(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    const dx = (clientX - r.left) * this.dpr;
    const dy = (clientY - r.top) * this.dpr;
    return { x: (dx - this.panX) / this.zoom, y: (dy - this.panY) / this.zoom };
  }

  /** Converts document coordinates (pixel edges) to client (CSS) coordinates. */
  toClient(x: number, y: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + (this.panX + x * this.zoom) / this.dpr, y: r.top + (this.panY + y * this.zoom) / this.dpr };
  }

  // ------------------------------------------------------------------ host hooks

  /** Shows a host picture instead of the source composite, or the source again with null. */
  setDisplay(display: ViewportDisplay | null): void {
    this.display = display;
    this.playCache?.clear();
    this.invalidate(null);
  }

  /** Ends raster input before a host display or target change, including a deferred touch tap. */
  cancelRasterGesture(): void {
    this.pendingTap = null;
    this.drawingPointer = null;
    this.drawingType = "";
    this.editor.cancelStroke();
    if (this.penEraser) {
      this.penEraser = false;
      this.editor.releaseTool();
    }
  }

  get hasDisplay(): boolean {
    return this.display !== null;
  }

  /** Samples the same displayed composite used by the canvas for the filmstrip. */
  sampleDisplay(frameId: string, width: number, height: number): Uint8ClampedArray<ArrayBuffer> | undefined {
    const picture = this.displayPicture(frameId);
    if (!picture) return;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      const sy = Math.floor(((y + 0.5) * picture.height) / height);
      for (let x = 0; x < width; x++) {
        const sx = Math.floor(((x + 0.5) * picture.width) / width);
        const from = (sy * picture.width + sx) * 4;
        const to = (y * width + x) * 4;
        for (let channel = 0; channel < 4; channel++) pixels[to + channel] = picture.data[from + channel]!;
      }
    }
    return pixels;
  }

  private displayPicture(frameId: string): ReturnType<ViewportDisplay["render"]> | undefined {
    if (!this.display) return;
    const { width, height } = this.editor.doc;
    try {
      const picture = this.display.render(frameId);
      if (picture.width !== width || picture.height !== height || picture.data.length !== width * height * 4) {
        throw new RangeError(`The display picture must be ${width}×${height} RGBA (${width * height * 4} bytes).`);
      }
      return picture;
    } catch (error) {
      this.onHostError?.(error);
    }
  }

  addOverlay(entry: ViewportOverlayEntry): () => void {
    this.overlays.push(entry);
    this.overlays.sort((a, b) => a.order - b.order || a.seq - b.seq);
    this.request();
    return () => {
      const i = this.overlays.indexOf(entry);
      if (i >= 0) {
        this.overlays.splice(i, 1);
        this.request();
      }
    };
  }

  /** Binds (or with null, unbinds) the active host interaction; any gesture in progress is cancelled. */
  setInteraction(binding: ViewportInteractionBinding | null, reason = "tool-change"): void {
    this.cancelHostGesture(reason);
    if (this.interaction?.hover) this.safe(() => this.interaction!.hover!(null));
    this.interaction = binding;
    this.request();
  }

  get interactionCursor(): string | null {
    return this.interaction?.cursor ?? null;
  }

  get gestureActive(): boolean {
    return this.hostGesture !== null;
  }

  /** Ends a host gesture in progress with `cancel(reason)`, exactly once. */
  cancelHostGesture(reason: string): void {
    const g = this.hostGesture;
    if (!g) return;
    this.hostGesture = null;
    try {
      if (this.canvas.hasPointerCapture?.(g.pointerId)) this.canvas.releasePointerCapture(g.pointerId);
    } catch {
      /* the pointer may already be gone */
    }
    this.safe(() => g.gesture.cancel(reason));
    this.request();
  }

  private safe(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      this.onHostError?.(err);
    }
  }

  private sample(e: PointerEvent): ViewportSample {
    const p = this.toDoc(e.clientX, e.clientY);
    return {
      documentX: p.x,
      documentY: p.y,
      clientX: e.clientX,
      clientY: e.clientY,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      button: e.button,
      buttons: e.buttons,
      pressure: e.pressure,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      timeStamp: e.timeStamp,
    };
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const r = this.stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    const changedDpr = dpr !== this.dpr;
    const previousZoom = this.zoom;
    if (changedDpr && this.userAdjusted) this.zoom *= dpr / this.dpr;
    this.dpr = dpr;
    if (changedDpr || this.canvas.width !== w || this.canvas.height !== h) {
      // Keep the document point at the centre of the view where it was.
      const cx = (this.canvas.width / 2 - this.originX) / previousZoom;
      const cy = (this.canvas.height / 2 - this.originY) / previousZoom;
      this.canvas.width = w;
      this.canvas.height = h;
      if (!this.userAdjusted) this.fit(this.fitMode);
      else {
        this.originX = w / 2 - cx * this.zoom;
        this.originY = h / 2 - cy * this.zoom;
        // A user-adjusted view may not leave the artwork off-canvas after the host shrinks.
        const { width: dw, height: dh } = this.editor.doc;
        const ax = this.panX + (dw * this.zoom) / 2;
        const ay = this.panY + (dh * this.zoom) / 2;
        if (ax < 0 || ay < 0 || ax > w || ay > h) this.fit(this.fitMode);
      }
      // Resizing clears the bitmap: repaint in this same frame, so no blank frame is presented.
      if (this.frameReq) {
        cancelAnimationFrame(this.frameReq);
        this.frameReq = 0;
      }
      this.draw();
      return;
    }
    this.request();
  }

  /** Room (device px) for the artwork, clear of rulers and floating chrome. */
  private room(): FitRoom {
    const d = this.dpr;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const css = this.getRoom?.() ?? { bounds: { x0: 0, y0: 0, x1: W / d, y1: H / d }, obstacles: [] };
    // Bounds round inwards and groups outwards, so the artwork never touches either.
    const b = css.bounds;
    const bounds: Box = {
      x0: Math.max(this.insetX, Math.ceil(b.x0 * d)), y0: Math.max(this.insetY, Math.ceil(b.y0 * d)),
      x1: Math.min(W, Math.floor(b.x1 * d)), y1: Math.min(H, Math.floor(b.y1 * d)),
    };
    const obstacles = css.obstacles.map((o) => ({ x0: Math.floor(o.x0 * d), y0: Math.floor(o.y0 * d), x1: Math.ceil(o.x1 * d), y1: Math.ceil(o.y1 * d) }));
    const room = { bounds, obstacles };
    this.lastRoom = room;
    return room;
  }

  /** Fit and center the artwork in the clear rectangle left by the panels. */
  fit(mode: FitMode = "exact"): void {
    this.applyFit(this.room(), mode);
  }

  private fittedRoom?: { room: FitRoom; width: number; height: number; stageWidth: number; stageHeight: number };

  private get stageCenter(): { x: number; y: number } {
    return { x: this.canvas.width / 2, y: this.canvas.height / 2 };
  }

  private applyFit(room: FitRoom, mode: FitMode): void {
    const { width, height } = this.editor.doc;
    this.fittedRoom = { room, width, height, stageWidth: this.canvas.width, stageHeight: this.canvas.height };
    const snap = mode === "whole-pixels" ? (exact: number) => (exact >= 1 ? Math.floor(exact) : exact) : undefined;
    const area = findSafeArea(room, { width, height, center: this.stageCenter, snap, pixel: this.dpr });
    if (area) {
      const exact = fitScale(area, width, height);
      this.zoom = snap ? snap(exact) : exact;
      const position = positionInArea(area, width * this.zoom, height * this.zoom, this.stageCenter);
      this.originX = position.x;
      this.originY = position.y;
    } else {
      // Not even a sliver of room: centre on the stage at the smallest zoom.
      this.zoom = LEVELS[0]!;
      this.originX = (this.canvas.width - width * this.zoom) / 2;
      this.originY = (this.canvas.height - height * this.zoom) / 2;
    }
    // Before reporting: listeners must see the fitted state.
    this.fitted = true;
    this.userAdjusted = false;
    this.fitMode = mode;
    this.request();
    this.onViewChange?.();
  }

  /** Re-fits only if the user has not zoomed or panned themselves. */
  refit(): void {
    if (this.userAdjusted) {
      this.request();
      return;
    }
    const room = this.room();
    const previous = this.fittedRoom;
    const { width, height } = this.editor.doc;
    const sameBox = (a: Box, b: Box) => a.x0 === b.x0 && a.y0 === b.y0 && a.x1 === b.x1 && a.y1 === b.y1;
    if (previous && previous.width === width && previous.height === height
      && previous.stageWidth === this.canvas.width && previous.stageHeight === this.canvas.height
      && sameBox(previous.room.bounds, room.bounds)
      && previous.room.obstacles.length === room.obstacles.length
      && previous.room.obstacles.every((box, i) => sameBox(box, room.obstacles[i]!))) return;
    this.applyFit(room, this.fitMode);
  }

  /** True when the fitted artwork still clears the chrome it was fitted around (measured now). */
  fitStillClear(): boolean {
    if (this.userAdjusted) return true;
    const { width, height } = this.editor.doc;
    const r = this.room();
    const x = this.panX;
    const y = this.panY;
    // Fit ratios can multiply back to a hair above an exact device-pixel edge.
    const w = width * this.zoom - 1e-7;
    const h = height * this.zoom - 1e-7;
    return x >= r.bounds.x0 && y >= r.bounds.y0 && x + w <= r.bounds.x1 && y + h <= r.bounds.y1
      && r.obstacles.every((o) => !(x < o.x1 && x + w > o.x0 && y < o.y1 && y + h > o.y0));
  }

  /** Repositions after ruler insets change, preserving the zoom of an adjusted view. */
  center(): void {
    if (!this.userAdjusted) {
      this.fit(this.fitMode);
      return;
    }
    const { width, height } = this.editor.doc;
    const room = this.room();
    const area = findSafeArea(room);
    const preferred = area ?? room.bounds;
    const cx = (preferred.x0 + preferred.x1) / 2;
    const cy = (preferred.y0 + preferred.y1) / 2;
    const w = Math.ceil(width * this.zoom);
    const h = Math.ceil(height * this.zoom);
    const centered = area ? fitInArea(area, width, height, this.zoom) : null;
    const p = centered?.zoom === this.zoom ? centered
      : place(room, w, h, cx, cy) ?? { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2) };
    this.originX = p.x;
    this.originY = p.y;
    this.request();
    this.onViewChange?.();
  }

  /**
   * Device px between the artwork's bottom and the first group or edge below the first-run caption
   * (centred under the artwork, up to CAPTION_WIDTH wide), from the room cached by the last fit.
   */
  private roomBelow(dw: number, dh: number): number {
    const r = this.lastRoom;
    const bottom = this.panY + dh;
    if (!r) return this.canvas.height - bottom;
    // As wide as the caption can get: its longest text, capped like its CSS at the stage less 24 px.
    const half = Math.max(dw, Math.min(CAPTION_WIDTH, this.canvas.width / this.dpr - 24) * this.dpr) / 2;
    const mid = this.panX + dw / 2;
    let limit = r.bounds.y1;
    for (const o of r.obstacles) if (o.x0 < mid + half && o.x1 > mid - half && o.y1 > bottom) limit = Math.min(limit, o.y0);
    return limit - bottom;
  }

  actualSize(): void {
    this.setZoom(nearestLevel(this.dpr));
  }

  /** Sets zoom keeping the document point under (ax, ay) device px fixed. */
  setZoom(z: number, ax?: number, ay?: number): void {
    this.middleClick = null;
    z = Math.max(LEVELS[0]!, Math.min(LEVELS.at(-1)!, z));
    if (z === this.zoom) return;
    // A fitted artboard can sit to one side of the stage. The first keyboard or
    // toolbar step zooms around the artboard, while pointer zoom uses its anchor.
    const { width, height } = this.editor.doc;
    const x = ax ?? (this.userAdjusted ? this.canvas.width / 2 : this.originX + width * this.zoom / 2);
    const y = ay ?? (this.userAdjusted ? this.canvas.height / 2 : this.originY + height * this.zoom / 2);
    const docX = (x - this.originX) / this.zoom;
    const docY = (y - this.originY) / this.zoom;
    this.zoom = z;
    this.originX = x - docX * z;
    this.originY = y - docY * z;
    this.fitted = true;
    this.userAdjusted = true;
    this.request();
    this.onViewChange?.();
  }

  /** The view as zoom (device px per document px), pan (device px) and device pixel ratio. */
  getView(): ViewState {
    return { zoom: this.zoom, panX: this.originX, panY: this.originY, dpr: this.dpr, userAdjusted: this.userAdjusted, fitMode: this.fitMode };
  }

  /** Restores a view from `getView()`, converting it if the device pixel ratio changed since. */
  setView(v: ViewState): void {
    if (!v.userAdjusted) {
      this.fit(v.fitMode);
      return;
    }
    const k = this.dpr / v.dpr;
    this.zoom = v.zoom * k;
    this.originX = v.panX * k;
    this.originY = v.panY * k;
    this.fitted = true;
    this.userAdjusted = true;
    this.request();
    this.onViewChange?.();
  }

  zoomStep(dir: 1 | -1, ax?: number, ay?: number): void {
    // From an exact fit, step to the next manual zoom level in that direction.
    const next = dir > 0 ? LEVELS.find((l) => l > this.zoom + 1e-6) : [...LEVELS].reverse().find((l) => l < this.zoom - 1e-6);
    if (next !== undefined) this.setZoom(next, ax, ay);
  }

  /** Reprojects the stationary pointer after a keyboard zoom changes the view. */
  refreshPointerHover(): void {
    const pointer = this.hoverClient;
    if (pointer) this.editor.setHover(this.toDoc(pointer.x, pointer.y));
  }

  panBy(dx: number, dy: number): void {
    this.originX += dx;
    this.originY += dy;
    this.fitted = true;
    const first = !this.userAdjusted;
    this.userAdjusted = true;
    this.request();
    if (first) this.onViewChange?.(); // the view is no longer the fitted one
  }

  // ------------------------------------------------------------------ rendering

  private allocComposite(): void {
    const { width, height } = this.editor.doc;
    this.comp = new PixelBuffer(width, height);
    this.compImage = new ImageData(this.comp.bytes(), width, height);
    this.compCanvas.width = width;
    this.compCanvas.height = height;
    this.compFresh = true;
    this.recomposite = null;
    this.onionCanvas = null;
    this.dirtyAll = true;
    this.request();
  }

  invalidate(rect: Rect | null): void {
    if (!rect) this.dirtyAll = true;
    else if (!this.dirtyAll) {
      const d = this.dirtyRect;
      this.dirtyRect = d
        ? { x: Math.min(d.x, rect.x), y: Math.min(d.y, rect.y), w: Math.max(d.x + d.w, rect.x + rect.w) - Math.min(d.x, rect.x), h: Math.max(d.y + d.h, rect.y + rect.h) - Math.min(d.y, rect.y) }
        : { ...rect };
    }
    this.request();
  }

  request(): void {
    if (this.frameReq) return;
    this.frameReq = requestAnimationFrame(() => {
      this.frameReq = 0;
      this.draw();
    });
  }

  private updateComposite(): void {
    const doc = this.editor.doc;
    if (this.compositor.doc !== doc) {
      this.compositor.dispose();
      this.compositor = new Compositor(doc);
      this.dirtyAll = true;
    }
    if (this.comp.width !== doc.width || this.comp.height !== doc.height) this.allocComposite();
    const picture = this.dirtyAll && this.displayPicture(this.editor.displayFrameId);
    if (picture) {
      this.comp.bytes().set(picture.data);
      this.compCtx.putImageData(this.compImage, 0, 0);
      this.dirtyAll = false;
      this.dirtyRect = null;
      this.recomposite = null;
      this.onionCanvas = null;
      return;
    }
    if (this.dirtyAll) {
      const id = this.editor.displayFrameId;
      const cached = this.playCache?.get(id);
      this.recomposite = null;
      if (cached) {
        this.compCtx.clearRect(0, 0, doc.width, doc.height);
        this.compCtx.drawImage(cached, 0, 0);
      } else if (this.playCache) {
        // Playback composites whole frames: a frame spread over several would never finish.
        this.compositor.composite(id, this.comp, undefined, null);
        this.compCtx.putImageData(this.compImage, 0, 0);
        if ((this.playCache.size + 1) * doc.width * doc.height * 4 <= Viewport.PLAY_CACHE_BYTES) {
          const c = document.createElement("canvas");
          c.width = doc.width;
          c.height = doc.height;
          c.getContext("2d")!.drawImage(this.compCanvas, 0, 0);
          this.playCache.set(id, c);
        }
      } else this.recomposite = { frameId: id, row: 0 };
      this.onionCanvas = null;
      this.dirtyAll = false;
    }
    if (this.dirtyRect) {
      // Rows a recomposite has not reached yet are redone by it anyway, so the rect is composited now.
      const r = this.dirtyRect;
      this.compositor.composite(this.editor.displayFrameId, this.comp, r, this.compositeSplit());
      this.compCtx.putImageData(this.compImage, 0, 0, r.x, r.y, r.w, r.h);
    }
    this.dirtyRect = null;
    if (this.recomposite) this.continueRecomposite();
  }

  /**
   * Advances a full recomposite by bands of rows until about RECOMPOSITE_BUDGET_MS
   * is spent, and asks for another frame until it is done, so recomposing a large
   * many-layer document never blocks input for longer than one band. The screen
   * keeps the previous picture until the new one is complete (no tearing between
   * frames); a freshly opened document is revealed band by band instead.
   */
  private continueRecomposite(): void {
    const job = this.recomposite!;
    const { width: W, height: H } = this.comp;
    const band = 64;
    const start = job.row;
    const deadline = performance.now() + Viewport.RECOMPOSITE_BUDGET_MS;
    do {
      this.compositor.composite(job.frameId, this.comp, { x: 0, y: job.row, w: W, h: Math.min(band, H - job.row) }, this.compositeSplit());
      job.row += band;
    } while (job.row < H && performance.now() < deadline);
    if (job.row >= H) {
      this.recomposite = null;
      this.compFresh = false;
      this.compCtx.putImageData(this.compImage, 0, 0);
    } else {
      if (this.compFresh) this.compCtx.putImageData(this.compImage, 0, 0, 0, start, W, job.row - start);
      this.request();
    }
  }

  /** The layer the compositor keeps the layers below of: the active one, except during playback. */
  private compositeSplit(): string | null {
    return this.playCache ? null : this.editor.activeLayerId;
  }

  private onion(): HTMLCanvasElement | null {
    const ed = this.editor;
    if (!ed.onionSkin || ed.doc.frames.length < 2 || this.playCache || this.display) return null;
    if (this.onionCanvas) return this.onionCanvas;
    const doc = ed.doc;
    const c = document.createElement("canvas");
    c.width = doc.width;
    c.height = doc.height;
    const cx = c.getContext("2d")!;
    // Faint enough that a ghost is never taken for real pixels on the light paper. The neighbours are
    // the clip's previous and next positions when the host set clips (editor.onionNeighbours).
    for (const [id, a] of ed.onionNeighbours()) {
      const buf = doc.composite(id);
      const tmp = document.createElement("canvas");
      tmp.width = doc.width;
      tmp.height = doc.height;
      tmp.getContext("2d")!.putImageData(new ImageData(buf.bytes(), doc.width, doc.height), 0, 0);
      cx.globalAlpha = a;
      cx.drawImage(tmp, 0, 0);
    }
    this.onionCanvas = c;
    return c;
  }

  private draw(): void {
    this.updateComposite();
    const ctx = this.ctx;
    const { width: W, height: H } = this.canvas;
    const doc = this.editor.doc;
    const z = this.zoom;
    const dw = doc.width * z;
    const dh = doc.height * z;
    // One computed-style read per frame; every token below comes from it.
    const css = getComputedStyle(this.stage);
    this.css = css;
    const bed = css.backgroundColor || "#555";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = bed;
    ctx.fillRect(0, 0, W, H);

    // Transparency checker: cells of a whole number of artwork pixels, anchored to the
    // document origin and independent of the pixel grid. Eight artwork pixels gives a coarse
    // check on small sprites. At low magnification the cell grows by whole multiples to
    // keep the pattern readable and bound the number of squares that need painting.
    const gridOn = this.grid && this.pixelGridReadable;
    const step = checkerStep(doc.width, doc.height);
    const cellDoc = step * Math.max(1, Math.ceil((CHECKER_MIN_CSS * this.dpr) / (step * z)));
    const cell = cellDoc * z;
    const x0 = Math.max(0, this.panX);
    const y0 = Math.max(0, this.panY);
    const x1 = Math.min(W, this.panX + dw);
    const y1 = Math.min(H, this.panY + dh);
    if (x1 > x0 && y1 > y0) {
      const paper = this.token("--pixiful-canvas-check-a", "#ccc");
      // Soft artboard shadow, like a sheet resting on the matte.
      ctx.save();
      ctx.shadowColor = this.token("--pixiful-artboard-shadow-color", "rgba(0,0,0,0.38)");
      ctx.shadowBlur = 36 * this.dpr;
      ctx.shadowOffsetY = 10 * this.dpr;
      ctx.fillStyle = paper;
      ctx.fillRect(this.panX, this.panY, dw, dh);
      ctx.restore();
      paintChecker(ctx, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, this.panX, this.panY,
        cell, paper, this.token("--pixiful-canvas-check-b", "#aaa"));
      // Onion skin sits under the current frame: neighbours show through empty pixels
      // only, so the frame being drawn always keeps its true colors.
      const onion = this.onion();
      if (onion) ctx.drawImage(onion, this.panX, this.panY, dw, dh);
      ctx.drawImage(this.compCanvas, this.panX, this.panY, dw, dh);
    }

    // Pixel grid once pixels are big enough to read individually.
    if (gridOn) {
      ctx.fillStyle = this.token("--pixiful-grid", "rgba(0, 0, 0, 0.18)");
      const gx0 = Math.max(0, Math.floor(-this.panX / z));
      const gx1 = Math.min(doc.width, Math.ceil((W - this.panX) / z));
      const gy0 = Math.max(0, Math.floor(-this.panY / z));
      const gy1 = Math.min(doc.height, Math.ceil((H - this.panY) / z));
      for (let x = gx0 + 1; x < gx1; x++) ctx.fillRect(this.panX + x * z, Math.max(y0, 0), 1, y1 - y0);
      for (let y = gy0 + 1; y < gy1; y++) ctx.fillRect(Math.max(x0, 0), this.panY + y * z, x1 - x0, 1);
    }

    // A hairline outside the artwork marks the canvas edge without covering its pixels.
    if (x1 > x0 && y1 > y0) {
      const edge = Math.max(1, Math.round(this.dpr * 0.5));
      ctx.strokeStyle = this.token("--pixiful-canvas-edge", "rgba(0, 0, 0, 0.18)");
      ctx.lineWidth = edge;
      ctx.setLineDash([]);
      ctx.strokeRect(this.panX - edge / 2, this.panY - edge / 2, dw + edge, dh + edge);
    }

    this.canvas.dataset.view = `${this.panX},${this.panY},${this.zoom},${this.dpr},${W},${H}`;
    // The first-run caption sits under the artboard when there is room for it.
    const artX = `${Math.round((this.panX + dw / 2) / this.dpr)}px`;
    const artBottom = `${Math.round((this.panY + dh) / this.dpr)}px`;
    const room = this.roomBelow(dw, dh) / this.dpr; // room cached by the last fit, not measured per frame
    const st = this.stage.style;
    if (st.getPropertyValue("--pixiful-art-x") !== artX) st.setProperty("--pixiful-art-x", artX);
    if (st.getPropertyValue("--pixiful-art-bottom") !== artBottom) st.setProperty("--pixiful-art-bottom", artBottom);
    const low = room < 40 || this.panX < 0 || this.panX + dw > W ? "low" : "ok";
    if (this.stage.dataset.artRoom !== low) this.stage.dataset.artRoom = low;

    this.drawFloatingOverhang();
    this.drawSelection();
    this.drawMirrorAxes(dw, dh);
    this.drawOverlays(W, H);
    this.drawCursor();
    if (this.showRulers) this.drawRulers();
  }

  /** Host overlays, in order, each in its own saved context so no state leaks into the next. */
  private drawOverlays(W: number, H: number): void {
    if (!this.overlays.length) return;
    const ctx = this.ctx;
    for (const o of [...this.overlays]) {
      // Count the overlay's own save()/restore() calls so unmatched saves (even after a throw)
      // are unwound: no clip, transform or style can leak into later drawing.
      let depth = 0;
      const save = ctx.save;
      const restore = ctx.restore;
      ctx.save = function (this: CanvasRenderingContext2D) {
        depth++;
        save.call(this);
      };
      ctx.restore = function (this: CanvasRenderingContext2D) {
        if (depth > 0) {
          depth--;
          restore.call(this);
        }
      };
      save.call(ctx);
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
        o.render({ ctx, zoom: this.zoom, dpr: this.dpr, panX: this.panX, panY: this.panY, width: W, height: H });
      } catch (err) {
        this.onHostError?.(err);
      } finally {
        delete (ctx as { save?: unknown }).save;
        delete (ctx as { restore?: unknown }).restore;
        for (; depth > 0; depth--) restore.call(ctx);
        restore.call(ctx);
      }
    }
  }

  /** Accent guide lines along the symmetry axes while mirroring is on. */
  private drawMirrorAxes(dw: number, dh: number): void {
    const s = this.editor.settings;
    if (!s.mirrorX && !s.mirrorY) return;
    if (this.editor.hostTool !== null) return;
    if (!["pencil", "eraser", "fill", "shape"].includes(this.editor.tool)) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = this.token("--pixiful-accent", "#0a84ff");
    ctx.lineWidth = Math.max(1, Math.round(this.dpr));
    ctx.setLineDash([6 * this.dpr, 4 * this.dpr]);
    ctx.beginPath();
    if (s.mirrorX) {
      const x = Math.round(this.panX + this.editor.rasterEdgeX(this.editor.doc.width / 2) * this.zoom) + 0.5;
      ctx.moveTo(x, this.panY - 8 * this.dpr);
      ctx.lineTo(x, this.panY + dh + 8 * this.dpr);
    }
    if (s.mirrorY) {
      const y = Math.round(this.panY + dh / 2) + 0.5;
      ctx.moveTo(this.panX - 8 * this.dpr, y);
      ctx.lineTo(this.panX + dw + 8 * this.dpr, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Host sessions: floating pixels that lie outside the piece's write boundary are not in the cel,
   * so they are drawn here, half transparent, to show what would not fit if placed now.
   */
  private drawFloatingOverhang(): void {
    const ed = this.editor;
    const f = ed.floating;
    if (!f || !ed.floatingOverhangs) return;
    const b = ed.floatingBounds();
    const ctx = this.ctx;
    const z = this.zoom;
    ctx.save();
    ctx.globalAlpha = 0.5;
    const { buffer } = f;
    for (let y = 0; y < buffer.height; y++) {
      const ty = y + f.y;
      for (let x = 0; x < buffer.width; x++) {
        const c = buffer.data[y * buffer.width + x]!;
        if (!(c >>> 24)) continue;
        const tx = x + f.x;
        if (tx >= b.x && ty >= b.y && tx < b.x + b.w && ty < b.y + b.h) continue;
        ctx.fillStyle = toHex(c);
        ctx.fillRect(this.panX + ed.rasterPixelX(tx) * z, this.panY + ty * z, z, z);
      }
    }
    ctx.restore();
  }

  private drawSelection(): void {
    const sel = this.editor.selection;
    if (!sel) return;
    const ctx = this.ctx;
    const z = this.zoom;
    ctx.beginPath();
    for (const [ax, ay, bx, by] of sel.edges()) {
      ctx.moveTo(this.panX + this.editor.rasterEdgeX(ax) * z + 0.5, this.panY + ay * z + 0.5);
      ctx.lineTo(this.panX + this.editor.rasterEdgeX(bx) * z + 0.5, this.panY + by * z + 0.5);
    }
    const dash = Math.max(3, Math.round(4 * this.dpr));
    ctx.lineWidth = Math.max(1, Math.round(this.dpr));
    ctx.setLineDash([]);
    ctx.strokeStyle = "#14121c";
    ctx.stroke();
    ctx.setLineDash([dash, dash]);
    ctx.lineDashOffset = -this.antsOffset * dash;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawCursor(): void {
    const ed = this.editor;
    const h = ed.hover;
    if (!h || ed.hostTool !== null || ed.tool === "hand" || ed.tool === "move" || ed.tool === "select") return;
    const sourceFootprint = ed.footprint();
    if (!sourceFootprint) return;
    const fp = ed.displayReflection ? sourceFootprint.map(([dx, dy]) => [ed.rasterDeltaX(dx), dy] as const) : sourceFootprint;
    // Off the paper there is nothing to preview: no stray outline follows the pointer across the matte.
    if (!fp.some(([dx, dy]) => h.x + dx >= 0 && h.y + dy >= 0 && h.x + dx < ed.doc.width && h.y + dy < ed.doc.height)) return;
    const ctx = this.ctx;
    const z = this.zoom;
    // Proof of effect: show exactly which pixels the next click will paint.
    const paintColor = ed.tool === "eraser" ? null : ed.primary;
    if (paintColor !== null && alpha(paintColor) > 0 && ed.tool !== "picker" && ed.tool !== "fill") {
      ctx.fillStyle = toHex(paintColor);
      ctx.globalAlpha = 0.85;
      for (const [dx, dy] of fp) {
        const x = h.x + dx;
        const y = h.y + dy;
        if (x < 0 || y < 0 || x >= ed.doc.width || y >= ed.doc.height) continue;
        ctx.fillRect(this.panX + x * z, this.panY + y * z, z, z);
      }
      ctx.globalAlpha = 1;
    }
    // Outline of the footprint, two-tone so it reads on any color.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [dx, dy] of fp) {
      minX = Math.min(minX, dx);
      minY = Math.min(minY, dy);
      maxX = Math.max(maxX, dx);
      maxY = Math.max(maxY, dy);
    }
    const rx = this.panX + (h.x + minX) * z;
    const ry = this.panY + (h.y + minY) * z;
    const rw = (maxX - minX + 1) * z;
    const rh = (maxY - minY + 1) * z;
    const lw = Math.max(1, Math.round(this.dpr));
    ctx.lineWidth = lw;
    ctx.strokeStyle = "rgba(0,0,0,0.8)";
    ctx.strokeRect(rx - lw * 1.5, ry - lw * 1.5, rw + lw * 3, rh + lw * 3);
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.strokeRect(rx - lw * 0.5, ry - lw * 0.5, rw + lw, rh + lw);
  }

  /**
   * Draft rulers. Like a weaving draft's threading strip (above) and
   * treadling strip (beside), each document column and row gets its own
   * cell once cells are big enough to count; the hovered column and row are
   * filled with the "current" color and carry their coordinate.
   */
  private drawRulers(): void {
    const ctx = this.ctx;
    const doc = this.editor.doc;
    const z = this.zoom;
    const dpr = this.dpr;
    const RY = this.insetY; // top strip height (device px)
    const RX = this.insetX; // side strip width (device px)
    const W = this.canvas.width;
    const H = this.canvas.height;
    const shell = this.token("--pixiful-surface-solid", "#26262a");
    const shell2 = this.token("--pixiful-fill-2", "rgba(118,118,128,0.16)");
    const rule = this.token("--pixiful-separator", "rgba(255,255,255,0.1)");
    const ink = this.token("--pixiful-label-3", "#999");
    const current = this.token("--pixiful-accent-fill", "#0062cc");
    const currentInk = this.token("--pixiful-on-accent", "#fff");
    const hair = Math.max(1, Math.round(dpr));
    ctx.fillStyle = shell;
    ctx.fillRect(0, 0, W, RY);
    ctx.fillRect(0, 0, RX, H);
    ctx.fillStyle = rule;
    ctx.fillRect(0, RY - hair, W, hair);
    ctx.fillRect(RX - hair, 0, hair, H);

    // Label rhythm: at least ~40 css px apart, on a 1-2-4-8 progression.
    let step = 1;
    while (step * z < 40 * dpr) step *= 2;
    const cells = z >= 6 * dpr; // one cell per pixel once a cell is countable
    const fontPx = Math.round(10 * dpr);
    ctx.font = `600 ${fontPx}px ${(this.css ?? getComputedStyle(this.stage)).fontFamily}`;
    ctx.textBaseline = "middle";

    const hover = this.editor.hover;
    const inDoc = !!hover && hover.x >= 0 && hover.y >= 0 && hover.x < doc.width && hover.y < doc.height;
    const cellPad = Math.round(3 * dpr);

    // ---- threading strip (columns)
    ctx.save();
    ctx.beginPath();
    ctx.rect(RX, 0, W - RX, RY - hair);
    ctx.clip();
    const cx0 = Math.max(0, Math.floor((RX - this.panX) / z));
    const cx1 = Math.min(doc.width, Math.ceil((W - this.panX) / z));
    const cellTop = Math.round(RY * 0.55);
    if (cells) {
      // the strip of thread cells under the numerals
      ctx.fillStyle = shell2;
      ctx.fillRect(this.panX + cx0 * z, cellTop, (cx1 - cx0) * z, RY - cellTop - hair);
      ctx.fillStyle = rule;
      for (let x = cx0; x <= cx1; x++) ctx.fillRect(this.panX + x * z, cellTop, hair, RY - cellTop);
    } else {
      ctx.fillStyle = ink;
      for (let x = cx0; x <= cx1; x++) {
        if (x % Math.max(1, step / 4) !== 0) continue;
        const major = x % step === 0;
        ctx.fillRect(this.panX + x * z, major ? cellTop - cellPad : RY - cellPad, hair, RY);
      }
    }
    ctx.fillStyle = ink;
    for (let x = cx0 - (cx0 % step); x <= cx1; x += step) {
      if (x < 0 || (inDoc && Math.abs(x - hover!.x) < step / 2)) continue;
      ctx.fillText(String(x), this.panX + x * z + 2 * dpr, cellTop / 2 + dpr);
    }
    if (inDoc) {
      const hx = this.panX + hover!.x * z;
      ctx.fillStyle = current;
      ctx.fillRect(hx + (cells ? hair : 0), cellTop, Math.max(z - (cells ? hair : 0), 2 * dpr), RY - cellTop - hair);
      const label = String(hover!.x);
      const tw = ctx.measureText(label).width + 6 * dpr;
      ctx.fillRect(hx, 0, Math.max(tw, z), cellTop);
      ctx.fillStyle = currentInk;
      ctx.fillText(label, hx + 3 * dpr, cellTop / 2 + dpr);
    }
    ctx.restore();

    // ---- treadling strip (rows); numerals stay upright, as in a draft
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, RY, RX - hair, H - RY);
    ctx.clip();
    const cy0 = Math.max(0, Math.floor((RY - this.panY) / z));
    const cy1 = Math.min(doc.height, Math.ceil((H - this.panY) / z));
    const cellLeft = RX - Math.round(7 * dpr);
    if (cells) {
      ctx.fillStyle = shell2;
      ctx.fillRect(cellLeft, this.panY + cy0 * z, RX - cellLeft - hair, (cy1 - cy0) * z);
      ctx.fillStyle = rule;
      for (let y = cy0; y <= cy1; y++) ctx.fillRect(cellLeft, this.panY + y * z, RX - cellLeft, hair);
    } else {
      ctx.fillStyle = ink;
      for (let y = cy0; y <= cy1; y++) {
        if (y % Math.max(1, step / 4) !== 0) continue;
        const major = y % step === 0;
        ctx.fillRect(major ? cellLeft - cellPad : RX - cellPad, this.panY + y * z, RX, hair);
      }
    }
    ctx.textAlign = "right";
    ctx.fillStyle = ink;
    const labelY = (y: number) => this.panY + y * z + (cells ? z / 2 : fontPx / 2 + 2 * dpr);
    for (let y = cy0 - (cy0 % step); y <= cy1; y += step) {
      if (y < 0 || (inDoc && Math.abs(y - hover!.y) < step / 2)) continue;
      ctx.fillText(String(y), cellLeft - 2 * dpr, labelY(y));
    }
    if (inDoc) {
      const hy = this.panY + hover!.y * z;
      ctx.fillStyle = current;
      ctx.fillRect(cellLeft, hy + (cells ? hair : 0), RX - cellLeft - hair, Math.max(z - (cells ? hair : 0), 2 * dpr));
      const bh = Math.max(z, fontPx + 4 * dpr);
      ctx.fillRect(0, hy + (z - bh) / 2, cellLeft, bh);
      ctx.fillStyle = currentInk;
      ctx.fillText(String(hover!.y), cellLeft - 2 * dpr, hy + z / 2);
    }
    ctx.textAlign = "left";
    ctx.restore();
    ctx.fillStyle = shell;
    ctx.fillRect(0, 0, RX - hair, RY - hair);
  }

  private syncAnts(): void {
    const want = !!this.editor.selection && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (want && !this.antsTimer) {
      // Stepped, not eased: the ants advance one dash every 120 ms.
      this.antsTimer = window.setInterval(() => {
        this.antsOffset = (this.antsOffset + 1) % 2;
        this.request();
      }, 240);
    } else if (!want && this.antsTimer) {
      clearInterval(this.antsTimer);
      this.antsTimer = 0;
    }
  }

  // ------------------------------------------------------------------ input

  private input(e: PointerEvent | MouseEvent): PointerInput {
    const p = this.toDoc(e.clientX, e.clientY);
    return { x: p.x, y: p.y, button: e.button === 2 ? 2 : 0, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
  }

  private invalidatePendingTap(): void {
    const tap = this.pendingTap;
    if (!tap) return;
    const ed = this.editor;
    if (ed.playing || ed.stroking || ed.hostTool !== null || ed.tool !== tap.tool ||
        ed.activeLayerId !== tap.layerId || ed.activeFrameId !== tap.frameId) this.pendingTap = null;
  }

  private bindInput(): void {
    const c = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(t: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      c.addEventListener(t, fn as EventListener, opts);
      this.disposers.push(() => c.removeEventListener(t, fn as EventListener, opts));
    };

    on("contextmenu", (e) => e.preventDefault());
    on("auxclick", (e) => { if (e.button === 1) e.preventDefault(); });

    on("pointerdown", (e) => {
      c.focus({ preventScroll: true });
      if (e.button !== 1) this.middleClick = null;
      // Palm rejection: while a pen is drawing, touch contacts are ignored.
      if (e.pointerType === "touch" && this.drawingType === "pen") return;
      if (e.pointerType === "pen") {
        // A pen landing takes over from any resting palm or finger, including a host gesture.
        if (this.hostGesture && this.hostGesture.pointerId !== e.pointerId) this.cancelHostGesture("second-pointer");
        if (this.drawingPointer !== null && this.drawingType === "touch") this.editor.cancelStroke();
        if (this.drawingType === "touch") this.drawingPointer = null;
        this.pointers.clear();
        this.pinch = null;
        this.multiTap = null;
        this.pendingTap = null;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType, t: e.timeStamp, x0: e.clientX, y0: e.clientY });
      c.setPointerCapture(e.pointerId);
      const touches = [...this.pointers.values()].filter((q) => q.type === "touch");
      if (this.pointers.size > 1) this.pendingTap = null;
      if (e.pointerType === "touch" && touches.length === 2 && this.pointers.size === 2) {
        // Second finger: abandon any stroke or one-finger pan and start pinch-zoom (only ever from two touches).
        if (this.panning) {
          this.panning = null;
          delete this.stage.dataset.cursor;
        }
        this.cancelHostGesture("pinch");
        if (this.drawingPointer !== null) {
          this.editor.cancelStroke();
          this.drawingPointer = null;
        }
        const a = touches[0]!;
        const b = touches[1]!;
        const r = c.getBoundingClientRect();
        const cx = ((a.x + b.x) / 2 - r.left) * this.dpr;
        const cy = ((a.y + b.y) / 2 - r.top) * this.dpr;
        this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom, cx, cy, sx: cx, sy: cy, active: false };
        // A tap is two fingers landing together. A second finger that joins a stroke already
        // under way only cancels that stroke (it must never also undo the one before it).
        const first = touches.find((q) => q !== this.pointers.get(e.pointerId)) ?? a;
        const together = e.timeStamp - first.t < 180 && Math.hypot(first.x - first.x0, first.y - first.y0) < 10;
        this.multiTap = together ? { fingers: 2, start: first.t, moved: false } : null;
        return;
      }
      if (this.pointers.size > 1) {
        // A third finger joins a two-finger tap (three fingers redo).
        if (e.pointerType === "touch" && this.multiTap && touches.length === this.pointers.size) this.multiTap.fingers = Math.max(this.multiTap.fingers, touches.length);
        // Never start a stroke or pan while more than one pointer is down; a second pointer ends a host gesture.
        this.cancelHostGesture("second-pointer");
        return;
      }
      if (e.button === 1 || this.editor.tool === "hand") {
        e.preventDefault();
        this.panning = { x: e.clientX, y: e.clientY, px: this.originX, py: this.originY, middle: e.button === 1, moved: false };
        this.stage.dataset.cursor = "grabbing";
        return;
      }
      // During playback a touch pauses; it never paints or starts a host gesture.
      if (this.editor.playing) {
        this.pointers.delete(e.pointerId);
        this.onPlaybackTap?.();
        return;
      }
      if (this.interaction && this.editor.hostTool !== null) {
        // The host tool owns primary input; a declined pointer stays inert (never falls through to Pencil).
        if (e.button !== 0) return;
        const binding = this.interaction;
        const ed = this.editor;
        const context = (): string => `${ed.doc.sessionId}|${ed.activeLayerId}/${ed.activeFrameId}|${ed.playing}`;
        const before = context();
        let gesture: ViewportGesture | undefined;
        this.safe(() => (gesture = binding.begin(this.sample(e)) ?? undefined));
        const claimed = gesture as ViewportGesture | undefined;
        if (claimed && (this.interaction !== binding || ed.hostTool === null)) {
          // The tool was removed or replaced inside begin(): the gesture ends here, once.
          this.safe(() => claimed.cancel("tool-change"));
        } else if (claimed && context() !== before) {
          // The document, target or playback changed inside begin(): the gesture belongs to the old context.
          this.safe(() => claimed.cancel(ed.doc.sessionId !== before.split("|")[0] ? "document" : ed.playing ? "playback" : "target-change"));
        } else if (claimed) this.hostGesture = { pointerId: e.pointerId, gesture: claimed };
        // A declined contact stays tracked (inert), so a second finger can still start a pinch.
        this.request();
        return;
      }
      // A pen's eraser end (button 5 / buttons bit 32) erases for this stroke only.
      const eraserEnd = e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32) !== 0);
      if (e.button !== 0 && e.button !== 2 && !eraserEnd) return;
      if (eraserEnd && this.editor.tool !== "eraser") {
        this.penEraser = this.editor.holdTool("eraser");
      }
      const ed = this.editor;
      if (e.pointerType === "touch" && (ed.tool === "fill" || ed.tool === "picker")) {
        this.pendingTap = { id: e.pointerId, input: this.input(e), tool: ed.tool, layerId: ed.activeLayerId, frameId: ed.activeFrameId };
        return;
      }
      this.drawingPointer = e.pointerId;
      this.drawingType = e.pointerType;
      try {
        this.editor.pointerDown(this.input(e));
      } catch (err) {
        this.drawingPointer = null;
        this.drawingType = "";
        if (this.penEraser) {
          // The stroke never started: the pen's temporary eraser goes back too.
          this.penEraser = false;
          this.editor.releaseTool();
        }
        this.editor.events.emit("notice", { message: err instanceof Error ? err.message : String(err), tone: "error" });
      }
    });

    on("pointermove", (e) => {
      this.hoverClient = e.pointerType === "touch" ? null : { x: e.clientX, y: e.clientY };
      const tracked = this.pointers.get(e.pointerId);
      if (tracked) {
        tracked.x = e.clientX;
        tracked.y = e.clientY;
      }
      if (this.pinch && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()].filter((q) => q.type === "touch");
        if (!a || !b) return;
        const r = c.getBoundingClientRect();
        const cx = ((a.x + b.x) / 2 - r.left) * this.dpr;
        const cy = ((a.y + b.y) / 2 - r.top) * this.dpr;
        if (!this.pinch.active) {
          // Resting fingers wobble: the view moves only once the gesture clearly has (so a tap stays a tap).
          const slop = 8 * this.dpr;
          const spread = Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - this.pinch.dist) * this.dpr;
          if (Math.hypot(cx - this.pinch.sx, cy - this.pinch.sy) < slop && spread < slop) return;
          this.pinch.active = true;
          if (this.multiTap) this.multiTap.moved = true;
          this.pinch.cx = cx;
          this.pinch.cy = cy;
        }
        this.panBy(cx - this.pinch.cx, cy - this.pinch.cy);
        this.pinch.cx = cx;
        this.pinch.cy = cy;
        // A two-finger pan keeps the scale (a fit may sit between levels) until the fingers spread or close.
        const ratio = Math.hypot(a.x - b.x, a.y - b.y) / this.pinch.dist;
        let target = Math.abs(Math.log(ratio)) < 0.05 ? this.pinch.zoom : nearestLevel(this.pinch.zoom * ratio);
        // Snapping from a fit between levels never zooms against the fingers.
        if ((ratio < 1 && target > this.pinch.zoom) || (ratio > 1 && target < this.pinch.zoom)) target = this.pinch.zoom;
        if (target !== this.zoom) this.setZoom(target, cx, cy);
        return;
      }
      if (this.panning) {
        const pan = this.panning;
        if (pan.middle && !pan.moved && Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 1) return;
        pan.moved = true;
        this.middleClick = null;
        this.originX = this.panning.px + (e.clientX - this.panning.x) * this.dpr;
        this.originY = this.panning.py + (e.clientY - this.panning.y) * this.dpr;
        this.fitted = true;
        const first = !this.userAdjusted;
        this.userAdjusted = true;
        this.request();
        if (first) this.onViewChange?.();
        return;
      }
      if (this.hostGesture && this.hostGesture.pointerId === e.pointerId) {
        const g = this.hostGesture.gesture;
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        const samples = (events.length ? events : [e]).map((ce) => this.sample(ce));
        this.safe(() => g.update(samples));
        this.request();
        return;
      }
      if (this.interaction && this.editor.hostTool !== null && !this.hostGesture) {
        const binding = this.interaction;
        if (binding.hover) this.safe(() => binding.hover!(this.sample(e)));
        this.editor.setHover(this.toDoc(e.clientX, e.clientY));
        return;
      }
      if (this.drawingPointer === e.pointerId) {
        // Coalesced events keep fast strokes gap-free and accurate.
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        for (const ce of events.length ? events : [e]) this.editor.pointerMove(this.input(ce));
      } else {
        this.editor.setHover(this.toDoc(e.clientX, e.clientY));
      }
    });

    const end = (e: PointerEvent, cancel: boolean, reason = "pointercancel") => {
      const hg = this.hostGesture;
      if (hg && hg.pointerId === e.pointerId) {
        this.pointers.delete(e.pointerId);
        this.hostGesture = null; // exactly one terminal callback
        if (cancel) this.safe(() => hg.gesture.cancel(reason));
        else this.safe(() => hg.gesture.commit(this.sample(e)));
        this.request();
        return;
      }
      if (!this.pointers.has(e.pointerId) && this.drawingPointer !== e.pointerId) return; // an ignored contact
      this.pointers.delete(e.pointerId);
      this.invalidatePendingTap();
      const tap = this.pendingTap;
      if (tap && tap.id === e.pointerId) {
        this.pendingTap = null;
        if (!cancel) {
          try {
            this.editor.pointerDown(tap.input);
            this.editor.pointerUp(tap.input);
          } catch (err) {
            this.editor.events.emit("notice", { message: err instanceof Error ? err.message : String(err), tone: "error" });
          }
        }
      }
      if (this.pointers.size < 2) this.pinch = null;
      const tapGesture = this.multiTap;
      if (tapGesture && this.pointers.size === 0) {
        this.multiTap = null;
        if (!cancel && !tapGesture.moved && e.timeStamp - tapGesture.start < 400) this.onMultiTap?.(tapGesture.fingers);
      } else if (tapGesture && cancel) this.multiTap = null;
      if (this.panning && this.pointers.size === 0) {
        const pan = this.panning;
        this.panning = null;
        delete this.stage.dataset.cursor;
        const click = pan.middle && !pan.moved && !cancel &&
          Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 1;
        const previous = this.middleClick;
        this.middleClick = click ? { x: e.clientX, y: e.clientY, time: e.timeStamp } : null;
        if (click && previous && e.timeStamp - previous.time <= 400 &&
            Math.hypot(e.clientX - previous.x, e.clientY - previous.y) < 6) {
          this.middleClick = null;
          this.fit();
        } else this.onViewChange?.();
      }
      if (this.drawingPointer === e.pointerId) {
        this.drawingPointer = null;
        this.drawingType = "";
        if (cancel) this.editor.cancelStroke();
        else this.editor.pointerUp(this.input(e));
        if (this.penEraser) {
          this.penEraser = false;
          this.editor.releaseTool();
        }
      }
    };
    on("pointerup", (e) => end(e, false));
    on("pointercancel", (e) => end(e, true));
    on("lostpointercapture", (e) => {
      // Any contact still tracked here ended without a pointerup (after a normal pointerup it is already gone).
      // Left in place, it would count as a finger that is down and block the next stroke.
      if (this.drawingPointer === e.pointerId || this.hostGesture?.pointerId === e.pointerId || this.pointers.has(e.pointerId)) end(e, true, "capture-lost");
    });
    on("pointerleave", () => {
      this.hoverClient = null;
      if (this.drawingPointer === null) this.editor.setHover(null);
      if (!this.hostGesture && this.interaction?.hover) {
        const binding = this.interaction;
        this.safe(() => binding.hover!(null));
      }
    });

    on(
      "wheel",
      (e) => {
        e.preventDefault();
        this.middleClick = null;
        const r = c.getBoundingClientRect();
        const ax = (e.clientX - r.left) * this.dpr;
        const ay = (e.clientY - r.top) * this.dpr;
        const lineMode = e.deltaMode === 1;
        const looksLikeMouseWheel = lineMode || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
        if (e.ctrlKey && !lineMode && !looksLikeMouseWheel) {
          // Trackpad pinch: accumulate and step through crisp levels.
          this.pinchAccum += -e.deltaY;
          if (Math.abs(this.pinchAccum) > 12) {
            this.zoomStep(this.pinchAccum > 0 ? 1 : -1, ax, ay);
            this.pinchAccum = 0;
          }
        } else if (looksLikeMouseWheel || e.ctrlKey) {
          this.zoomStep(e.deltaY < 0 ? 1 : -1, ax, ay);
        } else {
          // Trackpad two-finger scroll pans.
          this.panBy(-(e.shiftKey ? e.deltaY : e.deltaX) * this.dpr, -(e.shiftKey ? 0 : e.deltaY) * this.dpr);
        }
        this.editor.setHover(this.toDoc(e.clientX, e.clientY));
      },
      { passive: false },
    );
  }

  private pinchAccum = 0;

  /** Computed style of the stage for the frame being drawn. */
  private css: CSSStyleDeclaration | null = null;

  private token(name: string, fallback: string): string {
    return (this.css ?? getComputedStyle(this.stage)).getPropertyValue(name).trim() || fallback;
  }

  destroy(): void {
    this.cancelHostGesture("teardown");
    this.interaction = null;
    this.overlays = [];
    this.display = null;
    cancelAnimationFrame(this.frameReq);
    clearInterval(this.antsTimer);
    this.ro.disconnect();
    this.dprCleanup?.();
    for (const d of this.disposers) d();
    this.disposers = [];
    this.compositor.dispose();
  }
}

function nearestLevel(z: number): number {
  let best = LEVELS[0]!;
  for (const l of LEVELS) if (Math.abs(Math.log(l / z)) < Math.abs(Math.log(best / z))) best = l;
  return best;
}

