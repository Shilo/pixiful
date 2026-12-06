import { describe, expect, it } from "vitest";
import { findSafeArea, fitInArea, fitScale, place, positionInArea, type Box, type FitRoom } from "../../src/ui/fit.js";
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
      for (const area of [findSafeArea(room)!, findSafeArea(room, { width: w, height: h })!]) {
        const f = fitInArea(area, w, h);
        expect(clear(room, f.x, f.y, w * f.zoom, h * f.zoom)).toBe(true);
      }
    }
  });

  it("fits each shape largest among the rectangles around the center, never in a taller strip beside it", () => {
    const room = { bounds: box(0, 0, 1000, 800), obstacles: [box(200, 0, 1000, 100), box(200, 700, 1000, 800)] };
    expect(findSafeArea(room)).toEqual(box(0, 100, 1000, 700));
    // The strip left of the bars would fit tall artwork larger, but it does not reach the center.
    const tall = findSafeArea(room, { width: 10, height: 40 })!;
    expect(tall).toEqual(box(0, 100, 1000, 700));
    expect(fitScale(tall, 10, 40)).toBe(15);
    expect(positionInArea(tall, 150, 600)).toEqual({ x: 425, y: 100 });
    const wide = findSafeArea(room, { width: 40, height: 10 })!;
    expect(wide).toEqual(box(0, 100, 1000, 700));
    expect(fitInArea(wide, 40, 10)).toEqual({ zoom: 25, x: 0, y: 275 });
    // With the preferred center inside the strip, the strip is around it.
    expect(findSafeArea(room, { width: 10, height: 40, center: { x: 100, y: 400 } })).toEqual(box(0, 0, 200, 800));
  });

  it("skips a sliver around the center for the usable room nearest it", () => {
    // Bars above and below the center leave a 10 px band through it; beside them the room is full height.
    const room = { bounds: box(0, 0, 1000, 200), obstacles: [box(400, 0, 600, 95), box(400, 105, 600, 200)] };
    const center = { x: 500, y: 100 };
    const area = findSafeArea(room, { width: 32, height: 32, center, minimum: 48 })!;
    expect(fitScale(area, 32, 32) * 32).toBe(200);
    // Right beside the bars, as near the center as the room allows.
    const at = positionInArea(area, 200, 200, center);
    expect(at.x === 200 || at.x === 600).toBe(true);
    // A 48 px band would be drawable, but under half the size the room beside the bars allows.
    const tight = { bounds: box(0, 0, 1000, 200), obstacles: [box(400, 0, 600, 76), box(400, 124, 600, 200)] };
    expect(fitScale(findSafeArea(tight, { width: 32, height: 32, center, minimum: 48 })!, 32, 32) * 32).toBe(200);
    // At over half, the band around the center wins.
    const roomy = { bounds: box(0, 0, 1000, 200), obstacles: [box(400, 0, 600, 40), box(400, 160, 600, 200)] };
    const band = findSafeArea(roomy, { width: 32, height: 32, center, minimum: 48 })!;
    expect(fitScale(band, 32, 32) * 32).toBe(120);
    expect(positionInArea(band, 120, 120, center)).toEqual({ x: 440, y: 40 });
    // When nothing is usable, the largest room nearest the center is still used.
    const low = { bounds: box(0, 0, 1000, 40), obstacles: [box(400, 0, 600, 15), box(400, 25, 600, 40)] };
    expect(fitScale(findSafeArea(low, { width: 32, height: 32, center: { x: 500, y: 20 }, minimum: 48 })!, 32, 32) * 32).toBe(40);
  });

  it("trades size for centering smoothly, so a panel moving a pixel never throws the artwork across the window", () => {
    // Both rectangles contain the center: a column fits 146 px pinned 67 px left, a band 144 px centered.
    const room = { bounds: box(0, 0, 600, 400), obstacles: [box(0, 0, 160, 128), box(306, 0, 600, 128), box(0, 272, 160, 400), box(306, 272, 600, 400)] };
    expect(fitScale(findSafeArea(room, { width: 32, height: 32, center: { x: 300, y: 200 } })!, 32, 32) * 32).toBe(144);
    // A panel 1 px lower makes the rectangle left of it 0.2% larger but 461 px off; the artwork stays put.
    const center = { x: 960, y: 160 };
    const fit = (y0: number) => {
      const area = findSafeArea({ bounds: box(0, 0, 1920, 320), obstacles: [box(998, y0, 1331, 291), box(1541, 75, 1590, 201)] }, { width: 64, height: 16, center })!;
      const zoom = fitScale(area, 64, 16);
      return positionInArea(area, 64 * zoom, 16 * zoom, center);
    };
    expect(Math.abs(fit(248).x - fit(249).x)).toBeLessThan(10);
  });

  it("counts a rectangle only when it fits half the largest fit or a quarter of the room, at least the minimum, and is maximal", () => {
    // A 40 px band through the center is over half the 60 px room beside the bars, but under the 48 px minimum.
    const bars = { bounds: box(0, 0, 1000, 60), obstacles: [box(0, 0, 940, 10), box(0, 50, 940, 60)] };
    expect(findSafeArea(bars, { width: 32, height: 32, center: { x: 500, y: 30 }, minimum: 48 })).toEqual(box(940, 0, 1000, 60));
    expect(findSafeArea(bars, { width: 32, height: 32, center: { x: 500, y: 30 } })).toEqual(box(0, 10, 1000, 50));
    // A 24 px band is under half the 50 px fit beside it and under a quarter of the 100 px room.
    const half = { bounds: box(0, 0, 100, 100), obstacles: [box(0, 0, 50, 38), box(0, 62, 50, 100)] };
    expect(findSafeArea(half, { width: 32, height: 32, center: { x: 25, y: 50 } })).toEqual(box(50, 0, 100, 100));
    // The full-width rectangle above a panel, not the part of it that starts at the panel's left edge.
    const part = { bounds: box(0, 0, 78, 100), obstacles: [box(15, 82, 109, 164)] };
    expect(findSafeArea(part, { width: 8, height: 7, center: { x: 35, y: 88 } })).toEqual(box(0, 0, 78, 82));
    const mirrored = { bounds: box(0, 0, 78, 100), obstacles: [box(-31, 82, 63, 164)] };
    expect(findSafeArea(mirrored, { width: 8, height: 7, center: { x: 43, y: 88 } })).toEqual(box(0, 0, 78, 82));
  });

  it("keeps artwork centered between bars at the top and bottom however much taller the room beside them is", () => {
    // Bars over the middle leave a 192 px band through the center; beside them the room is 400 px tall.
    const room = { bounds: box(0, 0, 1920, 400), obstacles: [box(400, 0, 1520, 104), box(400, 296, 1520, 400)] };
    const center = { x: 960, y: 200 };
    for (const [w, h] of [[32, 64], [1, 1], [4, 256]] as const) {
      const area = findSafeArea(room, { width: w, height: h, center, minimum: 48 })!;
      const zoom = fitScale(area, w, h);
      const at = positionInArea(area, w * zoom, h * zoom, center);
      expect(Math.hypot(at.x + (w * zoom) / 2 - center.x, at.y + (h * zoom) / 2 - center.y)).toBeLessThan(1);
    }
  });

  it("takes a fit beside the center only when it is larger and lands nearer the center too", () => {
    // A sheet ends 3 px below the center: left of it, wide artwork covers the center pinned 245 px off;
    // the band under it misses the center by 3 px but fits it larger, 101.5 px off.
    const room = { bounds: box(0, 0, 1000, 400), obstacles: [box(510, 0, 1000, 203)] };
    const center = { x: 500, y: 200 };
    expect(findSafeArea(room, { width: 64, height: 16, center })).toEqual(box(0, 203, 1000, 400));
    // Tall artwork would land farther out in that band (larger or not), so it stays left of the sheet.
    expect(findSafeArea(room, { width: 16, height: 64, center })).toEqual(box(0, 0, 510, 400));
  });

  it("under a panel, puts the artwork nearest the center rather than beside the nearest edge", () => {
    // Below the panel is both larger and nearer for the artwork than the narrower room left of it.
    const room = { bounds: box(0, 0, 991, 404), obstacles: [box(605, 0, 950, 284)] };
    const area = findSafeArea(room, { width: 41, height: 4, center: { x: 734, y: 34 } })!;
    expect(area).toEqual(box(0, 284, 991, 404));
    // Never a far edge strip: under a centered panel, tall artwork hugs it.
    const bar = { bounds: box(0, 0, 2000, 1000), obstacles: [box(800, 300, 1200, 600)] };
    const tall = findSafeArea(bar, { width: 32, height: 64 })!;
    const zoom = fitScale(tall, 32, 64);
    const at = positionInArea(tall, 32 * zoom, 64 * zoom, { x: 1000, y: 500 });
    // Beside the panel (796 px left of it at most), full height, not at the window's edge.
    expect(64 * zoom).toBe(1000);
    expect(Math.abs(at.x + 16 * zoom - 1000)).toBeLessThan(500);
  });

  it("with the center at a panel's corner, keeps thin artwork in the band below the bars, not the taller gap between them", () => {
    // 480×400 at 2x with Layers open: the gap between the menu and the top bar runs the full height.
    const room = {
      bounds: box(24, 24, 936, 776),
      obstacles: [box(8, 8, 238, 152), box(406, 8, 952, 152), box(142, 520, 818, 664), box(8, 648, 952, 792), box(476, 136, 952, 400), box(806, 520, 952, 664)],
    };
    const center = { x: 480, y: 400 };
    const area = findSafeArea(room, { width: 16, height: 64, center, minimum: 96 })!;
    const zoom = fitScale(area, 16, 64);
    const at = positionInArea(area, 16 * zoom, 64 * zoom, center);
    expect(area.y0).toBe(152);
    expect(Math.hypot(at.x + 8 * zoom - center.x, at.y + 32 * zoom - center.y)).toBeLessThan(100);
  });

  it("keeps tall artwork centered between the top bars and the colors at 1920×951 (owner's 32×64 sprite)", () => {
    const bars = [box(4, 4, 112, 64), box(1703, 4, 1916, 64), box(850, 4, 1070, 64), box(4, 307, 64, 644)];
    const layouts = {
      colors: [...bars, box(746, 887, 1174, 947), box(1758, 887, 1916, 947)],
      timeline: [...bars, box(505, 887, 933, 947), box(929, 887, 1414, 947), box(1758, 887, 1916, 947)],
      wideLayers: [...bars, box(505, 887, 933, 947), box(1420, 56, 1916, 562), box(929, 887, 1414, 947), box(1758, 887, 1916, 947)],
    };
    const center = { x: 960, y: 475.5 };
    for (const obstacles of Object.values(layouts)) {
      const area = findSafeArea({ bounds: box(12, 12, 1908, 939), obstacles }, { width: 32, height: 64, center })!;
      const zoom = fitScale(area, 32, 64);
      // 823 px tall between the bars, not 927 px in the full-height strip beside the colors.
      expect(64 * zoom).toBe(823);
      const at = positionInArea(area, 32 * zoom, 64 * zoom, center);
      expect(Math.abs(at.x + 16 * zoom - center.x)).toBeLessThanOrEqual(0.5);
      expect(at.y).toBe(64);
    }
  });

  it("ignores a panel that grows without reaching the artwork", () => {
    // 1920×1080: rail, top bars, colors and zoom, and Layers widened toward the artwork.
    const fixed = [box(0, 370, 68, 710), box(0, 0, 200, 64), box(850, 0, 1070, 64), box(1734, 0, 1920, 64),
      box(500, 1012, 1420, 1080), box(1754, 1012, 1920, 1080)];
    const bounds = box(12, 12, 1908, 1068);
    const center = { x: 960, y: 540 };
    const fitAround = (obstacles: typeof fixed) => {
      const area = findSafeArea({ bounds, obstacles }, { width: 32, height: 32, center })!;
      const zoom = fitScale(area, 32, 32);
      return { zoom, ...positionInArea(area, 32 * zoom, 32 * zoom, center) };
    };
    const alone = fitAround(fixed);
    expect(alone).toEqual({ zoom: 948 / 32, x: 486, y: 64 });
    for (const left of [1700, 1593, 1500, 1440]) {
      expect(fitAround([...fixed, box(left, 52, 1920, 230)])).toEqual(alone);
    }
    // Reaching the artwork's column first slides it aside at full size...
    const slid = fitAround([...fixed, box(1300, 52, 1920, 230)]);
    expect(slid).toEqual({ zoom: alone.zoom, x: 352, y: 64 });
    // ...and only shrinks it once the room beside Layers is too narrow.
    const crowded = fitAround([...fixed, box(1000, 52, 1920, 230)]);
    expect(crowded).toEqual({ zoom: 932 / 32, x: 68, y: 74 });
  });

  it("keeps centered artwork over a fit that is barely larger but pinned to a panel", () => {
    // 1366×768 with Layers and Animate open: beside Layers fits 850 px against the
    // rail, below Layers fits 849.8 px centered; centered wins.
    const pad = (x: number, y: number, w: number, h: number) => box(x - 8, y - 8, x + w + 8, y + h + 8);
    const room = { bounds: box(12, 12, 1354, 756), obstacles: [pad(12, 12, 91, 44), pad(1191, 12, 163, 44), pad(581, 12, 204, 44),
      pad(12, 223, 44, 321), pad(236, 712, 412, 44), pad(922, 64, 432, 154), pad(660, 712, 469, 44), pad(1212, 712, 141, 44)] };
    const center = { x: 683, y: 384 };
    const area = findSafeArea(room, { width: 160, height: 90, center })!;
    const zoom = fitScale(area, 160, 90);
    const at = positionInArea(area, 160 * zoom, 90 * zoom, center);
    expect(Math.abs(at.x + 80 * zoom - 683)).toBeLessThanOrEqual(1);
    expect(zoom).toBeCloseTo(478 / 90, 6);
  });

  it("keeps a tall artwork centered rather than 1 CSS px taller between the top bars (iPad mini, 521×963 @2x)", () => {
    // Rounded as the workspace measures groups (whole CSS px), padded by the 8 px gap, then in device px.
    const d = 2;
    const pad = (x: number, y: number, w: number, h: number) =>
      box((Math.floor(x) - 8) * d, (Math.floor(y) - 8) * d, (Math.ceil(x + w) + 8) * d, (Math.ceil(y + h) + 8) * d);
    const room = { bounds: box(24, 24, 1018, 1902), obstacles: [pad(12, 12, 98.27, 56), pad(298, 12, 211, 56), pad(99, 767, 322, 56),
      pad(12, 831, 497, 56), pad(154, 895, 212, 56), pad(446, 895, 62.55, 56)] };
    const center = { x: 521, y: 963 };
    // Between the top bars fits 1368 px pinned to the Main menu; below them 1366 px centered.
    expect(fitScale(box(238, 24, 580, 1518), 16, 64) * 64).toBe(1368);
    const area = findSafeArea(room, { width: 16, height: 64, center })!;
    const zoom = fitScale(area, 16, 64);
    expect(zoom * 64).toBe(1366);
    const at = positionInArea(area, 16 * zoom, 64 * zoom, center);
    expect(Math.abs(at.x + 8 * zoom - center.x)).toBeLessThanOrEqual(1);
  });

  it("keeps small artwork centered rather than 1 CSS px larger between the top bars (320×200 @2x)", () => {
    const d = 2;
    const pad = (x0: number, y0: number, x1: number, y1: number) => box((x0 - 8) * d, (y0 - 8) * d, (x1 + 8) * d, (y1 + 8) * d);
    const room = { bounds: box(24, 24, 616, 376), obstacles: [pad(12, 12, 57, 56), pad(146, 12, 308, 56), pad(12, 144, 57, 188), pad(65, 144, 308, 188)] };
    const center = { x: 320, y: 200 };
    // Between the top bars fits 146 device px (1.4% more) pinned to the Main menu; below them 144 px centered.
    expect(fitScale(box(130, 24, 276, 272), 32, 32) * 32).toBe(146);
    const target = { width: 32, height: 32, center };
    const area = findSafeArea(room, target)!;
    expect(fitScale(area, 32, 32)).toBe(4.5);
    expect(positionInArea(area, 144, 144, center)).toEqual({ x: 248, y: 128 });
  });

  it("gives up no size for a centering gain under ten pixels per pixel", () => {
    // A panel far above the artwork adds a 3 px narrower rectangle whose fit lands only 1.5 px nearer.
    const room = { bounds: box(0, 0, 806, 1330), obstacles: [box(0, 0, 10, 10)] };
    const target = { width: 32, height: 32, center: { x: 628, y: 1308 } };
    const before = findSafeArea(room, target)!;
    const after = findSafeArea({ ...room, obstacles: [...room.obstacles, box(686, 206, 803, 395)] }, target)!;
    expect(fitScale(after, 32, 32)).toBe(fitScale(before, 32, 32));
    expect(positionInArea(after, 806, 806, target.center)).toEqual(positionInArea(before, 806, 806, target.center));
  });

  it("prefers the rectangle that keeps equally large artwork nearest the center", () => {
    // Both sides of the wall fit a 400 px square; the smaller one is nearer the preferred center.
    const room = { bounds: box(0, 0, 1000, 400), obstacles: [box(550, 0, 600, 400)] };
    expect(findSafeArea(room)).toEqual(box(0, 0, 550, 400));
    const area = findSafeArea(room, { width: 1, height: 1, center: { x: 700, y: 200 } })!;
    expect(area).toEqual(box(600, 0, 1000, 400));
  });

  /**
   * By brute force over every maximal free rectangle between room and obstacle
   * edges that contains the center and is usable (at least half the largest fit
   * anywhere, or a longest side of a quarter of the room's shorter side): the
   * largest fit among them, how near the center any of them lands, and the
   * lowest cost (distance plus ten per pixel of longest side), or null when none
   * qualifies and the fallback decides.
   */
  const bruteAround = (room: FitRoom, w: number, h: number, center: { x: number; y: number }, snap = (s: number) => s) => {
    const { bounds: bb, obstacles } = room;
    const xs = [...new Set([bb.x0, bb.x1, ...obstacles.flatMap((o) => [o.x0, o.x1])])].filter((x) => x >= bb.x0 && x <= bb.x1).sort((p, q) => p - q);
    const ys = [...new Set([bb.y0, bb.y1, ...obstacles.flatMap((o) => [o.y0, o.y1])])].filter((y) => y >= bb.y0 && y <= bb.y1).sort((p, q) => p - q);
    const free = (r: Box) => !obstacles.some((o) => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0);
    const longest = Math.max(w, h);
    let anywhere = 0;
    const found: { scale: number; off: number }[] = [];
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) for (let k = 0; k < ys.length; k++) for (let l = k + 1; l < ys.length; l++) {
      const r = box(xs[i]!, ys[k]!, xs[j]!, ys[l]!);
      if (!free(r)) continue;
      const scale = snap(fitScale(r, w, h));
      anywhere = Math.max(anywhere, scale);
      if (center.x < r.x0 || center.x > r.x1 || center.y < r.y0 || center.y > r.y1) continue;
      // Maximal: no side can move out to the next edge.
      if ((i > 0 && free({ ...r, x0: xs[i - 1]! })) || (j < xs.length - 1 && free({ ...r, x1: xs[j + 1]! }))
        || (k > 0 && free({ ...r, y0: ys[k - 1]! })) || (l < ys.length - 1 && free({ ...r, y1: ys[l + 1]! }))) continue;
      found.push({ scale, off: continuousOff(r, w, h, scale, center) });
    }
    const quarter = Math.min(bb.x1 - bb.x0, bb.y1 - bb.y0) / 4;
    const usable = found.filter((c) => c.scale >= anywhere * 0.5 || c.scale * longest >= quarter);
    if (!usable.length) return null;
    return {
      max: Math.max(...usable.map((c) => c.scale)),
      reach: Math.min(...usable.map((c) => c.off)),
      cost: Math.min(...usable.map((c) => c.off - 10 * c.scale * longest)),
    };
  };
  /** How far the artwork's center lands from `center` in `area`, before whole-pixel rounding. */
  const continuousOff = (area: Box, w: number, h: number, zoom: number, center: { x: number; y: number }) => {
    const along = (start: number, end: number, size: number, want: number) => Math.max(start + size / 2, Math.min(end - size / 2, want)) - want;
    return Math.hypot(along(area.x0, area.x1, w * zoom, center.x), along(area.y0, area.y1, h * zoom, center.y));
  };
  const offCenter = (area: Box, w: number, h: number, zoom: number, center: { x: number; y: number }) => {
    const at = positionInArea(area, w * zoom, h * zoom, center);
    return Math.hypot(at.x + (w * zoom) / 2 - center.x, at.y + (h * zoom) / 2 - center.y);
  };
  const holds = (area: Box, p: { x: number; y: number }) => area.x0 <= p.x && p.x <= area.x1 && area.y0 <= p.y && p.y <= area.y1;
  const randomRooms = (runs: number, each: (room: FitRoom, w: number, h: number, center: { x: number; y: number }, rand: (n: number) => number) => void) => {
    // mulberry32: exact 32-bit arithmetic, unlike a float LCG.
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
    };
    for (let run = 0; run < runs; run++) {
      const bounds = box(0, 0, 200 + rand(1800), 200 + rand(1200));
      const obstacles = Array.from({ length: 1 + rand(5) }, () => {
        const x0 = rand(bounds.x1);
        const y0 = rand(bounds.y1);
        return box(x0, y0, x0 + 20 + rand(400), y0 + 20 + rand(300));
      });
      each({ bounds, obstacles }, 1 + rand(64), 1 + rand(64), { x: rand(bounds.x1), y: rand(bounds.y1) }, rand);
    }
  };

  /** Checks the choice against the brute-force rectangles around the center. */
  const expectCentered = (room: FitRoom, chosen: Box, w: number, h: number, center: { x: number; y: number }, snap = (s: number) => s) => {
    const around = bruteAround(room, w, h, center, snap);
    if (!around) return;
    const scale = snap(fitScale(chosen, w, h));
    const off = continuousOff(chosen, w, h, scale, center);
    // The lowest cost around the center, or lower still from beside it.
    expect(off - 10 * scale * Math.max(w, h)).toBeLessThan(around.cost + 1e-6);
    // Never larger than the room around the center allows, unless landing nearer the center than any fit there.
    if (holds(chosen, center)) expect(scale).toBeLessThanOrEqual(around.max + 1e-9);
    else expect(off).toBeLessThan(around.reach + 1e-6);
  };

  it("trades size for centering at the stated rate and never overlaps, across random rooms", () => {
    randomRooms(400, (room, w, h, center) => {
      const chosen = findSafeArea(room, { width: w, height: h, center });
      if (!chosen) return;
      expectCentered(room, chosen, w, h, center);
      const f = fitInArea(chosen, w, h);
      // Fit ratios can multiply back to a hair past an exact edge, as the viewport allows for.
      expect(clear(room, f.x, f.y, w * f.zoom - 1e-7, h * f.zoom - 1e-7)).toBe(true);
    });
  });

  it("trades whole-pixel fits the same way when the scale is floored", () => {
    const floor = (s: number) => (s >= 1 ? Math.floor(s) : s);
    randomRooms(200, (room, w, h, center) => {
      const chosen = findSafeArea(room, { width: w, height: h, center, snap: floor });
      if (chosen) expectCentered(room, chosen, w, h, center, floor);
    });
    // 399× a hair nearer the center must not beat 400×.
    const step = { bounds: box(0, 0, 1000, 400), obstacles: [box(0, 0, 10, 1)] };
    expect(floor(fitScale(findSafeArea(step, { width: 1, height: 1, center: { x: 500, y: 200 }, snap: floor })!, 1, 1))).toBe(400);
    // A rectangle with an exact fit of 26.5 must not beat one with an exact 27.
    const room = { bounds: box(0, 0, 364, 1106), obstacles: [box(216, 498, 364, 518), box(184, 1034, 364, 1106), box(292, 66, 364, 126), box(4, 932, 364, 1106), box(180, 784, 364, 916)] };
    expect(floor(fitScale(findSafeArea(room, { width: 8, height: 24, snap: floor })!, 8, 24))).toBe(27);
  });

  it("leaves the fit alone when an obstacle appears that does not touch the artwork", () => {
    let unchanged = 0;
    let eligible = 0;
    randomRooms(3000, (room, w, h, center, rand) => {
      const before = findSafeArea(room, { width: w, height: h, center });
      if (!before) return;
      const zoom = fitScale(before, w, h);
      // Rooms where a smaller, more centered fit was chosen are the only ones the rule may move.
      const around = bruteAround(room, w, h, center);
      const traded = !!around && around.max > zoom;
      const at = positionInArea(before, w * zoom, h * zoom, center);
      const art = box(at.x, at.y, at.x + w * zoom, at.y + h * zoom);
      // Around the center only: elsewhere a far panel can change which fits land nearer the center.
      if (!around || !holds(before, center)) return;
      // Cut those rooms several times so some cut removes the larger fit.
      for (let cut = 0; cut < (traded ? 40 : 1); cut++) {
        const x0 = rand(room.bounds.x1);
        const y0 = rand(room.bounds.y1);
        const extra = box(x0, y0, x0 + 10 + rand(300), y0 + 10 + rand(200));
        if (extra.x0 < art.x1 && extra.x1 > art.x0 && extra.y0 < art.y1 && extra.y1 > art.y0) continue;
        eligible++;
        const after = findSafeArea({ ...room, obstacles: [...room.obstacles, extra] }, { width: w, height: h, center })!;
        if (!holds(after, center)) continue;
        const zoomAfter = fitScale(after, w, h);
        const atAfter = positionInArea(after, w * zoomAfter, h * zoomAfter, center);
        if (zoomAfter === zoom && atAfter.x === at.x && atAfter.y === at.y) { unchanged++; continue; }
        // A move only lands nearer the center, by ten pixels for each pixel of size it gives up.
        const gain = continuousOff(before, w, h, zoom, center) - continuousOff(after, w, h, zoomAfter, center);
        expect(gain).toBeGreaterThan(0);
        expect(10 * (zoom - zoomAfter) * Math.max(w, h)).toBeLessThan(gain + 1e-6);
      }
    });
    // Only a traded fit may move; that is rare.
    expect(eligible - unchanged).toBeLessThanOrEqual(eligible * 0.02);
  });

  it("trades size for centering only above ten pixels nearer per pixel given up", () => {
    // Left of a 4 px strip fits 1000 px; below it 996 px. The 1×1 artwork's side is its scale.
    const room = { bounds: box(0, 0, 1600, 1000), obstacles: [box(1000, 0, 1600, 4)] };
    const side = (cx: number) => fitScale(findSafeArea(room, { width: 1, height: 1, center: { x: cx, y: 500 } })!, 1, 1);
    // 20 px nearer for 4 px smaller (5 per pixel): the larger fit stays.
    expect(side(522)).toBe(1000);
    // 48 px nearer for 4 px smaller (12 per pixel): the centered fit wins.
    expect(side(550)).toBe(996);
  });

  it("does not trade size for a few pixels of centering, and measures centering in plain pixels", () => {
    // A top panel that only touches the artwork's gap keeps the full 684 px fit.
    const top = { bounds: box(0, 0, 684, 936), obstacles: [box(12, 2, 684, 184)] };
    expect(fitScale(findSafeArea(top, { width: 1, height: 1, center: { x: 342, y: 468 } })!, 1, 1)).toBe(684);
    // A panel sliding along the bottom never shrinks or moves a 512 px artwork it does not reach...
    const fits: string[] = [];
    for (let left = 810; left <= 836; left++) {
      const room = { bounds: box(0, 0, 1400, 700), obstacles: [box(220, 248, 322, 282), box(left, 512, left + 230, 690)] };
      const area = findSafeArea(room, { width: 32, height: 32, center: { x: 700, y: 350 } })!;
      const zoom = fitScale(area, 32, 32);
      fits.push(JSON.stringify({ zoom, ...positionInArea(area, 32 * zoom, 32 * zoom, { x: 700, y: 350 }) }));
    }
    expect(new Set(fits).size).toBe(1);
    // ...including when the room beside it would fit only a pixel or two more (513, 514 px)...
    // ...until it fits the artwork more than 0.5% larger, which wins.
    const wider = { bounds: box(0, 0, 1400, 700), obstacles: [box(220, 248, 322, 282), box(837, 512, 1067, 690)] };
    expect(fitScale(findSafeArea(wider, { width: 32, height: 32, center: { x: 700, y: 350 } })!, 32, 32) * 32).toBe(515);
  });

  it("fits exactly below 1× and returns null when there is no room", () => {
    expect(fitInArea(box(0, 0, 366, 500), 1500, 900).zoom).toBe(366 / 1500);
    expect(findSafeArea({ bounds: box(0, 0, 0, 0), obstacles: [] })).toBeNull();
  });
});
