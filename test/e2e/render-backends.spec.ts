/**
 * Render backends: the GPU backends (WebGL 2, WebGPU) show the artwork with the hit-testing pixel
 * mapping at every zoom and device pixel ratio; WebGL 2 demotes to Canvas 2D on a context loss and
 * comes back after a restore (at most twice), and the page-wide context budget sends extra editors
 * to Canvas 2D, or to WebGPU where the page has a hardware adapter. WebGPU swaps in once its device
 * is ready, demotes to the next backend on a device loss and comes back with a new device (at most
 * twice). Each test forces `?pixiful-renderer=<backend>`, which accepts software rendering, so the
 * WebGL 2 tests run on headless SwiftShader too. The WebGPU tests skip where the browser cannot
 * create a device (Playwright's Chromium on Windows, headless Firefox and WebKit); run them with
 * PE_EDGE=1 --project=msedge (playwright.config.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import { afterPromotion, openApp, rendererOf, shadow } from "./helpers.js";

const W = 61, H = 47;

/** Opens the app on a given renderer with a 61×47 test document: 40% opaque, 25% translucent, 35% transparent. */
async function openWith(page: Page, renderer: string) {
  const app = await openApp(page);
  await page.goto(`pixiful/?pixiful-renderer=${renderer}`);
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  await page.evaluate(async ([w, h]) => {
    let seed = 7;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const r = rnd();
      const a = r < 0.4 ? 255 : r < 0.65 ? 1 + Math.floor(rnd() * 254) : 0;
      data.set([Math.floor(rnd() * 256), Math.floor(rnd() * 256), Math.floor(rnd() * 256), a], i * 4);
    }
    (window as unknown as { testArt: number[] }).testArt = [...data];
    const el = document.querySelector("pixiful-editor") as unknown as { getController(): Promise<{ load(i: unknown): unknown }> };
    (await el.getController()).load({ width: w, height: h, layers: [{ key: "l" }], frames: [{ key: "f" }], cels: [{ layer: "l", frame: "f", width: w, height: h, data }], target: { layer: "l", frame: "f" } });
  }, [W, H] as const);
  await afterPromotion(page);
  await settle(page);
  return app;
}

async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

/** The screen readback hook (WebGPU answers with a promise). */
type ReadScreen = (x: number, y: number, w: number, h: number, presented?: boolean) => Uint8ClampedArray | Promise<Uint8ClampedArray>;

/**
 * Reads the whole visible artwork through the screen readback hook and checks every device pixel
 * whose document pixel (by the hit-testing formula) is opaque: it must show that pixel's exact color.
 */
async function opaqueMismatches(page: Page, presented = false): Promise<{ zoom: number; checked: number; wrong: number }> {
  return page.evaluate(async ([w, h, presented]) => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom, , cw, ch] = canvas.dataset.view!.split(",").map(Number) as number[];
    const art = (window as unknown as { testArt: number[] }).testArt;
    const x0 = Math.max(0, Math.floor(panX!)), y0 = Math.max(0, Math.floor(panY!));
    const x1 = Math.min(cw!, Math.ceil(panX! + w * zoom!)), y1 = Math.min(ch!, Math.ceil(panY! + h * zoom!));
    const read = (canvas as unknown as Record<symbol, ReadScreen>)[Symbol.for("pixiful.readScreen")]!;
    const px = await read(x0, y0, x1 - x0, y1 - y0, presented);
    let checked = 0, wrong = 0;
    for (let y = y0; y < y1; y++) {
      const dy = Math.floor((y + 0.5 - panY!) / zoom!);
      if (dy < 0 || dy >= h) continue;
      for (let x = x0; x < x1; x++) {
        const dx = Math.floor((x + 0.5 - panX!) / zoom!);
        if (dx < 0 || dx >= w) continue;
        const s = (dy * w + dx) * 4;
        if (art[s + 3] !== 255) continue;
        const o = ((y - y0) * (x1 - x0) + (x - x0)) * 4;
        checked++;
        if (px[o] !== art[s] || px[o + 1] !== art[s + 1] || px[o + 2] !== art[s + 2] || px[o + 3] !== 255) wrong++;
      }
    }
    return { zoom: zoom!, checked, wrong };
  }, [W, H, presented] as const);
}

/** The artwork, and it with a margin around it (edge hairline, shadow), as the screen shows it. */
async function screenBoxes(page: Page): Promise<{ view: string; art: string; around: string }> {
  return page.evaluate(async ([w, h]) => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom, , cw, ch] = canvas.dataset.view!.split(",").map(Number) as number[];
    const read = (canvas as unknown as Record<symbol, ReadScreen>)[Symbol.for("pixiful.readScreen")]!;
    const box = async (m: number) => {
      const x0 = Math.max(0, Math.floor(panX! - m)), y0 = Math.max(0, Math.floor(panY! - m));
      const x1 = Math.min(cw!, Math.ceil(panX! + w * zoom! + m)), y1 = Math.min(ch!, Math.ceil(panY! + h * zoom! + m));
      // As a string: a megabyte of numbers is slow to send as JSON.
      const px = await read(x0, y0, x1 - x0, y1 - y0);
      let out = "";
      for (let i = 0; i < px.length; i += 8192) out += String.fromCharCode(...px.subarray(i, i + 8192));
      return out;
    };
    return { view: canvas.dataset.view!, art: await box(0), around: await box(24) };
  }, [W, H] as const);
}

