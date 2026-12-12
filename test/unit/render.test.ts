import { describe, expect, it } from "vitest";
import { LEVELS, ViewModel, nearestLevel } from "../../src/ui/render/view-model.js";
import { checkerCellDoc, gridReadable, makePlan, readPixelTheme, samePixels, visibleArt, type PixelTheme, type PlanInput } from "../../src/ui/render/plan.js";
import {
  acquireContext, reserveContext, unreserveContext, waitForContext, AVAILABLE_BACKENDS, BACKOFF_QUIET_MS, backendChain, backOff, contextRegistry, CONTEXT_REGISTRY_KEY, DEFAULT_CONTEXT_BUDGET,
  effectiveRenderer, endBackOff, fitsTexture, genericRenderer, LOSS_RETRIES, softwareRenderer, LossPolicy, parseRenderer, releaseContext,
  rendererOverride,
} from "../../src/ui/render/backend.js";
import { FrameSource, sliceBudget } from "../../src/ui/render/frame-source.js";
import { Canvas2DBackend, StripMap, stripZoom, useStrips } from "../../src/ui/render/canvas2d.js";
import { VectorPass } from "../../src/ui/render/vector.js";
import { brushFootprint, PixelDocument, Selection } from "../../src/core/index.js";
import { Editor } from "../../src/editor/editor.js";

describe("brush cursor", () => {
  it.each([false, true])("fills the clipped footprint one row at a time (reflected: %s)", reflected => {
    const ed = new Editor(new PixelDocument({ width: 48, height: 48 }));
    if (reflected) ed.displayReflection = { x: 0, width: 48 };
    const pass = new VectorPass(ed);
    const view = { zoom: 0.25, dpr: 2, panX: 2, panY: -1, width: 48, height: 48, insetX: 0, insetY: 0, showRulers: false };
    const style = { token: (_: string, fallback: string) => fallback, fontFamily: () => "sans-serif" };
    for (const shape of ["round", "square"] as const) for (const size of [1, 7, 32]) {
      ed.updateSettings({ size, shape });
      for (const x of [-40, 0, 23, 47]) {
        ed.setHover({ x, y: 11 });
        const covered: number[] = [];
        let calls = 0, outlines = 0;
        const ctx = {
          fillRect(u: number, v: number, w: number, h: number) {
            calls++;
            expect(h).toBe(view.zoom);
            const index = ((v - view.panY) * 48 + u - view.panX) / view.zoom;
            for (let i = 0; i < w / view.zoom; i++) covered.push(index + i);
          },
          strokeRect() { outlines++; },
        } as unknown as CanvasRenderingContext2D;
        pass.draw(ctx, view, style);
        const expected = brushFootprint(size, shape)
          .map(([dx, dy]) => [x + (reflected ? -dx : dx), 11 + dy] as const)
          .filter(([a, b]) => a >= 0 && a < 48 && b >= 0 && b < 48)
          .map(([a, b]) => b * 48 + a);
        expect(covered).toEqual(expected.sort((a, b) => a - b));
        expect(calls).toBeLessThanOrEqual(size);
        expect(outlines).toBe(expected.length ? 2 : 0);
      }
    }
  });
});

