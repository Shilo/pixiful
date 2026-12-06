import { describe, expect, it } from "vitest";
import { findSafeArea, fitInArea, fitScale, place, positionInArea, type FitRoom } from "../../src/ui/fit.js";
import { dock, dockInOrder, dockScrollable, padded } from "../../src/ui/dock.js";

const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });
const clear = (room: FitRoom, x: number, y: number, w: number, h: number) =>
  x >= room.bounds.x0 && y >= room.bounds.y0 && x + w <= room.bounds.x1 && y + h <= room.bounds.y1
  && room.obstacles.every((o) => !(x < o.x1 && x + w > o.x0 && y < o.y1 && y + h > o.y0));

describe("docking", () => {
  it("keeps the bottom row centered when the left rail ends before it", () => {
    const bounds = box(12, 12, 948, 788);
    const row = { width: 932, height: 44 };
    const clearRail = padded(box(12, 240, 56, 561), 8);
    expect(dock({ bounds, obstacles: [clearRail] }, row, "bottom", 480)).toEqual(box(14, 744, 946, 788));
    const tallRail = padded(box(12, 420, 56, 750), 8);
    expect(dock({ bounds, obstacles: [tallRail] }, row, "bottom", 480)).toBeNull();
  });

  it("fits artwork in the rectangle selected around the actual panels", () => {
    const room = { bounds: box(0, 0, 400, 300), obstacles: [box(0, 0, 80, 300), box(80, 250, 400, 300)] };
    const area = findSafeArea(room)!;
    expect(area).toEqual(box(80, 0, 400, 250));
    expect(fitInArea(area, 32, 32)).toEqual({ zoom: 250 / 32, x: 115, y: 0 });
  });

  it("tries the next preferred edge when the first is blocked", () => {
    const room = { bounds: box(0, 0, 200, 180), obstacles: [box(150, 0, 200, 180)] };
    const size = { width: 50, height: 40 };
    expect(dockInOrder(room, size, [
      { edge: "right", alignment: 0 }, { edge: "left", alignment: 0 },
    ])).toEqual(box(0, 0, 50, 40));
  });

  it("clamps a scrollable panel to the lane and rejects a lane below its minimum", () => {
    const room = { bounds: box(0, 0, 200, 180), obstacles: [box(120, 110, 200, 180)] };
    const preferred = { width: 80, height: 145 };
    expect(dockScrollable(room, preferred, 60, 0)).toEqual({ rect: box(120, 0, 200, 110), maxHeight: 110 });
    expect(dockScrollable(room, { ...preferred, height: 80 }, 60, 0)).toEqual({ rect: box(120, 0, 200, 80), maxHeight: 110 });
    expect(dockScrollable(room, preferred, 111, 0)).toBeNull();
    expect(preferred.height).toBe(145);
  });
});

describe("place", () => {
  it("centres in empty room", () => {
    const room = { bounds: box(0, 0, 100, 100), obstacles: [] };
    expect(place(room, 20, 20, 50, 50)).toEqual({ x: 40, y: 40 });
  });

  it("keeps the centred position when an obstacle is elsewhere", () => {
    const room = { bounds: box(0, 0, 100, 100), obstacles: [box(90, 0, 100, 30)] };
    expect(place(room, 20, 20, 50, 50)).toEqual({ x: 40, y: 40 });
  });

  it("moves the least distance to clear an obstacle", () => {
    const room = { bounds: box(0, 0, 100, 100), obstacles: [box(55, 0, 100, 100)] };
    expect(place(room, 20, 20, 50, 50)).toEqual({ x: 35, y: 40 });
  });

  it("finds a gap between obstacles, or reports none", () => {
    const room = { bounds: box(0, 0, 100, 100), obstacles: [box(0, 0, 100, 40), box(0, 70, 100, 100)] };
    expect(place(room, 30, 30, 50, 50)).toEqual({ x: 35, y: 40 });
    expect(place(room, 31, 31, 50, 50)).toBeNull();
    expect(place(room, 200, 1, 50, 50)).toBeNull();
  });
});

describe("fitInArea", () => {
  it("keeps safe-area selection, scaling, and preferred placement independent", () => {
    const area = box(17, 36, 317, 236);
    const scale = fitScale(area, 32, 32);
    expect(scale).toBe(6.25);
    expect(positionInArea(area, 32 * scale, 32 * scale, { x: 125, y: 100 })).toEqual({ x: 25, y: 36 });
    expect(positionInArea(area, 192, 192, { x: 250, y: 120 })).toEqual({ x: 125, y: 36 });
  });

  it("uses an exact fractional scale at the limiting edge", () => {
    const area = box(0, 0, 1000, 680);
    expect(fitInArea(area, 32, 32)).toEqual({ zoom: 21.25, x: 160, y: 0 });
    expect(fitInArea(area, 1, 1).zoom).toBe(680);
  });

  it("can center without changing the current magnification", () => {
    expect(fitInArea(box(0, 0, 1504, 1504), 32, 32, 46)).toEqual({ zoom: 46, x: 16, y: 16 });
  });

  it("uses the room beside a group instead of a whole band", () => {
    const room = { bounds: box(0, 0, 1000, 700), obstacles: [box(900, 0, 1000, 200)] };
    expect(findSafeArea(room)).toEqual(box(0, 0, 900, 700));
  });

  it("never overlaps an obstacle", () => {
    const room = { bounds: box(12, 12, 1268, 788), obstacles: [box(4, 228, 74, 573), box(426, 652, 854, 796), box(513, 4, 767, 64), box(4, 4, 134, 64), box(959, 4, 1276, 64)] };
    for (const [w, h] of [[32, 32], [64, 32], [16, 64], [400, 240], [1500, 900]] as const) {
      const f = fitInArea(findSafeArea(room)!, w, h);
      expect(clear(room, f.x, f.y, w * f.zoom, h * f.zoom)).toBe(true);
    }
  });

  it("fits a tall and wide document into the same largest rectangle", () => {
    const room = { bounds: box(0, 0, 1000, 800), obstacles: [box(200, 0, 1000, 100), box(200, 700, 1000, 800)] };
    const area = findSafeArea(room)!;
    expect(area).toEqual(box(0, 100, 1000, 700));
    expect(fitInArea(area, 10, 40)).toEqual({ zoom: 15, x: 425, y: 100 });
    expect(fitInArea(area, 40, 10)).toEqual({ zoom: 25, x: 0, y: 275 });
  });

  it("fits exactly below 1× and returns null when there is no room", () => {
    expect(fitInArea(box(0, 0, 366, 500), 1500, 900).zoom).toBe(366 / 1500);
    expect(findSafeArea({ bounds: box(0, 0, 0, 0), obstacles: [] })).toBeNull();
  });
});
