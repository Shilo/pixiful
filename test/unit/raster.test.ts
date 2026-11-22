import { describe, expect, it } from "vitest";
import { PixelBuffer, brushFootprint, ellipse, floodFill, linePoints, rectangle, rgba, snapLine } from "../../src/core/index.js";

const collect = (fn: (plot: (x: number, y: number) => void) => void) => {
  const pts = new Set<string>();
  fn((x, y) => pts.add(`${x},${y}`));
  return pts;
};

describe("line", () => {
  it("includes both endpoints and has no gaps", () => {
    const pts = linePoints(0, 0, 7, 3);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts.at(-1)).toEqual([7, 3]);
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]!;
      const [bx, by] = pts[i]!;
      expect(Math.max(Math.abs(ax - bx), Math.abs(ay - by))).toBe(1);
    }
    expect(pts.length).toBe(8);
  });
  it("is a single point when start equals end", () => {
    expect(linePoints(3, 3, 3, 3)).toEqual([[3, 3]]);
  });
  it("snaps to 0/45/90 degrees", () => {
    expect(snapLine(0, 0, 10, 2)).toEqual([10, 0]);
    expect(snapLine(0, 0, 1, 10)).toEqual([0, 10]);
    expect(snapLine(0, 0, 6, -5)).toEqual([6, -6]);
  });
});

describe("rectangle", () => {
  it("outlines a 3x3 box with 8 pixels and fills with 9", () => {
    expect(collect((p) => rectangle(0, 0, 2, 2, false, p)).size).toBe(8);
    expect(collect((p) => rectangle(2, 2, 0, 0, true, p)).size).toBe(9);
  });
});

describe("ellipse", () => {
  it("stays inside its bounding box and touches all four sides", () => {
    const sizes: Array<[number, number]> = [[1, 1], [2, 2], [5, 3], [8, 8], [9, 4], [16, 7]];
    for (const [w, h] of sizes) {
      const pts = collect((p) => ellipse(0, 0, w - 1, h - 1, false, p));
      const xs = [...pts].map((s) => Number(s.split(",")[0]));
      const ys = [...pts].map((s) => Number(s.split(",")[1]));
      expect(Math.min(...xs)).toBe(0);
      expect(Math.max(...xs)).toBe(w - 1);
      expect(Math.min(...ys)).toBe(0);
      expect(Math.max(...ys)).toBe(h - 1);
    }
  });
  it("is symmetric", () => {
    const pts = collect((p) => ellipse(0, 0, 10, 6, false, p));
    for (const s of pts) {
      const [x, y] = s.split(",").map(Number) as [number, number];
      expect(pts.has(`${10 - x},${y}`)).toBe(true);
      expect(pts.has(`${x},${6 - y}`)).toBe(true);
    }
  });
  it("filled ellipse contains its outline", () => {
    const outline = collect((p) => ellipse(0, 0, 9, 9, false, p));
    const filled = collect((p) => ellipse(0, 0, 9, 9, true, p));
    for (const s of outline) expect(filled.has(s)).toBe(true);
    expect(filled.size).toBeGreaterThan(outline.size);
  });
});

describe("brushFootprint", () => {
  it("size 1 is a single pixel at the origin", () => {
    expect(brushFootprint(1, "square")).toEqual([[0, 0]]);
  });
  it("square brush covers size^2 pixels", () => {
    expect(brushFootprint(4, "square").length).toBe(16);
  });
  it("round brush is smaller than square for larger sizes and symmetric", () => {
    const r = brushFootprint(7, "round");
    expect(r.length).toBeLessThan(49);
    const set = new Set(r.map(([x, y]) => `${x},${y}`));
    for (const [x, y] of r) expect(set.has(`${-x},${-y}`)).toBe(true);
  });
});

describe("floodFill", () => {
  const red = rgba(255, 0, 0);
  const blue = rgba(0, 0, 255);
  it("fills a bounded region only", () => {
    const b = new PixelBuffer(5, 5);
    for (let y = 0; y < 5; y++) b.set(2, y, red);
    const rect = floodFill(b, 0, 0, blue);
    expect(rect).toEqual({ x: 0, y: 0, w: 2, h: 5 });
    expect(b.get(1, 4)).toBe(blue);
    expect(b.get(3, 0)).toBe(0);
    expect(b.get(2, 2)).toBe(red);
  });
  it("does not leak through diagonal gaps (4-connectivity)", () => {
    const b = new PixelBuffer(3, 3);
    b.set(1, 0, red);
    b.set(0, 1, red);
    floodFill(b, 0, 0, blue);
    expect(b.get(0, 0)).toBe(blue);
    expect(b.get(2, 2)).toBe(0);
  });
  it("global mode replaces every matching pixel", () => {
    const b = new PixelBuffer(4, 1);
    b.set(1, 0, red);
    b.set(3, 0, red);
    floodFill(b, 1, 0, blue, { global: true });
    expect([...b.data]).toEqual([0, blue, 0, blue]);
  });
  it("respects a mask", () => {
    const b = new PixelBuffer(4, 1);
    floodFill(b, 0, 0, blue, { mask: new Uint8Array([1, 1, 0, 1]) });
    expect([...b.data]).toEqual([blue, blue, 0, 0]);
  });
  it("returns null when colour already matches", () => {
    expect(floodFill(new PixelBuffer(2, 2), 0, 0, 0)).toBeNull();
  });
});
