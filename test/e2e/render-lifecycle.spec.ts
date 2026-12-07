/**
 * Render lifecycle: an editor scrolled out of view releases its GPU backend (Canvas 2D keeps the
 * picture) and takes it back on return; a context lost mid-stroke never interrupts the stroke and
 * the GPU backend returns only after pointer-up; a hidden page frees the large render caches; idle
 * prefetch makes a frame step show the next frame at once; WebGPU creation failures are retried as
 * losses and fall back to WebGL 2. Results: docs/research/stack-refactor/17-render-lifecycle.md.
 * The WebGPU tests skip where the browser cannot create a device (run with PE_EDGE=1 --project=msedge).
 */
import { expect, test, type Page } from "@playwright/test";
import { afterPromotion, docToClient, openApp, rendererOf, shadow } from "./helpers.js";

type Controller = { load(i: unknown): unknown };

/** Opens the app on `renderer` with a document of `frames` solid-colored frames (2 layers: an opaque base and a top layer). */
async function openDoc(page: Page, renderer: string, opts: { w?: number; h?: number; frames?: number } = {}) {
  await openApp(page);
  await page.goto(`pixiful/?pixiful-renderer=${renderer}`);
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  await page.evaluate(async ({ w, h, frames }) => {
    const cels = [];
    for (let f = 0; f < frames; f++) {
      const base = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i++) base.set([255, 255, 255, 255], i * 4);
      // Each frame has its own color block in the middle, so frames differ on screen.
      const top = new Uint8Array(w * h * 4);
      for (let y = h >> 2; y < (3 * h) >> 2; y++) for (let x = w >> 2; x < (3 * w) >> 2; x++) top.set([40 + f * 60, 200 - f * 50, 90, 255], (y * w + x) * 4);
      cels.push({ layer: "base", frame: `f${f}`, width: w, height: h, data: base }, { layer: "top", frame: `f${f}`, width: w, height: h, data: top });
    }
    const el = document.querySelector("pixiful-editor") as unknown as { getController(): Promise<Controller> };
    (await el.getController()).load({
      width: w, height: h, layers: [{ key: "base" }, { key: "top" }], frames: Array.from({ length: frames }, (_, f) => ({ key: `f${f}` })), cels,
      target: { layer: "top", frame: "f0" },
    });
  }, { w: opts.w ?? 61, h: opts.h ?? 47, frames: opts.frames ?? 1 });
  await afterPromotion(page);
  await settle(page);
}

async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

async function webgl2Available(page: Page) {
  return page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
}

async function webgpuAvailable(page: Page) {
  return page.evaluate(async () => {
    try {
      const device = await (await navigator.gpu?.requestAdapter())?.requestDevice();
      device?.destroy();
      return !!device;
    } catch {
      return false;
    }
  });
}

/** Captures every WebGL 2 context the page creates, so a test can lose and restore one. */
async function captureContexts(page: Page) {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const ctx = (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
      if (type === "webgl2" && ctx) ((window as unknown as { gls: unknown[] }).gls ??= []).push(ctx);
      return ctx;
    } as typeof get;
  });
}

/** Loses or restores the main editor's WebGL context (kept from before the first loss). */
function loseContext(page: Page, op: "loseContext" | "restoreContext") {
  return page.evaluate((op) => {
    const w = window as unknown as { gls: WebGL2RenderingContext[]; lose?: WEBGL_lose_context };
    w.lose ??= w.gls.filter((g) => (g.canvas as HTMLCanvasElement).parentNode).at(-1)!.getExtension("WEBGL_lose_context")!;
    w.lose[op]();
  }, op);
}

const registry = (page: Page) => page.evaluate(() => {
  const r = (globalThis as unknown as Record<symbol, { live: Set<object>; reserved?: Set<object> }>)[Symbol.for("pixiful.webgl-contexts")]!;
  return { live: r.live.size, reserved: r.reserved?.size ?? 0 };
});