/** The largest channel difference between two screen boxes (255 when their sizes differ). */
function worst(a: string, b: string) {
  let m = a.length === b.length ? 0 : 255;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a.charCodeAt(i) - b.charCodeAt(i)));
  return m;
}

/** Loads the test document with every alpha set to 0, leaving only what lies under the artwork. */
async function loadTransparent(page: Page) {
  await page.evaluate(async ([w, h]) => {
    const data = new Uint8Array(w * h * 4);
    const el = document.querySelector("pixiful-editor") as unknown as { getController(): Promise<{ load(i: unknown): unknown }> };
    (await el.getController()).load({ width: w, height: h, layers: [{ key: "l" }], frames: [{ key: "f" }], cels: [{ layer: "l", frame: "f", width: w, height: h, data }], target: { layer: "l", frame: "f" } });
  }, [W, H] as const);
  await settle(page);
}

/** The visible artwork's screen pixels and the view they were read at. */
function readArt(page: Page) {
  return page.evaluate(async ([w, h]) => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom, , cw, ch] = canvas.dataset.view!.split(",").map(Number) as number[];
    const x0 = Math.max(0, Math.floor(panX!)), y0 = Math.max(0, Math.floor(panY!));
    const x1 = Math.min(cw!, Math.ceil(panX! + w * zoom!)), y1 = Math.min(ch!, Math.ceil(panY! + h * zoom!));
    const read = (canvas as unknown as Record<symbol, ReadScreen>)[Symbol.for("pixiful.readScreen")]!;
    const px = await read(x0, y0, x1 - x0, y1 - y0);
    let s = "";
    for (let i = 0; i < px.length; i += 8192) s += String.fromCharCode(...px.subarray(i, i + 8192));
    return { view: canvas.dataset.view!, box: [x0, y0, x1, y1] as const, px: s };
  }, [W, H] as const);
}

async function webgl2Available(page: Page) {
  return page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
}

/** True when this browser can create a WebGPU device (Playwright's Chromium on Windows cannot). */
async function webgpuAvailable(page: Page) {
  return page.evaluate(async () => {
    try {
      const adapter = await navigator.gpu?.requestAdapter();
      const device = await adapter?.requestDevice();
      device?.destroy();
      return !!device;
    } catch {
      return false;
    }
  });
}

/** Opens the app on `renderer`; for WebGPU, skips without a device and waits for the swap. */
async function openOn(page: Page, renderer: "canvas2d" | "webgl2" | "webgpu") {
  const app = await openWith(page, renderer);
  if (renderer === "webgl2") test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  else if (renderer === "webgpu") {
    test.skip(!(await webgpuAvailable(page)), "No WebGPU device in this browser (run with PE_EDGE=1 --project=msedge).");
    await expect.poll(() => rendererOf(page)).toBe("webgpu");
    await settle(page);
  }
  return app;
}

// Canvas 2D too: at fractional zoom >= 1 it draws the artwork in exact strips (17-render-lifecycle.md).
for (const renderer of ["canvas2d", "webgl2", "webgpu"] as const) {
  for (const dpr of [1, 1.5, 2]) {
    test.describe(`${renderer} pixel mapping at DPR ${dpr}`, () => {
      test.use({ deviceScaleFactor: dpr });
      test("opaque artwork is exact under the hit-testing mapping at fractional and integer zoom", async ({ page }) => {
        await openOn(page, renderer);
        expect(await rendererOf(page)).toBe(renderer);
        // The top canvas stays the only `.stage canvas`: the GPU canvas is in a closed shadow root.
        expect(await shadow(page).locator(".stage canvas").count()).toBe(1);
        const zooms = new Set<number>();
        for (let step = 0; step < 3; step++) {
          const r = await opaqueMismatches(page);
          zooms.add(r.zoom);
          expect(r.checked).toBeGreaterThan(100);
          expect(r, `zoom ${r.zoom}`).toMatchObject({ wrong: 0 });
          // The presented canvas itself (format, alpha mode, color space), not an offscreen redraw.
          const shown = await opaqueMismatches(page, true);
          expect(shown, `presented, zoom ${r.zoom}`).toMatchObject({ checked: r.checked, wrong: 0 });
          await shadow(page).locator(".stage canvas").press("=");
          await settle(page);
        }
        // The fitted view is fractional; the zoom steps land on whole levels.
        expect([...zooms].some((z) => !Number.isInteger(z))).toBe(true);
        expect([...zooms].some((z) => Number.isInteger(z))).toBe(true);
      });
    });
  }
}

