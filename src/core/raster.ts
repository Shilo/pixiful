/**
 * Integer rasterisation primitives. Every function emits whole pixels only:
 * nothing here is anti-aliased, by design.
 */
import { PixelBuffer, clipRect, type Rect } from "./buffer.js";
import type { Color } from "./color.js";

export type Plot = (x: number, y: number) => void;

/** Bresenham line, inclusive of both endpoints. */
export function line(x0: number, y0: number, x1: number, y1: number, plot: Plot): void {
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    plot(x0, y0);
    if (x0 === x1 && y0 === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

/** Points of a Bresenham line as a flat array. */
export function linePoints(x0: number, y0: number, x1: number, y1: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  line(x0, y0, x1, y1, (x, y) => pts.push([x, y]));
  return pts;
}

/**
 * Constrains (x1,y1) so the segment from (x0,y0) snaps to 0°, 45° or 90°,
 * the conventional Shift-drag behaviour for lines.
 */
export function snapLine(x0: number, y0: number, x1: number, y1: number): [number, number] {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (adx > ady * 2) return [x1, y0];
  if (ady > adx * 2) return [x0, y1];
  const d = Math.max(adx, ady);
  return [x0 + Math.sign(dx) * d, y0 + Math.sign(dy) * d];
}

/** Rectangle outline or fill spanning two inclusive corners. */
export function rectangle(x0: number, y0: number, x1: number, y1: number, filled: boolean, plot: Plot): void {
  const xa = Math.min(x0, x1);
  const xb = Math.max(x0, x1);
  const ya = Math.min(y0, y1);
  const yb = Math.max(y0, y1);
  for (let y = ya; y <= yb; y++) {
    if (filled || y === ya || y === yb) {
      for (let x = xa; x <= xb; x++) plot(x, y);
    } else {
      plot(xa, y);
      if (xb !== xa) plot(xb, y);
    }
  }
}

/**
 * Ellipse inscribed in the inclusive rectangle (x0,y0)-(x1,y1).
 * Alois Zingl's integer algorithm ("A Rasterizing Algorithm for Drawing
 * Curves", 2012), which handles even and odd diameters without gaps.
 * The algorithm is described in the paper; this is an independent
 * implementation.
 */
export function ellipse(x0: number, y0: number, x1: number, y1: number, filled: boolean, plot: Plot): void {
  // A one-pixel-wide or one-pixel-tall ellipse is a straight run of pixels.
  if (x0 === x1 || y0 === y1) {
    rectangle(x0, y0, x1, y1, true, plot);
    return;
  }
  const spans = new Map<number, [number, number]>();
  const mark = (x: number, y: number) => {
    if (!filled) {
      plot(x, y);
      return;
    }
    const s = spans.get(y);
    if (!s) spans.set(y, [x, x]);
    else {
      if (x < s[0]) s[0] = x;
      if (x > s[1]) s[1] = x;
    }
  };
  // De-duplicate outline pixels: tiny ellipses revisit points.
  const seen = new Set<number>();
  const once = (x: number, y: number) => {
    const k = (y + 32768) * 65536 + (x + 32768);
    if (seen.has(k)) return;
    seen.add(k);
    mark(x, y);
  };

  let a = Math.abs(x1 - x0);
  const b = Math.abs(y1 - y0);
  let b1 = b & 1;
  let dx = 4 * (1 - a) * b * b;
  let dy = 4 * (b1 + 1) * a * a;
  let err = dx + dy + b1 * a * a;
  if (x0 > x1) {
    x0 = x1;
    x1 += a;
  }
  if (y0 > y1) y0 = y1;
  y0 += Math.floor((b + 1) / 2);
  y1 = y0 - b1;
  a *= 8 * a;
  b1 = 8 * b * b;
  do {
    once(x1, y0);
    once(x0, y0);
    once(x0, y1);
    once(x1, y1);
    const e2 = 2 * err;
    if (e2 <= dy) {
      y0++;
      y1--;
      err += dy += a;
    }
    if (e2 >= dx || 2 * err > dy) {
      x0++;
      x1--;
      err += dx += b1;
    }
  } while (x0 <= x1);
  while (y0 - y1 < b) {
    once(x0 - 1, y0);
    once(x1 + 1, y0++);
    once(x0 - 1, y1);
    once(x1 + 1, y1--);
  }
  if (filled) {
    for (const [y, [xa, xb]] of spans) for (let x = xa; x <= xb; x++) plot(x, y);
  }
}

/** Offsets covered by a brush of `size` pixels, centred on the pointer pixel. */
export function brushFootprint(size: number, shape: "square" | "round"): Array<[number, number]> {
  const s = Math.max(1, Math.round(size));
  const lo = -Math.floor((s - 1) / 2);
  const pts: Array<[number, number]> = [];
  const c = (s - 1) / 2;
  const r2 = (s / 2) * (s / 2);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      if (shape === "round" && s > 2) {
        const ddx = x - c;
        const ddy = y - c;
        if (ddx * ddx + ddy * ddy > r2 - 0.25 + (s <= 4 ? 0.5 : 0)) continue;
      }
      pts.push([x + lo, y + lo]);
    }
  }
  return pts;
}