/** Screen pixel (straight RGBA) at a document pixel's center, through the readback hook. */
function screenAtDoc(page: Page, x: number, y: number, host = "pixiful-editor") {
  return page.evaluate(async ([x, y, host]) => {
    const canvas = document.querySelector(host as string)!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom] = canvas.dataset.view!.split(",").map(Number) as [number, number, number];
    const read = (canvas as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray | Promise<Uint8ClampedArray>>)[Symbol.for("pixiful.readScreen")]!;
    return [...await read(Math.floor(panX + ((x as number) + 0.5) * zoom), Math.floor(panY + ((y as number) + 0.5) * zoom), 1, 1)];
  }, [x, y, host] as const);
}

/** Adds a small editor fixed at the top left (renderer from the page override). */
/** Simulates a tab switch: the page reports hidden (or visible again) and fires `visibilitychange`. */
const setHidden = (page: Page, hidden: boolean) => page.evaluate((hidden) => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
  document.dispatchEvent(new Event("visibilitychange"));
}, hidden);

async function addEditor(page: Page, id: string) {
  await page.evaluate(async (id) => {
    const el = document.createElement("pixiful-editor") as HTMLElement & { options: object; ready: Promise<void> };
    el.id = id;
    el.style.cssText = "position:fixed;left:0;top:0;width:300px;height:200px;z-index:50";
    el.options = { width: 8, height: 8 };
    document.body.append(el);
    await el.ready;
  }, id);
  await afterPromotion(page);
}

/** The viewport's frame source (internal: `el.ws.viewport.source`), for cache checks. */
const source = (page: Page, what: "prefetched" | "holdsBelow" | "busy") => page.evaluate((what) => {
  const s = (document.querySelector("pixiful-editor") as unknown as { ws: { viewport: { source: Record<string, unknown> } } }).ws.viewport.source;
  return s[what] as unknown;
}, what);

test("an editor scrolled out of view releases its WebGL context, keeps its picture with Canvas 2D, and takes its slot back on return", async ({ page }) => {
  await openDoc(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  await page.evaluate(() => ((globalThis as unknown as Record<symbol, { offscreenMs?: number }>)[Symbol.for("pixiful.webgl-contexts")]!.offscreenMs = 150));
  await addEditor(page, "second");
  expect(await rendererOf(page, "#second")).toBe("webgl2");
  expect((await registry(page)).live).toBe(2);
  // Out of view (beyond the 200 px margin): after the delay, Canvas 2D stands in and the slot is kept.
  await page.evaluate(() => ((document.querySelector("#second") as HTMLElement).style.left = "-5000px"));
  await expect.poll(() => rendererOf(page, "#second")).toBe("canvas2d");
  expect(await registry(page)).toEqual({ live: 1, reserved: 1 });
  // The top canvas holds a complete picture (opaque), so coming back never shows a blank frame.
  const alpha = await page.evaluate(() => {
    const c = document.querySelector("#second")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    return c.getContext("2d")!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3];
  });
  expect(alpha).toBe(255);
  // Back in view: WebGL 2 again.
  await page.evaluate(() => ((document.querySelector("#second") as HTMLElement).style.left = "0px"));
  await expect.poll(() => rendererOf(page, "#second")).toBe("webgl2");
  expect(await registry(page)).toEqual({ live: 2, reserved: 0 });
  // Scrolled past quickly (back within the delay): nothing is released.
  await page.evaluate(async () => {
    const el = document.querySelector("#second") as HTMLElement;
    el.style.left = "-5000px";
    await new Promise((r) => setTimeout(r, 40));
    el.style.left = "0px";
  });
  await page.waitForTimeout(300);
  expect(await rendererOf(page, "#second")).toBe("webgl2");
  expect((await registry(page)).live).toBe(2);
});

