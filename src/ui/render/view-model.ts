/**
 * The view transform: zoom, pan, fit, centre and device-pixel rounding. Pure state and math with no
 * DOM, so it runs in unit tests. The `Viewport` façade owns one and feeds it the stage size, the
 * device pixel ratio and the room the floating chrome leaves (in CSS px).
 */
import { findSafeArea, fitScale, MIN_ART, place, positionInArea, type Box, type FitRoom, type FitTarget } from "../fit.js";

/** Zoom levels in device pixels per document pixel. */
export const LEVELS = [0.125, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128];

export type FitMode = "exact" | "whole-pixels";

export interface ViewState {
  zoom: number;
  panX: number;
  panY: number;
  dpr: number;
  userAdjusted: boolean;
  fitMode: FitMode;
}

/** Ruler sizes in css px: threading strip height and treadling strip width. */
export const RULER_Y = 18;
export const RULER_X = 26;
/** CSS px: the widest the first-run caption under the artwork gets (its longest text, with room to spare). */
export const CAPTION_WIDTH = 320;

export function nearestLevel(z: number): number {
  let best = LEVELS[0]!;
  for (const l of LEVELS) if (Math.abs(Math.log(l / z)) < Math.abs(Math.log(best / z))) best = l;
  return best;
}

export interface ViewModelHooks {
  /** Document size in document pixels. */
  doc(): { width: number; height: number };
  /** Room (CSS px, stage-relative) the floating chrome leaves for the artwork. */
  getRoom(): FitRoom | null;
  /** The view changed: repaint. */
  changed(): void;
  /** The view changed in a way listeners report (fit, zoom, the first pan). */
  reported(): void;
}

export class ViewModel {
  /** Device pixels per document pixel. */
  zoom = 8;
  // Keep the view transform precise so zooming back in cannot magnify rounding errors.
  originX = 0;
  originY = 0;
  /** Device pixel ratio the canvas is drawn at. */
  dpr = 1;
  /** Backing-store size of the canvas in device pixels. */
  width = 1;
  height = 1;
  /** Local to this viewport (never saved with the document or sent to a host). */
  showRulers = false;
  /** True once the user zoomed or panned; until then resizes keep the art fitted. */
  userAdjusted = false;
  fitMode: FitMode = "exact";
  fitted = false;
  /** Room (device px) measured by the last fit or centre; drawing reads it instead of measuring per frame. */
  lastRoom: FitRoom | null = null;
  private fittedRoom?: { room: FitRoom; width: number; height: number; stageWidth: number; stageHeight: number };

  constructor(private readonly hooks: ViewModelHooks) {}

  /** The rendered origin, aligned to device pixels for drawing and hit testing. */
  get panX(): number { return Math.round(this.originX); }
  get panY(): number { return Math.round(this.originY); }

  get cssZoom(): number {
    return this.zoom / this.dpr;
  }

  get pixelGridReadable(): boolean {
    return this.zoom >= 6 * Math.max(1, this.dpr * 0.75);
  }

  get insetX(): number {
    return this.showRulers ? Math.round(RULER_X * this.dpr) : 0;
  }
  get insetY(): number {
    return this.showRulers ? Math.round(RULER_Y * this.dpr) : 0;
  }

  /** Canvas device pixels (relative to the canvas box) to document coordinates (fractional, pixel-edge based). */
  deviceToDoc(dx: number, dy: number): { x: number; y: number } {
    return { x: (dx - this.panX) / this.zoom, y: (dy - this.panY) / this.zoom };
  }

  /** Document coordinates (pixel edges) to canvas device pixels. */
  docToDevice(x: number, y: number): { x: number; y: number } {
    return { x: this.panX + x * this.zoom, y: this.panY + y * this.zoom };
  }

