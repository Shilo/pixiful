import { describe, expect, it } from "vitest";
import { LEVELS, ViewModel, nearestLevel } from "../../src/ui/render/view-model.js";
import { checkerCellDoc, gridReadable, makePlan, readPixelTheme, samePixels, visibleArt, type PixelTheme, type PlanInput } from "../../src/ui/render/plan.js";
import { backendChain, chooseBackend, parseRenderer, rendererOverride } from "../../src/ui/render/backend.js";
import { Canvas2DBackend } from "../../src/ui/render/canvas2d.js";

const THEME: PixelTheme = { bed: "#555", checkA: "#ccc", checkB: "#aaa", shadow: "rgba(0,0,0,0.38)", grid: "rgba(0, 0, 0, 0.18)", edge: "rgba(0, 0, 0, 0.18)" };

function model(doc = { width: 32, height: 16 }, room: ReturnType<ViewModel["room"]> | null = null) {
  const log: string[] = [];
  const vm = new ViewModel({
    doc: () => doc,
    getRoom: () => room,
    changed: () => log.push("changed"),
    reported: () => log.push("reported"),
  });
  return { vm, log };
}

describe("ViewModel", () => {
  it("rounds the pan to device pixels and maps document and device points both ways", () => {
    const { vm } = model();
    vm.zoom = 3;
    vm.originX = 10.4;
    vm.originY = -2.6;
    expect([vm.panX, vm.panY]).toEqual([10, -3]);
    expect(vm.docToDevice(2, 1)).toEqual({ x: 16, y: 0 });
    expect(vm.deviceToDoc(16, 0)).toEqual({ x: 2, y: 1 });
  });

  it("fits a document in the stage, centred, and reports once", () => {
    const { vm, log } = model({ width: 32, height: 16 });
    expect(vm.resize(800, 600, 1)).toBe(true);
    expect(vm.zoom).toBe(25);
    expect(vm.panX).toBe(0);
    expect(vm.panY).toBe(100);
    expect(vm.userAdjusted).toBe(false);
    expect(log).toEqual(["changed", "reported"]);
    expect(vm.resize(800, 600, 1)).toBe(false);
  });

  it("fits to whole pixels on request", () => {
    const { vm } = model({ width: 30, height: 30 });
    vm.resize(100, 100, 1);
    expect(vm.zoom).toBeCloseTo(100 / 30);
    vm.fit("whole-pixels");
    expect(vm.zoom).toBe(3);
    expect(vm.fitMode).toBe("whole-pixels");
  });

  it("zooms around an anchor point and steps through the levels", () => {
    const { vm } = model({ width: 10, height: 10 });
    vm.resize(200, 200, 1);
    const before = vm.deviceToDoc(50, 70);
    expect(vm.setZoom(8, 50, 70)).toBe(true);
    const after = { x: (50 - vm.originX) / vm.zoom, y: (70 - vm.originY) / vm.zoom };
    expect(after.x).toBeCloseTo(before.x + (vm.panX - vm.originX) / 20);
    expect(vm.userAdjusted).toBe(true);
    expect(vm.setZoom(8)).toBe(false);
    expect(vm.stepLevel(1)).toBe(10);
    expect(vm.stepLevel(-1)).toBe(6);
    expect(vm.setZoom(1000)).toBe(true);
    expect(vm.zoom).toBe(LEVELS.at(-1));
  });

  it("keeps an adjusted view's centre and rescales its zoom when the device pixel ratio changes", () => {
    const { vm } = model({ width: 10, height: 10 });
    vm.resize(200, 200, 1);
    vm.setZoom(4);
    vm.panBy(10, 0);
    const centre = vm.deviceToDoc(100, 100);
    vm.resize(400, 400, 2);
    expect(vm.zoom).toBe(8);
    const after = vm.deviceToDoc(200, 200);
    expect(after.x).toBeCloseTo(centre.x, 0);
    expect(after.y).toBeCloseTo(centre.y, 0);
  });

  it("round-trips getView and setView across device pixel ratios", () => {
    const { vm } = model();
    vm.resize(300, 200, 1);
    vm.setZoom(4);
    vm.panBy(5, 7);
    const saved = vm.getView();
    vm.resize(600, 400, 2);
    vm.setView(saved);
    expect(vm.zoom).toBe(8);
    expect(vm.originX).toBe(saved.panX * 2);
  });

  it("reports only the first manual pan", () => {
    const { vm, log } = model();
    vm.resize(100, 100, 1);
    log.length = 0;
    vm.panBy(1, 0);
    vm.panBy(1, 0);
    expect(log).toEqual(["changed", "reported", "changed"]);
  });

  it("rounds the room inward and obstacles outward, in device pixels, clear of rulers", () => {
    const { vm } = model({ width: 8, height: 8 }, { bounds: { x0: 0.4, y0: 0.6, x1: 99.5, y1: 99.5 }, obstacles: [{ x0: 10.2, y0: 10.2, x1: 20.2, y1: 20.2 }] });
    vm.resize(200, 200, 2);
    vm.showRulers = true;
    const r = vm.room();
    expect(r.bounds).toEqual({ x0: 52, y0: 36, x1: 199, y1: 199 });
    expect(r.obstacles[0]).toEqual({ x0: 20, y0: 20, x1: 41, y1: 41 });
  });

  it("picks the nearest zoom level on a log scale", () => {
    expect(nearestLevel(2.6)).toBe(3);
    expect(nearestLevel(0.2)).toBe(0.25);
    expect(nearestLevel(1.4)).toBe(1);
  });
});