test("editors in view win WebGL slots over editors scrolled away, and an editor refused for the budget gets a slot once one frees", async ({ page }) => {
  await openDoc(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  await page.evaluate(() => ((globalThis as unknown as Record<symbol, { offscreenMs?: number }>)[Symbol.for("pixiful.webgl-contexts")]!.offscreenMs = 150));
  await addEditor(page, "second");
  await page.evaluate(() => ((document.querySelector("#second") as HTMLElement).style.left = "-5000px"));
  await expect.poll(() => rendererOf(page, "#second")).toBe("canvas2d");
  expect(await registry(page)).toEqual({ live: 1, reserved: 1 });
  // A newcomer in view takes the slot kept for the editor scrolled away.
  await addEditor(page, "third");
  expect(await rendererOf(page, "#third")).toBe("webgl2");
  expect(await registry(page)).toEqual({ live: 2, reserved: 0 });
  // The editor coming back competes again: the budget of 2 holds, so it keeps Canvas 2D for now.
  await page.evaluate(() => ((document.querySelector("#second") as HTMLElement).style.left = "0px"));
  await page.waitForTimeout(300);
  expect(await rendererOf(page, "#second")).toBe("canvas2d");
  expect((await registry(page)).live).toBe(2);
  // A slot frees: the refused editor takes it without any other event.
  await page.evaluate(() => document.querySelector("#third")!.remove());
  await expect.poll(() => rendererOf(page, "#second")).toBe("webgl2");
  expect((await registry(page)).live).toBe(2);
});

test("an editor that leaves the view while the page is hidden (or is mounted there out of view) parks once the page shows", async ({ page }) => {
  await openDoc(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  await page.evaluate(() => ((globalThis as unknown as Record<symbol, { offscreenMs?: number }>)[Symbol.for("pixiful.webgl-contexts")]!.offscreenMs = 150));
  await addEditor(page, "second");
  expect(await rendererOf(page, "#second")).toBe("webgl2");
  // Scrolled out of view, then the user switches tabs within the delay.
  await page.evaluate(() => ((document.querySelector("#second") as HTMLElement).style.left = "-5000px"));
  await page.waitForTimeout(50);
  await setHidden(page, true);
  await page.waitForTimeout(400);
  // Mounted while the page is hidden, out of view.
  await page.evaluate(async () => {
    const el = document.createElement("pixiful-editor") as HTMLElement & { options: object; ready: Promise<void> };
    el.id = "third";
    el.style.cssText = "position:fixed;left:-5000px;top:0;width:300px;height:200px";
    el.options = { width: 8, height: 8 };
    document.body.append(el);
    await el.ready;
  });
  await page.waitForTimeout(300);
  await setHidden(page, false);
  // Neither came back into view: both park after the delay, holding no context.
  await expect.poll(() => rendererOf(page, "#second")).toBe("canvas2d");
  await expect.poll(() => rendererOf(page, "#third")).toBe("canvas2d");
  expect((await registry(page)).live).toBe(1);
});

test("a WebGL editor lost (awaiting its restore) when it parks gets WebGL 2 back when it returns", async ({ page }) => {
  await captureContexts(page);
  await openDoc(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  await page.evaluate(() => ((globalThis as unknown as Record<symbol, { offscreenMs?: number }>)[Symbol.for("pixiful.webgl-contexts")]!.offscreenMs = 150));
  await addEditor(page, "second");
  expect(await rendererOf(page, "#second")).toBe("webgl2");
  // Its context is lost (a GPU reset) while out of view; it parks before any restore.
  await page.evaluate(() => {
    const w = window as unknown as { gls: WebGL2RenderingContext[]; lose?: WEBGL_lose_context };
    const root = document.querySelector("#second")!.shadowRoot!;
    // The WebGL canvas sits in a closed shadow root whose host is in the editor's shadow root.
    const gl = w.gls.find((g) => ((g.canvas as HTMLCanvasElement).getRootNode() as ShadowRoot).host?.getRootNode() === root)!;
    w.lose = gl.getExtension("WEBGL_lose_context")!;
    (document.querySelector("#second") as HTMLElement).style.left = "-5000px";
    w.lose.loseContext();
  });
  await expect.poll(() => rendererOf(page, "#second")).toBe("canvas2d");
  await page.waitForTimeout(400); // parked: the lost context is released
  await page.evaluate(() => ((document.querySelector("#second") as HTMLElement).style.left = "0px"));
  await expect.poll(() => rendererOf(page, "#second")).toBe("webgl2");
});

test("a WebGL editor lost (awaiting its restore) when the page hides gets WebGL 2 back when it shows", async ({ page }) => {
  await captureContexts(page);
  await openDoc(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  expect(await rendererOf(page)).toBe("webgl2");
  await loseContext(page, "loseContext");
  await expect.poll(() => rendererOf(page)).toBe("canvas2d");
  // Hidden before any restore: the lost context is released, so a new one on show counts as that restore.
  await setHidden(page, true);
  await setHidden(page, false);
  await expect.poll(() => rendererOf(page)).toBe("webgl2");
  await settle(page);
  expect(await screenAtDoc(page, 1, 1)).toEqual([255, 255, 255, 255]);
});

test("a context lost mid-stroke: Canvas 2D takes over at once, the stroke goes on, and WebGL 2 returns only after pointer-up", async ({ page }) => {
  await captureContexts(page);
  await openDoc(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  expect(await rendererOf(page)).toBe("webgl2");
  await shadow(page).locator(".stage canvas").press("b"); // Pencil
  const a = await docToClient(page, 3, 5);
  const mid = await docToClient(page, 30, 5);
  const b = await docToClient(page, 57, 5);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(mid.x, mid.y, { steps: 8 });
  await loseContext(page, "loseContext");
  await expect.poll(() => rendererOf(page)).toBe("canvas2d");
  // No blank frame: the stand-in shows the painted part and the untouched paper.
  const painted = await screenAtDoc(page, 10, 5);
  expect(painted.slice(0, 3)).not.toEqual([255, 255, 255]);
  expect(await screenAtDoc(page, 10, 30)).toEqual([255, 255, 255, 255]);
  await page.mouse.move(b.x, b.y, { steps: 8 });
  // Restored during the stroke: the swap back waits for the pointer to lift.
  await loseContext(page, "restoreContext");
  await page.waitForTimeout(150);
  expect(await rendererOf(page)).toBe("canvas2d");
  await page.mouse.up();
  await expect.poll(() => rendererOf(page)).toBe("webgl2");
  // Every pixel of the stroke was painted, before and after the loss: no input was lost.
  const row = await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
    const bmp = await createImageBitmap(await el.exportImage(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const c = Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height });
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 5, bmp.width, 1).data;
    return Array.from({ length: bmp.width }, (_, x) => d[x * 4] === 255 && d[x * 4 + 1] === 255 && d[x * 4 + 2] === 255);
  });
  expect(row.slice(3, 58).every((white) => !white)).toBe(true);
  // And the screen shows it exactly on WebGL 2 again.
  await settle(page);
  expect((await screenAtDoc(page, 45, 5)).slice(0, 3)).toEqual(painted.slice(0, 3));
});

test("a hidden page frees the below-active cache and the prefetched frames; they come back when needed", async ({ page }) => {
  await openDoc(page, "auto", { w: 128, h: 96, frames: 3 });
  // A stroke on the top layer builds the below-active cache; the display settles and prefetches.
  const p = await docToClient(page, 4, 4);
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => source(page, "prefetched").then((v) => (v as string[]).length)).toBe(2);
  await expect.poll(() => source(page, "holdsBelow")).toBe(true);
  const setHidden = (hidden: boolean) => page.evaluate((hidden) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await setHidden(true);
  expect(await source(page, "holdsBelow")).toBe(false);
  expect(await source(page, "prefetched")).toEqual([]);
  await setHidden(false);
  await page.mouse.click(p.x + 8, p.y);
  await expect.poll(() => source(page, "prefetched").then((v) => (v as string[]).length)).toBe(2);
  // The neighbours may be prefetched again before the click's stroke is composited (it does not
  // touch them): the below-active cache comes back with that composite, a frame later.
  await expect.poll(() => source(page, "holdsBelow")).toBe(true);
});

test("a frame step to a prefetched frame shows it in the next frame, and keeps the frame it left", async ({ page }) => {
  await openDoc(page, "auto", { w: 512, h: 384, frames: 3 });
  await expect.poll(() => source(page, "prefetched").then((v) => (v as string[]).length)).toBe(2);
  const before = await screenAtDoc(page, 256, 192);
  await shadow(page).locator(".stage canvas").press(".");
  // One animation frame later the new frame is complete on screen, with no recomposite pending.
  const after = await page.evaluate(() => new Promise<boolean>((done) => requestAnimationFrame(() => setTimeout(() => {
    const s = (document.querySelector("pixiful-editor") as unknown as { ws: { viewport: { source: { busy: boolean } } } }).ws.viewport.source;
    done(s.busy);
  }, 0))));
  expect(after).toBe(false);
  const shown = await screenAtDoc(page, 256, 192);
  expect(shown).not.toEqual(before);
  expect(shown.slice(0, 3)).toEqual([100, 150, 90]);
  // The frame left behind is cached as the previous one.
  expect(((await source(page, "prefetched")) as string[]).length).toBeGreaterThanOrEqual(1);
});

test("auto: once WebGPU is given up and WebGL 2 was refused for software rendering, a new document asks for no WebGL context", async ({ page }) => {
  await captureContexts(page);
  await openDoc(page, "auto");
  test.skip(await rendererOf(page) !== "canvas2d", "This browser has hardware WebGL 2 (auto uses it).");
  await page.waitForTimeout(300); // WebGPU's adapter request settles (none, or a software one)
  const count = () => page.evaluate(() => (window as unknown as { gls?: unknown[] }).gls?.length ?? 0);
  const before = await count();
  for (let i = 0; i < 3; i++) await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { getController(): Promise<Controller> };
    (await el.getController()).load({ width: 9, height: 9, layers: [{ key: "l" }], frames: [{ key: "f" }], cels: [], target: { layer: "l", frame: "f" } });
  });
  await settle(page);
  expect(await count()).toBe(before);
  expect(await rendererOf(page)).toBe("canvas2d");
});

