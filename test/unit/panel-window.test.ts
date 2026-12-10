import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dock, dockInward, dockScrollable, padded } from "../../src/ui/dock.js";
import { freeEdges, lazyHandleDrag, PANEL_PREFS_KEY, readPanelPrefs, writePanelPrefs } from "../../src/ui/panel-window.js";
import { dropZone, nearestDock } from "../../src/ui/panel-drag.js";

const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });

describe("panel preferences", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps each panel's size, dock and overlay apart, and forgets a field set to undefined", () => {
    writePanelPrefs("layers", { width: 240.4, height: 300 });
    writePanelPrefs("timeline", { dock: "top" });
    writePanelPrefs("layers", { overlay: true });
    expect(readPanelPrefs("layers")).toEqual({ width: 240, height: 300, overlay: true });
    expect(readPanelPrefs("timeline")).toEqual({ dock: "top" });
    writePanelPrefs("layers", { width: undefined, height: undefined, overlay: undefined });
    expect(readPanelPrefs("layers")).toEqual({});
    expect(JSON.parse(store.get(PANEL_PREFS_KEY)!)).toEqual({ timeline: { dock: "top" } });
    writePanelPrefs("timeline", { dock: undefined });
    // Nothing left to remember: the entry goes.
    expect(store.has(PANEL_PREFS_KEY)).toBe(false);
  });

  it("reads malformed or foreign values as no preference", () => {
    store.set(PANEL_PREFS_KEY, JSON.stringify({ layers: { width: -5, height: "tall", dock: "middle", overlay: "yes" }, other: 3 }));
    expect(readPanelPrefs("layers")).toEqual({});
    expect(readPanelPrefs("other")).toEqual({});
    store.set(PANEL_PREFS_KEY, "{not json");
    expect(readPanelPrefs("layers")).toEqual({});
    // A write over a broken entry starts again rather than failing.
    writePanelPrefs("layers", { width: 200 });
    expect(readPanelPrefs("layers")).toEqual({ width: 200 });
  });

  it("works for the page when storage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => { throw new Error("blocked"); },
    });
    expect(readPanelPrefs("layers")).toEqual({});
    expect(() => writePanelPrefs("layers", { width: 200 })).not.toThrow();
  });
});

describe("panel windows", () => {
  it("resize from the edges facing away from their dock", () => {
    expect(freeEdges("right")).toEqual(["left", "bottom"]);
    expect(freeEdges("left")).toEqual(["right", "bottom"]);
    expect(freeEdges("top")).toEqual(["left", "bottom"]);
    expect(freeEdges("bottom")).toEqual(["left", "top"]);
  });
});

describe("panel docks", () => {
  const bounds = box(12, 12, 1268, 788);

  it("docks a side panel beside a left tool rail, at its own lane", () => {
    const rail = padded(box(12, 220, 56, 580), 8);
    const lead = padded(box(12, 12, 136, 56), 8);
    const room = { bounds, obstacles: [rail, lead] };
    const placed = dockScrollable(room, { width: 208, height: 300 }, 100, bounds.y0, "left", 56 + 8);
    expect(placed?.rect.x0).toBe(64);
    // Below the top-left bar, and as tall as it asked: nothing below it in that lane.
    expect(placed?.rect.y0).toBe(64);
    expect(placed!.rect.y1 - placed!.rect.y0).toBe(300);
    // At the edge itself the rail is in the way: only the room above the rail is left.
    const atEdge = dockScrollable(room, { width: 208, height: 300 }, 100, bounds.y0, "left");
    expect(atEdge!.maxHeight).toBeLessThan(300);
  });

  it("steps a top bar below the top row when that row is full", () => {
    const top = [padded(box(12, 12, 400, 56), 8), padded(box(420, 12, 860, 56), 8), padded(box(880, 12, 1268, 56), 8)];
    const strip = { width: 500, height: 44 };
    expect(dock({ bounds, obstacles: top }, strip, "top", 640)).toBeNull();
    const placed = dockInward({ bounds, obstacles: top }, strip, "top", 640);
    expect(placed).toEqual(box(390, 64, 890, 108));
    // With room in the top row, it stays there.
    expect(dockInward({ bounds, obstacles: [] }, strip, "top", 640)).toEqual(box(390, 12, 890, 56));
  });

  it("drops on the zone nearest the pointer, and keeps the current dock on a tie", () => {
    const zones = new Map([["left", dropZone(bounds, "left", 208, 300)], ["right", dropZone(bounds, "right", 208, 300)]] as const);
    expect(zones.get("left")).toEqual(box(12, 12, 220, 788));
    expect(nearestDock(zones, "right", 100, 400)).toBe("left");
    expect(nearestDock(zones, "right", 1200, 400)).toBe("right");
    expect(nearestDock(zones, "left", 640, 400)).toBe("left");
    expect(nearestDock(zones, "right", 640, 400)).toBe("right");
    const strips = new Map([["bottom", dropZone(bounds, "bottom", 500, 44)], ["top", dropZone(bounds, "top", 500, 44)]] as const);
    expect(strips.get("top")).toEqual(box(390, 12, 890, 56));
    expect(nearestDock(strips, "bottom", 640, 120)).toBe("top");
  });
});

describe("lazyHandleDrag", () => {
  const recorder = () => {
    const calls: string[] = [];
    return { calls, motion: { start: (x: number, y: number) => void calls.push(`start ${x},${y}`), move: (x: number, y: number) => void calls.push(`move ${x},${y}`), end: (c: boolean) => void calls.push(`end ${c}`) } };
  };

  it("loads once on the first press and replays what the pointer did meanwhile", async () => {
    const { calls, motion } = recorder();
    const load = vi.fn(() => Promise.resolve(motion));
    const drag = lazyHandleDrag(() => true, load);
    drag.prepare!();
    drag.start(1, 2);
    drag.move(3, 4);
    drag.move(5, 6);
    drag.end(true);
    expect(calls).toEqual([]);
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(["start 1,2", "move 5,6", "end true"]);
    drag.prepare!();
    drag.start(7, 8);
    drag.end(false);
    expect(load).toHaveBeenCalledTimes(1);
    expect(calls.slice(3)).toEqual(["start 7,8", "end false"]);
  });

  it("drops a drag whose code failed to load and tries again on the next press", async () => {
    const { calls, motion } = recorder();
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(motion);
    const drag = lazyHandleDrag(() => true, load);
    drag.start(1, 1);
    drag.end(true);
    await new Promise((r) => setTimeout(r));
    expect(calls).toEqual([]);
    drag.start(2, 2);
    await new Promise((r) => setTimeout(r));
    expect(load).toHaveBeenCalledTimes(2);
    expect(calls).toEqual(["start 2,2"]);
  });
});
