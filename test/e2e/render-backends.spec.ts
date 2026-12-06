/**
 * Render backends: the WebGL 2 backend shows the artwork with the hit-testing pixel mapping at
 * every zoom and device pixel ratio, demotes to Canvas 2D on a context loss and comes back after a
 * restore (at most twice), and the page-wide context budget sends extra editors to Canvas 2D.
 * Each test forces `?pixiful-renderer=webgl2`, which accepts software rendering, so it runs on
 * headless SwiftShader too.
 */
import { expect, test, type Page } from "@playwright/test";
import { openApp, rendererOf, shadow } from "./helpers.js";

const W = 61, H = 47;

/** Opens the app on a given renderer with a 61×47 test document: 40% opaque, 25% translucent, 35% transparent. */
async function openWith(page: Page, renderer: string) {
  await openApp(page);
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
  await settle(page);
}

async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

/**
 * Reads the whole visible artwork through the screen readback hook and checks every device pixel
 * whose document pixel (by the hit-testing formula) is opaque: it must show that pixel's exact color.
 */
async function opaqueMismatches(page: Page): Promise<{ zoom: number; checked: number; wrong: number }> {
  return page.evaluate(([w, h]) => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom, , cw, ch] = canvas.dataset.view!.split(",").map(Number) as number[];
    const art = (window as unknown as { testArt: number[] }).testArt;
    const x0 = Math.max(0, Math.floor(panX!)), y0 = Math.max(0, Math.floor(panY!));
    const x1 = Math.min(cw!, Math.ceil(panX! + w * zoom!)), y1 = Math.min(ch!, Math.ceil(panY! + h * zoom!));
    const read = (canvas as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray>)[Symbol.for("pixiful.readScreen")]!;
    const px = read(x0, y0, x1 - x0, y1 - y0);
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
  }, [W, H] as const);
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
  return page.evaluate(([w, h]) => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom, , cw, ch] = canvas.dataset.view!.split(",").map(Number) as number[];
    const x0 = Math.max(0, Math.floor(panX!)), y0 = Math.max(0, Math.floor(panY!));
    const x1 = Math.min(cw!, Math.ceil(panX! + w * zoom!)), y1 = Math.min(ch!, Math.ceil(panY! + h * zoom!));
    const read = (canvas as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray>)[Symbol.for("pixiful.readScreen")]!;
    const px = read(x0, y0, x1 - x0, y1 - y0);
    let s = "";
    for (let i = 0; i < px.length; i += 8192) s += String.fromCharCode(...px.subarray(i, i + 8192));
    return { view: canvas.dataset.view!, box: [x0, y0, x1, y1] as const, px: s };
  }, [W, H] as const);
}

async function webgl2Available(page: Page) {
  return page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
}

for (const dpr of [1, 1.5, 2]) {
  test.describe(`WebGL 2 pixel mapping at DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr });
    test("opaque artwork is exact under the hit-testing mapping at fractional and integer zoom", async ({ page }) => {
      await openWith(page, "webgl2");
      test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
      expect(await rendererOf(page)).toBe("webgl2");
      // The top canvas stays the only `.stage canvas`: the GPU canvas is in a closed shadow root.
      expect(await shadow(page).locator(".stage canvas").count()).toBe(1);
      const zooms = new Set<number>();
      for (let step = 0; step < 3; step++) {
        const r = await opaqueMismatches(page);
        zooms.add(r.zoom);
        expect(r.checked).toBeGreaterThan(100);
        expect(r, `zoom ${r.zoom}`).toMatchObject({ wrong: 0 });
        await shadow(page).locator(".stage canvas").press("=");
        await settle(page);
      }
      // The fitted view is fractional; the zoom steps land on whole levels.
      expect([...zooms].some((z) => !Number.isInteger(z))).toBe(true);
      expect([...zooms].some((z) => Number.isInteger(z))).toBe(true);
    });
  });
}

test("WebGL 2 blends translucent artwork over the checker with exact straight-alpha math", async ({ page }) => {
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  expect(await rendererOf(page)).toBe("webgl2");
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
    shots.push(await page.evaluate(([w, h]) => {
      const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
      const [panX, panY, zoom, , cw, ch] = canvas.dataset.view!.split(",").map(Number) as number[];
      const read = (canvas as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray>)[Symbol.for("pixiful.readScreen")]!;
      // The artwork, and it with a margin around it (edge hairline, shadow), within the canvas.
      const box = (m: number) => {
        const x0 = Math.max(0, panX! - m), y0 = Math.max(0, panY! - m);
        const x1 = Math.min(cw!, panX! + w * zoom! + m), y1 = Math.min(ch!, panY! + h * zoom! + m);
        // As a string: a megabyte of numbers is slow to send as JSON.
        const px = read(x0, y0, x1 - x0, y1 - y0);
        let out = "";
        for (let i = 0; i < px.length; i += 8192) out += String.fromCharCode(...px.subarray(i, i + 8192));
        return out;
      };
      return { view: canvas.dataset.view!, art: box(0), around: box(24) };
    }, [W, H] as const));
    await page.close();
  }
  const [gpu, cpu] = shots as [typeof shots[0], typeof shots[0]];
  expect(Number(gpu.view.split(",")[2]) % 1).toBe(0);
  expect(gpu.view).toBe(cpu.view);
  const worst = (a: string, b: string) => {
    let m = a.length === b.length ? 0 : 255;
    for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a.charCodeAt(i) - b.charCodeAt(i)));
    return m;
  };
  // On the artwork, opaque and transparent pixels match exactly and translucent ones over the
  // checker within 2 (GPU float blending against the browsers' 8-bit premultiplied 2D blending:
  // 1 in Chromium, 2 in Firefox, see 05-render-benchmarks.md).
  expect(worst(gpu.art, cpu.art)).toBeLessThanOrEqual(2);
  // Around it, the analytic shadow approximates Canvas 2D's blurred one closely.
  expect(worst(gpu.around, cpu.around)).toBeLessThanOrEqual(4);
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

test("editors beyond the page budget of two WebGL contexts draw with Canvas 2D", async ({ page }) => {
  await openWith(page, "webgl2");
  test.skip(!(await webgl2Available(page)), "No WebGL 2 in this browser.");
  const add = (id: string) => page.evaluate(async (id) => {
    const el = document.createElement("pixiful-editor") as HTMLElement & { options: object; ready: Promise<void> };
    el.id = id;
    el.style.cssText = "position:fixed;left:0;top:0;width:300px;height:200px;z-index:50";
    el.options = { width: 8, height: 8 };
    document.body.append(el);
    await el.ready;
  }, id);
  await add("second");
  await add("third");
  expect(await rendererOf(page)).toBe("webgl2");
  expect(await rendererOf(page, "#second")).toBe("webgl2");
  expect(await rendererOf(page, "#third")).toBe("canvas2d");
  // A disconnected editor frees its context for the next one.
  await page.evaluate(() => document.querySelector("#second")!.remove());
  await settle(page);
  await add("fourth");
  expect(await rendererOf(page, "#fourth")).toBe("webgl2");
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