// ------------------------------------------------------------ WebGPU (Edge)

test("a WebGPU device lost while it is being created is asked for again, not given up", async ({ page }) => {
  await page.addInitScript(() => {
    const proto = (globalThis as unknown as { GPUAdapter?: { prototype: { requestDevice(...a: unknown[]): Promise<GPUDevice> } } }).GPUAdapter?.prototype;
    if (!proto) return;
    const request = proto.requestDevice;
    let first = true;
    proto.requestDevice = async function (this: unknown, ...a: unknown[]) {
      const device = await request.apply(this, a);
      // The editor's first device is lost before its pipeline is ready (a GPU reset at the wrong time).
      if (first && location.search.includes("pixiful-renderer=webgpu")) {
        first = false;
        device.destroy();
      }
      return device;
    };
  });
  await openDoc(page, "webgpu");
  test.skip(!(await webgpuAvailable(page)), "No WebGPU device in this browser (run with PE_EDGE=1 --project=msedge).");
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
});

test("a WebGPU editor whose device cannot come back after a hidden page falls back to WebGL 2, not Canvas 2D", async ({ page }) => {
  await openDoc(page, "webgpu");
  test.skip(!(await webgpuAvailable(page)), "No WebGPU device in this browser (run with PE_EDGE=1 --project=msedge).");
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
  await page.evaluate(() => {
    let state = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
    // No adapter any more (the GPU process gave up).
    navigator.gpu.requestAdapter = async () => null;
    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => rendererOf(page)).toBe("webgl2");
});

test("auto: an editor out of WebGL 2 retries moves to WebGPU", async ({ page }) => {
  await captureContexts(page);
  await openDoc(page, "auto");
  test.skip(!(await webgpuAvailable(page)), "No WebGPU device in this browser (run with PE_EDGE=1 --project=msedge).");
  test.skip(await rendererOf(page) !== "webgl2", "No hardware WebGL 2 in this browser.");
  for (let round = 0; round < 3; round++) {
    await loseContext(page, "loseContext");
    if (round < 2) {
      await expect.poll(() => rendererOf(page)).toBe("canvas2d");
      await loseContext(page, "restoreContext");
      await expect.poll(() => rendererOf(page)).toBe("webgl2");
    }
  }
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
});

test("a re-inserted WebGPU editor takes no WebGL context on its way back", async ({ page }) => {
  await openDoc(page, "webgpu");
  test.skip(!(await webgpuAvailable(page)), "No WebGPU device in this browser (run with PE_EDGE=1 --project=msedge).");
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
  await page.evaluate(async () => {
    const reg = (globalThis as unknown as Record<symbol, { live: Set<object> }>)[Symbol.for("pixiful.webgl-contexts")]!;
    const w = window as unknown as { peak: number; shown: string[] };
    w.peak = 0;
    w.shown = [];
    const add = reg.live.add.bind(reg.live);
    reg.live.add = (o: object) => {
      const r = add(o);
      w.peak = Math.max(w.peak, reg.live.size);
      return r;
    };
    const el = document.querySelector("pixiful-editor") as HTMLElement & { ready: Promise<void> };
    new MutationObserver(() => {
      const r = (el.shadowRoot!.querySelector(".stage") as HTMLElement | null)?.dataset.renderer;
      if (r && r !== w.shown.at(-1)) w.shown.push(r);
    }).observe(el.shadowRoot!, { subtree: true, childList: true, attributeFilter: ["data-renderer"] });
    const parent = el.parentNode!;
    el.remove();
    await new Promise((r) => setTimeout(r, 0));
    parent.append(el);
    await el.ready;
  });
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
  const w = await page.evaluate(() => {
    const w = window as unknown as { peak: number; shown: string[] };
    return { peak: w.peak, shown: w.shown };
  });
  expect(w.peak).toBe(0);
  expect(w.shown).not.toContain("webgl2");
  expect(w.shown.at(-1)).toBe("webgpu");
});

test("the brush cursor follows the predicted pointer; painted pixels and the hover follow only real events", async ({ page }) => {
  await openDoc(page, "canvas2d");
  await shadow(page).locator(".stage canvas").press("b"); // Pencil
  const [a, b, c] = [await docToClient(page, 5, 20), await docToClient(page, 15, 20), await docToClient(page, 30, 35)];
  await page.evaluate(() => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas")!;
    canvas.addEventListener("pointerdown", (e) => ((window as unknown as { pid: number }).pid = (e as PointerEvent).pointerId), { capture: true });
  });
  /** A move to `to` whose browser prediction is `ahead` (synthetic events carry none of their own). */
  const moveWithPrediction = (to: { x: number; y: number }, ahead: { x: number; y: number }, buttons: number) => page.evaluate(([to, ahead, buttons]) => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas")!;
    const init = { bubbles: true, composed: true, pointerType: "mouse", isPrimary: true, pointerId: (window as unknown as { pid?: number }).pid ?? 1, buttons };
    const e = new PointerEvent("pointermove", { ...init, clientX: to.x, clientY: to.y });
    const predicted = new PointerEvent("pointermove", { ...init, clientX: ahead.x, clientY: ahead.y });
    Object.defineProperty(e, "getPredictedEvents", { value: () => [predicted] });
    canvas.dispatchEvent(e);
  }, [to, ahead, buttons] as const);
  const state = () => page.evaluate(() => {
    const vp = (document.querySelector("pixiful-editor") as unknown as { ws: { viewport: { vector: { predicted: unknown }; editor: { hover: unknown } } } }).ws.viewport;
    return { predicted: vp.vector.predicted, hover: vp.editor.hover };
  });
  // Hovering: the cursor leads; the hover (status bar, rulers) stays on the real pointer.
  await moveWithPrediction(a, c, 0);
  expect(await state()).toEqual({ predicted: { x: 30, y: 35 }, hover: { x: 5, y: 20 } });
  // Drawing: the prediction never paints.
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await moveWithPrediction(b, c, 1);
  expect((await state()).predicted).toEqual({ x: 30, y: 35 });
  await page.mouse.move(b.x, b.y);
  await page.mouse.up();
  expect((await state()).predicted).toBeNull();
  const painted = await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
    const bmp = await createImageBitmap(await el.exportImage(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const ctx = Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height }).getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    const white = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data].join() === "255,255,255,255";
    return { stroke: !white(10, 20), predicted: !white(30, 35) };
  });
  expect(painted).toEqual({ stroke: true, predicted: false });
});

