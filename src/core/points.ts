/** Array-returning helpers for pixiful/core consumers. The editor works with
 * points as they arrive or with full rows, so it needn't load these. */
import { brushRows, line } from "./raster.js";

/** Points of a Bresenham line as a flat array. */
export function linePoints(x0: number, y0: number, x1: number, y1: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  line(x0, y0, x1, y1, (x, y) => pts.push([x, y]));
  return pts;
}

/** Offsets covered by a brush of `size` pixels, centered on the pointer pixel. */
export function brushFootprint(size: number, shape: "square" | "round"): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (const [y, left, right] of brushRows(size, shape)) for (let x = left; x < right; x++) pts.push([x, y]);
  return pts;
}
