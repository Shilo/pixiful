/**
 * What the GPU backends (`webgl2`, `webgpu`) share: theme colors as shader values, the uniform
 * block and the device-pixel → document-pixel lookup. Both shaders read the same 11 `vec4`s, so a
 * plan paints the same pixels on either backend.
 */
import { visibleArt, type FramePlan } from "./plan.js";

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
 * Fills the shader's uniform block (44 floats) for a plan:
 * u[0] view (W, H, panX, panY)    u[1] doc (docW, docH, zoom, checker cell in doc px)
 * u[2] (grid, onion 0 alpha, edge, shadow sigma)    u[3] (shadow offset y, onion 1 alpha, art visible, 0)
 * u[4..9] bed, checkA, checkB, grid, edge, shadow (0..1 straight RGBA)
 * u[10] is the backend's own: where the target's first pixel sits on screen (a readback rectangle).
 */
export function packUniforms(p: FramePlan, onionAlpha: readonly number[], u: Float32Array): void {
  const v = visibleArt(p);
  const cell = Math.max(1, Math.round(p.checkerCell / p.zoom));
  u.set([
    p.width, p.height, p.panX, p.panY,
    p.docWidth, p.docHeight, p.zoom, cell,
    p.grid ? 1 : 0, p.onion ? onionAlpha[0] ?? 0 : 0, p.edge, p.shadowBlur / 2,
    p.shadowOffsetY, p.onion ? onionAlpha[1] ?? 0 : 0, v.x1 > v.x0 && v.y1 > v.y0 ? 1 : 0, 0,
  ]);
  const t = p.theme;
  [t.bed, t.checkA, t.checkB, t.grid, t.edge, t.shadow].forEach((css, i) => u.set(parseColor(css), 16 + i * 4));
}

/** Identifies the plan values the device-pixel lookup depends on. */
export function mapKey(p: FramePlan): string {
  return `${p.width},${p.height},${p.panX},${p.panY},${p.zoom},${p.docWidth},${p.docHeight}`;
}

/**
 * The column and row lookup: the document pixel under each device pixel, -1 outside the document.
 * Row 0 (`[0, w)`) maps columns and row 1 (`[w, 2w)`) maps rows, `w = max(width, height)`. It uses
 * the hit-testing formula `floor((device + 0.5 - pan) / zoom)`, so the pixel painted is the pixel a
 * click hits at every zoom.
 */
export function deviceMap(p: FramePlan): { width: number; data: Int32Array } {
  const w = Math.max(p.width, p.height);
  const map = new Int32Array(w * 2).fill(-1);
  const index = (i: number, pan: number, size: number) => {
    const d = Math.floor((i + 0.5 - pan) / p.zoom);
    return d >= 0 && d < size ? d : -1;
  };
  for (let x = 0; x < p.width; x++) map[x] = index(x, p.panX, p.docWidth);
  for (let y = 0; y < p.height; y++) map[w + y] = index(y, p.panY, p.docHeight);
  return { width: w, data: map };
}