describe("rectangle selection outline", () => {
  it.each([false, true])("matches the original mask path without materializing the selection (reflected: %s)", (reflected) => {
    const ed = new Editor(new PixelDocument({ width: 12, height: 10 }));
    if (reflected) ed.displayReflection = { x: 1, width: 10 };
    const bounds = { x: 1, y: 0, w: 4, h: 3 };
    const selection = Selection.rect(12, 10, bounds)!;
    const reference = Selection.rect(12, 10, bounds)!;
    ed.setSelection(selection);
    const pass = new VectorPass(ed);
    const segments: number[][] = [];
    let from: number[] = [];
    const ctx = {
      beginPath() {}, setLineDash() {}, stroke() {},
      moveTo(x: number, y: number) { from = [x, y]; },
      lineTo(x: number, y: number) { segments.push([...from, x, y]); },
    } as unknown as CanvasRenderingContext2D;
    const v = { zoom: 1.25, dpr: 1.5, panX: 2, panY: -3, width: 48, height: 48, insetX: 0, insetY: 0, showRulers: false };
    pass.draw(ctx, v, { token: (_, fallback) => fallback, fontFamily: () => "sans-serif" });
    const x = (u: number) => v.panX + ed.rasterEdgeX(u) * v.zoom + 0.5;
    const y = (u: number) => v.panY + u * v.zoom + 0.5;
    const expected = reference.edges().map(([ax, ay, bx, by]) => [x(ax), y(ay), x(bx), y(by)]);
    expect(segments.sort()).toEqual(expected.sort());
    expect(selection.rectangular).toBe(true);
  });
});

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
  it("auto tries WebGL 2, then Canvas 2D, never WebGPU; an explicit backend falls back down webgpu → webgl2 → canvas2d", () => {
    const all = ["webgpu", "webgl2", "canvas2d"] as const;
    expect(backendChain("auto", all)).toEqual(["webgl2", "canvas2d"]);
    expect(backendChain("webgpu", all)).toEqual(["webgpu", "webgl2", "canvas2d"]);
    expect(backendChain("webgl2", all)).toEqual(["webgl2", "canvas2d"]);
    expect(backendChain("canvas2d", all)).toEqual(["canvas2d"]);
    expect(backendChain("webgpu", ["canvas2d", "webgl2"])).toEqual(["webgl2", "canvas2d"]);
    expect(backendChain("webgl2", [])).toEqual(["canvas2d"]);
  });

  it("this version has all three backends: auto and webgl2 pick WebGL 2, webgpu picks WebGPU", () => {
    expect(AVAILABLE_BACKENDS).toEqual(["webgl2", "webgpu", "canvas2d"]);
    for (const p of ["auto", "webgl2"] as const) expect(backendChain(p)[0]).toBe("webgl2");
    expect(backendChain("webgpu")[0]).toBe("webgpu");
    expect(backendChain("canvas2d")[0]).toBe("canvas2d");
  });

  it("recognizes software renderers", () => {
    expect(softwareRenderer("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)")).toBe(true);
    expect(softwareRenderer("llvmpipe (LLVM 15.0.7, 256 bits)")).toBe(true);
    expect(softwareRenderer("ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)")).toBe(true);
    expect(softwareRenderer("ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe(false);
    expect(softwareRenderer("Apple GPU")).toBe(false);
  });

  it("checks the document against the maximum texture size", () => {
    expect(fitsTexture(4096, 4096, 10)).toBe(true);
    expect(fitsTexture(4096, 4097, 10)).toBe(false);
    expect(fitsTexture(4096, 10, 4097)).toBe(false);
  });

  it("reads the page override, then the stored override, and ignores unknown values", () => {
    expect(rendererOverride("?a=1&pixiful-renderer=canvas2d")).toBe("canvas2d");
    expect(rendererOverride("?pixiful-renderer=metal")).toBeUndefined();
    expect(rendererOverride(undefined)).toBeUndefined();
    expect(rendererOverride("", "webgl2")).toBe("webgl2");
    expect(rendererOverride("?pixiful-renderer=canvas2d", "webgl2")).toBe("canvas2d");
    expect(rendererOverride(undefined, "metal")).toBeUndefined();
    expect(parseRenderer("webgpu")).toBe("webgpu");
  });

  it("lets a host's explicit renderer beat the stored override, but not the URL parameter", () => {
    expect(effectiveRenderer("canvas2d", "", "webgl2")).toBe("canvas2d");
    expect(effectiveRenderer("auto", "", "webgl2")).toBe("webgl2");
    expect(effectiveRenderer(undefined, "", "webgl2")).toBe("webgl2");
    expect(effectiveRenderer(undefined, "", null)).toBe("auto");
    expect(effectiveRenderer("canvas2d", "?pixiful-renderer=webgl2", null)).toBe("webgl2");
    expect(effectiveRenderer("webgl2", "?pixiful-renderer=metal", "canvas2d")).toBe("webgl2");
  });

  it("asks for the unmasked renderer only when RENDERER names no GPU", () => {
    expect(genericRenderer("WebKit WebGL")).toBe(true);
    expect(genericRenderer("Mozilla")).toBe(true);
    expect(genericRenderer("")).toBe(true);
    expect(genericRenderer("ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar")).toBe(false);
    expect(genericRenderer("Apple GPU")).toBe(false);
  });
});

