/** Rectangle geometry shared by panel docking and artwork fitting. */
/** An axis-aligned rectangle: left, top, right, bottom. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What the artwork must stay inside of and clear of, in one coordinate space. */
export interface FitRoom {
  /** The artwork stays inside this box (the stage less its edge gutter). */
  bounds: Box;
  /** Groups the artwork must not touch, already grown by the gutter around them. */
  obstacles: Box[];
}

const overlaps =(x: number, y: number, w: number, h: number, o: Box): boolean =>
  x < o.x1 && x + w > o.x0 && y < o.y1 && y + h > o.y0;

/**
 * The position of a `w` × `h` box inside `room` that clears every obstacle and
 * whose centre is nearest (`cx`, `cy`), or null when there is none.
 *
 * Distance is measured as a share of the room's width and height, the same
 * relative measure on both axes. The free positions form a union of
 * rectangles, so the nearest one has each coordinate either at the ideal value
 * or on one of the edges an obstacle or the bounds impose: those are the only
 * candidates tried.
 */
export function place(room: FitRoom, w: number, h: number, cx: number, cy: number): { x: number; y: number } | null {
  const { bounds: b, obstacles } = room;
  if (w > b.x1 - b.x0 || h > b.y1 - b.y0) return null;
  // The exact origin that centres the box; whole positions either side of it are tried.
  const ix = cx - w / 2;
  const iy = cy - h / 2;
  const axis = (lo: number, hi: number, want: number, edges: (o: Box) => [number, number]): number[] => {
    const out = new Set<number>([Math.max(lo, Math.min(hi, Math.floor(want))), Math.max(lo, Math.min(hi, Math.ceil(want))), lo, hi]);
    for (const o of obstacles) for (const v of edges(o)) if (v >= lo && v <= hi) out.add(v);
    return [...out];
  };
  const xs = axis(b.x0, b.x1 - w, ix, (o) => [o.x1, o.x0 - w]);
  const ys = axis(b.y0, b.y1 - h, iy, (o) => [o.y1, o.y0 - h]);
  const sx = 1 / Math.max(1, b.x1 - b.x0);
  const sy = 1 / Math.max(1, b.y1 - b.y0);
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const x of xs) {
    const dx = (x - ix) * sx;
    if (dx * dx > bestD) continue;
    for (const y of ys) {
      const dy = (y - iy) * sy;
      const d = dx * dx + dy * dy;
      // Ties go to the topmost, then leftmost position, so the order candidates are found in never matters.
      if (d > bestD || (d === bestD && best && (y > best.y || (y === best.y && x >= best.x)))) continue;
      if (obstacles.some((o) => overlaps(x, y, w, h, o))) continue;
      best = { x, y };
      bestD = d;
    }
  }
  return best;
}

/** Largest panel-free rectangle, with equally large candidates ranked by proximity to center. */
export function findSafeArea({ bounds: b, obstacles }: FitRoom): Box | null {
  const roomWidth = b.x1 - b.x0;
  const roomHeight = b.y1 - b.y0;
  if (roomWidth <= 0 || roomHeight <= 0) return null;
  const sorted = obstacles.filter((o) => o.x0 < o.x1 && o.x0 < b.x1 && o.x1 > b.x0
    && o.y0 < o.y1 && o.y0 < b.y1 && o.y1 > b.y0).sort((a, b) => a.y0 - b.y0);
  if (!sorted.length) return b;
  const xs = [...new Set([b.x0, b.x1, ...sorted.flatMap((o) => [o.x0, o.x1])
    .filter((x) => x > b.x0 && x < b.x1)])].sort((a, b) => a - b);
  const centerX = (b.x0 + b.x1) / 2;
  const centerY = (b.y0 + b.y1) / 2;
  let best: Box | null = null;
  let bestDistance = Infinity;
  let bestArea = 0;
  const consider = (x0: number, y0: number, x1: number, y1: number) => {
    const area = (x1 - x0) * (y1 - y0);
    if (area <= 0 || area < bestArea) return;
    const dx = ((x0 + x1) / 2 - centerX) / roomWidth;
    const dy = ((y0 + y1) / 2 - centerY) / roomHeight;
    const distance = dx * dx + dy * dy;
    if (area === bestArea && distance >= bestDistance) return;
    bestDistance = distance;
    bestArea = area;
    best = { x0, y0, x1, y1 };
  };
  // Each maximal empty rectangle ends at a host or obstacle edge. For every
  // horizontal span, walk the free vertical intervals between obstacles.
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i]!;
    for (let j = xs.length - 1; j > i; j--) {
      const x1 = xs[j]!;
      if ((x1 - x0) * roomHeight < bestArea) break;
      let y = b.y0;
      for (const o of sorted) {
        if (o.x0 >= x1 || o.x1 <= x0 || o.y1 <= y) continue;
        consider(x0, y, x1, o.y0);
        y = o.y1;
        if (y >= b.y1) break;
      }
      consider(x0, y, x1, b.y1);
    }
  }
  return best;
}

/** Largest scale that fits both axes without changing the document's aspect ratio. */
export function fitScale(area: Box, width: number, height: number): number {
  return Math.min((area.x1 - area.x0) / width, (area.y1 - area.y0) / height);
}

/** Place a fitted size as close to the preferred center as the area allows. */
export function positionInArea(area: Box, width: number, height: number, center?: { x: number; y: number }): { x: number; y: number } {
  const origin = (start: number, end: number, size: number, target = (start + end) / 2): number => {
    const last = Math.max(start, end - size);
    const firstPixel = Math.ceil(start);
    const lastPixel = Math.floor(last);
    const desired = target - size / 2;
    // Clamp to legal device-pixel origins so render-time rounding cannot cross the safe edge.
    return firstPixel <= lastPixel ? Math.max(firstPixel, Math.min(lastPixel, Math.round(desired)))
      : Math.max(start, Math.min(last, desired));
  };
  return { x: origin(area.x0, area.x1, width, center?.x), y: origin(area.y0, area.y1, height, center?.y) };
}

/** Fit and place artwork in a chosen area at or below the supplied scale. */
export function fitInArea(area: Box, width: number, height: number, maxZoom = Infinity): { zoom: number; x: number; y: number } {
  const zoom = Math.min(maxZoom, fitScale(area, width, height));
  return { zoom, ...positionInArea(area, width * zoom, height * zoom) };
}
