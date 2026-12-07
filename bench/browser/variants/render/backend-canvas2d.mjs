// Canvas 2D display backend: today's viewport.ts draw() pixel layer.
//   split: false  one alpha:false canvas; the vector layer draws on top of the
//                 pixels in the same context, so every frame repaints both
//                 (candidate A, current behavior).
//   split: true   the same pixel layer on a lower canvas and a transparent
//                 vector canvas on top; overlay-only changes repaint only the
//                 upper canvas (candidate B).
import { makeVectorLayer, stageCanvas } from "./common.mjs";

/** @param {HTMLElement} stage @param {{ width: number, height: number, split?: boolean, marks?: Record<string, number> }} opts */
export async function create(stage, { width, height, split = false, marks }) {
  const canvas = stageCanvas(stage, width, height, 0);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D is not available.");
  const vector = split ? makeVectorLayer(stage, width, height) : ctx;
  if (marks) marks.context = performance.now();
  const comp = document.createElement("canvas");
  const compCtx = /** @type {CanvasRenderingContext2D} */ (comp.getContext("2d"));
  /** @type {HTMLCanvasElement | null} */
  let onion = null;
  /** @type {ImageData | null} */
  let image = null;

  return {
    kind: "canvas2d",
    split,
    canvas,
    ctx,
    vector,
    resize(w, h) {
      canvas.width = w;
      canvas.height = h;
      if (split) {
        vector.canvas.width = w;
        vector.canvas.height = h;
      }
    },
    /** Straight RGBA bytes of the 1x composite; rect = dirty rect or null for all. */
    upload(bytes, w, h, rect) {
      if (comp.width !== w || comp.height !== h) {
        comp.width = w;
        comp.height = h;
        rect = null;
      }
      // ImageData shares memory with the composite, as in viewport.ts allocComposite().
      if (!image || image.data.buffer !== bytes.buffer || image.width !== w) image = new ImageData(bytes, w, h);
      if (rect) compCtx.putImageData(image, 0, 0, rect.x, rect.y, rect.w, rect.h);
      else compCtx.putImageData(image, 0, 0);
    },
    setOnion(bytes, w, h) {
      if (!bytes) return void (onion = null);
      onion ??= document.createElement("canvas");
      onion.width = w;
      onion.height = h;
      /** @type {CanvasRenderingContext2D} */ (onion.getContext("2d")).putImageData(new ImageData(bytes, w, h), 0, 0);
    },
    /** @param {import("./common.mjs").FramePlan} p */
    drawPixels(p) {
      const { width: W, height: H, zoom: z, panX, panY, theme } = p;
      const dw = p.docW * z;
      const dh = p.docH * z;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;
      ctx.fillStyle = theme.bed;
      ctx.fillRect(0, 0, W, H);
      const x0 = Math.max(0, panX);
      const y0 = Math.max(0, panY);
      const x1 = Math.min(W, panX + dw);
      const y1 = Math.min(H, panY + dh);
      if (x1 > x0 && y1 > y0) {
        ctx.save();
        ctx.shadowColor = theme.shadow;
        ctx.shadowBlur = p.shadowBlur;
        ctx.shadowOffsetY = p.shadowOffsetY;
        ctx.fillStyle = theme.checkA;
        ctx.fillRect(panX, panY, dw, dh);
        ctx.restore();
        paintChecker(ctx, x0, y0, x1, y1, panX, panY, p.cell * z, theme.checkA, theme.checkB);
        if (onion && p.onionAlpha > 0) {
          ctx.globalAlpha = p.onionAlpha;
          ctx.drawImage(onion, panX, panY, dw, dh);
          ctx.globalAlpha = 1;
        }
        ctx.drawImage(comp, panX, panY, dw, dh);
      }
      if (p.grid) {
        ctx.fillStyle = theme.grid;
        const gx0 = Math.max(0, Math.floor(-panX / z));
        const gx1 = Math.min(p.docW, Math.ceil((W - panX) / z));
        const gy0 = Math.max(0, Math.floor(-panY / z));
        const gy1 = Math.min(p.docH, Math.ceil((H - panY) / z));
        for (let x = gx0 + 1; x < gx1; x++) ctx.fillRect(panX + x * z, y0, 1, y1 - y0);
        for (let y = gy0 + 1; y < gy1; y++) ctx.fillRect(x0, panY + y * z, x1 - x0, 1);
      }
      if (x1 > x0 && y1 > y0) {
        const e = p.edge;
        ctx.strokeStyle = theme.edge;
        ctx.lineWidth = e;
        ctx.setLineDash([]);
        ctx.strokeRect(panX - e / 2, panY - e / 2, dw + e, dh + e);
      }
    },
    /** Start the vector layer: clear it when it is its own canvas. */
    beginVector() {
      vector.setTransform(1, 0, 0, 1, 0, 0);
      if (split) vector.clearRect(0, 0, vector.canvas.width, vector.canvas.height);
    },
    destroy() {
      canvas.remove();
      if (split) vector.canvas.remove();
      canvas.width = canvas.height = comp.width = comp.height = 0;
    },
  };
}

/** src/ui/transparency.ts paintChecker: one fillRect per alternate visible cell. */
function paintChecker(ctx, x, y, right, bottom, originX, originY, cell, base, alternate) {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, right - x, bottom - y);
  ctx.fillStyle = alternate;
  const startCol = Math.floor((x - originX) / cell);
  const startRow = Math.floor((y - originY) / cell);
  for (let row = startRow; originY + row * cell < bottom; row++) {
    const top = originY + row * cell;
    const clippedTop = Math.max(top, y);
    const height = Math.min(top + cell, bottom) - clippedTop;
    for (let col = startCol + ((startCol + row) & 1 ? 0 : 1); originX + col * cell < right; col += 2) {
      const left = originX + col * cell;
      const clippedLeft = Math.max(left, x);
      ctx.fillRect(clippedLeft, clippedTop, Math.min(left + cell, right) - clippedLeft, height);
    }
  }
}