for (const renderer of ["webgl2", "webgpu"] as const) test(`${renderer} blends translucent artwork over the checker with exact straight-alpha math`, async ({ page }) => {
  await openOn(page, renderer);
  expect(await rendererOf(page)).toBe(renderer);
  const art = (await page.evaluate(() => (window as unknown as { testArt: number[] }).testArt));
  const shown = await readArt(page);
  // The same view with nothing drawn: the checker (and bed) under every device pixel.
  await loadTransparent(page);
  const under = await readArt(page);
  expect(under.view).toBe(shown.view);
  const [panX, panY, zoom] = shown.view.split(",").map(Number) as [number, number, number];
  expect(Number.isInteger(zoom)).toBe(false); // the fitted view: fractional zoom
  const [x0, y0, x1] = shown.box;
  let checked = 0, worst = 0;
  for (let i = 0; i < shown.px.length; i += 4) {
    const x = x0 + ((i / 4) % (x1 - x0)), y = y0 + Math.floor(i / 4 / (x1 - x0));
    const dx = Math.floor((x + 0.5 - panX) / zoom), dy = Math.floor((y + 0.5 - panY) / zoom);
    if (dx < 0 || dy < 0 || dx >= W || dy >= H) continue;
    const s = (dy * W + dx) * 4, a = art[s + 3]! / 255;
    if (a === 0 || a === 1) continue;
    checked++;
    for (let c = 0; c < 3; c++) {
      const want = art[s + c]! * a + under.px.charCodeAt(i + c) * (1 - a);
      worst = Math.max(worst, Math.abs(shown.px.charCodeAt(i + c) - want));
    }
  }
  expect(checked).toBeGreaterThan(100);
  // Float blending, quantized once: within 1 of the exact value (the ±2 below is Canvas 2D's 8-bit premultiplied rounding).
  expect(worst).toBeLessThanOrEqual(1);
});

test("WebGL 2 and Canvas 2D show the same screen at integer zoom", async ({ browser }) => {
  const shots: Array<{ view: string; art: string; around: string }> = [];
  for (const renderer of ["webgl2", "canvas2d"]) {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await openWith(page, renderer);
    if (renderer === "webgl2" && !(await webgl2Available(page))) test.skip(true, "No WebGL 2 in this browser.");
    expect(await rendererOf(page)).toBe(renderer);
    await shadow(page).locator(".stage canvas").press("=");
    await settle(page);
    shots.push(await screenBoxes(page));
    await page.close();
  }
  const [gpu, cpu] = shots as [typeof shots[0], typeof shots[0]];
  expect(Number(gpu.view.split(",")[2]) % 1).toBe(0);
  expect(gpu.view).toBe(cpu.view);
  // On the artwork, opaque and transparent pixels match exactly and translucent ones over the
  // checker within 2 (GPU float blending against the browsers' 8-bit premultiplied 2D blending:
  // 1 in Chromium, 2 in Firefox, see 05-render-benchmarks.md).
  expect(worst(gpu.art, cpu.art)).toBeLessThanOrEqual(2);
  // Around it, the analytic shadow approximates Canvas 2D's blurred one closely.
  expect(worst(gpu.around, cpu.around)).toBeLessThanOrEqual(4);
});

test("WebGPU and WebGL 2 show the same screen at fractional and integer zoom", async ({ browser }) => {
  const shots: Array<Array<{ view: string; art: string; around: string }>> = [];
  for (const renderer of ["webgpu", "webgl2"] as const) {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await openOn(page, renderer);
    expect(await rendererOf(page)).toBe(renderer);
    // Grid on, so its lines are compared too; the fitted (fractional) view, then two whole levels.
    await shadow(page).locator(".stage canvas").press("#");
    const views = [];
    for (let step = 0; step < 3; step++) {
      await settle(page);
      views.push(await screenBoxes(page));
      await shadow(page).locator(".stage canvas").press("=");
    }
    shots.push(views);
    await page.close();
  }
  const [gpu, gl] = shots as [typeof shots[0], typeof shots[0]];
  for (let i = 0; i < gpu.length; i++) {
    expect(gpu[i]!.view).toBe(gl[i]!.view);
    // The same shader and uniforms on two GPU APIs: at most 1 apart (float rounding of the
    // translucent blends and the analytic shadow).
    expect(worst(gpu[i]!.art, gl[i]!.art), gpu[i]!.view).toBeLessThanOrEqual(1);
    expect(worst(gpu[i]!.around, gl[i]!.around), gpu[i]!.view).toBeLessThanOrEqual(1);
  }
});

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