describe("page-wide WebGL context registry", () => {
  it("is shared through a Symbol.for key, so separate bundles see one registry", () => {
    const scope = {};
    const reg = contextRegistry(scope);
    expect(reg.budget).toBe(DEFAULT_CONTEXT_BUDGET);
    expect(DEFAULT_CONTEXT_BUDGET).toBe(2);
    expect((scope as Record<symbol, unknown>)[Symbol.for("pixiful.webgl-contexts")]).toBe(reg);
    expect(CONTEXT_REGISTRY_KEY).toBe(Symbol.for("pixiful.webgl-contexts"));
    expect(contextRegistry(scope)).toBe(reg);
  });

  it("grants up to the budget, is idempotent per owner, and frees a slot on release", () => {
    const reg = contextRegistry({});
    const [a, b, c] = [{}, {}, {}];
    expect(acquireContext(a, reg)).toBe(true);
    expect(acquireContext(a, reg)).toBe(true);
    expect(acquireContext(b, reg)).toBe(true);
    expect(acquireContext(c, reg)).toBe(false);
    releaseContext(a, reg);
    expect(acquireContext(c, reg)).toBe(true);
    reg.budget = 0;
    expect(acquireContext(a, reg)).toBe(false);
  });

  it("keeps a released slot for an editor scrolled out of view until it takes it back", () => {
    const reg = contextRegistry({});
    const [a, b, c, keyA] = [{}, {}, {}, {}];
    expect(acquireContext(a, reg, keyA)).toBe(true);
    expect(acquireContext(b, reg)).toBe(true);
    // Off screen: a releases its context but keeps the slot from editors that are not in view.
    reserveContext(keyA, reg);
    releaseContext(a, reg);
    expect(acquireContext(c, reg, c, undefined, false)).toBe(false);
    // Back on screen, a new backend of the same editor takes it; the reservation ends.
    const a2 = {};
    expect(acquireContext(a2, reg, keyA)).toBe(true);
    expect(reg.reserved!.size).toBe(0);
    releaseContext(a2, reg);
    expect(acquireContext(c, reg)).toBe(true);
    // A removed editor gives its reservation up.
    releaseContext(c, reg);
    reserveContext(keyA, reg);
    unreserveContext(keyA, reg);
    expect(acquireContext(c, reg)).toBe(true);
  });

  it("lets an editor in view take over the slot kept for one scrolled away, and keeps the budget", () => {
    const reg = contextRegistry({});
    const [a, b, c, keyA] = [{}, {}, {}, {}];
    expect(acquireContext(a, reg, keyA)).toBe(true);
    expect(acquireContext(b, reg)).toBe(true);
    reserveContext(keyA, reg);
    releaseContext(a, reg);
    expect(acquireContext(c, reg)).toBe(true); // in view: takes the slot over
    expect(reg.reserved!.size).toBe(0);
    // The editor coming back competes again: the budget of 2 holds.
    expect(acquireContext({}, reg, keyA)).toBe(false);
    expect(reg.live.size).toBe(2);
  });

  it("tells editors refused for the budget when a slot is freed", async () => {
    const reg = contextRegistry({});
    const [a, b, c] = [{}, {}, {}];
    acquireContext(a, reg);
    acquireContext(b, reg);
    expect(acquireContext(c, reg)).toBe(false);
    let retried = 0;
    const stop = waitForContext(() => {
      retried++;
      expect(acquireContext(c, reg)).toBe(true);
    }, reg);
    releaseContext(a, reg);
    expect(retried).toBe(0); // in a microtask, after the releasing backend's bookkeeping
    await Promise.resolve();
    expect(retried).toBe(1);
    stop();
    releaseContext(b, reg);
    await Promise.resolve();
    expect(retried).toBe(1);
  });

  it("backs off after an eviction: no new contexts, existing owners keep theirs", () => {
    const reg = contextRegistry({});
    const [a, b] = [{}, {}];
    expect(acquireContext(a, reg, a, 0)).toBe(true);
    backOff(reg, 0);
    expect(acquireContext(a, reg, a, 1)).toBe(true);
    expect(acquireContext(b, reg, b, 1)).toBe(false);
  });

  it("gives an editor that held a context one again while backing off (hidden page, re-insert)", () => {
    const reg = contextRegistry({});
    const editor = {};
    const [first, second, stranger] = [{}, {}, {}];
    expect(acquireContext(first, reg, editor, 0)).toBe(true);
    backOff(reg, 10);
    releaseContext(first, reg); // the page was hidden, or the element removed
    expect(acquireContext(second, reg, editor, 20)).toBe(true); // shown again, or re-inserted
    expect(acquireContext(stranger, reg, stranger, 20)).toBe(false);
    // Back-off never overrides the budget.
    reg.budget = 1;
    releaseContext(second, reg);
    expect(acquireContext({}, reg, {}, 20)).toBe(false);
  });

  it("ends the back-off after a restore or a quiet period", () => {
    const reg = contextRegistry({});
    backOff(reg, 1000);
    expect(acquireContext({}, reg, {}, 1000 + BACKOFF_QUIET_MS - 1)).toBe(false);
    expect(acquireContext({}, reg, {}, 1000 + BACKOFF_QUIET_MS)).toBe(true);
    expect(reg.backoff).toBe(false);
    backOff(reg, 5000);
    endBackOff(reg);
    expect(acquireContext({}, reg, {}, 5001)).toBe(true);
  });

  it("accepts a registry a host created with only budget, live and backoff", () => {
    const scope = { [CONTEXT_REGISTRY_KEY]: { budget: 1, live: new Set(), backoff: true } };
    const reg = contextRegistry(scope);
    expect(acquireContext({}, reg, {}, 0)).toBe(true); // no backoffAt: the back-off is long over
    expect(reg.held).toBeInstanceOf(WeakSet);
  });
});

