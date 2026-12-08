/**
 * Canvas 2D backend: draws the pixel layer on the top `.stage canvas` itself (one opaque canvas,
 * so the DOM and the overlay context are unchanged). The artwork is uploaded with `putImageData`
 * into a 1× offscreen canvas and drawn with smoothing disabled.
 *
 * Everything under the artwork (bed, artboard shadow, checker, onion) is cached in an offscreen
 * "base" canvas once a second frame shows the same view, size, theme values and onion. Later frames
 * blit it, then draw the artwork, grid and edge: hover, ants, cursor, host overlays and strokes skip
 * the shadow blur and the checker. The first frame of a view paints those layers straight onto the
 * screen: blitting a freshly painted screen-sized canvas cost 6–15 ms in WebKit (the source is
 * rasterized and copied at the blit), twice in a cold mount, and pans paint a new view each frame.
 * A `lean` backend (the WebGL 2 stand-in) draws every frame that way and keeps no screen-sized cache.
 * Caching the artwork too was measured: it only helps overlay-only frames, and repainting just a
 * dirty rectangle of it is not exact at fractional zoom (a clipped, scaled drawImage can sample the
 * neighbouring texel), so outside the strip path below the artwork is drawn whole.
 * Results: docs/research/stack-refactor/10-render-seam.md and 17-render-lifecycle.md.
 *
 * Exactness at fractional zoom >= 1: a scaled `drawImage` may paint a device pixel whose center
 * falls on a texel edge with the neighboring texel, so the pixel shown is not always the pixel a
 * click hits. There the artwork (and the onion) are drawn in strips instead (`StripMap`): each
 * visible document column, one texel wide, is stretched to the integer device columns the
 * hit-testing formula `floor((device + 0.5 - pan) / zoom)` gives it, into an intermediate canvas;
 * then each document row of that is stretched to its device rows. A one-texel source scaled to
 * whole device pixels has no edge to round, so every device pixel shows exactly its document pixel,
 * as on the GPU backends. The result is cached in a screen-sized canvas and redrawn only where the
 * artwork changed (a stroke redraws the strips it touched) or when the view changes. Below zoom 1 a
 * device pixel shows one of several document pixels anyway, and integer zoom is exact already.
 * Each strip is a `drawImage`, so strips are used only while at most `STRIP_MAX_RUNS` columns plus
 * rows are visible (a full redraw then stays near 1.5 ms); larger views keep the scaled drawImage.
 * Results: docs/research/stack-refactor/17-render-lifecycle.md.
 */
import type { Rect } from "../../core/index.js";
import type { OnionLayer, RenderBackend } from "./backend.js";
import { samePixels, unionRect, visibleArt, type FramePlan } from "./plan.js";
import { paintChecker } from "../transparency.js";

/** True when a plan's artwork is drawn in exact strips: fractional zoom of at least 1. */
export function stripZoom(zoom: number): boolean {
  return zoom >= 1 && !Number.isInteger(zoom);
}

/**
 * The most visible document columns plus rows drawn in strips. Each is one `drawImage`, 5–7 µs
 * of raster in Chromium at an HD screen: 2000 strips added 14 ms to a full redraw, 465 added
 * 3.3 ms, 241 nothing measurable. 256 keep a full redraw within the 1.5 ms budget and cover a
 * fitted document up to 128 × 128. Beyond it the scaled `drawImage` is used (inexact by up to one
 * device pixel at pixel boundaries). Measured in 17-render-lifecycle.md.
 */
export const STRIP_MAX_RUNS = 256;

/** True when `plan` is drawn in exact strips (fractional zoom >= 1 and few enough strips). */
export function useStrips(plan: FramePlan): boolean {
  if (!stripZoom(plan.zoom)) return false;
  const cols = Math.min(plan.docWidth, Math.ceil(plan.width / plan.zoom) + 1);
  const rows = Math.min(plan.docHeight, Math.ceil(plan.height / plan.zoom) + 1);
  return cols + rows <= STRIP_MAX_RUNS;
}

/**
 * The device columns and rows of each visible document column and row under the hit-testing
 * formula, as runs: document column `c0 + i` covers device columns `[x[i], x[i + 1])`, row
 * `r0 + j` device rows `[y[j], y[j + 1])`.
 */
