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

/** The artwork a safe area is chosen for: its size and the point it prefers to center on. */
export interface FitTarget {
  width: number;
  height: number;
  /** Preferred center; the room's center when omitted. */
  center?: { x: number; y: number };
  /**
   * The scale the caller will actually use for an exact fit (Fit to whole pixels
   * floors it). It must never decrease as the scale grows. Snapped fits tie
   * only when they are equal.
   */
  snap?: (scale: number) => number;
  /** Room units per CSS pixel (the device pixel ratio when the room is in device pixels); 1 when omitted. */
  pixel?: number;
}

/** Share of the largest fit that a more centered fit may give up: well below what anyone can see. */
const NEAR_FIT = 0.005;
/** CSS pixels a more centered fit may give up on small artwork, where 0.5% is under a pixel. */
const NEAR_PIXELS = 2;
/** Pixels nearer the center a fit must land for each pixel of size it gives up. */
const CENTER_PER_PIXEL = 10;

/**
 * The panel-free rectangle to fit the artwork in.
 *
 * With a `target`, the rectangles that fit the artwork largest qualify, so a
 * panel shrinks or moves the artwork only when it would actually overlap it.
 * Fits within NEAR_FIT of the largest, or less than NEAR_PIXELS CSS px short of
 * it on small artwork, are close enough to compete on centering, so a centered
 * placement is not traded for a sliver of size (684 px pinned against the tool
 * rail over 683 px centered, or 73 px squeezed between the top bars of a
 * 320×200 embed over 72 px centered below them). A smaller one wins only by landing more than
 * CENTER_PER_PIXEL px nearer the preferred center, in plain distance, for each
 * pixel of its longest side it gives up; any real gain in size still wins.
 * Remaining ties go to the larger fit, then the larger area. Without a target,
 * the largest rectangle wins, equally large ones ranked by how close their
 * center is to the room's.
 */
export function findSafeArea({ bounds: b, obstacles }: FitRoom, target?: FitTarget): Box | null {
  const roomWidth = b.x1 - b.x0;
  const roomHeight = b.y1 - b.y0;
  if (roomWidth <= 0 || roomHeight <= 0) return null;
  if (target && (!(target.width > 0) || !(target.height > 0))) target = undefined;
  const sorted = obstacles.filter((o) => o.x0 < o.x1 && o.x0 < b.x1 && o.x1 > b.x0
    && o.y0 < o.y1 && o.y0 < b.y1 && o.y1 > b.y0).sort((a, b) => a.y0 - b.y0);
  if (!sorted.length) return b;
  const xs = [...new Set([b.x0, b.x1, ...sorted.flatMap((o) => [o.x0, o.x1])
    .filter((x) => x > b.x0 && x < b.x1)])].sort((a, b) => a - b);
  const centerX = target?.center?.x ?? (b.x0 + b.x1) / 2;
  const centerY = target?.center?.y ?? (b.y0 + b.y1) / 2;
  // Largest-area choice (no target).
  let best: Box | null = null;
  let bestDistance = Infinity;
  let bestArea = 0;
  // Fit choice (target): every rectangle whose fit is near the largest seen so far.
  const longest = target ? Math.max(target.width, target.height) : 1;
  const snap = target?.snap ?? ((scale: number) => scale);
  const near = target?.snap ? (scale: number, max: number) => scale >= max
    : (scale: number, max: number) => max - scale < Math.max((NEAR_PIXELS * (target?.pixel ?? 1)) / longest, max * NEAR_FIT);
  type Candidate = { box: Box; scale: number; area: number };
  let candidates: Candidate[] = [];
  let maxScale = 0;
  const consider = (x0: number, y0: number, x1: number, y1: number) => {
    const area = (x1 - x0) * (y1 - y0);
    if (area <= 0) return;
    const box = { x0, y0, x1, y1 };
    if (target) {
      const scale = snap(fitScale(box, target.width, target.height));
      if (!near(scale, maxScale)) return;
      candidates.push({ box, scale, area });
      if (scale > maxScale) {
        maxScale = scale;
        candidates = candidates.filter((c) => near(c.scale, maxScale));
      }
      return;
    }
    if (area < bestArea) return;
    const dx = ((x0 + x1) / 2 - centerX) / roomWidth;
    const dy = ((y0 + y1) / 2 - centerY) / roomHeight;
    const distance = dx * dx + dy * dy;
    if (area === bestArea && distance >= bestDistance) return;
    bestDistance = distance;
    bestArea = area;
    best = box;
  };
  // Each maximal empty rectangle ends at a host or obstacle edge. For every
  // horizontal span, walk the free vertical intervals between obstacles.
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i]!;
    for (let j = xs.length - 1; j > i; j--) {
      const x1 = xs[j]!;
      // Narrower spans cannot do better than this one's full-height bound.
      if (target ? !near(snap(Math.min((x1 - x0) / target.width, roomHeight / target.height)), maxScale)
        : (x1 - x0) * roomHeight < bestArea) break;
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
  if (!target) return best;
  let chosen: (Candidate & { cost: number }) | null = null;
  for (const c of candidates) {
    const w = target.width * c.scale;
    const h = target.height * c.scale;
    const at = positionInArea(c.box, w, h, { x: centerX, y: centerY });
    const cost = Math.hypot(at.x + w / 2 - centerX, at.y + h / 2 - centerY) + CENTER_PER_PIXEL * (maxScale - c.scale) * longest;
    // Costs this close are equal: floating-point noise must not decide.
    if (chosen && (cost > chosen.cost + 1e-9 || (Math.abs(cost - chosen.cost) <= 1e-9
      && (c.scale < chosen.scale || (c.scale === chosen.scale && c.area <= chosen.area))))) continue;
    chosen = { ...c, cost };
  }
  return chosen?.box ?? null;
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