/** A synthetic hover move to `to` whose browser prediction is `ahead`. */
const hoverWithPrediction = (page: Page, to: { x: number; y: number }, ahead: { x: number; y: number }) => page.evaluate(([to, ahead]) => {
  const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas")!;
  const init = { bubbles: true, composed: true, pointerType: "mouse", isPrimary: true, pointerId: 1, buttons: 0 };
  const e = new PointerEvent("pointermove", { ...init, clientX: to.x, clientY: to.y });
  const predicted = new PointerEvent("pointermove", { ...init, clientX: ahead.x, clientY: ahead.y });
  Object.defineProperty(e, "getPredictedEvents", { value: () => [predicted] });
  canvas.dispatchEvent(e);
}, [to, ahead] as const);

/** The prediction, the hover, and the cell the brush cursor is drawn on now. */
const cursor = (page: Page) => page.evaluate(() => {
  const vp = (document.querySelector("pixiful-editor") as unknown as {
    ws: { viewport: { view: object; vector: { predicted: unknown; cursorCell(v: object, now: number): unknown }; editor: { hover: unknown } } };
  }).ws.viewport;
  return { predicted: vp.vector.predicted, hover: vp.editor.hover, drawn: vp.vector.cursorCell(vp.view, performance.now()) };
});

test("the predicted cursor gives way to the keyboard crosshair, to a zoom, and to the real position once the pointer stops", async ({ page }) => {
  await openDoc(page, "canvas2d");
  const canvas = shadow(page).locator(".stage canvas");
  await canvas.press("b"); // Pencil; focuses the canvas
  const [a, c] = [await docToClient(page, 5, 20), await docToClient(page, 30, 35)];
  // The pointer stops: within about a frame the cursor is drawn on the real cell again.
  await hoverWithPrediction(page, a, c);
  expect((await cursor(page)).predicted).toEqual({ x: 30, y: 35 });
  await page.waitForTimeout(100);
  expect((await cursor(page)).drawn).toEqual({ x: 5, y: 20 });
  // The keyboard crosshair (Enter, arrows) moves the hover: the prediction goes.
  await hoverWithPrediction(page, a, c);
  await canvas.press("Enter");
  await canvas.press("ArrowRight");
  let s = await cursor(page);
  expect(s.hover).not.toEqual({ x: 5, y: 20 });
  expect(s.predicted).toBeNull();
  expect(s.drawn).toEqual(s.hover);
  // A keyboard zoom: the prediction was in cells of the old view.
  await page.mouse.move(a.x, a.y);
  await hoverWithPrediction(page, a, await docToClient(page, 6, 20));
  expect((await cursor(page)).predicted).toEqual({ x: 6, y: 20 });
  await canvas.press("+");
  s = await cursor(page);
  expect(s.predicted).toBeNull();
  expect(s.drawn).toEqual(s.hover);
});

