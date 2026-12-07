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
  const bytes = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
  c.width = c.height = 0; // Safari counts canvas memory until a dropped canvas is collected
  return bytes;
}

/**
 * Fills the shader's uniform block (44 floats) for a plan:
 * u[0] view (W, H, panX, panY)    u[1] doc (docW, docH, zoom, checker cell in doc px)
 * u[2] (grid, onion 0 alpha, edge, shadow sigma)    u[3] (shadow offset y, onion 1 alpha, art visible, 0)
 * u[4..9] bed, checkA, checkB, grid, edge, shadow (0..1 straight RGBA)
 * u[10] is the backend's own: xy where the target's first pixel sits on screen (a readback
 * rectangle), zw the lookup offsets (`DeviceMap.lo`), set after the lookup is updated.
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
 * It uses the hit-testing formula `floor((device + 0.5 - pan) / zoom)`, so the pixel painted is the
 * pixel a click hits at every zoom.
 *
 * The pan is a whole number of device px, so that formula is `f(device - pan)` with
 * `f(i) = floor((i + 0.5) / zoom)`: the tables hold `f` over a window of `i` (offset `i - pan`), not
 * per screen pixel. A pan then rewrites nothing while the visible offsets stay inside the window:
 * the shader reads entry `device - pan - lo` (`lo` in `u[10].zw`). Row 0 (`[0, width)`) holds the
 * columns and row 1 (`[width, 2 * width)`) the rows. A zoom (or a new document or screen) fills
 * only the visible offsets; a pan that leaves the window refills that axis with a margin of one
 * screen on each side (within `width`), so a drag refills about once per screen it moves.
 * On a phone at DPR 3 rebuilding and uploading both tables every pan frame cost about 70 µs of
 * main-thread time per frame at CPU 4× (docs/research/stack-refactor/18-before-after.md, "Phone pan").
 */
export class DeviceMap {
  /** The plan values the tables were built for (zoom, document size, screen size). */
  private readonly key = new Float64Array(5).fill(NaN);
  data = new Int32Array(0);
  /** Entries per table (texture width). */
  width = 0;
  /** Per axis (columns, rows): the offset `i` of entry 0, and how many entries are filled. */
  readonly lo = [0, 0];
  readonly len = [0, 0];

  /**
   * Updates the tables for `p`: "same" (nothing rewritten), "fresh" (new storage: reallocate the
   * texture and upload both rows) or the axes rewritten ("x", "y", "xy": upload entries `[0, len)`
   * of those rows). `max` caps the texture width (the backend's texture size limit).
   */
  update(p: FramePlan, max = Infinity): "same" | "fresh" | "x" | "y" | "xy" {
    const k = this.key;
    const screen = Math.max(p.width, p.height);
    const view = k[0] === p.zoom && k[1] === p.docWidth && k[2] === p.docHeight && k[3] === p.width && k[4] === p.height;
    let fresh = false;
    if (!view) {
      k[0] = p.zoom; k[1] = p.docWidth; k[2] = p.docHeight; k[3] = p.width; k[4] = p.height;
      // Room for the visible offsets plus a margin of up to one screen on each side.
      const width = Math.max(screen, Math.min(3 * screen, max));
      if (width !== this.width) {
        this.data = new Int32Array(width * 2);
        this.width = width;
        fresh = true;
      }
    }
    const x = !view || !this.covers(0, -p.panX, p.width);
    const y = !view || !this.covers(1, -p.panY, p.height);
    // A new view fills only what shows; a pan out of the window fills a margin too.
    if (x) this.fill(0, -p.panX, p.width, view ? this.width : p.width, p.zoom, p.docWidth);
    if (y) this.fill(1, -p.panY, p.height, view ? this.width : p.height, p.zoom, p.docHeight);
    return fresh ? "fresh" : x && y ? "xy" : x ? "x" : y ? "y" : "same";
  }

  /** True when axis `a`'s table holds the offsets `[from, from + n)`. */
  private covers(a: 0 | 1, from: number, n: number): boolean {
    return from >= this.lo[a]! && from + n <= this.lo[a]! + this.len[a]!;
  }

  /** Fills axis `a` with `count` entries centred on the visible offsets `[from, from + n)`. */
  private fill(a: 0 | 1, from: number, n: number, count: number, zoom: number, size: number): void {
    const lo = from - Math.floor((count - n) / 2);
    const map = this.data;
    const base = a * this.width;
    for (let j = 0; j < count; j++) {
      const d = Math.floor((lo + j + 0.5) / zoom);
      map[base + j] = d >= 0 && d < size ? d : -1;
    }
    this.lo[a] = lo;
    this.len[a] = count;
  }

  /** Forgets the tables (a new context or device): the next `update` is "fresh". */
  reset(): void {
    this.key.fill(NaN);
    this.data = new Int32Array(0);
    this.width = 0;
    this.lo[0] = this.lo[1] = this.len[0] = this.len[1] = 0;
  }
}
