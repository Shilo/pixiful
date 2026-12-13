import type { Rect } from "../core/index.js";

/** Size of a checker cell in artwork pixels. Tiny sprites still show both tones. */
export function checkerStep(width: number, height: number): number {
  return Math.min(8, Math.max(1, Math.floor(Math.min(width, height) / 2)));
}

export function artworkCheckerSize(width: number, height: number, cell = checkerStep(width, height)): string {
  const tile = cell * 2;
  return `${100 * tile / width}% ${100 * tile / height}%`;
}

/**
 * The CSS checker tile (two cells by two, `alternate` on the diagonal from the top right) as an SVG
 * image. Previews draw the checker with it, not a conic-gradient: GPU rasterization evaluates a conic
 * gradient's hard stops along its rays imprecisely, so cell edges jog by a device pixel inside a cell.
 */
export function checkerImage(alternate: string): string {
  const fill = alternate.replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2" preserveAspectRatio="none" shape-rendering="crispEdges"><path fill="${fill}" d="M1 0h1v1H1zM0 1h1v1H0z"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Draw only the visible part of an artwork-aligned checker on the viewport. */
export function paintChecker(
  ctx: CanvasRenderingContext2D, visible: Rect, originX: number, originY: number,
  cell: number, base: string, alternate: string,
): void {
  const { x, y, w, h } = visible;
  const right = x + w;
  const bottom = y + h;
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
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

// A long filmstrip can have thousands of tiny CPU-written canvases. On Android
// the default backing can stall subsequent frame steps for hundreds of ms.
const frameOptions: CanvasRenderingContext2DSettings = { willReadFrequently: true };

/** Keep preview pixels transparent. CSS scales the checker with the original artwork, even when sampled. */
export function paintArtworkPreview(
  canvas: HTMLCanvasElement, image: ImageData | { width: number; height: number }, artworkWidth: number, artworkHeight: number,
  cell = checkerStep(artworkWidth, artworkHeight),
): void {
  // Resetting the backing store clears a previously painted tile and avoids creating
  // a rendering context for each blank frame in a newly opened filmstrip.
  if (!("data" in image) || canvas.width !== image.width || canvas.height !== image.height) {
    canvas.width = image.width;
    if (canvas.height !== image.height) canvas.height = image.height;
  }
  if ("data" in image) {
    const ctx = canvas.hasAttribute("data-frame") ? canvas.getContext("2d", frameOptions) : canvas.getContext("2d");
    ctx!.putImageData(image, 0, 0);
  }
  canvas.style.setProperty("--pixiful-checker-size", artworkCheckerSize(artworkWidth, artworkHeight, cell));
}
