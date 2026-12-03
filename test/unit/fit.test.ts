import { describe, expect, it } from "vitest";
import { fitInRoom, fitLevels, place, type FitRoom } from "../../src/ui/fit.js";

const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });
const clear = (room: FitRoom, x: number, y: number, w: number, h: number) =>
  x >= room.bounds.x0 && y >= room.bounds.y0 && x + w <= room.bounds.x1 && y + h <= room.bounds.y1
  && room.obstacles.every((o) => !(x < o.x1 && x + w > o.x0 && y < o.y1 && y + h > o.y0));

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

describe("fitInRoom", () => {
  const levels = fitLevels(40);

  it("uses any whole zoom, not only the zoom presets", () => {
    // 32 px fits 21 times into 680, where the presets would stop at 20.
    const room = { bounds: box(0, 0, 1000, 680), obstacles: [] };
    expect(fitInRoom(room, 32, 32, levels, 500, 340)?.zoom).toBe(21);
  });

  it("on a whole device pixel ratio, fits whole CSS zooms so pixels land on CSS pixels", () => {
    expect(fitLevels(9, 2)).toEqual([2, 4, 6, 8]);
    // 2 dppx: 32 px fits 23.5 times into 1504 device px; the fit takes 23 (46 device px), not 47.
    const room = { bounds: box(0, 0, 1504, 1504), obstacles: [] };
    expect(fitInRoom(room, 32, 32, fitLevels(80, 2), 752, 752)?.zoom).toBe(46);
  });

  it("uses the room beside a group instead of a whole band", () => {
    // A panel in the top right corner does not shrink an artwork centred clear of it.
    const room = { bounds: box(0, 0, 1000, 700), obstacles: [box(900, 0, 1000, 200)] };
    const free = fitInRoom({ ...room, obstacles: [] }, 32, 32, levels, 500, 350)!;
    const withPanel = fitInRoom(room, 32, 32, levels, 500, 350)!;
    expect(withPanel).toEqual(free);
  });

  it("never overlaps an obstacle", () => {
    const room = { bounds: box(12, 12, 1268, 788), obstacles: [box(4, 228, 74, 573), box(426, 652, 854, 796), box(513, 4, 767, 64), box(4, 4, 134, 64), box(959, 4, 1276, 64)] };
    for (const [w, h] of [[32, 32], [64, 32], [16, 64], [400, 240], [1500, 900]] as const) {
      const f = fitInRoom(room, w, h, levels, 640, 400)!;
      expect(clear(room, f.x, f.y, Math.ceil(w * f.zoom), Math.ceil(h * f.zoom))).toBe(true);
    }
  });

  it("prefers a centred fit over a slightly larger one pushed far aside", () => {
    // Full height only between the left edge and a block in the middle of the top and bottom.
    const room = { bounds: box(0, 0, 1000, 800), obstacles: [box(200, 0, 1000, 100), box(200, 700, 1000, 800)] };
    const f = fitInRoom(room, 10, 40, levels, 500, 400)!;
    expect(f.zoom).toBe(15); // 600 tall in the middle band, not 20 squeezed against the left edge
    expect(f.x + 75).toBe(500);
  });

  it("a group that opens clear of the artwork never moves or resizes it", () => {
    // Review counterexample: a lane on the left, bands in the middle; then a group opens top left.
    const base = { bounds: box(0, 0, 1000, 800), obstacles: [box(200, 0, 525, 120), box(200, 680, 525, 800), box(525, 0, 1000, 100), box(525, 700, 1000, 800)] };
    const before = fitInRoom(base, 10, 40, levels, 500, 400)!;
    const after = fitInRoom({ ...base, obstacles: [...base.obstacles, box(0, 0, 200, 80)] }, 10, 40, levels, 500, 400)!;
    expect(after).toEqual(before);
    // Second review counterexample: rounding the ideal origin made scores rise when a group was added.
    const small = { bounds: box(0, 0, 17, 51), obstacles: [box(9, 16, 11, 27), box(0, 42, 5, 49), box(7, 38, 10, 46)] };
    const s0 = fitInRoom(small, 1, 7, levels, 8.5, 25.5)!;
    expect(fitInRoom({ ...small, obstacles: [...small.obstacles, box(13, 17, 17, 33)] }, 1, 7, levels, 8.5, 25.5)).toEqual(s0);
    // The same holds for any room: random groups, then one more that misses the fitted artwork.
    let seed = 7;
    const rand = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * n;
    for (let t = 0; t < 300; t++) {
      const obstacles = Array.from({ length: 1 + Math.floor(rand(5)) }, () => {
        const x = rand(900), y = rand(700);
        return box(Math.round(x), Math.round(y), Math.round(x + 20 + rand(300)), Math.round(y + 20 + rand(200)));
      });
      const room = { bounds: box(0, 0, 1000, 800), obstacles };
      const [w, h] = ([[32, 32], [64, 32], [10, 40], [300, 200]] as const)[t % 4]!;
      const fit = fitInRoom(room, w, h, levels, 500, 400);
      if (!fit) continue;
      const x = Math.round(rand(950)), y = Math.round(rand(750));
      const extra = box(x, y, x + 10 + Math.round(rand(200)), y + 10 + Math.round(rand(200)));
      const fw = Math.ceil(w * fit.zoom), fh = Math.ceil(h * fit.zoom);
      if (fit.x < extra.x1 && fit.x + fw > extra.x0 && fit.y < extra.y1 && fit.y + fh > extra.y0) continue;
      expect(fitInRoom({ ...room, obstacles: [...obstacles, extra] }, w, h, levels, 500, 400)).toEqual(fit);
    }
  });

  it("fits exactly below 1× and returns null when there is no room", () => {
    const room = { bounds: box(0, 0, 366, 500), obstacles: [] };
    const f = fitInRoom(room, 1500, 900, levels, 183, 250)!;
    expect(f.zoom).toBeGreaterThan(0.24);
    expect(f.zoom).toBeLessThan(0.245);
    expect(fitInRoom({ bounds: box(0, 0, 0, 0), obstacles: [] }, 8, 8, levels, 0, 0)).toBeNull();
  });
});