const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  width: 800, height: 600, dpr: 1, zoom: 8, panX: 10, panY: 20, docWidth: 32, docHeight: 32, grid: false, onion: false, theme: THEME, ...over,
});

describe("FramePlan", () => {
  it("sizes checker cells in whole document pixels, at least 8 CSS px", () => {
    expect(checkerCellDoc(64, 64, 8, 1)).toBe(8);
    expect(checkerCellDoc(64, 64, 0.5, 1)).toBe(16);
    expect(checkerCellDoc(4, 4, 1, 2)).toBe(16);
    expect(makePlan(input({ zoom: 2 })).checkerCell).toBe(16);
  });

  it("shows the grid only when it is on and readable", () => {
    expect(gridReadable(6, 1)).toBe(true);
    expect(gridReadable(6, 2)).toBe(false);
    expect(gridReadable(9, 2)).toBe(true);
    expect(makePlan(input({ grid: true, zoom: 4 })).grid).toBe(false);
    expect(makePlan(input({ grid: true, zoom: 8 })).grid).toBe(true);
  });

  it("clips the visible artwork to the canvas", () => {
    expect(visibleArt(makePlan(input({ panX: -40, panY: 590 })))).toEqual({ x0: 0, y0: 590, x1: 216, y1: 600 });
  });

  it("scales the shadow and edge with the device pixel ratio", () => {
    const p = makePlan(input({ dpr: 2 }));
    expect([p.shadowBlur, p.shadowOffsetY, p.edge]).toEqual([72, 20, 1]);
    expect(makePlan(input({ dpr: 3 })).edge).toBe(2);
  });

  it("treats a plan as unchanged only when the view, flags and every theme string match", () => {
    const a = makePlan(input());
    expect(samePixels(null, a)).toBe(false);
    expect(samePixels(a, makePlan(input()))).toBe(true);
    expect(samePixels(a, makePlan(input({ panX: 11 })))).toBe(false);
    expect(samePixels(a, makePlan(input({ onion: true })))).toBe(false);
    expect(samePixels(a, makePlan(input({ theme: { ...THEME, checkA: "#678" } })))).toBe(false);
  });

  it("reads theme tokens with their fallbacks", () => {
    const t = readPixelTheme("", (name, fallback) => (name === "--pixiful-grid" ? "red" : fallback));
    expect(t).toEqual({ ...THEME, grid: "red" });
  });
});

describe("backend selection", () => {
  it("falls back to Canvas 2D, the only backend so far", () => {
    for (const p of ["auto", "canvas2d", "webgl2", "webgpu"] as const) expect(chooseBackend(p)).toBe("canvas2d");
  });

  it("walks the chain from the preference down to Canvas 2D", () => {
    const all = ["webgpu", "webgl2", "canvas2d"] as const;
    expect(backendChain("auto", all)).toEqual(["webgpu", "webgl2", "canvas2d"]);
    expect(backendChain("webgl2", all)).toEqual(["webgl2", "canvas2d"]);
    expect(backendChain("canvas2d", all)).toEqual(["canvas2d"]);
    expect(backendChain("webgpu", ["canvas2d", "webgl2"])).toEqual(["webgl2", "canvas2d"]);
  });

  it("reads the page override and ignores unknown values", () => {
    expect(rendererOverride("?a=1&pixiful-renderer=canvas2d")).toBe("canvas2d");
    expect(rendererOverride("?pixiful-renderer=metal")).toBeUndefined();
    expect(rendererOverride(undefined)).toBeUndefined();
    expect(parseRenderer("webgpu")).toBe("webgpu");
  });
});

