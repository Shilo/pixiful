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
  /** Shortest usable longest side, in room units: a rectangle fitting less counts only when none fits more. */
  minimum?: number;
}

/** CSS pixels the artwork's longest side needs to be usable. */
export const MIN_ART = 48;

/** Share of the largest fit anywhere that a fit around the center must keep to win. */
const MIN_SHARE = 0.5;
/** Share of the room's shorter side that a fit's longest side reaching it is usable at, whatever MIN_SHARE says. */
const MIN_ROOM_SHARE = 0.25;
/** Pixels nearer the center a fit must land for each pixel of size it gives up. */
const CENTER_PER_PIXEL = 10;
/** Pixels nearer the center a fit must land for each pixel of size it gives up when nothing usable contains the center. */
const FALLBACK_PER_PIXEL = 0.25;

/**
 * The panel-free rectangle to fit the artwork in.
 *
 * With a `target`, the safe area grows from the preferred center (the window's):
 * only the empty rectangles that contain it qualify, so the artwork always
 * covers the center and never escapes to a larger gap beside the panels (tall
 * artwork stays between the top and bottom bars rather than in a taller strip
 * off to one side). Among them, the largest fit wins unless a smaller one
 * lands more than CENTER_PER_PIXEL px nearer the preferred center, in plain
 * distance, for each pixel of its longest side it gives up: a centered
 * placement is not traded for a sliver of size (684 px pinned against the tool
 * rail loses to 683 px centered), and the choice moves smoothly rather than
 * jumping across the window when a panel changes the sizes by a pixel. A panel
 * moves or shrinks the artwork only when it would actually overlap it.
 * Remaining ties go to the larger fit, then the larger area. A rectangle that
 * misses the center competes too, but only when its artwork lands nearer the
 * center than in any rectangle around it: a band ending just short of the
 * center can win by being larger and at least as centered, never a larger gap
 * farther out.
 *
 * Only maximal empty rectangles compete: a part of one would fit smaller
 * artwork at a spot set by unrelated panels' edges. A rectangle is usable when
 * it fits at least MIN_SHARE of the largest fit anywhere, or a longest side of
 * MIN_ROOM_SHARE of the room's shorter side (a 192 px fit between bars in a
 * 400 px tall window is no sliver), and, if anything does, `minimum`. When no usable rectangle contains
 * the center (a panel covers it, or leaves only a sliver around it), the usable
 * rectangle whose artwork lands nearest the center wins instead, a pixel nearer
 * worth four pixels of size, so the artwork hugs that panel rather than
 * moving to a far edge or a taller gap between the bars.
 *
 * Without a target, the largest rectangle wins, equally large ones ranked by how
 * close their center is to the room's.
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
  /**
   * Calls `each` with every free rectangle between a pair of edges, widest
   * span first, after probing the span's full height (which `each` can
   * recognize as blocked and answer true to skip every narrower span).
   */
  const spans = (each: (box: Box) => boolean | void) => {
    for (let i = 0; i < xs.length - 1; i++) {
      for (let j = xs.length - 1; j > i; j--) {
        const x0 = xs[i]!;
        const x1 = xs[j]!;
        // `each` returns true when this span and every narrower one cannot do better.
        if (each({ x0, y0: b.y0, x1, y1: b.y1 })) break;
        let y = b.y0;
        for (const o of sorted) {
          if (o.x0 >= x1 || o.x1 <= x0 || o.y1 <= y) continue;
          if (o.y0 > y) each({ x0, y0: y, x1, y1: o.y0 });
          y = o.y1;
          if (y >= b.y1) break;
        }
        if (y < b.y1 && y > b.y0) each({ x0, y0: y, x1, y1: b.y1 });
      }
    }
  };
  if (!target) {
    // Largest area, equally large ones ranked by how close their center is to the room's.
    let best: Box | null = null;
    let bestDistance = Infinity;
    let bestArea = 0;
    spans((box) => {
      const area = (box.x1 - box.x0) * (box.y1 - box.y0);
      if (box.y0 === b.y0 && box.y1 === b.y1 && sorted.some((o) => o.x0 < box.x1 && o.x1 > box.x0)) {
        // The full-height probe: blocked, but it bounds every rectangle in this span.
        return area < bestArea;
      }
      if (area < bestArea) return;
      const dx = ((box.x0 + box.x1) / 2 - centerX) / roomWidth;
      const dy = ((box.y0 + box.y1) / 2 - centerY) / roomHeight;
      const distance = dx * dx + dy * dy;
      if (area === bestArea && distance >= bestDistance) return;
      bestDistance = distance;
      bestArea = area;
      best = box;
    });
    return best;
  }
  const t = target;
  const longest = Math.max(t.width, t.height);
  const snap = t.snap ?? ((scale: number) => scale);
  const scaleOf = (box: Box) => snap(fitScale(box, t.width, t.height));
  // Slivers too small to draw in qualify only when nothing larger exists.
  const minimum = t.minimum ?? 0;
  type Candidate = { box: Box; scale: number; area: number };
  /**
   * How far the artwork's center lands from the preferred center when fitted in
   * `c`, before whole-pixel rounding (so mirrored rooms rank alike).
   */
  const offset = ({ box, scale }: Candidate) => {
    const along = (start: number, end: number, size: number, want: number) =>
      Math.max(start + size / 2, Math.min(end - size / 2, want)) - want;
    return Math.hypot(along(box.x0, box.x1, t.width * scale, centerX), along(box.y0, box.y1, t.height * scale, centerY));
  };
  /** The candidate whose fit lands nearest the center, `perPixel` px of distance worth a px of size. */
  const choose = (list: Candidate[], perPixel: number): Candidate | null => {
    const maxScale = Math.max(...list.map((c) => c.scale));
    let chosen: (Candidate & { cost: number }) | null = null;
    for (const c of list) {
      const cost = offset(c) + perPixel * (maxScale - c.scale) * longest;
      // Costs this close are equal: floating-point noise must not decide.
      if (chosen && (cost > chosen.cost + 1e-9 || (Math.abs(cost - chosen.cost) <= 1e-9
        && (c.scale < chosen.scale || (c.scale === chosen.scale && c.area <= chosen.area))))) continue;
      chosen = { ...c, cost };
    }
    return chosen;
  };
  // Every maximal empty rectangle: a part of one would fit smaller artwork at a
  // spot set by unrelated panels' edges.
  const across = (o: Box, box: Box) => o.y0 < box.y1 && o.y1 > box.y0;
  const all: Candidate[] = [];
  spans((box) => {
    if (box.y0 === b.y0 && box.y1 === b.y1 && sorted.some((o) => o.x0 < box.x1 && o.x1 > box.x0)) return;
    if (box.x0 > b.x0 && !sorted.some((o) => across(o, box) && o.x0 < box.x0 && o.x1 >= box.x0)) return;
    if (box.x1 < b.x1 && !sorted.some((o) => across(o, box) && o.x1 > box.x1 && o.x0 <= box.x1)) return;
    all.push({ box, scale: scaleOf(box), area: (box.x1 - box.x0) * (box.y1 - box.y0) });
  });
  const best = Math.max(...all.map((c) => c.scale));
  // Usable: at least half the largest fit anywhere or a quarter of the room's
  // shorter side, and not a sliver too small to draw in (unless nothing is larger).
  const drawable = best * longest >= minimum;
  const roomShare = MIN_ROOM_SHARE * Math.min(roomWidth, roomHeight);
  const usable = (c: Candidate) => {
    const side = c.scale * longest;
    return (c.scale >= best * MIN_SHARE || side >= Math.max(roomShare, minimum)) && (!drawable || side >= minimum);
  };
  // The safe area grows from the center: the usable rectangles containing it.
  const contains = (c: Candidate) => c.box.x0 <= centerX && centerX <= c.box.x1 && c.box.y0 <= centerY && centerY <= c.box.y1;
  const around = all.filter((c) => usable(c) && contains(c));
  if (around.length) {
    // A fit elsewhere competes only by landing nearer the center than any fit
    // around it: more centered as well as larger, never a larger gap farther out.
    const reach = Math.min(...around.map(offset));
    const nearer = all.filter((c) => usable(c) && !contains(c) && offset(c) < reach - 1e-9);
    return choose(around.concat(nearer), CENTER_PER_PIXEL)!.box;
  }
  // A panel covers the center, or leaves only a sliver around it: put the
  // artwork as near the center as it can be, giving up up to four pixels of
  // size for each pixel nearer.
  return choose(all.filter(usable), FALLBACK_PER_PIXEL)?.box ?? null;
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