export class StripMap {
  c0 = 0;
  c1 = 0;
  r0 = 0;
  r1 = 0;
  x: Int32Array = new Int32Array(0);
  y: Int32Array = new Int32Array(0);

  constructor(plan: FramePlan) {
    [this.c0, this.c1, this.x] = runs(plan.width, plan.panX, plan.zoom, plan.docWidth);
    [this.r0, this.r1, this.y] = runs(plan.height, plan.panY, plan.zoom, plan.docHeight);
  }

  /** True when the map is for this view. */
  static same(a: FramePlan | null, b: FramePlan): boolean {
    return !!a && a.width === b.width && a.height === b.height && a.zoom === b.zoom && a.panX === b.panX && a.panY === b.panY &&
      a.docWidth === b.docWidth && a.docHeight === b.docHeight;
  }
}

/** Runs of one axis: [first document index, end, device starts (end - first + 1 entries)]. */
function runs(screen: number, pan: number, zoom: number, doc: number): [number, number, Int32Array] {
  // At zoom >= 1 the document index never skips one: each visible index is one run.
  const starts: number[] = [];
  let first = -1;
  let last = -1;
  let end = 0;
  for (let i = 0; i < screen; i++) {
    const d = Math.floor((i + 0.5 - pan) / zoom);
    if (d < 0 || d >= doc) continue;
    if (d !== last) {
      if (first < 0) first = d;
      starts.push(i);
      last = d;
    }
    end = i + 1;
  }
  if (first < 0) return [0, 0, new Int32Array(1)];
  starts.push(end);
  return [first, last + 1, Int32Array.from(starts)];
}

/**
 * Draws the document rectangle `r` of `src` (a document-sized canvas) onto `ctx` exactly under
 * `map`, source-over: columns into `inter` (cleared there first), then rows onto `ctx`. Returns the
 * device rectangle drawn, or null when none of `r` is visible.
 */
function drawStrips(ctx: CanvasRenderingContext2D, src: CanvasImageSource, map: StripMap, r: Rect, inter: CanvasRenderingContext2D, clear = false): Rect | null {
  const ca = Math.max(r.x, map.c0), cb = Math.min(r.x + r.w, map.c1);
  const ra = Math.max(r.y, map.r0), rb = Math.min(r.y + r.h, map.r1);
  if (ca >= cb || ra >= rb) return null;
  const { x, y, c0, r0 } = map;
  const X0 = x[ca - c0]!, X1 = x[cb - c0]!;
  const Y0 = y[ra - r0]!, Y1 = y[rb - r0]!;
  const rows = rb - ra;
  inter.imageSmoothingEnabled = false;
  inter.clearRect(X0, ra - r0, X1 - X0, rows);
  for (let c = ca; c < cb; c++) {
    const i = c - c0;
    inter.drawImage(src, c, ra, 1, rows, x[i]!, ra - r0, x[i + 1]! - x[i]!, rows);
  }
  ctx.imageSmoothingEnabled = false;
  if (clear) ctx.clearRect(X0, Y0, X1 - X0, Y1 - Y0);
  for (let row = ra; row < rb; row++) {
    const j = row - r0;
    ctx.drawImage(inter.canvas, X0, j, X1 - X0, 1, X0, y[j]!, X1 - X0, y[j + 1]! - y[j]!);
  }
  return { x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0 };
}

/**
 * Gives a canvas's backing store back at once: Safari caps a page's total canvas memory (iOS
 * blanks or refuses canvases past it) and counts a dropped canvas until it is collected.
 */
function free(c: HTMLCanvasElement | null | undefined): void {
  if (c) c.width = c.height = 0;
}

/** A view's strip map and the canvas of its column pass. */
type Strips = [StripMap, CanvasRenderingContext2D];

