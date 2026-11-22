/**
 * Real-browser performance measurements. Writes docs/performance/results-<browser>.json.
 * Run: npx playwright test --config test/perf/playwright.config.ts
 */
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

// Results are merged into the file after every test, so a failing test
// (which restarts the worker) never loses earlier measurements.
const results: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
  set(target, key, value) {
    target[key as string] = value;
    const browser = test.info().project.name;
    const file = `docs/performance/results-${browser}.json`;
    const prev = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { results: {} };
    prev.date = new Date().toISOString();
    prev.browser = browser;
    prev.results = { ...prev.results, [key as string]: value };
    writeFileSync(file, JSON.stringify(prev, null, 2) + "\n");
    return true;
  },
});

test("startup: loader, lazy chunk and first paint", async ({ page }) => {
  const bytes: Record<string, number> = {};
  page.on("response", async (r) => {
    if (r.request().resourceType() === "script") bytes[new URL(r.url()).pathname.split("/").pop()!] = (await r.body()).length;
  });
  await page.goto("pixel-editor/");
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  const t = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const paint = performance.getEntriesByName("first-contentful-paint")[0];
    return { domContentLoaded: Math.round(nav.domContentLoadedEventEnd), readyAt: Math.round(performance.now()), fcp: paint ? Math.round(paint.startTime) : null };
  });
  results.startup = { ...t, scriptBytesUncompressed: bytes };
});

test("engine micro-benchmarks", async ({ page }) => {
  await page.goto("lib/");
  const r = await page.evaluate(async () => {
    const coreUrl = "/lib/core.js";
    const core = (await import(coreUrl)) as typeof import("../../src/core/index.js");
    const { PixelDocument, rgba, floodFill, documentToGif, projectToJSON } = core;
    const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    const time = (fn: () => void, n = 7) => {
      const xs: number[] = [];
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        fn();
        xs.push(performance.now() - t0);
      }
      return Math.round(median(xs) * 100) / 100;
    };
    const noiseDoc = (size: number, layers: number) => {
      const d = new PixelDocument({ width: size, height: size });
      for (let i = 1; i < layers; i++) d.addLayer();
      let s = 7;
      for (const l of d.layers) {
        const c = d.cel(l.id, d.frames[0]!.id).data;
        for (let i = 0; i < c.length; i++) {
          s = (s * 1103515245 + 12345) >>> 0;
          c[i] = s & 3 ? 0 : rgba(s & 255, (s >> 8) & 255, (s >> 16) & 255, (s >> 24) & 1 ? 255 : 128);
        }
      }
      return d;
    };
    const out: Record<string, number> = {};
    for (const size of [256, 1024]) {
      const d = noiseDoc(size, 8);
      const f = d.frames[0]!.id;
      const buf = d.composite(f);
      out[`composite_full_${size}x${size}x8_ms`] = time(() => d.composite(f, buf));
      out[`composite_dirty32_${size}x${size}x8_ms`] = time(() => d.composite(f, buf, { x: 100, y: 100, w: 32, h: 32 }));
      const l = d.layers[0]!.id;
      out[`stroke_edit_begin_commit_${size}_ms`] = time(() => {
        const e = d.beginEdit(l, f, "bench");
        for (let i = 0; i < 64; i++) {
          e.buffer.set(i, i, rgba(1, 2, 3));
          e.touch({ x: i, y: i, w: 1, h: 1 });
        }
        e.commit();
      });
    }
    const big = new PixelDocument({ width: 1024, height: 1024 });
    const bf = big.cel(big.layers[0]!.id, big.frames[0]!.id);
    let toggle = 0;
    out.flood_fill_1024_empty_ms = time(() => {
      floodFill(bf, 0, 0, toggle++ % 2 ? rgba(1, 1, 1) : rgba(2, 2, 2));
    });
    const anim = new PixelDocument({ width: 64, height: 64 });
    for (let i = 0; i < 23; i++) anim.addFrame();
    anim.frames.forEach((fr, i) => {
      const c = anim.cel(anim.layers[0]!.id, fr.id).data;
      for (let p = 0; p < c.length; p++) c[p] = (p + i * 64) % 7 === 0 ? rgba(200, 50, (p * 3) & 255) : 0;
    });
    out.gif_encode_64x64x24_ms = time(() => void documentToGif(anim), 3);
    const anim2 = new PixelDocument({ width: 256, height: 256 });
    for (let i = 0; i < 59; i++) anim2.addFrame();
    anim2.frames.forEach((fr, i) => {
      const c = anim2.cel(anim2.layers[0]!.id, fr.id).data;
      for (let p = 0; p < c.length; p++) c[p] = ((p >> 3) + i) % 5 === 0 ? rgba(10 * (i % 20), 120, 200) : 0;
    });
    out.gif_encode_256x256x60_ms = time(() => void documentToGif(anim2), 1);
    const proj = noiseDoc(512, 4);
    const t0 = performance.now();
    const json = await projectToJSON(proj);
    out.project_serialize_512x512x4_ms = Math.round(performance.now() - t0);
    out.project_serialize_512x512x4_bytes = json.length;
    return out;
  });
  results.engine = r;
});