test("a lost WebGL context demotes to Canvas 2D at once and comes back after a restore, twice", async ({ page }) => {
  await captureContexts(page);
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  expect(await rendererOf(page)).toBe("webgl2");
  const loseLast = (op: "loseContext" | "restoreContext") => page.evaluate((op) => {
    const w = window as unknown as { gls: WebGL2RenderingContext[]; lose?: WEBGL_lose_context };
    // The editor's context (its canvas sits in a shadow root), not the detached availability probe.
    // A lost context returns no extensions: keep the one taken before the first loss.
    w.lose ??= w.gls.filter((g) => (g.canvas as HTMLCanvasElement).parentNode).at(-1)!.getExtension("WEBGL_lose_context")!;
    w.lose[op]();
  }, op);
  for (let round = 0; round < 3; round++) {
    await loseLast("loseContext");
    await expect.poll(() => rendererOf(page)).toBe("canvas2d");
    // Canvas 2D shows the artwork at once (at integer zoom it is exact too).
    await shadow(page).locator(".stage canvas").press("=");
    await settle(page);
    expect((await opaqueMismatches(page)).wrong).toBe(0);
    await loseLast("restoreContext");
    // Two restores bring WebGL 2 back; after the third loss the editor stays on Canvas 2D.
    if (round < 2) await expect.poll(() => rendererOf(page)).toBe("webgl2");
    else {
      await settle(page);
      await settle(page);
      expect(await rendererOf(page)).toBe("canvas2d");
    }
    await settle(page);
    expect((await opaqueMismatches(page)).wrong).toBe(0);
  }
});

/** Adds a small editor to the page (renderer from the page override, else auto). */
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

/** Live WebGL contexts in the page-wide budget. */
function liveContexts(page: Page) {
  return page.evaluate(() => (globalThis as unknown as Record<symbol, { live: Set<object> } | undefined>)[Symbol.for("pixiful.webgl-contexts")]?.live.size ?? 0);
}

test("a mounted editor draws its first frame with Canvas 2D and reaches WebGL 2 right after, drawn in the swap's own task", async ({ page }) => {
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  // The app's editor was promoted too, and shows its artwork exactly.
  expect(await rendererOf(page)).toBe("webgl2");
  expect((await opaqueMismatches(page)).wrong).toBe(0);
  const r = await page.evaluate(async () => {
    const el = document.createElement("pixiful-editor") as HTMLElement & { options: object; ready: Promise<void> };
    el.style.cssText = "position:fixed;left:0;top:0;width:300px;height:200px;z-index:50";
    el.options = { width: 8, height: 8 };
    document.body.append(el);
    await el.ready;
    const t0 = performance.now();
    const stage = el.shadowRoot!.querySelector(".stage") as HTMLElement;
    const canvas = stage.querySelector("canvas")!;
    const read = (canvas as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray>)[Symbol.for("pixiful.readScreen")]!;
    const center = () => [...read(canvas.width >> 1, canvas.height >> 1, 1, 1)];
    const atReady = stage.dataset.renderer;
    // Read in the task that swapped (a mutation observer runs before that task ends): the GPU
    // canvas already holds the frame, so no blank frame can be presented.
    const swapped = atReady === "canvas2d" ? await new Promise<{ kind?: string; px: number[]; ms: number }>((done) => {
      new MutationObserver((_, mo) => {
        mo.disconnect();
        done({ kind: stage.dataset.renderer, px: center(), ms: performance.now() - t0 });
      }).observe(stage, { attributeFilter: ["data-renderer"] });
    }) : null;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return { atReady, swapped, after: center() };
  });
  expect(r.atReady).toBe("canvas2d");
  expect(r.swapped?.kind).toBe("webgl2");
  expect(r.swapped!.ms).toBeLessThan(1000);
  expect(r.swapped!.px).toEqual(r.after);
});

test("an editor removed right after its first frame draws nothing more", async ({ page }) => {
  // A frame requested during teardown once drew into the released Canvas 2D backend (a drawImage
  // of a 0 × 0 canvas, uncaught), found on a Pixel 8 Pro.
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openWith(page, "canvas2d");
  await page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    for (let i = 0; i < 4; i++) {
      const el = document.createElement("pixiful-editor") as HTMLElement & { options: object; ready: Promise<void> };
      el.style.cssText = "position:fixed;left:0;top:0;width:300px;height:200px;z-index:50";
      el.options = { width: 64, height: 64 };
      document.body.append(el);
      await el.ready;
      while (!el.shadowRoot!.querySelector<HTMLElement>(".stage canvas")?.dataset.view) await frame();
      await frame();
      el.remove();
      await new Promise((done) => setTimeout(done, 0));
    }
    for (let i = 0; i < 5; i++) await frame();
  });
  expect(errors).toEqual([]);
});

