/**
 * The pixel layer of one frame as plain data: what every render backend draws under the vector
 * overlays (bed, artboard shadow, checker, onion, artwork, pixel grid, edge hairline). Pure, so the
 * math and the invalidation rules run in unit tests.
 */
import type { Rect } from "../../core/index.js";
import { checkerStep } from "../transparency.js";

/** CSS px: the smallest a checker cell may look when the artwork is zoomed out. */
export const CHECKER_MIN_CSS = 8;

/** Theme colors the pixel layer uses, as the CSS strings read from the stage. */
export interface PixelTheme {
  bed: string;
  checkA: string;
  checkB: string;
  shadow: string;
  grid: string;
  edge: string;
}

export const THEME_TOKENS = {
  checkA: ["--pixiful-canvas-check-a", "#ccc"],
  checkB: ["--pixiful-canvas-check-b", "#aaa"],
  shadow: ["--pixiful-artboard-shadow-color", "rgba(0,0,0,0.38)"],
  grid: ["--pixiful-grid", "rgba(0, 0, 0, 0.18)"],
  edge: ["--pixiful-canvas-edge", "rgba(0, 0, 0, 0.18)"],
} as const;

/** Reads the pixel-layer theme through `token(name, fallback)`; `bed` is the stage background color. */
export function readPixelTheme(bed: string, token: (name: string, fallback: string) => string): PixelTheme {
  const t = THEME_TOKENS;
  return {
    bed: bed || "#555",
    checkA: token(t.checkA[0], t.checkA[1]),
    checkB: token(t.checkB[0], t.checkB[1]),
    shadow: token(t.shadow[0], t.shadow[1]),
    grid: token(t.grid[0], t.grid[1]),
    edge: token(t.edge[0], t.edge[1]),
  };
}

export interface FramePlan {
  /** Canvas backing size in device px. */
  width: number;
  height: number;
  dpr: number;
  /** Device px per document px, and the rounded pan (device px). */
  zoom: number;
  panX: number;
  panY: number;
  docWidth: number;
  docHeight: number;
  /** Checker cell size in device px (a whole number of document px times zoom). */
  checkerCell: number;
  /** Draw the pixel grid (on and readable at this zoom). */
  grid: boolean;
  /** Draw the onion image under the artwork. */
  onion: boolean;
  shadowBlur: number;
  shadowOffsetY: number;
  /** Width of the edge hairline outside the artwork, in device px. */
  edge: number;
  theme: PixelTheme;
}

export interface PlanInput {
  width: number;
  height: number;
  dpr: number;
  zoom: number;
  panX: number;
  panY: number;
  docWidth: number;
  docHeight: number;
  grid: boolean;
  onion: boolean;
  theme: PixelTheme;
}

export function gridReadable(zoom: number, dpr: number): boolean {
  return zoom >= 6 * Math.max(1, dpr * 0.75);
}

/**
 * Checker cell in document px: a whole number of artwork pixels anchored to the document origin.
 * Eight artwork pixels give a coarse check on small sprites; at low magnification the cell grows by
 * whole multiples to keep the pattern readable and bound the number of squares to paint.
 */
export function checkerCellDoc(docWidth: number, docHeight: number, zoom: number, dpr: number): number {
  const step = checkerStep(docWidth, docHeight);
  return step * Math.max(1, Math.ceil((CHECKER_MIN_CSS * dpr) / (step * zoom)));
}

export function makePlan(p: PlanInput): FramePlan {
  return {
    width: p.width,
    height: p.height,
    dpr: p.dpr,
    zoom: p.zoom,
    panX: p.panX,
    panY: p.panY,
    docWidth: p.docWidth,
    docHeight: p.docHeight,
    checkerCell: checkerCellDoc(p.docWidth, p.docHeight, p.zoom, p.dpr) * p.zoom,
    grid: p.grid && gridReadable(p.zoom, p.dpr),
    onion: p.onion,
    shadowBlur: 36 * p.dpr,
    shadowOffsetY: 10 * p.dpr,
    edge: Math.max(1, Math.round(p.dpr * 0.5)),
    theme: p.theme,
  };
}

/** The visible part of the artwork in device px (may be empty: x1 <= x0 or y1 <= y0). */
export function visibleArt(p: FramePlan): { x0: number; y0: number; x1: number; y1: number } {
  return {
    x0: Math.max(0, p.panX),
    y0: Math.max(0, p.panY),
    x1: Math.min(p.width, p.panX + p.docWidth * p.zoom),
    y1: Math.min(p.height, p.panY + p.docHeight * p.zoom),
  };
}

/** True when two plans paint the same pixel layer (given the same artwork and onion). */
export function samePixels(a: FramePlan | null, b: FramePlan): boolean {
  if (!a) return false;
  const ta = a.theme;
  const tb = b.theme;
  return a.width === b.width && a.height === b.height && a.dpr === b.dpr && a.zoom === b.zoom
    && a.panX === b.panX && a.panY === b.panY && a.docWidth === b.docWidth && a.docHeight === b.docHeight
    && a.grid === b.grid && a.onion === b.onion
    && ta.bed === tb.bed && ta.checkA === tb.checkA && ta.checkB === tb.checkB
    && ta.shadow === tb.shadow && ta.grid === tb.grid && ta.edge === tb.edge;
}

/**
 * Device-pixel rectangle that covers a changed document rectangle on screen, padded by one device
 * pixel for the browser's nearest-neighbour rounding at fractional zoom and clamped to the canvas.
 * Null when the change is off screen.
 */
export function damageRect(p: FramePlan, r: Rect): Rect | null {
  const x0 = Math.max(0, Math.floor(p.panX + r.x * p.zoom) - 1);
  const y0 = Math.max(0, Math.floor(p.panY + r.y * p.zoom) - 1);
  const x1 = Math.min(p.width, Math.ceil(p.panX + (r.x + r.w) * p.zoom) + 1);
  const y1 = Math.min(p.height, Math.ceil(p.panY + (r.y + r.h) * p.zoom) + 1);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** Union of two rectangles. */
export function unionRect(a: Rect | null, b: Rect): Rect {
  if (!a) return { ...b };
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