  /**
   * Applies a new backing size and device pixel ratio. Returns true when the canvas must be resized
   * (and repainted in the same callback). Keeps the centre document point fixed for an adjusted view.
   */
  resize(w: number, h: number, dpr: number): boolean {
    const changedDpr = dpr !== this.dpr;
    const previousZoom = this.zoom;
    if (changedDpr && this.userAdjusted) this.zoom *= dpr / this.dpr;
    this.dpr = dpr;
    if (!changedDpr && this.width === w && this.height === h) return false;
    // Keep the document point at the centre of the view where it was.
    const cx = (this.width / 2 - this.originX) / previousZoom;
    const cy = (this.height / 2 - this.originY) / previousZoom;
    this.width = w;
    this.height = h;
    if (!this.userAdjusted) this.fit(this.fitMode);
    else {
      this.originX = w / 2 - cx * this.zoom;
      this.originY = h / 2 - cy * this.zoom;
      // A user-adjusted view may not leave the artwork off-canvas after the host shrinks.
      const { width: dw, height: dh } = this.hooks.doc();
      const ax = this.panX + (dw * this.zoom) / 2;
      const ay = this.panY + (dh * this.zoom) / 2;
      if (ax < 0 || ay < 0 || ax > w || ay > h) this.fit(this.fitMode);
    }
    return true;
  }

  /** Room (device px) for the artwork, clear of rulers and floating chrome. */
  room(): FitRoom {
    const d = this.dpr;
    const W = this.width;
    const H = this.height;
    const css = this.hooks.getRoom() ?? { bounds: { x0: 0, y0: 0, x1: W / d, y1: H / d }, obstacles: [] };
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

  private get stageCenter(): { x: number; y: number } {
    return { x: this.width / 2, y: this.height / 2 };
  }

  /** The artwork as the safe area is chosen for it: centered on the stage, usable at MIN_ART CSS px. */
  private fitTarget(): FitTarget {
    const { width, height } = this.hooks.doc();
    return { width, height, center: this.stageCenter, minimum: MIN_ART * this.dpr };
  }

  private applyFit(room: FitRoom, mode: FitMode): void {
    const { width, height } = this.hooks.doc();
    this.fittedRoom = { room, width, height, stageWidth: this.width, stageHeight: this.height };
    const snap = mode === "whole-pixels" ? (exact: number) => (exact >= 1 ? Math.floor(exact) : exact) : undefined;
    const area = findSafeArea(room, { ...this.fitTarget(), snap });
    if (area) {
      const exact = fitScale(area, width, height);
      this.zoom = snap ? snap(exact) : exact;
      const position = positionInArea(area, width * this.zoom, height * this.zoom, this.stageCenter);
      this.originX = position.x;
      this.originY = position.y;
    } else {
      // Not even a sliver of room: centre on the stage at the smallest zoom.
      this.zoom = LEVELS[0]!;
      this.originX = (this.width - width * this.zoom) / 2;
      this.originY = (this.height - height * this.zoom) / 2;
    }
    // Before reporting: listeners must see the fitted state.
    this.fitted = true;
    this.userAdjusted = false;
    this.fitMode = mode;
    this.hooks.changed();
    this.hooks.reported();
  }

  /** Re-fits only if the user has not zoomed or panned themselves. */
  refit(): void {
    if (this.userAdjusted) {
      this.hooks.changed();
      return;
    }
    const room = this.room();
    const previous = this.fittedRoom;
    const { width, height } = this.hooks.doc();
    const sameBox = (a: Box, b: Box) => a.x0 === b.x0 && a.y0 === b.y0 && a.x1 === b.x1 && a.y1 === b.y1;
    if (previous && previous.width === width && previous.height === height
      && previous.stageWidth === this.width && previous.stageHeight === this.height
      && sameBox(previous.room.bounds, room.bounds)
      && previous.room.obstacles.length === room.obstacles.length
      && previous.room.obstacles.every((box, i) => sameBox(box, room.obstacles[i]!))) return;
    this.applyFit(room, this.fitMode);
  }

  /** Undo and redo can change the canvas size (a resize or crop): a fitted view follows it. */
  followDocSize(): void {
    const fitted = this.fittedRoom;
    const { width, height } = this.hooks.doc();
    if (!this.userAdjusted && fitted && (fitted.width !== width || fitted.height !== height)) this.refit();
  }

  /** True when the fitted artwork still clears the chrome it was fitted around (measured now). */
  fitStillClear(): boolean {
    if (this.userAdjusted) return true;
    const { width, height } = this.hooks.doc();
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
    const { width, height } = this.hooks.doc();
    // Nearest the stage center that the artwork, at its current zoom, clears the panels:
    // a smaller view can use a band around the center that a full fit would be too big for.
    const { x: cx, y: cy } = this.stageCenter;
    const w = Math.ceil(width * this.zoom);
    const h = Math.ceil(height * this.zoom);
    const p = place(this.room(), w, h, cx, cy) ?? { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2) };
    this.originX = p.x;
    this.originY = p.y;
    this.hooks.changed();
    this.hooks.reported();
  }