export class Canvas2DBackend implements RenderBackend {
  readonly kind = "canvas2d" as const;
  readonly sharesTopCanvas = true;
  onLost: (() => void) | null = null;
  onRestored: (() => void) | null = null;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly comp: HTMLCanvasElement;
  private readonly compCtx: CanvasRenderingContext2D;
  private compImage: ImageData | null = null;
  private onion: HTMLCanvasElement | null = null;
  private kept = new Map<string, HTMLCanvasElement>();
  /**
   * The cached layers under the artwork, the plan they were last painted for (null: repaint) and
   * whether `base` holds them (else they were painted straight onto the screen).
   */
  private readonly base: HTMLCanvasElement;
  private readonly baseCtx: CanvasRenderingContext2D;
  private basePlan: FramePlan | null = null;
  private baseCached = false;
  private onionChanged = false;
  private readonly offs: Array<() => void> = [];
  /**
   * Exact strip drawing (fractional zoom >= 1): the map and the view it is for, the screen-sized
   * artwork drawn in strips, the intermediate canvas of the column pass, and what of the artwork
   * changed since the strips were drawn (null: nothing).
   */
  private strips: StripMap | null = null;
  private stripPlan: FramePlan | null = null;
  private exact: CanvasRenderingContext2D | null = null;
  private inter: CanvasRenderingContext2D | null = null;
  private artDirty: Rect | "all" | null = "all";
  /** Disables strip drawing (the measured fallback and the old path, for comparisons). */
  stripsEnabled = true;
  /**
   * Draws every frame as a new view is drawn, straight onto the top canvas, and the strips without
   * their `exact` cache: no screen-sized cache is allocated. Set while this backend stands in for
   * WebGL 2 (`lifecycle.ts`), whose promotion follows within a few frames; cleared once it may draw
   * on. Chromium on Windows keeps a freed canvas's video memory counted in the GPU process, so caches
   * a stand-in allocated for its few frames would stay counted after the promotion
   * (docs/research/stack-refactor/18-before-after.md, "Blank editor GPU memory").
   */
  lean = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** Creates offscreen canvases (a seam for DOM-free tests). */
    private readonly makeCanvas: () => HTMLCanvasElement = () => document.createElement("canvas"),
  ) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D is not available.");
    this.ctx = ctx;
    this.comp = this.makeCanvas();
    this.compCtx = this.comp.getContext("2d", { willReadFrequently: false })!;
    this.base = this.makeCanvas();
    this.baseCtx = this.base.getContext("2d", { alpha: false })!;
    // A 2D context can be lost too (GPU reset, backgrounded tab). Everything is rebuilt from the
    // JS composite on restore, including the offscreen canvases, which get no events of their own.
    const listen = (type: string, fn: () => void) => {
      canvas.addEventListener(type, fn);
      this.offs.push(() => canvas.removeEventListener(type, fn));
    };
    listen("contextlost", () => {
      this.forget();
      this.onLost?.();
    });
    listen("contextrestored", () => {
      this.forget();
      this.onRestored?.();
    });
  }

  private forget(): void {
    this.basePlan = null;
    free(this.onion);
    this.onion = null;
    this.dropFrames();
    this.stripPlan = null;
    this.artDirty = "all";
  }

  /** Frees the strip canvases (integer zoom, zoom below 1, destroy). */
  private freeStrips(): void {
    if (!this.inter) return;
    free(this.exact?.canvas);
    free(this.inter.canvas);
    this.exact = this.inter = null;
    this.strips = this.stripPlan = null;
    this.artDirty = "all";
  }

  /** The strip map of this view and the canvas of its column pass (strip-tall). */
  private mapStrips(plan: FramePlan): Strips {
    const inter = (this.inter ??= this.makeCanvas().getContext("2d")!);
    if (!StripMap.same(this.stripPlan, plan)) {
      const map = (this.strips = new StripMap(plan));
      this.stripPlan = plan;
      this.artDirty = "all";
      const rows = Math.max(1, map.r1 - map.r0);
      if (inter.canvas.width !== plan.width || inter.canvas.height < rows) {
        inter.canvas.width = plan.width;
        inter.canvas.height = rows;
      }
    }
    return [this.strips!, inter];
  }

  /** Brings the strip-drawn artwork in `exact` up to date: all of it after a view change, else what changed. */
  private updateStrips(plan: FramePlan, [map, inter]: Strips): HTMLCanvasElement {
    const exact = (this.exact ??= this.makeCanvas().getContext("2d")!);
    // Resizing clears a canvas: only when the size changes (everything is redrawn then).
    if (exact.canvas.width !== plan.width || exact.canvas.height !== plan.height) {
      exact.canvas.width = plan.width;
      exact.canvas.height = plan.height;
      this.artDirty = "all";
    }
    const dirty = this.artDirty;
    if (dirty) {
      this.artDirty = null;
      const all = { x: 0, y: 0, w: plan.docWidth, h: plan.docHeight };
      if (dirty === "all") exact.clearRect(0, 0, plan.width, plan.height);
      drawStrips(exact, this.comp, map, dirty === "all" ? all : dirty, inter, dirty !== "all");
    }
    return exact.canvas;
  }

  resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
    this.base.width = width;
    this.base.height = height;
    this.basePlan = null;
  }

  setArt(bytes: Uint8ClampedArray, width: number, height: number): void {
    this.compImage = new ImageData(bytes as Uint8ClampedArray<ArrayBuffer>, width, height);
    this.comp.width = width;
    this.comp.height = height;
    free(this.onion);
    this.onion = null;
    this.dropFrames();
    this.basePlan = null;
    this.artDirty = "all";
  }

  uploadArt(rect: Rect | null): void {
    const image = this.compImage;
    if (!image) return;
    if (rect) this.compCtx.putImageData(image, 0, 0, rect.x, rect.y, rect.w, rect.h);
    else this.compCtx.putImageData(image, 0, 0);
    this.markArt(rect);
  }

  /** The artwork changed in `rect` (null: all of it): the strips redraw it on the next frame. */
  private markArt(rect: Rect | null): void {
    if (!rect || this.artDirty === "all") this.artDirty = "all";
    else this.artDirty = unionRect(this.artDirty, rect);
  }

  setOnion(layers: readonly OnionLayer[] | null): void {
    this.onionChanged = true;
    free(this.onion);
    if (!layers) {
      this.onion = null;
      return;
    }
    const { width, height } = this.comp;
    const c = this.makeCanvas();
    c.width = width;
    c.height = height;
    const cx = c.getContext("2d")!;
    const tmp = this.makeCanvas();
    tmp.width = width;
    tmp.height = height;
    const tmpCtx = tmp.getContext("2d")!;
    for (const { bytes, alpha } of layers) {
      tmpCtx.putImageData(new ImageData(bytes as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
      cx.globalAlpha = alpha;
      cx.drawImage(tmp, 0, 0);
    }
    free(tmp);
    this.onion = c;
  }

  keepFrame(id: string): boolean {
    const c = this.makeCanvas();
    c.width = this.comp.width;
    c.height = this.comp.height;
    c.getContext("2d")!.drawImage(this.comp, 0, 0);
    free(this.kept.get(id));
    this.kept.set(id, c);
    return true;
  }

  showFrame(id: string): boolean {
    const cached = this.kept.get(id);
    if (!cached) return false;
    this.compCtx.clearRect(0, 0, this.comp.width, this.comp.height);
    this.compCtx.drawImage(cached, 0, 0);
    this.markArt(null);
    return true;
  }

  dropFrames(): void {
    for (const c of this.kept.values()) free(c);
    this.kept.clear();
  }

  drawPixels(plan: FramePlan): void {
    // Fractional zoom >= 1: the artwork (and onion) in exact strips; elsewhere a scaled drawImage.
    const strips = this.stripsEnabled && useStrips(plan) ? this.mapStrips(plan) : null;
    if (!strips) this.freeStrips();
    // Lean: the strips are drawn straight onto the screen, without the `exact` cache.
    const exactArt = strips && !this.lean ? this.updateStrips(plan, strips) : null;
    const ctx = this.ctx;
    if (this.lean || !samePixels(this.basePlan, plan) || this.onionChanged) {
      // A new view (or any lean frame): painted on the screen; cached if the next frame shows it again.
      this.paintBase(ctx, plan, strips);
      this.basePlan = plan;
      this.baseCached = false;
    } else {
      if (!this.baseCached) {
        this.paintBase(this.baseCtx, plan, strips);
        this.baseCached = true;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.base, 0, 0);
      // The context state painting the base here would have left (paintChecker ends on check B).
      const v = visibleArt(plan);
      ctx.fillStyle = v.x1 > v.x0 && v.y1 > v.y0 ? plan.theme.checkB : plan.theme.bed;
    }
    this.onionChanged = false;
    this.paintTop(ctx, plan, exactArt ?? strips);
  }

  /** Bed, artboard shadow, checker and onion (in `strips` when given): everything under the artwork. */
  private paintBase(ctx: CanvasRenderingContext2D, plan: FramePlan, strips: Strips | null): void {
    const { width: W, height: H, zoom: z, panX, panY, theme } = plan;
    const dw = plan.docWidth * z;
    const dh = plan.docHeight * z;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = theme.bed;
    ctx.fillRect(0, 0, W, H);
    const { x0, y0, x1, y1 } = visibleArt(plan);
    if (x1 > x0 && y1 > y0) {
      // Soft artboard shadow, like a sheet resting on the matte.
      ctx.save();
      ctx.shadowColor = theme.shadow;
      ctx.shadowBlur = plan.shadowBlur;
      ctx.shadowOffsetY = plan.shadowOffsetY;
      ctx.fillStyle = theme.checkA;
      ctx.fillRect(panX, panY, dw, dh);
      ctx.restore();
      // Transparency checker anchored to the document origin, independent of the pixel grid.
      paintChecker(ctx, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, panX, panY, plan.checkerCell, theme.checkA, theme.checkB);
      // Onion skin sits under the current frame: neighbours show through empty pixels
      // only, so the frame being drawn always keeps its true colors.
      if (plan.onion && this.onion) {
        if (strips) drawStrips(ctx, this.onion, strips[0], { x: 0, y: 0, w: plan.docWidth, h: plan.docHeight }, strips[1]);
        else ctx.drawImage(this.onion, panX, panY, dw, dh);
      }
    }
  }

  /**
   * Artwork, pixel grid and edge hairline. `art` is the strip-drawn `exact` canvas (copied 1:1), or
   * the strips to draw the artwork with straight onto `ctx`, or null (a scaled drawImage).
   */
  private paintTop(ctx: CanvasRenderingContext2D, plan: FramePlan, art: HTMLCanvasElement | Strips | null): void {
    const { width: W, height: H, zoom: z, panX, panY, theme } = plan;
    const dw = plan.docWidth * z;
    const dh = plan.docHeight * z;
    const { x0, y0, x1, y1 } = visibleArt(plan);
    if (x1 > x0 && y1 > y0) {
      if (Array.isArray(art)) drawStrips(ctx, this.comp, art[0], { x: 0, y: 0, w: plan.docWidth, h: plan.docHeight }, art[1]);
      else if (art) {
        // The strip-drawn artwork, copied 1:1 (it is transparent outside the artwork).
        const w = Math.ceil(x1) - x0, h = Math.ceil(y1) - y0;
        ctx.drawImage(art, x0, y0, w, h, x0, y0, w, h);
      } else ctx.drawImage(this.comp, panX, panY, dw, dh);
    }
    // Exact strips end each pixel on the device boundary the hit-testing mapping gives (the first
    // device pixel whose center is past it); the grid and the hairline follow the drawn pixels.
    const exact = !!art;
    const at = (v: number) => (exact ? Math.ceil(v - 0.5) : v);
    // Pixel grid once pixels are big enough to read individually.
    if (plan.grid) {
      ctx.fillStyle = theme.grid;
      const gx0 = Math.max(0, Math.floor(-panX / z));
      const gx1 = Math.min(plan.docWidth, Math.ceil((W - panX) / z));
      const gy0 = Math.max(0, Math.floor(-panY / z));
      const gy1 = Math.min(plan.docHeight, Math.ceil((H - panY) / z));
      for (let x = gx0 + 1; x < gx1; x++) ctx.fillRect(at(panX + x * z), Math.max(y0, 0), 1, y1 - y0);
      for (let y = gy0 + 1; y < gy1; y++) ctx.fillRect(Math.max(x0, 0), at(panY + y * z), x1 - x0, 1);
    }
    // A hairline outside the artwork marks the canvas edge without covering its pixels.
    if (x1 > x0 && y1 > y0) {
      const edge = plan.edge;
      ctx.strokeStyle = theme.edge;
      ctx.lineWidth = edge;
      ctx.setLineDash([]);
      ctx.strokeRect(panX - edge / 2, panY - edge / 2, at(panX + dw) - panX + edge, at(panY + dh) - panY + edge);
    }
  }

  vectorContext(): CanvasRenderingContext2D {
    return this.ctx;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.forget();
    this.compImage = null;
    this.freeStrips();
    free(this.base);
    free(this.comp);
  }
}
