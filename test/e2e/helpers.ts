import { expect, type Locator, type Page } from "@playwright/test";
import type { Renderer } from "../../src/index.js";

export const APP = "pixiful/";

/** Opens the standalone app with isolated recovery storage and waits until ready. */
export async function openApp(page: Page, opts: { keepStorage?: boolean; renderer?: Renderer } = {}) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  if (!opts.keepStorage) {
    // Clear recovery before booting the app or starting its service worker.
    await page.goto("/healthz");
    await page.evaluate(async () => {
      sessionStorage.removeItem("pixiful:recovery-drawing");
      sessionStorage.removeItem("pixiful:recovery-update");
      await Promise.all(["pixel-editor", "pixiful-recovery"].map((name) => new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = request.onerror = request.onblocked = () => resolve();
      })));
    });
  }
  // Select the renderer on first boot. A second navigation can interrupt WebKit's recovery worker load.
  await page.goto(opts.renderer ? `${APP}?pixiful-renderer=${opts.renderer}` : APP);
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  return { errors };
}

export async function recoveryDrafts(page: Page): Promise<import("../../app/recovery-store.js").Draft[]> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open("pixiful-recovery");
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onerror = () => resolve([]);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("heads");
      const list = tx.objectStore("heads").index("savedAt").getAll();
      tx.oncomplete = () => { db.close(); resolve(list.result.map(({ draft }) => draft)); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
}

/** Client coordinates of the center of document pixel (x, y). */
export async function docToClient(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  // The viewport publishes its geometry (device px) on the canvas: panX,panY,zoom,dpr.
  await page.waitForFunction(() => !!document.querySelector("pixiful-editor")?.shadowRoot?.querySelector(".stage canvas")?.getAttribute("data-view"));
  // The view is published when the viewport draws. Wait two frames so a change made just before
  // (a new document, a refit after a panel opens) is not read stale; Linux WebKit draws late.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  return page.evaluate(([px, py]) => {
    const canvas = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom, dpr] = canvas.dataset.view!.split(",").map(Number) as [number, number, number, number];
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (panX + (px + 0.5) * zoom) / dpr, y: r.top + (panY + (py + 0.5) * zoom) / dpr };
  }, [x, y] as const);
}

/** RGBA of a pixel in the flattened current frame, via the public export API. */
export async function pixelAt(page: Page, x: number, y: number): Promise<[number, number, number, number]> {
  return page.evaluate(async ([px, py]) => {
    const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
    const bmp = await createImageBitmap(await el.exportImage(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    return [...ctx.getImageData(px, py, 1, 1).data] as [number, number, number, number];
  }, [x, y] as const);
}

/** Picks a palette color through the color popover (as a user would). */
export async function pickColor(page: Page, hex: string) {
  const ed = page.locator("pixiful-editor");
  await ed.locator(".well").click();
  await ed.locator(`.swatches [aria-label="${hex}"]`).click();
  await page.keyboard.press("Escape");
}

export async function drawLine(page: Page, from: [number, number], to: [number, number], button: "left" | "right" = "left") {
  const a = await docToClient(page, ...from);
  const b = await docToClient(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button });
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up({ button });
}

export async function click(page: Page, x: number, y: number) {
  const p = await docToClient(page, x, y);
  await page.mouse.click(p.x, p.y);
}

export function shadow(page: Page) {
  return page.locator("pixiful-editor");
}

export async function expectNoErrors(errors: string[]) {
  expect(errors.filter((e) => !/favicon|manifest/i.test(e))).toEqual([]);
}

/**
 * RGBA on screen in an editor's stage, as the page composites it whatever the render backend
 * (Canvas 2D, or the vector layer over a GPU canvas), read through the viewport's
 * `Symbol.for("pixiful.readScreen")` hook on the top `.stage canvas`. `at` addresses the center
 * of document pixel (x, y), its top-left edge (where grid lines fall), or device pixel (x, y).
 */
export async function screenAt(page: Page, x: number, y: number, opts: { host?: string; at?: "center" | "edge" | "device" } = {}): Promise<number[]> {
  return page.evaluate(async ([hostSel, px, py, at]) => {
    const canvas = document.querySelector(hostSel)!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom] = canvas.dataset.view!.split(",").map(Number) as [number, number, number];
    const k = at === "center" ? 0.5 : 0;
    const dx = at === "device" ? px : Math.floor(panX + (px + k) * zoom);
    const dy = at === "device" ? py : Math.floor(panY + (py + k) * zoom);
    // WebGPU reads back asynchronously (a promise); the other backends return the pixels.
    const read = (canvas as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray | Promise<Uint8ClampedArray>>)[Symbol.for("pixiful.readScreen")]!;
    return [...(await read(dx, dy, 1, 1))];
  }, [opts.host ?? "pixiful-editor", x, y, opts.at ?? "center"] as const);
}

/**
 * Waits until editors mounted so far have tried WebGL 2: without a spare context an editor draws
 * its first frame with Canvas 2D and is promoted in idle time after that frame (`BackendLifecycle`:
 * `requestIdleCallback`, or 50 ms later without it), scheduled the same way before this one.
 */
export async function afterPromotion(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => {
    const idle = (globalThis as { requestIdleCallback?: (fn: () => void) => number }).requestIdleCallback;
    if (idle) idle(() => done());
    else setTimeout(done, 60);
  })));
}

/** The render backend an editor draws with (`data-renderer` on its stage). */
export async function rendererOf(page: Page, host = "pixiful-editor"): Promise<string | undefined> {
  return page.evaluate((hostSel) => (document.querySelector(hostSel)?.shadowRoot?.querySelector(".stage") as HTMLElement | null)?.dataset.renderer, host);
}

/**
 * The alternate color (computed) of a CSS transparency checker drawn from the pixel-exact SVG tile, or null when
 * it is drawn another way (a conic-gradient's GPU-rasterized edges jog inside a cell).
 */
export async function checkerTileColor(target: Locator, pseudo?: string): Promise<string | null> {
  return target.evaluate((node, pseudo) => {
    const image = getComputedStyle(node, pseudo).backgroundImage;
    const svg = /url\("data:image\/svg\+xml,([^"]+)"\)$/.exec(image)?.[1];
    const fill = svg && /fill="([^"]+)"/.exec(decodeURIComponent(svg))?.[1];
    if (!fill) return null;
    // As a computed color, so a theme token written as hex compares with rgb().
    const probe = document.createElement("i");
    probe.style.color = fill;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, pseudo ?? null);
}