export interface FillOptions {
  /** Fill every pixel of the start color, not only the connected region. */
  global?: boolean;
  /** Optional mask restricting which pixels may change (1 = editable). */
  mask?: Uint8Array | null;
  /** Optional rectangular limit, intersected with the mask if supplied. */
  bounds?: Rect;
}

/**
 * Scanline flood fill. Returns the bounding rect of changed pixels, or null
 * when nothing changed. Matching is exact: pixel art has no "close enough".
 */
export function floodFill(buf: PixelBuffer, sx: number, sy: number, color: Color, opts: FillOptions = {}): Rect | null {
  const { width: w, height: h, data } = buf;
  if (!buf.inBounds(sx, sy)) return null;
  const bounds = opts.bounds && clipRect(opts.bounds, w, h);
  const left = bounds?.x ?? 0;
  const top = bounds?.y ?? 0;
  const right = bounds ? bounds.x + bounds.w : w;
  const bottom = bounds ? bounds.y + bounds.h : h;
  if (sx < left || sx >= right || sy < top || sy >= bottom) return null;
  const mask = opts.mask ?? null;
  const target = data[sy * w + sx]!;
  if (target === color) return null;
  if (mask && !mask[sy * w + sx]) return null;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  const touch = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  const ok = (i: number) => data[i] === target && (!mask || mask[i] === 1);

  if (opts.global) {
    for (let y = top; y < bottom; y++) {
      for (let x = left, i = y * w + x; x < right; x++, i++) {
        if (!ok(i)) continue;
        data[i] = color;
        touch(x, y);
      }
    }
  } else {
    const stack: number[] = [sx, sy];
    while (stack.length) {
      const y = stack.pop()!;
      let x = stack.pop()!;
      let i = y * w + x;
      while (x > left && ok(i - 1)) {
        x--;
        i--;
      }
      let spanUp = false;
      let spanDown = false;
      const startX = x;
      while (x < right && ok(i)) {
        data[i] = color;
        if (y > top) {
          const up = ok(i - w);
          if (up && !spanUp) {
            stack.push(x, y - 1);
            spanUp = true;
          } else if (!up) spanUp = false;
        }
        if (y < bottom - 1) {
          const down = ok(i + w);
          if (down && !spanDown) {
            stack.push(x, y + 1);
            spanDown = true;
          } else if (!down) spanDown = false;
        }
        x++;
        i++;
      }
      touch(startX, y);
      touch(x - 1, y);
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Removes the corner pixel of L-shaped steps in a freehand path
 * ("pixel-perfect" strokes). Operates on a list of points; returns indices
 * to drop. Applied incrementally by the pencil tool.
 */
export function isLCorner(a: [number, number], b: [number, number], c: [number, number]): boolean {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const bcx = c[0] - b[0];
  const bcy = c[1] - b[1];
  const adjacent = (dx: number, dy: number) => Math.abs(dx) + Math.abs(dy) === 1;
  return adjacent(abx, aby) && adjacent(bcx, bcy) && Math.abs(c[0] - a[0]) === 1 && Math.abs(c[1] - a[1]) === 1;
}
