/**
 * Large documents: a full recomposite of a 4K, many-layer frame is spread over
 * animation frames instead of blocking the page, keeps the previous picture
 * until the new one is complete, and ends showing the exact composite.
 */
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers.js";

const W = 3840, H = 2160;
/** Block centers sampled from top to bottom (colors repeat in 8 × 8 blocks). */
const POINTS: Array<[number, number]> = [[0.1, 0.02], [0.5, 0.5], [0.3, 0.8], [0.9, 0.98]].map(([fx, fy]) => [Math.floor((fx! * W) / 8) * 8 + 4, Math.floor((fy! * H) / 8) * 8 + 4]);

/** Loads a 4K session: frame 1 has an opaque base and three translucent noise layers, frame 2 a base and one. */
async function loadLarge(page: Page) {
  await page.evaluate(async ([w, h]) => {
    let seed = 1;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
    // Colors repeat in 8 × 8 blocks, so a scaled-down view samples a known value.
    const layer = (base: boolean, salt: number) => {
      const data = new Uint8Array(w * h * 4);
      const view = new Uint32Array(data.buffer);
      seed = salt;
      const bw = w / 8;
      const blocks = new Uint32Array(bw * (h / 8)).map(() => (base ? 0xff000000 | rnd() : ((rnd() & 1 ? 255 : 40 + (rnd() % 180)) << 24) | (rnd() & 0xffffff)) >>> 0);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) view[y * w + x] = blocks[(y >> 3) * bw + (x >> 3)]!;
      return data;
    };
    const el = document.querySelector("pixiful-editor") as unknown as { getController(): Promise<{ load(i: unknown): unknown }> };
    (await el.getController()).load({
      width: w, height: h,
      layers: [{ key: "base" }, { key: "a", opacity: 0.8 }, { key: "b" }, { key: "c", opacity: 0.6 }],
      frames: [{ key: "1" }, { key: "2" }],
      cels: [
        { layer: "base", frame: "1", width: w, height: h, data: layer(true, 1) },
        { layer: "a", frame: "1", width: w, height: h, data: layer(false, 2) },
        { layer: "b", frame: "1", width: w, height: h, data: layer(false, 3) },
        { layer: "c", frame: "1", width: w, height: h, data: layer(false, 4) },
        { layer: "base", frame: "2", width: w, height: h, data: layer(true, 5) },
        { layer: "b", frame: "2", width: w, height: h, data: layer(false, 6) },
      ],
      target: { layer: "c", frame: "1" },
    });
  }, [W, H] as const);
}

/** The exported composite of the active frame at POINTS (opaque, so the screen shows it unblended). */
async function expected(page: Page): Promise<number[][]> {
  return page.evaluate(async ([w, h, points]) => {
    const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
    const bmp = await createImageBitmap(await el.exportImage(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const flat = new OffscreenCanvas(w, h).getContext("2d")!;
    flat.drawImage(bmp, 0, 0);
    return points.map(([x, y]) => [...flat.getImageData(x, y, 1, 1).data]);
  }, [W, H, POINTS] as const);
}

/**
 * Watches the screen at POINTS every animation frame until it shows `want`.
 * Returns the longest gap between frames meanwhile, and the number of frames
 * where some points showed `want` and others did not (a torn picture).
 */
async function watchUntilShown(page: Page, want: number[][], timeout = 30_000): Promise<{ longest: number; torn: number; shown: boolean }> {
  return page.evaluate(([points, want, timeout]) => new Promise((done) => {
    const el = document.querySelector("pixiful-editor")!;
    const canvas = el.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    // Composited screen pixels whatever the render backend (see screenAt in helpers.ts).
    // WebGPU reads back asynchronously: its pixels are those of the frame the read was taken in.
    const read = (canvas as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray | Promise<Uint8ClampedArray>>)[Symbol.for("pixiful.readScreen")]!;
    let last = performance.now(), longest = 0, torn = 0;
    const start = last;
    const tick = (now: number) => {
      longest = Math.max(longest, now - last);
      last = now;
      const [panX, panY, zoom] = canvas.dataset.view!.split(",").map(Number) as [number, number, number];
      const reads = points.map(([x, y]) => read(Math.floor(panX + (x + 0.5) * zoom), Math.floor(panY + (y + 0.5) * zoom), 1, 1));
      const judge = (got: Uint8ClampedArray[]) => {
        const hits = got.map((px, i) => want[i]!.every((v, c) => v === px[c]));
        if (hits.every(Boolean)) return done({ longest, torn, shown: true });
        if (hits.some(Boolean)) torn++;
        if (now - start > timeout) return done({ longest, torn, shown: false });
        requestAnimationFrame(tick);
      };
      if (reads.some((r) => r instanceof Promise)) void Promise.all(reads).then(judge);
      else judge(reads as Uint8ClampedArray[]);
    };
    requestAnimationFrame(tick);
  }), [POINTS, want, timeout] as const);
}

test("a 4K many-layer recomposite is spread over frames, never torn, and ends exact", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "One engine is enough for a timing smoke test of a 4K document.");
  test.setTimeout(120_000);
  await openApp(page);
  await loadLarge(page);
  const frame1 = await expected(page);
  expect((await watchUntilShown(page, frame1)).shown).toBe(true);
  await page.keyboard.press(".");
  const frame2 = await expected(page);
  expect((await watchUntilShown(page, frame2)).shown).toBe(true);
  // Back to frame 1 (four layers of 4K noise): at 4x throttling, composited at once this blocks
  // a frame for about 330 ms here; in slices the longest frame is 33 to 50 ms, and the screen keeps
  // frame 2 until frame 1 is complete.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const watching = watchUntilShown(page, frame1);
  await page.keyboard.press(",");
  const back = await watching;
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  expect(back.shown).toBe(true);
  expect(back.torn).toBe(0);
  expect(back.longest).toBeLessThan(150);
});
