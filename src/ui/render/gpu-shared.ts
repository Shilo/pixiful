/**
 * What the GPU backends (`webgl2`, `webgpu`) share: theme colors as shader values, the uniform
 * block and the device-pixel → document-pixel lookup. Both shaders read the same 11 `vec4`s, so a
 * plan paints the same pixels on either backend. Nothing here allocates per frame.
 */
import type { FramePlan } from "./plan.js";

let colorCtx: CanvasRenderingContext2D | null = null;
const colors = new Map<string, readonly number[]>();

/** Any CSS color as the 0..1 straight sRGB RGBA Canvas 2D paints for it (cached). */
export function parseColor(css: string): readonly number[] {
  let rgba = colors.get(css);
  if (rgba) return rgba;
  colorCtx ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
  const ctx = colorCtx;
  ctx.fillStyle = "#000";
  ctx.fillStyle = css;
  const s = String(ctx.fillStyle);
  let v: number[];
  if (s.startsWith("#")) v = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 255];
  else if (/^rgba?\(/.test(s)) {
    const p = s.slice(s.indexOf("(") + 1, -1).split(",").map(parseFloat);
    v = [p[0]!, p[1]!, p[2]!, Math.round((p[3] ?? 1) * 255)];
  } else {
    // Other serializations (wide-gamut colors): what Canvas 2D paints for it.
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    v = [...ctx.getImageData(0, 0, 1, 1).data];
  }
  rgba = v.map((n) => n / 255);
  colors.set(css, rgba);
  return rgba;
}

/**
 * Reads a rectangle of a GPU canvas as the browser presents it (straight RGBA, top row first):
 * drawn into a 2D canvas in the same task as the GPU draw, before the drawing buffer is swapped out.
 * Unlike an offscreen readback, it goes through the canvas format, alpha mode and color space.
 */
export function snapshot(canvas: HTMLCanvasElement, x: number, y: number, width: number, height: number): Uint8Array {
  const c = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(canvas, x, y, width, height, 0, 0, width, height);
  return new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
}

/**
 * Fills the shader's uniform block (44 floats) for a plan:
 * u[0] view (W, H, panX, panY)    u[1] doc (docW, docH, zoom, checker cell in doc px)
 * u[2] (grid, onion 0 alpha, edge, shadow sigma)    u[3] (shadow offset y, onion 1 alpha, art visible, 0)
 * u[4..9] bed, checkA, checkB, grid, edge, shadow (0..1 straight RGBA)
 * u[10] is the backend's own: where the target's first pixel sits on screen (a readback rectangle).
 */
export function packUniforms(p: FramePlan, onionAlpha: readonly number[], u: Float32Array): void {
  const dw = p.docWidth * p.zoom;
  const dh = p.docHeight * p.zoom;
  // Some artwork on screen (as `visibleArt`, without its object).
  const visible = Math.min(p.width, p.panX + dw) > Math.max(0, p.panX) && Math.min(p.height, p.panY + dh) > Math.max(0, p.panY);
  u[0] = p.width; u[1] = p.height; u[2] = p.panX; u[3] = p.panY;
  u[4] = p.docWidth; u[5] = p.docHeight; u[6] = p.zoom; u[7] = Math.max(1, Math.round(p.checkerCell / p.zoom));
  u[8] = p.grid ? 1 : 0; u[9] = p.onion ? onionAlpha[0] ?? 0 : 0; u[10] = p.edge; u[11] = p.shadowBlur / 2;
  u[12] = p.shadowOffsetY; u[13] = p.onion ? onionAlpha[1] ?? 0 : 0; u[14] = visible ? 1 : 0; u[15] = 0;
  const t = p.theme;
  u.set(parseColor(t.bed), 16);
  u.set(parseColor(t.checkA), 20);
  u.set(parseColor(t.checkB), 24);
  u.set(parseColor(t.grid), 28);
  u.set(parseColor(t.edge), 32);
  u.set(parseColor(t.shadow), 36);
}

/**
 * The column and row lookup: the document pixel under each device pixel, -1 outside the document.
 * Row 0 (`[0, width)`) maps columns and row 1 (`[width, 2 * width)`) maps rows, `width = max(W, H)`.
 * It uses the hit-testing formula `floor((device + 0.5 - pan) / zoom)`, so the pixel painted is the
 * pixel a click hits at every zoom. The rows are rebuilt only when the view changes, in storage
 * reused while the screen size holds.
 */
export class DeviceMap {
  /** The plan values the rows were built for (width, height, pan, zoom, document size). */
  private readonly key = new Float64Array(7).fill(NaN);
  data = new Int32Array(0);
  width = 0;

  /**
   * Rebuilds the rows for `p` when needed: "same" (unchanged), "rows" (new values, same size) or
   * "fresh" (new storage: reallocate the texture).
   */
  update(p: FramePlan): "same" | "rows" | "fresh" {
    const k = this.key;
    if (k[0] === p.width && k[1] === p.height && k[2] === p.panX && k[3] === p.panY && k[4] === p.zoom && k[5] === p.docWidth && k[6] === p.docHeight) return "same";
    k[0] = p.width; k[1] = p.height; k[2] = p.panX; k[3] = p.panY; k[4] = p.zoom; k[5] = p.docWidth; k[6] = p.docHeight;
    const w = Math.max(p.width, p.height);
    const fresh = w !== this.width;
    if (fresh) {
      this.data = new Int32Array(w * 2);
      this.width = w;
    }
    const map = this.data;
    map.fill(-1);
    for (let x = 0; x < p.width; x++) {
      const d = Math.floor((x + 0.5 - p.panX) / p.zoom);
      if (d >= 0 && d < p.docWidth) map[x] = d;
    }
    for (let y = 0; y < p.height; y++) {
      const d = Math.floor((y + 0.5 - p.panY) / p.zoom);
      if (d >= 0 && d < p.docHeight) map[w + y] = d;
    }
    return fresh ? "fresh" : "rows";
  }

  /** Forgets the rows (a new context or device): the next `update` is "fresh". */
  reset(): void {
    this.key.fill(NaN);
    this.data = new Int32Array(0);
    this.width = 0;
  }
}