test("a prediction of the hovered cell, or under a tool without a brush cursor, is none", async ({ page }) => {
  await openDoc(page, "canvas2d");
  const canvas = shadow(page).locator(".stage canvas");
  await canvas.press("b"); // Pencil
  const [a, b, c] = [await docToClient(page, 5, 20), await docToClient(page, 5.2, 20.2), await docToClient(page, 30, 35)];
  await hoverWithPrediction(page, a, c);
  expect((await cursor(page)).predicted).toEqual({ x: 30, y: 35 });
  // The browser predicts the cell the pointer is already on: the cursor stays there, and the old prediction goes.
  await hoverWithPrediction(page, a, b);
  expect((await cursor(page)).predicted).toBeNull();
  // The Hand shows no brush cursor: the predicted events are not even read.
  await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { setTool(t: string): void }).setTool("hand"));
  const read = await page.evaluate(([to, ahead]) => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas")!;
    let n = 0;
    const e = new PointerEvent("pointermove", { bubbles: true, composed: true, pointerType: "mouse", isPrimary: true, pointerId: 1, clientX: to.x, clientY: to.y });
    Object.defineProperty(e, "getPredictedEvents", { value: () => (n++, [new PointerEvent("pointermove", { clientX: ahead.x, clientY: ahead.y })]) });
    canvas.dispatchEvent(e);
    return n;
  }, [a, c] as const);
  expect(read).toBe(0);
  expect((await cursor(page)).predicted).toBeNull();
});

