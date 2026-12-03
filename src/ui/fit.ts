/**
 * Fitting the artwork into the room the floating chrome leaves.
 *
 * The chrome is a handful of rectangles floating over the stage. Rather than
 * reserving a whole edge for each (which wastes the room beside them, and moves
 * the artwork whenever any group appears), the artwork is placed directly among
 * them: the largest crisp zoom at which it clears every group, as close to the
 * centre of the stage as that zoom allows. A group that opens away from the
 * artwork therefore leaves it exactly where it was.
 */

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
 * measure `fitInRoom` scores by. The free positions form a union of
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
 * The largest zoom from `levels` (ascending) at which a `width` × `height`
 * document fits the room, with its position. Fitting is monotonic (a smaller
 * artwork fits wherever a larger one did), so the levels are bisected. When
 * not even the smallest level fits, an exact fractional zoom is found instead.
 */
export function fitInRoom(
  room: FitRoom, width: number, height: number, levels: readonly number[], cx: number, cy: number,
): { zoom: number; x: number; y: number } | null {
  const at = (z: number) => place(room, Math.ceil(width * z), Math.ceil(height * z), cx, cy);
  let lo = 0;
  let hi = levels.length - 1;
  let top = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (at(levels[mid]!)) {
      top = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  let found: { zoom: number; x: number; y: number } | null = null;
  if (top >= 0) {
    // The largest zoom may only fit pushed far off centre (a tall sprite squeezed between toolbars).
    // A smaller zoom that sits nearer the centre wins when it scores higher: zoom, less the same
    // share of it as the share of the room the artwork is pushed aside. A score never exceeds its
    // zoom, so the scan stops once no smaller level could win. Adding a group can only lower a
    // level's score, so a fit the group does not touch keeps winning: the artwork stays put.
    const rw = Math.max(1, room.bounds.x1 - room.bounds.x0);
    const rh = Math.max(1, room.bounds.y1 - room.bounds.y0);
    let bestScore = -Infinity;
    for (let i = top; i >= 0 && levels[i]! > bestScore; i--) {
      const z = levels[i]!;
      const p = at(z)!;
      // The same measure `place` minimised: the drawn box's centre against the ideal, as a share of the room.
      const off = Math.hypot((p.x + Math.ceil(width * z) / 2 - cx) / rw, (p.y + Math.ceil(height * z) / 2 - cy) / rh);
      const score = z * (1 - off);
      if (score > bestScore + 1e-9) {
        bestScore = score;
        found = { zoom: z, ...p };
      }
    }
    return found;
  }
  // Below the smallest level nothing is crisp anyway: bisect the exact fractional zoom (a document
  // larger than the host) so it uses all the room rather than dropping to a halving step.
  let zlo = 0;
  let zhi = levels[0] ?? 1;
  for (let i = 0; i < 24; i++) {
    const z = (zlo + zhi) / 2;
    const p = at(z);
    if (p) {
      zlo = z;
      found = { zoom: z, ...p };
    } else zhi = z;
  }
  return found;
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