describe("context loss policy", () => {
  it("demotes on loss and promotes only after a restore while visible, at most twice", () => {
    const p = new LossPolicy();
    expect(p.take(true)).toBe(true);
    for (let i = 0; i < LOSS_RETRIES; i++) {
      p.onLost();
      expect(p.take(true)).toBe(false); // lost, no restore yet
      p.onRestored();
      expect(p.take(false)).toBe(false); // hidden: wait until shown
      expect(p.take(true)).toBe(true);
      expect(p.take(true)).toBe(true); // in use again, no retry spent
    }
    expect(p.exhausted).toBe(false);
    p.onLost();
    expect(p.exhausted).toBe(true);
    p.onRestored();
    expect(p.take(true)).toBe(false);
  });

  it("ignores a restore without a loss", () => {
    const p = new LossPolicy();
    p.onRestored();
    expect(p.take(true)).toBe(true);
    expect(p.retriesLeft).toBe(LOSS_RETRIES);
  });
});

describe("recomposite slice budget", () => {
  it("spends a share of the display's frame interval, clamped", () => {
    expect(sliceBudget([])).toBeCloseTo(10, 0); // no data: assume 60 Hz
    expect(sliceBudget([16.7, 33.3, 16.6, 50])).toBeCloseTo(9.96, 1); // 60 Hz with skipped frames
    expect(sliceBudget([8.3, 8.4, 25])).toBeCloseTo(4.98, 1); // 120 Hz
    expect(sliceBudget([33.4])).toBe(FrameSource.RECOMPOSITE_BUDGET_MS); // 30 Hz: capped
    expect(sliceBudget([4.2])).toBe(3); // 240 Hz: floor
    expect(sliceBudget([0.5, 16.7])).toBeCloseTo(10, 0); // ignores same-frame callbacks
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
  /** The base layers painted (their shadow is the only `save`), on the screen or into the cache. */
  const painted = (log: string[], on: "screen" | "base") => log.filter((l) => l === `${on}.save`).length;

  it("paints a new view on the screen, caches it on its second frame, then only blits it", () => {
    const { b, log } = backend();
    b.drawPixels(makePlan(input()));
    expect(painted(log, "screen")).toBe(1);
    expect(log.some((l) => l.startsWith("base.") || l === "screen.drawImage(base)")).toBe(false);
    log.length = 0;
    b.drawPixels(makePlan(input()));
    expect([painted(log, "screen"), painted(log, "base")]).toEqual([0, 1]);
    log.length = 0;
    b.drawPixels(makePlan(input()));
    expect(log.some((l) => l.startsWith("base."))).toBe(false);
    expect(log.filter((l) => l.startsWith("screen.drawImage"))).toEqual(["screen.drawImage(base)", "screen.drawImage(off1)"]);
  });

  it("repaints the base when the view, a theme value, the size or the onion changes", () => {
    const { b, log } = backend();
    b.drawPixels(makePlan(input()));
    b.drawPixels(makePlan(input()));
    for (const [why, next] of [
      ["pan", () => b.drawPixels(makePlan(input({ panX: 12 })))],
      ["theme", () => b.drawPixels(makePlan(input({ panX: 12, theme: { ...THEME, bed: "#000" } })))],
      ["resize", () => (b.resize(801, 600), b.drawPixels(makePlan(input({ panX: 12, theme: { ...THEME, bed: "#000" }, width: 801 }))))],
    ] as const) {
      log.length = 0;
      next();
      expect(painted(log, "screen"), why).toBe(1);
      expect(log.includes("screen.drawImage(base)"), why).toBe(false);
    }
    log.length = 0;
    b.setOnion(null);
    b.drawPixels(makePlan(input({ panX: 12, theme: { ...THEME, bed: "#000" }, width: 801 })));
    expect(painted(log, "screen"), "onion").toBe(1);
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
    expect(painted(log, "screen")).toBe(1);
  });

  it("draws lean frames straight onto the screen, and builds its caches once it is no longer lean", () => {
    const log: string[] = [];
    const made: string[] = [];
    let n = 0;
    const b = new Canvas2DBackend(fakeCanvas("screen", log), () => {
      const name = n++ === 1 ? "base" : `off${n}`;
      made.push(name);
      return fakeCanvas(name, log);
    });
    b.resize(800, 600);
    b.lean = true;
    for (const zoom of [8, 7.5, 7.5]) {
      log.length = 0;
      b.drawPixels(makePlan(input({ zoom })));
      // No base or `exact` cache: every frame paints the underlay on the screen, even a view seen before.
      expect(painted(log, "screen"), `zoom ${zoom}`).toBe(1);
      expect(log.some((l) => l.startsWith("base.") || l === "screen.drawImage(base)"), `zoom ${zoom}`).toBe(false);
    }
    // The fractional zoom's artwork is drawn in strips (exact) through the strip-tall column pass.
    expect(log.filter((l) => l === "screen.drawImage(off3)").length).toBeGreaterThan(0);
    expect(made).toEqual(["off1", "base", "off3"]); // comp, base (never drawn), the column pass (kept)
    b.lean = false;
    log.length = 0;
    b.drawPixels(makePlan(input({ zoom: 7.5 })));
    // The view's second frame: cached, and the strips into a new `exact` canvas.
    expect([painted(log, "screen"), painted(log, "base")]).toEqual([0, 1]);
    expect(log).toContain("screen.drawImage(base)");
    expect(made).toEqual(["off1", "base", "off3", "off4"]);
    expect(log).toContain("screen.drawImage(off4)");
  });

  it("leaves the context as a direct paint would, for the overlays drawn next", () => {
    const { b } = backend();
    const plan = makePlan(input({ grid: true }));
    b.drawPixels(plan);
    const ctx = b.vectorContext();
    expect(ctx.fillStyle).toBe(THEME.grid);
    expect(ctx.strokeStyle).toBe(THEME.edge);
    // Each view twice: painted on the screen, then blitted from the cache.
    for (const [view, fill] of [[{}, THEME.checkB], [{ panX: 5000 }, THEME.bed]] as const) {
      for (let i = 0; i < 2; i++) {
        b.drawPixels(makePlan(input(view)));
        expect(ctx.fillStyle).toBe(fill);
      }
    }
  });
});

describe("Canvas 2D strip map", () => {
  it("is used at fractional zoom of at least 1 only", () => {
    expect(stripZoom(1.37)).toBe(true);
    expect(stripZoom(13.4)).toBe(true);
    expect(stripZoom(2)).toBe(false);
    expect(stripZoom(0.7)).toBe(false);
  });

  it("is used only while few enough columns and rows are visible", () => {
    const plan = (docWidth: number, docHeight: number, zoom: number) => makePlan(input({ width: 1920, height: 1080, zoom, panX: 0, panY: 0, docWidth, docHeight }));
    expect(useStrips(plan(128, 128, 7.3))).toBe(true); // a fitted 128 x 128 document
    expect(useStrips(plan(1920, 1080, 1.5))).toBe(false); // an HD document: 1281 + 721 strips
    expect(useStrips(plan(1920, 1080, 6.5))).toBe(false); // 297 + 168 visible: too many
    expect(useStrips(plan(1920, 1080, 12.5))).toBe(true); // zoomed in: 155 + 88 visible
    expect(useStrips(plan(64, 64, 4))).toBe(false); // integer zoom is exact already
  });

  it("gives every visible device pixel the document pixel of the hit-testing formula", () => {
    let seed = 3;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    for (let n = 0; n < 200; n++) {
      const zoom = 1 + rnd() * 12;
      const docWidth = 1 + Math.floor(rnd() * 300), docHeight = 1 + Math.floor(rnd() * 200);
      const plan = makePlan(input({ width: 640, height: 480, zoom, panX: Math.round((rnd() - 0.5) * 900), panY: Math.round((rnd() - 0.5) * 700), docWidth, docHeight }));
      const map = new StripMap(plan);
      for (const [axis, size, pan, doc] of [["x", 640, plan.panX, docWidth], ["y", 480, plan.panY, docHeight]] as const) {
        const [d0, d1, starts] = axis === "x" ? [map.c0, map.c1, map.x] : [map.r0, map.r1, map.y];
        // Expand the runs and compare with the formula for every device pixel.
        const got = new Int32Array(size).fill(-1);
        for (let d = d0; d < d1; d++) for (let i = starts[d - d0]!; i < starts[d - d0 + 1]!; i++) got[i] = d;
        for (let i = 0; i < size; i++) {
          const d = Math.floor((i + 0.5 - pan) / zoom);
          expect(got[i], `${axis} ${i} at zoom ${zoom} pan ${pan}`).toBe(d >= 0 && d < doc ? d : -1);
        }
      }
    }
  });
});