test("editors beyond the page budget of two WebGL contexts draw with Canvas 2D", async ({ page }) => {
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  await addEditor(page, "second");
  await addEditor(page, "third");
  expect(await rendererOf(page)).toBe("webgl2");
  expect(await rendererOf(page, "#second")).toBe("webgl2");
  expect(await rendererOf(page, "#third")).toBe("canvas2d");
  // A disconnected editor frees its slot: the editor refused for the budget takes it.
  await page.evaluate(() => document.querySelector("#second")!.remove());
  await expect.poll(() => rendererOf(page, "#third")).toBe("webgl2");
  expect(await liveContexts(page)).toBe(2);
  // A removed editor's context is kept for the next one, which takes it at mount.
  await page.evaluate(() => document.querySelector("#third")!.remove());
  await settle(page);
  await addEditor(page, "fourth");
  expect(await rendererOf(page, "#fourth")).toBe("webgl2");
});

test("WebGPU swaps in for its stand-in and frees it", async ({ page }) => {
  await openWith(page, "webgpu");
  test.skip(!(await webgpuAvailable(page)), "No WebGPU device in this browser.");
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
  // A second editor: WebGL 2 (or Canvas 2D) draws until WebGPU is ready on the shared device.
  await addEditor(page, "second");
  await expect.poll(() => rendererOf(page, "#second")).toBe("webgpu");
  const layers = await page.evaluate(() => ["pixiful-editor", "#second"].map((sel) =>
    // GPU canvases sit in `z-index: -1` layers after the top canvas: only WebGPU's is left.
    document.querySelector(sel)!.shadowRoot!.querySelectorAll('.stage > [style*="z-index: -1"]').length));
  expect(layers).toEqual([1, 1]);
  // Neither editor holds a WebGL context once WebGPU draws.
  expect(await liveContexts(page)).toBe(0);
  // The first editor still shows its artwork exactly after the second one joined the device.
  expect((await opaqueMismatches(page)).wrong).toBe(0);
});

test("a lost WebGPU device demotes to WebGL 2 at once and comes back with a new device, twice", async ({ page }) => {
  await openOn(page, "webgpu");
  // Records every backend the stage shows after the loss: the new device can arrive within a poll.
  const loseDevice = () => page.evaluate(async () => {
    const w = window as unknown as { shown: string[] };
    w.shown = [];
    const stage = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage") as HTMLElement;
    new MutationObserver(() => w.shown.push(stage.dataset.renderer!)).observe(stage, { attributeFilter: ["data-renderer"] });
    const reg = (globalThis as unknown as Record<symbol, { request: Promise<{ device: GPUDevice }> | null }>)[Symbol.for("pixiful.webgpu-device")]!;
    (await reg.request!).device.destroy();
  });
  const shown = () => page.evaluate(() => (window as unknown as { shown: string[] }).shown);
  for (let round = 0; round < 3; round++) {
    await loseDevice();
    // The next backend of the chain takes over first.
    await expect.poll(async () => (await shown())[0]).toBe("webgl2");
    await settle(page);
    expect((await opaqueMismatches(page)).wrong).toBe(0);
    // Two new devices bring WebGPU back; after the third loss the editor stays on WebGL 2.
    if (round < 2) await expect.poll(() => rendererOf(page)).toBe("webgpu");
    else {
      await page.waitForTimeout(500);
      expect(await rendererOf(page)).toBe("webgl2");
    }
    await settle(page);
    expect((await opaqueMismatches(page)).wrong).toBe(0);
  }
});

