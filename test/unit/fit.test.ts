import { describe, expect, it } from "vitest";
import { fitInSafeArea, fitLevels, place, type FitRoom } from "../../src/ui/fit.js";
import { dock, padded } from "../../src/ui/dock.js";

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

  it("centers crisp artwork in the rectangle selected around the actual panels", () => {
    const room = { bounds: box(0, 0, 400, 300), obstacles: [box(0, 0, 80, 300), box(80, 250, 400, 300)] };
    expect(fitInSafeArea(room, 32, 32, fitLevels(40))).toEqual({
      zoom: 7, x: 128, y: 13, area: box(80, 0, 400, 250),
    });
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

describe("fitInSafeArea", () => {
  const levels = fitLevels(40);

  it("uses any whole zoom, not only the zoom presets", () => {
    // 32 px fits 21 times into 680, where the presets would stop at 20.
    const room = { bounds: box(0, 0, 1000, 680), obstacles: [] };
    expect(fitInSafeArea(room, 32, 32, levels)?.zoom).toBe(21);
  });

  it("on a whole device pixel ratio, fits whole CSS zooms so pixels land on CSS pixels", () => {
    expect(fitLevels(9, 2)).toEqual([2, 4, 6, 8]);
    // 2 dppx: 32 px fits 23.5 times into 1504 device px; the fit takes 23 (46 device px), not 47.
    const room = { bounds: box(0, 0, 1504, 1504), obstacles: [] };
    expect(fitInSafeArea(room, 32, 32, fitLevels(80, 2))?.zoom).toBe(46);
  });

  it("uses the room beside a group instead of a whole band", () => {
    // A panel in the top right corner does not shrink an artwork centred clear of it.
    const room = { bounds: box(0, 0, 1000, 700), obstacles: [box(900, 0, 1000, 200)] };
    const free = fitInSafeArea({ ...room, obstacles: [] }, 32, 32, levels)!;
    const withPanel = fitInSafeArea(room, 32, 32, levels)!;
    expect(withPanel.zoom).toBe(free.zoom);
  });

  it("never overlaps an obstacle", () => {
    const room = { bounds: box(12, 12, 1268, 788), obstacles: [box(4, 228, 74, 573), box(426, 652, 854, 796), box(513, 4, 767, 64), box(4, 4, 134, 64), box(959, 4, 1276, 64)] };
    for (const [w, h] of [[32, 32], [64, 32], [16, 64], [400, 240], [1500, 900]] as const) {
      const f = fitInSafeArea(room, w, h, levels)!;
      expect(clear(room, f.x, f.y, Math.ceil(w * f.zoom), Math.ceil(h * f.zoom))).toBe(true);
    }
  });

  it("uses the larger clear rectangle for a tall document", () => {
    const room = { bounds: box(0, 0, 1000, 800), obstacles: [box(200, 0, 1000, 100), box(200, 700, 1000, 800)] };
    const f = fitInSafeArea(room, 10, 40, levels)!;
    expect(f).toEqual({ zoom: 20, x: 0, y: 0, area: box(0, 0, 200, 800) });
  });

  it("fits exactly below 1× and returns null when there is no room", () => {
    const room = { bounds: box(0, 0, 366, 500), obstacles: [] };
    const f = fitInSafeArea(room, 1500, 900, levels)!;
    expect(f.zoom).toBeGreaterThan(0.24);
    expect(f.zoom).toBeLessThan(0.245);
    expect(fitInSafeArea({ bounds: box(0, 0, 0, 0), obstacles: [] }, 8, 8, levels)).toBeNull();
  });
});