  /**
   * Device px between the artwork's bottom and the first group or edge below the first-run caption
   * (centred under the artwork, up to CAPTION_WIDTH wide), from the room cached by the last fit.
   */
  roomBelow(dw: number, dh: number): number {
    const r = this.lastRoom;
    const bottom = this.panY + dh;
    if (!r) return this.height - bottom;
    // As wide as the caption can get: its longest text, capped like its CSS at the stage less 24 px.
    const half = Math.max(dw, Math.min(CAPTION_WIDTH, this.width / this.dpr - 24) * this.dpr) / 2;
    const mid = this.panX + dw / 2;
    let limit = r.bounds.y1;
    for (const o of r.obstacles) if (o.x0 < mid + half && o.x1 > mid - half && o.y1 > bottom) limit = Math.min(limit, o.y0);
    return limit - bottom;
  }

  /** Sets zoom keeping the document point under (ax, ay) device px fixed. Returns false when unchanged. */
  setZoom(z: number, ax?: number, ay?: number): boolean {
    z = Math.max(LEVELS[0]!, Math.min(LEVELS.at(-1)!, z));
    if (z === this.zoom) return false;
    // A fitted artboard can sit to one side of the stage. The first keyboard or
    // toolbar step zooms around the artboard, while pointer zoom uses its anchor.
    const { width, height } = this.hooks.doc();
    const x = ax ?? (this.userAdjusted ? this.width / 2 : this.originX + width * this.zoom / 2);
    const y = ay ?? (this.userAdjusted ? this.height / 2 : this.originY + height * this.zoom / 2);
    const docX = (x - this.originX) / this.zoom;
    const docY = (y - this.originY) / this.zoom;
    this.zoom = z;
    this.originX = x - docX * z;
    this.originY = y - docY * z;
    this.fitted = true;
    this.userAdjusted = true;
    this.hooks.changed();
    this.hooks.reported();
    return true;
  }

  /** The next manual zoom level from the current zoom in a direction, if any. */
  stepLevel(dir: 1 | -1): number | undefined {
    // From an exact fit, step to the next manual zoom level in that direction.
    return dir > 0 ? LEVELS.find((l) => l > this.zoom + 1e-6) : [...LEVELS].reverse().find((l) => l < this.zoom - 1e-6);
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
    this.hooks.changed();
    this.hooks.reported();
  }

  panBy(dx: number, dy: number): void {
    this.panTo(this.originX + dx, this.originY + dy);
  }

  /** Moves the unrounded origin (device px); the first manual move is reported. */
  panTo(x: number, y: number): void {
    this.originX = x;
    this.originY = y;
    this.fitted = true;
    const first = !this.userAdjusted;
    this.userAdjusted = true;
    this.hooks.changed();
    if (first) this.hooks.reported(); // the view is no longer the fitted one
  }
}
