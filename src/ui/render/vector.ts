/**
 * The vector overlay pass, one Canvas 2D implementation shared by every render backend. It draws on
 * the top `.stage canvas` after the pixel layer, in this order: floating overhang, selection ants,
 * mirror axes, host overlays (ascending order, then registration), tool cursor, rulers.
 */
import { alpha, toHex } from "../../core/index.js";
import type { Editor } from "../../editor/editor.js";

export interface ViewportOverlayEntry {
  order: number;
  seq: number;
  /** Drawn under the selection outline (a preview of pixels), not over it. */
  under?: boolean;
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

/** The view of the frame being drawn, in device px. */
/**
 * How long a predicted cursor position is drawn after the event it came from: about one frame, so
 * the cursor settles on the real position once the pointer stops.
 */
export const PREDICTION_TTL_MS = 24;

/** Canvas 2D calls that can leave pixels on a canvas (clearing and state changes leave none). */
const INK_METHODS = ["fillRect", "strokeRect", "fill", "stroke", "fillText", "strokeText", "drawImage", "putImageData", "drawFocusIfNeeded"] as const;
const INK = Symbol("pixiful.ink");

/**
 * Marks a context so `ink` turns true whenever something may have been drawn on it (own-property
 * wrappers of the drawing calls, installed once per context). Host overlays draw through it too:
 * the façade clears the vector layer over a GPU canvas only when it holds ink.
 */
export function inkProbe(ctx: CanvasRenderingContext2D): { ink: boolean } {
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

export interface VectorView {
  zoom: number;
  dpr: number;
  panX: number;
  panY: number;
  width: number;
  height: number;
  /** Ruler strip sizes (0 when rulers are off). */
  insetX: number;
  insetY: number;
  showRulers: boolean;
}

export interface VectorStyle {
  /** A theme token from the stage's computed style for this frame. */
  token(name: string, fallback: string): string;
  fontFamily(): string;
}

export class VectorPass {
  private overlays: ViewportOverlayEntry[] = [];
  /** Marching-ants dash phase (0 or 1). */
  antsOffset = 0;
  /** True while a tool draws its own edge for the selection (Generate's results). */
  hideSelection = false;
  onHostError: ((err: unknown) => void) | null = null;
  private edges = new WeakMap<object, Array<[number, number, number, number]>>();

  /**
   * The cell the pointer is predicted to reach (getPredictedEvents), drawn in place of the hovered
   * cell by the brush cursor and footprint preview only, with the hover and view it was made for
   * and when (`performance.now()`).
   */
  private prediction: { cell: { x: number; y: number }; hover: object; panX: number; panY: number; zoom: number; at: number } | null = null;

  constructor(private readonly editor: Editor) {}

  /** The predicted cell (null: none, the cursor is on the hovered cell). */
  get predicted(): { x: number; y: number } | null {
    return this.prediction?.cell ?? null;
  }

  /** Records a prediction made from the pointer event that set the current hover (null clears it). */
  predict(cell: { x: number; y: number } | null, v: Pick<VectorView, "panX" | "panY" | "zoom">, now: number): void {
    const hover = this.editor.hover;
    this.prediction = cell && hover ? { cell, hover, panX: v.panX, panY: v.panY, zoom: v.zoom, at: now } : null;
  }

  /**
   * Drops a prediction the hover or the view has moved away from: a keyboard crosshair, a zoom or
   * pan, a refreshed hover. Returns true when it dropped one.
   */
  dropStalePrediction(v: Pick<VectorView, "panX" | "panY" | "zoom">): boolean {
    const p = this.prediction;
    if (!p || (p.hover === this.editor.hover && p.panX === v.panX && p.panY === v.panY && p.zoom === v.zoom)) return false;
    this.prediction = null;
    return true;
  }

  /**
   * The cell the brush cursor is drawn on: the prediction while it is current and at most
   * `PREDICTION_TTL_MS` old (so the cursor settles on the real position once the pointer stops),
   * else the hovered cell.
   */
  cursorCell(v: Pick<VectorView, "panX" | "panY" | "zoom">, now: number): { x: number; y: number } | null {
    this.dropStalePrediction(v);
    const p = this.prediction;
    const hover = this.editor.hover;
    if (!hover) return null;
    return p && now - p.at <= PREDICTION_TTL_MS ? p.cell : hover;
  }

  /** Adds a host overlay; returns its idempotent disposer (call `changed` to repaint). */
  addOverlay(entry: ViewportOverlayEntry, changed: () => void): () => void {
    this.overlays.push(entry);
    this.overlays.sort((a, b) => a.order - b.order || a.seq - b.seq);
    changed();
    return () => {
      const i = this.overlays.indexOf(entry);
      if (i >= 0) {
        this.overlays.splice(i, 1);
        changed();
      }
    };
  }

  clearOverlays(): void {
    this.overlays = [];
  }

  draw(ctx: CanvasRenderingContext2D, v: VectorView, style: VectorStyle): void {
    this.drawFloatingOverhang(ctx, v);
    this.drawOverlays(ctx, v, true);
    this.drawSelection(ctx, v);
    this.drawMirrorAxes(ctx, v, style);
    this.drawOverlays(ctx, v, false);
    this.drawCursor(ctx, v);
    if (v.showRulers) this.drawRulers(ctx, v, style);
  }

  /** Host overlays, in order, each in its own saved context so no state leaks into the next. */
  private drawOverlays(ctx: CanvasRenderingContext2D, v: VectorView, under: boolean): void {
    if (!this.overlays.length) return;
    for (const o of [...this.overlays]) {
      if (!o.under !== !under) continue;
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
        o.render({ ctx, zoom: v.zoom, dpr: v.dpr, panX: v.panX, panY: v.panY, width: v.width, height: v.height });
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
  private drawMirrorAxes(ctx: CanvasRenderingContext2D, v: VectorView, style: VectorStyle): void {
    const ed = this.editor;
    const s = ed.settings;
    if (!s.mirrorX && !s.mirrorY) return;
    if (ed.hostTool !== null) return;
    if (!["pencil", "eraser", "fill", "shape"].includes(ed.tool)) return;
    const dw = ed.doc.width * v.zoom;
    const dh = ed.doc.height * v.zoom;
    ctx.save();
    ctx.strokeStyle = style.token("--pixiful-accent", "#0a84ff");
    ctx.lineWidth = Math.max(1, Math.round(v.dpr));
    ctx.setLineDash([6 * v.dpr, 4 * v.dpr]);
    ctx.beginPath();
    if (s.mirrorX) {
      const x = Math.round(v.panX + ed.rasterEdgeX(ed.doc.width / 2) * v.zoom) + 0.5;
      ctx.moveTo(x, v.panY - 8 * v.dpr);
      ctx.lineTo(x, v.panY + dh + 8 * v.dpr);
    }
    if (s.mirrorY) {
      const y = Math.round(v.panY + dh / 2) + 0.5;
      ctx.moveTo(v.panX - 8 * v.dpr, y);
      ctx.lineTo(v.panX + dw + 8 * v.dpr, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Host sessions: floating pixels that lie outside the piece's write boundary are not in the cel,
   * so they are drawn here, half transparent, to show what would not fit if placed now.
   */
  private drawFloatingOverhang(ctx: CanvasRenderingContext2D, v: VectorView): void {
    const ed = this.editor;
    const f = ed.floating;
    if (!f || !ed.floatingOverhangs) return;
    const b = ed.floatingBounds();
    const z = v.zoom;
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
        ctx.fillRect(v.panX + ed.rasterPixelX(tx) * z, v.panY + ty * z, z, z);
      }
    }
    ctx.restore();
  }

  private drawSelection(ctx: CanvasRenderingContext2D, v: VectorView): void {
    const sel = this.editor.selection;
    if (!sel || this.hideSelection) return;
    const z = v.zoom;
    // Selections are immutable, so their outline (an O(area) mask scan) is computed once each.
    let edges = this.edges.get(sel);
    if (!edges) this.edges.set(sel, (edges = sel.edges()));
    ctx.beginPath();
    for (const [ax, ay, bx, by] of edges) {
      ctx.moveTo(v.panX + this.editor.rasterEdgeX(ax) * z + 0.5, v.panY + ay * z + 0.5);
      ctx.lineTo(v.panX + this.editor.rasterEdgeX(bx) * z + 0.5, v.panY + by * z + 0.5);
    }
    const dash = Math.max(3, Math.round(4 * v.dpr));
    ctx.lineWidth = Math.max(1, Math.round(v.dpr));
    ctx.setLineDash([]);
    ctx.strokeStyle = "#14121c";
    ctx.stroke();
    ctx.setLineDash([dash, dash]);
    ctx.lineDashOffset = -this.antsOffset * dash;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawCursor(ctx: CanvasRenderingContext2D, v: VectorView): void {
    const ed = this.editor;
    const h = this.cursorCell(v, performance.now());
    if (!h || ed.hostTool !== null || ed.tool === "hand" || ed.tool === "move" || ed.tool === "select") return;
    const sourceFootprint = ed.footprint();
    if (!sourceFootprint) return;
    const fp = ed.displayReflection ? sourceFootprint.map(([dx, dy]) => [ed.rasterDeltaX(dx), dy] as const) : sourceFootprint;
    // Off the paper there is nothing to preview: no stray outline follows the pointer across the matte.
    if (!fp.some(([dx, dy]) => h.x + dx >= 0 && h.y + dy >= 0 && h.x + dx < ed.doc.width && h.y + dy < ed.doc.height)) return;
    const z = v.zoom;
    // Proof of effect: show exactly which pixels the next click will paint.
    const paintColor = ed.tool === "eraser" ? null : ed.primary;
    if (paintColor !== null && alpha(paintColor) > 0 && ed.tool !== "picker" && ed.tool !== "fill") {
      ctx.fillStyle = toHex(paintColor);
      ctx.globalAlpha = 0.85;
      for (const [dx, dy] of fp) {
        const x = h.x + dx;
        const y = h.y + dy;
        if (x < 0 || y < 0 || x >= ed.doc.width || y >= ed.doc.height) continue;
        ctx.fillRect(v.panX + x * z, v.panY + y * z, z, z);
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
    const rx = v.panX + (h.x + minX) * z;
    const ry = v.panY + (h.y + minY) * z;
    const rw = (maxX - minX + 1) * z;
    const rh = (maxY - minY + 1) * z;
    const lw = Math.max(1, Math.round(v.dpr));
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
  private drawRulers(ctx: CanvasRenderingContext2D, v: VectorView, style: VectorStyle): void {
    const doc = this.editor.doc;
    const z = v.zoom;
    const dpr = v.dpr;
    const { panX, panY } = v;
    const RY = v.insetY; // top strip height (device px)
    const RX = v.insetX; // side strip width (device px)
    const W = v.width;
    const H = v.height;
    const shell = style.token("--pixiful-surface-solid", "#26262a");
    const shell2 = style.token("--pixiful-fill-2", "rgba(118,118,128,0.16)");
    const rule = style.token("--pixiful-separator", "rgba(255,255,255,0.1)");
    const ink = style.token("--pixiful-label-3", "#999");
    const current = style.token("--pixiful-accent-fill", "#0062cc");
    const currentInk = style.token("--pixiful-on-accent", "#fff");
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
    ctx.font = `600 ${fontPx}px ${style.fontFamily()}`;
    ctx.textBaseline = "middle";

    const hover = this.editor.hover;
    const inDoc = !!hover && hover.x >= 0 && hover.y >= 0 && hover.x < doc.width && hover.y < doc.height;
    const cellPad = Math.round(3 * dpr);

    // ---- threading strip (columns)
    ctx.save();
    ctx.beginPath();
    ctx.rect(RX, 0, W - RX, RY - hair);
    ctx.clip();
    const cx0 = Math.max(0, Math.floor((RX - panX) / z));
    const cx1 = Math.min(doc.width, Math.ceil((W - panX) / z));
    const cellTop = Math.round(RY * 0.55);
    if (cells) {
      // the strip of thread cells under the numerals
      ctx.fillStyle = shell2;
      ctx.fillRect(panX + cx0 * z, cellTop, (cx1 - cx0) * z, RY - cellTop - hair);
      ctx.fillStyle = rule;
      for (let x = cx0; x <= cx1; x++) ctx.fillRect(panX + x * z, cellTop, hair, RY - cellTop);
    } else {
      ctx.fillStyle = ink;
      for (let x = cx0; x <= cx1; x++) {
        if (x % Math.max(1, step / 4) !== 0) continue;
        const major = x % step === 0;
        ctx.fillRect(panX + x * z, major ? cellTop - cellPad : RY - cellPad, hair, RY);
      }
    }
    ctx.fillStyle = ink;
    for (let x = cx0 - (cx0 % step); x <= cx1; x += step) {
      if (x < 0 || (inDoc && Math.abs(x - hover!.x) < step / 2)) continue;
      ctx.fillText(String(x), panX + x * z + 2 * dpr, cellTop / 2 + dpr);
    }
    if (inDoc) {
      const hx = panX + hover!.x * z;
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
    const cy0 = Math.max(0, Math.floor((RY - panY) / z));
    const cy1 = Math.min(doc.height, Math.ceil((H - panY) / z));
    const cellLeft = RX - Math.round(7 * dpr);
    if (cells) {
      ctx.fillStyle = shell2;
      ctx.fillRect(cellLeft, panY + cy0 * z, RX - cellLeft - hair, (cy1 - cy0) * z);
      ctx.fillStyle = rule;
      for (let y = cy0; y <= cy1; y++) ctx.fillRect(cellLeft, panY + y * z, RX - cellLeft, hair);
    } else {
      ctx.fillStyle = ink;
      for (let y = cy0; y <= cy1; y++) {
        if (y % Math.max(1, step / 4) !== 0) continue;
        const major = y % step === 0;
        ctx.fillRect(major ? cellLeft - cellPad : RX - cellPad, panY + y * z, RX, hair);
      }
    }
    ctx.textAlign = "right";
    ctx.fillStyle = ink;
    const labelY = (y: number) => panY + y * z + (cells ? z / 2 : fontPx / 2 + 2 * dpr);
    for (let y = cy0 - (cy0 % step); y <= cy1; y += step) {
      if (y < 0 || (inDoc && Math.abs(y - hover!.y) < step / 2)) continue;
      ctx.fillText(String(y), cellLeft - 2 * dpr, labelY(y));
    }
    if (inDoc) {
      const hy = panY + hover!.y * z;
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
}