test("auto: editors past the WebGL budget of two use WebGPU, which has no context cap", async ({ page }) => {
  await openWith(page, "auto");
  test.skip(!(await webgpuAvailable(page)), "No WebGPU device in this browser.");
  // Auto refuses software rendering: this needs a hardware WebGL 2 and a hardware WebGPU adapter.
  test.skip(await rendererOf(page) !== "webgl2", "No hardware WebGL 2 in this browser.");
  for (const id of ["e2", "e3", "e4", "e5", "e6"]) await addEditor(page, id);
  const all = () => Promise.all([rendererOf(page), ...["#e2", "#e3", "#e4", "#e5", "#e6"].map((id) => rendererOf(page, id))]);
  await expect.poll(async () => (await all()).filter((k) => k === "webgpu").length).toBe(4);
  const kinds = await all();
  expect(kinds.filter((k) => k === "webgl2").length).toBe(2);
  expect(kinds.slice(0, 2)).toEqual(["webgl2", "webgl2"]);
  expect(await liveContexts(page)).toBe(2);

  // A hidden page releases every backend and the shared device; showing it gives each editor
  // back what it drew with (WebGPU editors take no WebGL context on the way back).
  const setHidden = (hidden: boolean) => page.evaluate((hidden) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await setHidden(true);
  expect(await liveContexts(page)).toBe(0);
  expect(await page.evaluate(() => (globalThis as unknown as Record<symbol, { request: unknown } | undefined>)[Symbol.for("pixiful.webgpu-device")]?.request ?? null)).toBeNull();
  await setHidden(false);
  await expect.poll(async () => (await all()).filter((k) => k === "webgpu").length).toBe(4);
  expect(await all()).toEqual(kinds);
  expect(await liveContexts(page)).toBe(2);
});

/** Fakes the page being hidden and shown again (headless pages stay visible); returns the live contexts while hidden. */
function hideAndShow(page: Page) {
  return page.evaluate(() => {
    let state = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
    const live = (globalThis as unknown as Record<symbol, { live: Set<object> }>)[Symbol.for("pixiful.webgl-contexts")]!.live.size;
    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    return live;
  });
}

const registry = (page: Page) => page.evaluate(() => {
  const r = (globalThis as unknown as Record<symbol, { live: Set<object>; backoff: boolean }>)[Symbol.for("pixiful.webgl-contexts")]!;
  return { live: r.live.size, backoff: r.backoff };
});

test("after a context loss, an editor that had WebGL 2 gets it back on show and re-insert", async ({ page }) => {
  await captureContexts(page);
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  const lose = (op: "loseContext" | "restoreContext") => page.evaluate((op) => {
    const w = window as unknown as { gls: WebGL2RenderingContext[]; lose?: WEBGL_lose_context };
    w.lose ??= w.gls.filter((g) => (g.canvas as HTMLCanvasElement).parentNode).at(-1)!.getExtension("WEBGL_lose_context")!;
    w.lose[op]();
  }, op);
  await lose("loseContext");
  await expect.poll(() => rendererOf(page)).toBe("canvas2d");
  expect((await registry(page)).backoff).toBe(true);
  // While backing off, a new editor that never had a context draws with Canvas 2D.
  await page.evaluate(async () => {
    const el = document.createElement("pixiful-editor") as HTMLElement & { options: object; ready: Promise<void> };
    el.id = "late";
    el.style.cssText = "position:fixed;left:0;top:0;width:200px;height:150px;z-index:50";
    el.options = { width: 8, height: 8 };
    document.body.append(el);
    await el.ready;
  });
  await afterPromotion(page);
  expect(await rendererOf(page, "#late")).toBe("canvas2d");
  await page.evaluate(() => document.querySelector("#late")!.remove());
  await lose("restoreContext");
  await expect.poll(() => rendererOf(page)).toBe("webgl2");
  // A restore that draws again ends the back-off.
  expect((await registry(page)).backoff).toBe(false);
  // Hidden: the context is released; shown: it comes back.
  expect(await hideAndShow(page)).toBe(0);
  await settle(page);
  expect(await rendererOf(page)).toBe("webgl2");
  expect((await opaqueMismatches(page)).wrong).toBe(0);
  // Backing off again (as after another eviction), the editor still gets its context back.
  await page.evaluate(() => {
    const r = (globalThis as unknown as Record<symbol, { backoff: boolean; backoffAt?: number }>)[Symbol.for("pixiful.webgl-contexts")]!;
    r.backoff = true;
    r.backoffAt = performance.now();
  });
  expect(await hideAndShow(page)).toBe(0);
  await settle(page);
  expect(await rendererOf(page)).toBe("webgl2");
  // And after a re-insert, which mounts a new viewport in the same shadow root.
  await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as HTMLElement & { ready: Promise<void> };
    const parent = el.parentNode!;
    el.remove();
    await new Promise((r) => setTimeout(r, 0));
    parent.append(el);
    await el.ready;
  });
  await expect.poll(() => rendererOf(page)).toBe("webgl2");
});

test("an editor hidden with display: none releases its WebGL context and takes it back when shown", async ({ page }) => {
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  expect((await registry(page)).live).toBe(1);
  await page.evaluate(() => ((document.querySelector("pixiful-editor") as HTMLElement).style.display = "none"));
  await expect.poll(async () => (await registry(page)).live).toBe(0);
  await page.evaluate(() => ((document.querySelector("pixiful-editor") as HTMLElement).style.display = ""));
  await expect.poll(async () => (await registry(page)).live).toBe(1);
  await settle(page);
  expect(await rendererOf(page)).toBe("webgl2");
  expect((await opaqueMismatches(page)).wrong).toBe(0);
});

test("a WebGPU editor hidden with display: none or re-inserted gets WebGPU back, not a WebGL context", async ({ page }) => {
  await openOn(page, "webgpu");
  const device = () => page.evaluate(() => (globalThis as unknown as Record<symbol, { users: Set<object> } | undefined>)[Symbol.for("pixiful.webgpu-device")]?.users.size ?? 0);
  expect(await device()).toBe(1);
  await page.evaluate(() => ((document.querySelector("pixiful-editor") as HTMLElement).style.display = "none"));
  await expect.poll(device).toBe(0);
  await page.evaluate(() => ((document.querySelector("pixiful-editor") as HTMLElement).style.display = ""));
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
  expect(await liveContexts(page)).toBe(0);
  await settle(page);
  expect((await opaqueMismatches(page)).wrong).toBe(0);
  await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as HTMLElement & { ready: Promise<void> };
    const parent = el.parentNode!;
    el.remove();
    await new Promise((r) => setTimeout(r, 0));
    parent.append(el);
    await el.ready;
  });
  await expect.poll(() => rendererOf(page)).toBe("webgpu");
  expect(await liveContexts(page)).toBe(0);
});

