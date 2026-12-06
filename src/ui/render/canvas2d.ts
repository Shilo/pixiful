/**
 * Canvas 2D backend: draws the pixel layer on the top `.stage canvas` itself (one opaque canvas,
 * so the DOM and the overlay context are unchanged). The artwork is uploaded with `putImageData`
 * into a 1× offscreen canvas and drawn with smoothing disabled.
 */
import type { Rect } from "../../core/index.js";
import type { OnionLayer, RenderBackend } from "./backend.js";
import { visibleArt, type FramePlan } from "./plan.js";
import { paintChecker } from "../transparency.js";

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
  private readonly offs: Array<() => void> = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D is not available.");
    this.ctx = ctx;
    this.comp = document.createElement("canvas");
    this.compCtx = this.comp.getContext("2d", { willReadFrequently: false })!;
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
    this.onion = null;
    this.kept.clear();
  }

  resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  setArt(bytes: Uint8ClampedArray, width: number, height: number): void {
    this.compImage = new ImageData(bytes as Uint8ClampedArray<ArrayBuffer>, width, height);
    this.comp.width = width;
    this.comp.height = height;
    this.onion = null;
    this.kept.clear();
  }

  uploadArt(rect: Rect | null): void {
    const image = this.compImage;
    if (!image) return;
    if (rect) this.compCtx.putImageData(image, 0, 0, rect.x, rect.y, rect.w, rect.h);
    else this.compCtx.putImageData(image, 0, 0);
  }

  setOnion(layers: readonly OnionLayer[] | null): void {
    if (!layers) {
      this.onion = null;
      return;
    }
    const { width, height } = this.comp;
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const cx = c.getContext("2d")!;
    for (const { bytes, alpha } of layers) {
      const tmp = document.createElement("canvas");
      tmp.width = width;
      tmp.height = height;
      tmp.getContext("2d")!.putImageData(new ImageData(bytes as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
      cx.globalAlpha = alpha;
      cx.drawImage(tmp, 0, 0);
    }
    this.onion = c;
  }

  keepFrame(id: string): boolean {
    const c = document.createElement("canvas");
    c.width = this.comp.width;
    c.height = this.comp.height;
    c.getContext("2d")!.drawImage(this.comp, 0, 0);
    this.kept.set(id, c);
    return true;
  }

  showFrame(id: string): boolean {
    const cached = this.kept.get(id);
    if (!cached) return false;
    this.compCtx.clearRect(0, 0, this.comp.width, this.comp.height);
    this.compCtx.drawImage(cached, 0, 0);
    return true;
  }

  dropFrames(): void {
    this.kept.clear();
  }

  drawPixels(plan: FramePlan, _damage: Rect | "all" | null): void {
    this.paint(this.ctx, plan, null);
  }

  /** Paints the pixel layer, or only the part inside `clip` (device px, whole pixels). */
  private paint(ctx: CanvasRenderingContext2D, plan: FramePlan, clip: Rect | null): void {
    const { width: W, height: H, zoom: z, panX, panY, theme } = plan;
    const dw = plan.docWidth * z;
    const dh = plan.docHeight * z;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (clip) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(clip.x, clip.y, clip.w, clip.h);
      ctx.clip();
    }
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
      if (plan.onion && this.onion) ctx.drawImage(this.onion, panX, panY, dw, dh);
      ctx.drawImage(this.comp, panX, panY, dw, dh);
    }
    // Pixel grid once pixels are big enough to read individually.
    if (plan.grid) {
      ctx.fillStyle = theme.grid;
      const gx0 = Math.max(0, Math.floor(-panX / z));
      const gx1 = Math.min(plan.docWidth, Math.ceil((W - panX) / z));
      const gy0 = Math.max(0, Math.floor(-panY / z));
      const gy1 = Math.min(plan.docHeight, Math.ceil((H - panY) / z));
      for (let x = gx0 + 1; x < gx1; x++) ctx.fillRect(panX + x * z, Math.max(y0, 0), 1, y1 - y0);
      for (let y = gy0 + 1; y < gy1; y++) ctx.fillRect(Math.max(x0, 0), panY + y * z, x1 - x0, 1);
    }
    // A hairline outside the artwork marks the canvas edge without covering its pixels.
    if (x1 > x0 && y1 > y0) {
      const edge = plan.edge;
      ctx.strokeStyle = theme.edge;
      ctx.lineWidth = edge;
      ctx.setLineDash([]);
      ctx.strokeRect(panX - edge / 2, panY - edge / 2, dw + edge, dh + edge);
    }
    if (clip) ctx.restore();
  }

  vectorContext(): CanvasRenderingContext2D {
    return this.ctx;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.forget();
    this.compImage = null;
    this.comp.width = this.comp.height = 0;
  }
}
