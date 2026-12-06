// Shared, backend-independent parts of the prototype display renderers.
// Research prototype for docs/research/stack-refactor/05-render-benchmarks.md;
// written to seed src/ui/render/. Plain modern JS that type-checks as TS
// once annotated (see the JSDoc types).
//
// Pipeline per frame (src/ui/viewport.ts draw()):
//   pixel layer:  bed -> artboard shadow -> checker -> onion (under) -> artwork -> grid -> edge hairline
//   vector layer: selection ants -> cursor (host overlays and rulers go here too)
// The pixel layer is what a backend implements. The vector layer is always
// Canvas 2D, drawn by drawVectorLayer() into the backend's vector context.

/** @typedef {{ x: number, y: number, w: number, h: number }} Rect */
/** @typedef {{ bed: string, checkA: string, checkB: string, shadow: string, grid: string, edge: string }} Theme */
/**
 * @typedef {object} FramePlan Everything a backend needs to paint the pixel layer.
 * @property {number} width   backing width in device px
 * @property {number} height  backing height in device px
 * @property {number} dpr
 * @property {number} docW
 * @property {number} docH
 * @property {number} zoom    device px per document px (may be fractional)
 * @property {number} panX    device px, integer
 * @property {number} panY    device px, integer
 * @property {number} cell    checker cell in document px (whole number)
 * @property {boolean} grid   draw 1-device-px grid lines
 * @property {number} onionAlpha  0 = no onion
 * @property {number} edge    hairline width in device px
 * @property {number} shadowBlur    Canvas 2D shadowBlur in device px
 * @property {number} shadowOffsetY device px
 * @property {Theme} theme
 */

export const CHECKER_MIN_CSS = 8;
export const GRID_MIN_ZOOM = 4;

export const DEFAULT_THEME = Object.freeze({
  bed: "#4a4a4f",
  checkA: "#d6d6d6",
  checkB: "#bababa",
  shadow: "rgba(0,0,0,0.38)",
  grid: "rgba(0, 0, 0, 0.18)",
  edge: "rgba(0, 0, 0, 0.18)",
});

/** Size of a checker cell in artwork pixels (src/ui/transparency.ts checkerStep). */
export function checkerStep(width, height) {
  return Math.min(8, Math.max(1, Math.floor(Math.min(width, height) / 2)));
}

/** Checker cell in whole document pixels, grown so a cell is never under 8 CSS px. */
export function checkerCell(docW, docH, zoom, dpr) {
  const step = checkerStep(docW, docH);
  return step * Math.max(1, Math.ceil((CHECKER_MIN_CSS * dpr) / (step * zoom)));
}

/** Centered view; "fit" leaves a 5% margin per side and is usually fractional, like fit("exact"). */
export function viewFor(docW, docH, width, height, zoom) {
  const z = zoom === "fit" ? Math.min(width / docW, height / docH) * 0.9 : Number(zoom);
  return { zoom: z, panX: Math.round((width - docW * z) / 2), panY: Math.round((height - docH * z) / 2) };
}

/** @returns {FramePlan} */
export function makePlan({ width, height, dpr, docW, docH, zoom, panX, panY, grid = "auto", onionAlpha = 0, theme = DEFAULT_THEME }) {
  return {
    width, height, dpr, docW, docH, zoom, panX, panY,
    cell: checkerCell(docW, docH, zoom, dpr),
    grid: grid === "auto" ? zoom >= GRID_MIN_ZOOM : !!grid,
    onionAlpha,
    edge: Math.max(1, Math.round(dpr * 0.5)),
    shadowBlur: 36 * dpr,
    shadowOffsetY: 10 * dpr,
    theme,
  };
}

/** Document pixel under a device pixel; the same formula as hit testing (audit H6). */
export const docIndex = (device, pan, zoom) => Math.floor((device + 0.5 - pan) / zoom);

// ------------------------------------------------------------ color parsing

let colorCtx = null;
const colorCache = new Map();
/**
 * Any CSS color -> the 8-bit sRGB straight RGBA that Canvas 2D paints for it
 * (audit 4.1: "the safest parser is a cached 1x1 2D canvas").
 * @returns {[number, number, number, number]} 0..255; alpha also 0..255
 */