/** Holds back the device `requestDevice` resolves with until `window.open()` (WebGPU pages only). */
async function gateDevices(page: Page) {
  await page.addInitScript(() => {
    const proto = (globalThis as unknown as { GPUAdapter?: { prototype: { requestDevice(...a: unknown[]): Promise<GPUDevice> } } }).GPUAdapter?.prototype;
    if (!proto) return;
    const request = proto.requestDevice;
    const w = window as unknown as { gate?: Promise<void>; open?: () => void; devs: GPUDevice[] };
    w.devs = [];
    w.gate = new Promise<void>((r) => (w.open = r));
    proto.requestDevice = async function (this: unknown, ...a: unknown[]) {
      const device = await request.apply(this, a);
      w.devs.push(device);
      if (location.search.includes("pixiful-renderer=webgpu")) await w.gate;
      return device;
    };
  });
}

test("a WebGPU backend whose device is lost while it is held for a stroke is not adopted dead: a new device is asked for", async ({ page }) => {
  await gateDevices(page);
  await openDoc(page, "webgpu");
  // A device was created (and is held back by the gate): an adapter alone is not enough.
  const device = await page.waitForFunction(() => (window as unknown as { devs?: unknown[] }).devs?.length, null, { timeout: 5000 }).then(() => true, () => false);
  test.skip(!device, "No WebGPU device in this browser (run with PE_EDGE=1 --project=msedge).");
  expect(await rendererOf(page)).not.toBe("webgpu"); // the stand-in draws
  await shadow(page).locator(".stage canvas").press("b");
  const [a, b] = [await docToClient(page, 3, 5), await docToClient(page, 40, 5)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  // WebGPU becomes ready mid-stroke (held for pointer-up), then its device is lost before pointer-up.
  await page.evaluate(() => (window as unknown as { open: () => void }).open());
  await page.waitForTimeout(500);
  expect(await rendererOf(page)).not.toBe("webgpu");
  await page.evaluate(() => (window as unknown as { devs: GPUDevice[] }).devs.at(-1)!.destroy());
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
  const lost = await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { ws: { viewport: { life: { backend: { lost?: boolean } } } } }).ws.viewport.life.backend.lost);
  expect(lost).toBe(false);
  // It draws: the stroke shows on screen.
  expect((await screenAtDoc(page, 20, 5)).slice(0, 3)).not.toEqual([255, 255, 255]);
});

test("one WebGPU creation failure and one later device loss are two losses, within the retries", async ({ page }) => {
  await page.addInitScript(() => {
    const proto = (globalThis as unknown as { GPUAdapter?: { prototype: { requestDevice(...a: unknown[]): Promise<GPUDevice> } } }).GPUAdapter?.prototype;
    if (!proto) return;
    const request = proto.requestDevice;
    let first = true;
    const w = window as unknown as { devs: GPUDevice[] };
    w.devs = [];
    proto.requestDevice = async function (this: unknown, ...a: unknown[]) {
      const device = await request.apply(this, a);
      w.devs.push(device);
      if (first && location.search.includes("pixiful-renderer=webgpu")) {
        first = false;
        device.destroy();
      }
      return device;
    };
  });
  await openDoc(page, "webgpu");
  test.skip(!(await webgpuAvailable(page)), "No WebGPU device in this browser (run with PE_EDGE=1 --project=msedge).");
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
  // A GPU reset in use: the second of LOSS_RETRIES = 2.
  await page.evaluate(() => (window as unknown as { devs: GPUDevice[] }).devs.at(-1)!.destroy());
  await page.waitForTimeout(300);
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
});
