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

/**
 * Zoom levels a fit may land on (device px per document px, ascending): every
 * multiple of `step` up to `max`, all crisp for pixel art. Below the first the fit is exact.
 * With `step` set to a whole device pixel ratio, document pixels also land on whole CSS
 * pixels, so pointer positions and the zoom label stay whole.
 */
export function fitLevels(max: number, step = 1): number[] {
  const out: number[] = [];
  for (let z = step; z <= Math.max(step, max); z += step) out.push(z);
  return out;
}

/** Pick a clear rectangle by the artwork it can hold, then center inside it. */
export function fitInSafeArea(
  { bounds: b, obstacles }: FitRoom, width: number, height: number, levels: readonly number[],
): { zoom: number; x: number; y: number; area: Box } | null {
  if (b.x1 <= b.x0 || b.y1 <= b.y0) return null;
  const xs = [...new Set([b.x0, b.x1, ...obstacles.flatMap((o) => [o.x0, o.x1])
    .filter((x) => x > b.x0 && x < b.x1)])].sort((a, b) => a - b);
  const sorted = [...obstacles].sort((a, b) => a.y0 - b.y0);
  const centerX = (b.x0 + b.x1) / 2;
  const centerY = (b.y0 + b.y1) / 2;
  let best: ReturnType<typeof fitInSafeArea> = null;
  let bestZoom = 0;
  let bestDistance = Infinity;
  let bestArea = 0;
  const consider = (x0: number, y0: number, x1: number, y1: number) => {
    if (y1 <= y0) return;
    const limit = Math.min((x1 - x0) / width, (y1 - y0) / height);
    const zoom = levels.findLast((z) => z <= limit) ?? limit;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const distance = Math.hypot((cx - centerX) / (b.x1 - b.x0), (cy - centerY) / (b.y1 - b.y0));
    const area = (x1 - x0) * (y1 - y0);
    if (zoom < bestZoom || (zoom === bestZoom && (distance > bestDistance || (distance === bestDistance && area <= bestArea)))) return;
    bestZoom = zoom;
    bestDistance = distance;
    bestArea = area;
    best = { zoom, x: Math.round(cx - width * zoom / 2), y: Math.round(cy - height * zoom / 2), area: { x0, y0, x1, y1 } };
  };
  // Each maximal empty rectangle ends at a host or obstacle edge. For every
  // horizontal span, walk the free vertical intervals between obstacles.
  for (const [i, x0] of xs.entries()) {
    for (const x1 of xs.slice(i + 1)) {
      let y = b.y0;
      for (const o of sorted) {
        if (o.x0 >= x1 || o.x1 <= x0 || o.y1 <= y || o.y0 >= b.y1) continue;
        consider(x0, y, x1, o.y0);
        y = Math.max(y, o.y1);
      }
      consider(x0, y, x1, b.y1);
    }
  }
  return best;
}