test("an editor mounted on a hidden page takes no WebGL context until the page shows", async ({ page }) => {
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  const live = await page.evaluate(async () => {
    let state = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
    const el = document.createElement("pixiful-editor") as HTMLElement & { options: object; ready: Promise<void> };
    el.id = "background";
    el.style.cssText = "position:fixed;left:0;top:0;width:200px;height:150px;z-index:50";
    el.options = { width: 8, height: 8 };
    document.body.append(el);
    await el.ready;
    const reg = (globalThis as unknown as Record<symbol, { live: Set<object> }>)[Symbol.for("pixiful.webgl-contexts")]!;
    const hidden = reg.live.size;
    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    return { hidden, shown: reg.live.size };
  });
  expect(live).toEqual({ hidden: 0, shown: 2 });
  expect(await rendererOf(page, "#background")).toBe("webgl2");
});

test("a screen larger than the GPU's texture limit draws with Canvas 2D, and WebGL 2 returns when it fits", async ({ browser }) => {
  // A screen over the texture limit (16384 device px wide on software GL) is drawn and read back
  // twice; under a full parallel Linux WebKit run that alone can pass the default timeout.
  test.slow();
  const probe = await browser.newPage();
  const max = await probe.evaluate(() => (document.createElement("canvas").getContext("webgl2")?.getParameter(0x0d33) as number | undefined) ?? 0);
  await probe.close();
  test.skip(!max || max > 16384, "No WebGL 2, or a texture limit too large to exceed with a test viewport.");
  const dpr = 3;
  const wide = { width: Math.ceil((max + 64) / dpr), height: 400 };
  const context = await browser.newContext({ viewport: wide, deviceScaleFactor: dpr });
  const page = await context.newPage();
  await openWith(page, "webgl2");
  expect(await rendererOf(page)).toBe("canvas2d");
  // At integer zoom Canvas 2D is exact too: the whole artwork shows, with no wrong pixel.
  await shadow(page).locator(".stage canvas").press("=");
  await settle(page);
  const big = await opaqueMismatches(page);
  expect(big.checked).toBeGreaterThan(100);
  expect(big.wrong).toBe(0);
  await page.setViewportSize({ width: 900, height: 400 });
  await expect.poll(() => rendererOf(page)).toBe("webgl2");
  await settle(page);
  expect((await opaqueMismatches(page)).wrong).toBe(0);
  await page.setViewportSize(wide);
  await expect.poll(() => rendererOf(page)).toBe("canvas2d");
  await context.close();
});

test("over a GPU canvas the vector layer is cleared only after a frame drew on it", async ({ page }) => {
  await page.addInitScript(() => {
    // Counts clears of the editor's top canvas (the vector layer over the GPU canvas).
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (this: CanvasRenderingContext2D, ...a: [number, number, number, number]) {
      const w = window as unknown as { clears?: number };
      if (this.canvas instanceof HTMLCanvasElement && this.canvas.matches(".stage canvas")) w.clears = (w.clears ?? 0) + 1;
      return clear.apply(this, a);
    };
  });
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  expect(await rendererOf(page)).toBe("webgl2");
  const canvas = shadow(page).locator(".stage canvas");
  const clears = () => page.evaluate(() => (window as unknown as { clears?: number }).clears ?? 0);
  /** True when the top canvas holds no pixel at all. */
  const blank = () => page.evaluate(() => {
    const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) return false;
    return true;
  });
  // Zooms redraw the pixel layer every frame; the empty vector layer is not touched.
  const before = await clears();
  for (const key of ["=", "=", "-"]) {
    await canvas.press(key);
    await settle(page);
  }
  expect(await clears()).toBe(before);
  expect(await blank()).toBe(true);
  // A selection draws ants: each frame clears the last one's; deselecting leaves the layer blank.
  await canvas.press("ControlOrMeta+a");
  await settle(page);
  expect(await blank()).toBe(false);
  await canvas.press("ControlOrMeta+d");
  await settle(page);
  await settle(page);
  expect(await clears()).toBeGreaterThan(before);
  expect(await blank()).toBe(true);
  // Every opaque artwork pixel still shows exactly.
  expect((await opaqueMismatches(page)).wrong).toBe(0);
});