test("interaction: pointer stroke on a 1024×1024, 8-layer document", async ({ page, browserName }) => {
  await page.goto("pixel-editor/");
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  await page.evaluate(async () => {
    const el = document.querySelector("pixel-editor") as unknown as { open(i: ImageData): Promise<void> };
    const data = new Uint8ClampedArray(1024 * 1024 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([i & 255, (i >> 8) & 255, 120, 255], i);
    await el.open(new ImageData(data, 1024, 1024));
  });
  for (let i = 0; i < 7; i++) await page.keyboard.press("Shift+n");
  const canvas = page.locator("pixel-editor .stage canvas");
  const box = (await canvas.boundingBox())!;
  // Measure main-thread time per pointermove including the resulting frame.
  await page.evaluate(() => {
    (window as unknown as { __frames: number[] }).__frames = [];
    let last = performance.now();
    const loop = () => {
      const now = performance.now();
      (window as unknown as { __frames: number[] }).__frames.push(now - last);
      last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const x0 = box.x + box.width * 0.3;
  const y0 = box.y + box.height * 0.3;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  const t0 = Date.now();
  for (let i = 0; i < 120; i++) await page.mouse.move(x0 + i * 3, y0 + Math.sin(i / 8) * 60);
  const strokeMs = Date.now() - t0;
  await page.mouse.up();
  const frames = await page.evaluate(() => (window as unknown as { __frames: number[] }).__frames.slice(5));
  frames.sort((a, b) => a - b);
  const p = (q: number) => Math.round(frames[Math.min(frames.length - 1, Math.floor(frames.length * q))]! * 10) / 10;
  results.interaction = {
    note: `${browserName}, headless; frame intervals while dragging 120 pointer moves`,
    moves: 120,
    stroke_wall_ms: strokeMs,
    frame_interval_p50_ms: p(0.5),
    frame_interval_p95_ms: p(0.95),
    frame_interval_max_ms: p(1),
  };
  if (browserName !== "webkit") expect(frames.length).toBeGreaterThan(5); // headless WebKit throttles rAF
  // undo of the whole stroke must be fast
  const undoMs = await page.evaluate(() => {
    const el = document.querySelector("pixel-editor") as unknown as { undo(): void };
    const t = performance.now();
    el.undo();
    return performance.now() - t;
  });
  (results.interaction as Record<string, unknown>).undo_stroke_ms = Math.round(undoMs * 100) / 100;
});

test("memory: long session of 500 strokes stays within budget", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "performance.memory is Chromium-only");
  await page.goto("lib/");
  const r = await page.evaluate(async () => {
    const coreUrl = "/lib/core.js";
    const { PixelDocument, rgba } = (await import(coreUrl)) as typeof import("../../src/core/index.js");
    const d = new PixelDocument({ width: 512, height: 512 });
    for (let i = 0; i < 3; i++) d.addLayer();
    const f = d.frames[0]!.id;
    let s = 1;
    for (let k = 0; k < 500; k++) {
      const l = d.layers[k % 4]!.id;
      const e = d.beginEdit(l, f, "stroke");
      s = (s * 1103515245 + 12345) >>> 0;
      let x = s % 512;
      let y = (s >> 9) % 512;
      for (let i = 0; i < 80; i++) {
        x = Math.min(511, Math.max(0, x + ((i * 7 + k) % 3) - 1));
        y = Math.min(511, Math.max(0, y + ((i * 5 + k) % 3) - 1));
        e.buffer.set(x, y, rgba(k & 255, i, 9));
        e.touch({ x, y, w: 1, h: 1 });
      }
      e.commit();
    }
    for (let i = 0; i < 500; i++) d.history.undo();
    for (let i = 0; i < 500; i++) d.history.redo();
    return { historyEntries: d.history.size, historyBytes: d.history.retainedBytes };
  });
  results.longSession = r;
  expect(r.historyBytes).toBeLessThan(64 * 1024 * 1024);
});
