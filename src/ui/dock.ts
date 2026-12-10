import { place, type Box, type FitRoom } from "./fit.js";

type Size = { width: number; height: number };
export type Dock = "top" | "bottom" | "left" | "right";
export type DockPreference = { edge: Dock; alignment: number; at?: number };

export function padded(box: Box, gap: number): Box {
  return { x0: box.x0 - gap, y0: box.y0 - gap, x1: box.x1 + gap, y1: box.y1 + gap };
}

/** Slide along one dock lane. Only obstacles that intersect the lane can affect its result. */
export function dock(
  room: FitRoom, { width, height }: Size, edge: Dock, alignment: number, at?: number,
): Box | null {
  const b = room.bounds;
  const horizontal = edge === "top" || edge === "bottom";
  const lane = at ?? (edge === "top" ? b.y0 : edge === "bottom" ? b.y1 - height : edge === "left" ? b.x0 : b.x1 - width);
  if (horizontal ? lane < b.y0 || lane + height > b.y1 : lane < b.x0 || lane + width > b.x1) return null;
  const bounds = horizontal ? { ...b, y0: lane, y1: lane + height } : { ...b, x0: lane, x1: lane + width };
  const position = place({ bounds, obstacles: room.obstacles }, width, height,
    horizontal ? alignment : lane + width / 2, horizontal ? lane + height / 2 : alignment);
  return position && { x0: position.x, y0: position.y, x1: position.x + width, y1: position.y + height };
}

/** Try the panel's declared preferences in order, using the same collision rules on every edge. */
export function dockInOrder(room: FitRoom, size: Size, preferences: readonly DockPreference[]): Box | null {
  for (const { edge, alignment, at } of preferences) {
    const position = dock(room, size, edge, alignment, at);
    if (position) return position;
  }
  return null;
}

/**
 * Dock a group along an edge, stepping inward past the rows (or columns) already docked there when
 * the edge lane itself has no room (Animate placed at the top sits below the top bars).
 */
export function dockInward(room: FitRoom, size: Size, edge: Dock, alignment: number): Box | null {
  const b = room.bounds;
  let lanes: number[];
  if (edge === "top" || edge === "bottom") {
    const middle = (b.y0 + b.y1) / 2;
    lanes = edge === "top"
      ? [b.y0, ...room.obstacles.map((o) => o.y1).filter((y) => y > b.y0 && y < middle).sort((p, q) => p - q)]
      : [b.y1 - size.height, ...room.obstacles.map((o) => o.y0 - size.height).filter((y) => y < b.y1 - size.height && y + size.height > middle).sort((p, q) => q - p)];
  } else {
    const middle = (b.x0 + b.x1) / 2;
    lanes = edge === "left"
      ? [b.x0, ...room.obstacles.map((o) => o.x1).filter((x) => x > b.x0 && x < middle).sort((p, q) => p - q)]
      : [b.x1 - size.width, ...room.obstacles.map((o) => o.x0 - size.width).filter((x) => x < b.x1 - size.width && x + size.width > middle).sort((p, q) => q - p)];
  }
  for (const at of lanes) {
    const position = dock(room, size, edge, alignment, at);
    if (position) return position;
  }
  return null;
}

/**
 * Fit the visible part of a scrollable side panel, keeping enough room for its controls. `at` is the
 * panel's left x when its lane does not start at the edge (beside a tool rail docked on that side).
 */
export function dockScrollable(
  room: FitRoom, preferred: Size, minimumHeight: number, alignment: number, edge: "left" | "right" = "right", at?: number,
): { rect: Box; maxHeight: number } | null {
  const width = Math.min(preferred.width, room.bounds.x1 - room.bounds.x0);
  const anchor = dock(room, { width, height: minimumHeight }, edge, alignment, at);
  if (!anchor) return null;
  const maxHeight = heightAt(room, width, anchor.x0, anchor.y0);
  return { rect: { ...anchor, y1: anchor.y0 + Math.min(maxHeight, Math.max(minimumHeight, preferred.height)) }, maxHeight };
}

/** The height available above a bottom edge at `bottom` (a panel docked at the bottom grows up). */
export function heightAbove({ bounds, obstacles }: FitRoom, width: number, left: number, bottom: number): number {
  let top = bounds.y0;
  for (const o of obstacles) {
    if (o.x0 < left + width && o.x1 > left && o.y0 < bottom) top = Math.max(top, o.y1);
  }
  return Math.max(0, bottom - top);
}

/** The height available to a vertically scrollable panel at its preferred origin. */
export function heightAt({ bounds, obstacles }: FitRoom, width: number, left: number, top: number): number {
  let bottom = bounds.y1;
  for (const o of obstacles) {
    if (o.x0 < left + width && o.x1 > left && o.y1 > top) bottom = Math.min(bottom, o.y0);
  }
  return Math.max(0, bottom - top);
}