/** A canvas whose 2D context records every call and property write. */
function fakeCanvas(name: string, log: string[]) {
  const canvas = { width: 300, height: 150, getContext: () => ctx, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
  const ctx: CanvasRenderingContext2D = new Proxy({ canvas } as Record<string | symbol, unknown>, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args: unknown[]) => log.push(`${name}.${String(key)}${key === "drawImage" ? `(${(args[0] as { name?: string }).name ?? "?"})` : ""}`);
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  (canvas as unknown as { name: string }).name = name;
  return canvas;
}

describe("Canvas2DBackend underlay cache", () => {
  function backend() {
    const log: string[] = [];
    let n = 0;
    const b = new Canvas2DBackend(fakeCanvas("screen", log), () => fakeCanvas(n++ === 1 ? "base" : `off${n}`, log));
    b.resize(800, 600);
    return { b, log };
  }
  const shadowFills = (log: string[]) => log.filter((l) => l === "base.fillRect").length;

  it("paints the base once, then only blits it under the artwork while view and theme are unchanged", () => {
    const { b, log } = backend();
    const plan = makePlan(input());
    b.drawPixels(plan);
    expect(shadowFills(log)).toBeGreaterThan(0);
    log.length = 0;
    b.drawPixels(makePlan(input()));
    expect(log.some((l) => l.startsWith("base."))).toBe(false);
    expect(log.filter((l) => l.startsWith("screen.drawImage"))).toEqual(["screen.drawImage(base)", "screen.drawImage(off1)"]);
  });

  it("repaints the base when the view, a theme value, the size or the onion changes", () => {
    const { b, log } = backend();
    b.drawPixels(makePlan(input()));
    for (const [why, next] of [
      ["pan", () => b.drawPixels(makePlan(input({ panX: 12 })))],
      ["theme", () => b.drawPixels(makePlan(input({ panX: 12, theme: { ...THEME, bed: "#000" } })))],
      ["resize", () => (b.resize(801, 600), b.drawPixels(makePlan(input({ panX: 12, theme: { ...THEME, bed: "#000" }, width: 801 }))))],
    ] as const) {
      log.length = 0;
      next();
      expect(shadowFills(log), why).toBeGreaterThan(0);
    }
    log.length = 0;
    b.setOnion(null);
    b.drawPixels(makePlan(input({ panX: 12, theme: { ...THEME, bed: "#000" }, width: 801 })));
    expect(shadowFills(log), "onion").toBeGreaterThan(0);
  });

  it("repaints everything after the context is restored", () => {
    const log: string[] = [];
    const listeners = new Map<string, () => void>();
    const screen = fakeCanvas("screen", log);
    (screen as unknown as { addEventListener: (t: string, f: () => void) => void }).addEventListener = (t, f) => listeners.set(t, f);
    let n = 0;
    const b = new Canvas2DBackend(screen, () => fakeCanvas(n++ === 1 ? "base" : `off${n}`, log));
    let restored = 0;
    b.onRestored = () => restored++;
    b.resize(800, 600);
    b.drawPixels(makePlan(input()));
    listeners.get("contextlost")!();
    listeners.get("contextrestored")!();
    expect(restored).toBe(1);
    log.length = 0;
    b.drawPixels(makePlan(input()));
    expect(shadowFills(log)).toBeGreaterThan(0);
  });

  it("leaves the context as a direct paint would, for the overlays drawn next", () => {
    const { b } = backend();
    const plan = makePlan(input({ grid: true }));
    b.drawPixels(plan);
    const ctx = b.vectorContext();
    expect(ctx.fillStyle).toBe(THEME.grid);
    expect(ctx.strokeStyle).toBe(THEME.edge);
    b.drawPixels(makePlan(input()));
    expect(ctx.fillStyle).toBe(THEME.checkB);
    b.drawPixels(makePlan(input({ panX: 5000 })));
    expect(ctx.fillStyle).toBe(THEME.bed);
  });
});