export function parseColor(css) {
  let rgba = colorCache.get(css);
  if (rgba) return rgba;
  colorCtx ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
  colorCtx.fillStyle = "#000";
  colorCtx.fillStyle = css;
  // Read the canonical serialization ("#rrggbb" or "rgba(r, g, b, a)") rather than painted
  // pixels, so the straight color survives a low alpha.
  const s = String(colorCtx.fillStyle);
  if (s.startsWith("#")) {
    rgba = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 255];
  } else {
    const m = s.match(/rgba?\(([^)]+)\)/);
    const p = m ? m[1].split(",").map((v) => parseFloat(v)) : [0, 0, 0, 1];
    rgba = [p[0], p[1], p[2], Math.round((p[3] ?? 1) * 255)];
  }
  colorCache.set(css, rgba);
  return rgba;
}

/**
 * Theme and plan packed as 10 vec4 uniforms, shared by the GL and WGSL shaders:
 *  0 view    (W, H, panX, panY)
 *  1 doc     (docW, docH, zoom, cell)
 *  2 opts    (grid 0|1, onionAlpha, edge, shadowSigma)
 *  3 opts2   (shadowOffsetY, 0, 0, 0)
 *  4..9      bed, checkA, checkB, grid, edge, shadow as 0..1 RGBA
 * @param {FramePlan} p
 * @param {Float32Array} out length 40
 */
export function packUniforms(p, out = new Float32Array(40)) {
  out.set([p.width, p.height, p.panX, p.panY, p.docW, p.docH, p.zoom, p.cell, p.grid ? 1 : 0, p.onionAlpha, p.edge, p.shadowBlur / 2, p.shadowOffsetY, 0, 0, 0]);
  const t = p.theme;
  [t.bed, t.checkA, t.checkB, t.grid, t.edge, t.shadow].forEach((css, i) => {
    const c = parseColor(css);
    out.set([c[0] / 255, c[1] / 255, c[2] / 255, c[3] / 255], 16 + i * 4);
  });
  return out;
}

// ------------------------------------------------------------ DOM layout

/** A positioned box that stacks the backend's canvases at the same CSS size. */
export function makeStage(parent, cssWidth, cssHeight, left = 0, top = 0) {
  const stage = document.createElement("div");
  stage.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${cssWidth}px;height:${cssHeight}px;overflow:hidden`;
  parent.append(stage);
  return stage;
}

/** Canvas filling the stage. The vector layer goes on top and takes input (audit H1). */
export function stageCanvas(stage, width, height, z) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  c.style.cssText = `position:absolute;inset:0;width:100%;height:100%;z-index:${z}`;
  stage.append(c);
  return c;
}

/** Transparent 2D vector layer stacked over a GPU canvas. */
export function makeVectorLayer(stage, width, height) {
  const canvas = stageCanvas(stage, width, height, 1);
  return /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
}

// ------------------------------------------------------------ vector layer

/**
 * Selection ants and brush cursor, as viewport.ts drawSelection()/drawCursor().
 * @param {CanvasRenderingContext2D} ctx
 * @param {FramePlan} p
 * @param {{ selection?: Rect | null, ants?: number, cursor?: { x: number, y: number, size: number, color: string } | null }} o
 */
export function drawVectorLayer(ctx, p, o) {
  const z = p.zoom;
  const lw = Math.max(1, Math.round(p.dpr));
  if (o.selection) {
    const { x, y, w, h } = o.selection;
    const rx = p.panX + x * z + 0.5;
    const ry = p.panY + y * z + 0.5;
    ctx.beginPath();
    ctx.rect(rx, ry, w * z, h * z);
    const dash = Math.max(3, Math.round(4 * p.dpr));
    ctx.lineWidth = lw;
    ctx.setLineDash([]);
    ctx.strokeStyle = "#14121c";
    ctx.stroke();
    ctx.setLineDash([dash, dash]);
    ctx.lineDashOffset = -(o.ants ?? 0) * dash;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const c = o.cursor;
  if (c) {
    const rx = p.panX + c.x * z;
    const ry = p.panY + c.y * z;
    const rw = c.size * z;
    ctx.fillStyle = c.color;
    ctx.globalAlpha = 0.85;
    // Per-pixel footprint fills, like the real cursor (a square brush here).
    for (let dy = 0; dy < c.size; dy++) for (let dx = 0; dx < c.size; dx++) ctx.fillRect(rx + dx * z, ry + dy * z, z, z);
    ctx.globalAlpha = 1;
    ctx.lineWidth = lw;
    ctx.strokeStyle = "rgba(0,0,0,0.8)";
    ctx.strokeRect(rx - lw * 1.5, ry - lw * 1.5, rw + lw * 3, rw + lw * 3);
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.strokeRect(rx - lw * 0.5, ry - lw * 0.5, rw + lw, rw + lw);
  }
}