test("over a GPU canvas, ink a host overlay drew between frames is cleared by the next frame", async ({ page }) => {
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  expect(await rendererOf(page)).toBe("webgl2");
  // An overlay that keeps its context and draws on it later (as one finishing after an image decodes).
  await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { getController(): Promise<{ addOverlay(o: unknown): () => void; invalidateOverlays(): void }> };
    const c = await el.getController();
    const w = window as unknown as { late?: CanvasRenderingContext2D; ctl: typeof c };
    w.ctl = c;
    c.addOverlay({ render: ({ ctx }: { ctx: CanvasRenderingContext2D }) => void (w.late = ctx) });
    c.invalidateOverlays();
  });
  await settle(page);
  const topAlpha = () => page.evaluate(() => {
    const cv = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    return cv.getContext("2d")!.getImageData(5, 5, 1, 1).data[3];
  });
  expect(await topAlpha()).toBe(0);
  await page.evaluate(() => {
    const ctx = (window as unknown as { late: CanvasRenderingContext2D }).late;
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 20, 20);
  });
  expect(await topAlpha()).toBe(255);
  // The next frame (its overlays draw nothing) clears it.
  await page.evaluate(() => (window as unknown as { ctl: { invalidateOverlays(): void } }).ctl.invalidateOverlays());
  await settle(page);
  expect(await topAlpha()).toBe(0);
});

test("an editor that adopts the spare context of one whose WebGL 2 stood by hidden shows its artwork", async ({ page }) => {
  await openWith(page, "webgl2");
  const max = await page.evaluate(() => (document.createElement("canvas").getContext("webgl2")?.getParameter(0x0d33) as number | undefined) ?? 0);
  test.skip(!max || max > 16384, "No WebGL 2, or a texture limit too large to exceed.");
  const dpr = await page.evaluate(() => devicePixelRatio);
  const add = (id: string, css: string) => page.evaluate(async ([id, css]) => {
    const el = document.createElement("pixiful-editor") as HTMLElement & { options: object; ready: Promise<void> };
    el.id = id;
    el.style.cssText = css;
    el.options = { width: 8, height: 8 };
    document.body.append(el);
    await el.ready;
  }, [id, css] as const).then(() => afterPromotion(page));
  const layerDisplay = (sel: string) => page.evaluate((sel) => {
    const stage = document.querySelector(sel)!.shadowRoot!.querySelector(".stage")!;
    const layer = stage.querySelector(":scope > div[aria-hidden]") as HTMLElement | null;
    return layer ? getComputedStyle(layer).display : null;
  }, sel);
  // A stage wider than the texture limit: WebGL 2 is created, then stands by hidden under Canvas 2D.
  await add("wide", `position:fixed;left:0;top:0;width:${Math.ceil((max + 64) / dpr)}px;height:200px;z-index:50`);
  await settle(page);
  expect(await rendererOf(page, "#wide")).toBe("canvas2d");
  expect(await layerDisplay("#wide")).toBe("none");
  await page.evaluate(() => document.querySelector("#wide")!.remove());
  // The next editor gets WebGL 2 with a visible canvas, whether or not a context was kept spare.
  await add("next", "position:fixed;left:0;top:0;width:300px;height:200px;z-index:50");
  await settle(page);
  expect(await rendererOf(page, "#next")).toBe("webgl2");
  expect(await layerDisplay("#next")).toBe("block");
});

// The GPU canvas sits under the transparent top canvas, so the top canvas's keyboard focus ring
// shows around the whole stage: the editor focusing itself at startup must not light it.
test("webgl2 shows no focus ring after the app focuses the canvas at startup", async ({ page }) => {
  await openOn(page, "webgl2");
  expect(await rendererOf(page)).toBe("webgl2");
  const canvas = shadow(page).locator(".stage canvas");
  await expect(canvas).toBeFocused();
  expect(await canvas.evaluate((c) => c.matches(":focus-visible"))).toBe(false);
  await page.locator("pixiful-editor").evaluate((el: HTMLElement) => el.focus());
  expect(await canvas.evaluate((c) => c.matches(":focus-visible"))).toBe(false);
});

// The canvas fills the window, so it never draws a ring, even for keyboard focus; controls keep theirs.
test("the canvas draws no focus ring even for keyboard focus, while controls still do", async ({ page }) => {
  await openOn(page, "webgl2");
  const ring = (el: Element) => {
    const s = getComputedStyle(el);
    return { focusVisible: el.matches(":focus-visible"), ring: s.outlineStyle !== "none" || s.boxShadow !== "none" };
  };
  const canvas = shadow(page).locator(".stage canvas");
  await expect(canvas).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(canvas).not.toBeFocused();
  expect(await shadow(page).locator(":focus").evaluate(ring)).toEqual({ focusVisible: true, ring: true });
  await page.keyboard.press("Shift+Tab");
  await expect(canvas).toBeFocused();
  expect(await canvas.evaluate(ring)).toEqual({ focusVisible: true, ring: false });
});
