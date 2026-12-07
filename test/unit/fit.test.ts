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
      for (const area of [findSafeArea(room)!, findSafeArea(room, { width: w, height: h })!]) {
        const f = fitInArea(area, w, h);
        expect(clear(room, f.x, f.y, w * f.zoom, h * f.zoom)).toBe(true);
      }
    }
  });

  it("picks the rectangle each document's shape fits largest in", () => {
    const room = { bounds: box(0, 0, 1000, 800), obstacles: [box(200, 0, 1000, 100), box(200, 700, 1000, 800)] };
    expect(findSafeArea(room)).toEqual(box(0, 100, 1000, 700));
    const tall = findSafeArea(room, { width: 10, height: 40 })!;
    expect(tall).toEqual(box(0, 0, 200, 800));
    expect(fitInArea(tall, 10, 40)).toEqual({ zoom: 20, x: 0, y: 0 });
    const wide = findSafeArea(room, { width: 40, height: 10 })!;
    expect(wide).toEqual(box(0, 100, 1000, 700));
    expect(fitInArea(wide, 40, 10)).toEqual({ zoom: 25, x: 0, y: 275 });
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
    const target = { width: 32, height: 32, center, pixel: d };
    const area = findSafeArea(room, target)!;
    expect(fitScale(area, 32, 32)).toBe(4.5);
    expect(positionInArea(area, 144, 144, center)).toEqual({ x: 248, y: 128 });
    // Measured in device px without the ratio, 2 px is only 1 CSS px, so the larger fit still wins.
    expect(fitScale(findSafeArea(room, { ...target, pixel: undefined })!, 32, 32)).toBe(146 / 32);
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

  /** The largest fit over every rectangle between room and obstacle edges, by brute force. */
  const bruteMaxScale = (room: FitRoom, w: number, h: number, snap = (s: number) => s) => {
    const { bounds: bb, obstacles } = room;
    const xs = [...new Set([bb.x0, bb.x1, ...obstacles.flatMap((o) => [o.x0, o.x1])])].filter((x) => x >= bb.x0 && x <= bb.x1).sort((p, q) => p - q);
    const ys = [...new Set([bb.y0, bb.y1, ...obstacles.flatMap((o) => [o.y0, o.y1])])].filter((y) => y >= bb.y0 && y <= bb.y1).sort((p, q) => p - q);
    let max = 0;
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) for (let k = 0; k < ys.length; k++) for (let l = k + 1; l < ys.length; l++) {
      const r = box(xs[i]!, ys[k]!, xs[j]!, ys[l]!);
      if (obstacles.some((o) => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0)) continue;
      max = Math.max(max, snap(fitScale(r, w, h)));
    }
    return max;
  };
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

  /** How far below the largest a centered fit may settle: 0.5%, or a pixel for tiny artwork. */
  const nearLoss = (max: number, w: number, h: number) => Math.max(1 / Math.max(w, h), max * 0.005);

  it("fits within 0.5% of the true largest fit and never overlaps, across random rooms", () => {
    randomRooms(400, (room, w, h, center) => {
      const chosen = findSafeArea(room, { width: w, height: h, center });
      const max = bruteMaxScale(room, w, h);
      expect(chosen === null).toBe(max === 0);
      if (!chosen) return;
      expect(max - fitScale(chosen, w, h)).toBeLessThan(nearLoss(max, w, h));
      const f = fitInArea(chosen, w, h);
      // Fit ratios can multiply back to a hair past an exact edge, as the viewport allows for.
      expect(clear(room, f.x, f.y, w * f.zoom - 1e-7, h * f.zoom - 1e-7)).toBe(true);
    });
  });

  it("finds the largest whole-pixel fit when the scale is floored", () => {
    const floor = (s: number) => (s >= 1 ? Math.floor(s) : s);
    randomRooms(200, (room, w, h, center) => {
      const chosen = findSafeArea(room, { width: w, height: h, center, snap: floor });
      const max = bruteMaxScale(room, w, h, floor);
      expect(chosen === null).toBe(max === 0);
      if (chosen) expect(floor(fitScale(chosen, w, h))).toBe(max);
    });
    // 399× nearer the center must not beat 400×: whole-pixel fits tie only when equal.
    const wall = { bounds: box(0, 0, 800, 400), obstacles: [box(400, 0, 401, 400)] };
    expect(floor(fitScale(findSafeArea(wall, { width: 1, height: 1, center: { x: 700, y: 200 }, snap: floor })!, 1, 1))).toBe(400);
    // A rectangle with an exact fit of 26.5 must not beat one with an exact 27.
    const room = { bounds: box(0, 0, 364, 1106), obstacles: [box(216, 498, 364, 518), box(184, 1034, 364, 1106), box(292, 66, 364, 126), box(4, 932, 364, 1106), box(180, 784, 364, 916)] };
    expect(floor(fitScale(findSafeArea(room, { width: 8, height: 24, snap: floor })!, 8, 24))).toBe(27);
  });

  it("leaves the fit alone when an obstacle appears that does not touch the artwork", () => {
    let unchanged = 0;
    let eligible = 0;
    let nearTies = 0;
    randomRooms(3000, (room, w, h, center, rand) => {
      const before = findSafeArea(room, { width: w, height: h, center });
      if (!before) return;
      const zoom = fitScale(before, w, h);
      // Near-tie rooms (a smaller, more centered fit chosen) are the only ones the rule may move.
      const nearTie = bruteMaxScale(room, w, h) > zoom;
      const at = positionInArea(before, w * zoom, h * zoom, center);
      const art = box(at.x, at.y, at.x + w * zoom, at.y + h * zoom);
      // Cut near-tie rooms several times so some cut removes the larger fit.
      for (let cut = 0; cut < (nearTie ? 40 : 1); cut++) {
        const x0 = rand(room.bounds.x1);
        const y0 = rand(room.bounds.y1);
        const extra = box(x0, y0, x0 + 10 + rand(300), y0 + 10 + rand(200));
        if (extra.x0 < art.x1 && extra.x1 > art.x0 && extra.y0 < art.y1 && extra.y1 > art.y0) continue;
        eligible++;
        if (nearTie) nearTies++;
        const after = findSafeArea({ ...room, obstacles: [...room.obstacles, extra] }, { width: w, height: h, center })!;
        const zoomAfter = fitScale(after, w, h);
        // Never smaller beyond a near-tie, and a near-tie only settles nearer the center.
        expect(zoom - zoomAfter).toBeLessThan(nearLoss(zoom, w, h));
        const atAfter = positionInArea(after, w * zoomAfter, h * zoomAfter, center);
        const off = (p: { x: number; y: number }, z: number) => Math.hypot(p.x + (w * z) / 2 - center.x, p.y + (h * z) / 2 - center.y);
        if (zoomAfter === zoom && atAfter.x === at.x && atAfter.y === at.y) unchanged++;
        else expect(off(atAfter, zoomAfter)).toBeLessThan(off(at, zoom));
      }
    });
    expect(nearTies).toBeGreaterThan(0);
    // Only a near-tie may move it; that is rare.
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
