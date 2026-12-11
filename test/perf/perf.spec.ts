/**
 * Real-browser performance measurements. Writes docs/performance/results-<browser>.json.
 * Run: npx playwright test --config test/perf/playwright.config.ts
 */
import { expect, test, type Request } from "@playwright/test";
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
  const scripts: Request[] = [];
  const recordScript = (request: Request) => {
    if (request.resourceType() === "script") scripts.push(request);
  };
  page.on("requestfinished", recordScript);
  // Record the moment the app marks itself ready, not when Playwright's polling notices it.
  await page.addInitScript(() => {
    const w = window as unknown as { __readyAt?: number };
    new MutationObserver((_, observer) => {
      if (!document.body?.classList.contains("ready")) return;
      w.__readyAt = performance.now();
      observer.disconnect();
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
  await page.goto("pixiful/");
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  const t = await page.evaluate(async () => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    // The paint entry can arrive after the ready mark; wait for it briefly.
    const paint = performance.getEntriesByName("first-contentful-paint")[0] ?? await new Promise<PerformanceEntry | undefined>((resolve) => {
      const timer = setTimeout(() => resolve(undefined), 2000);
      try {
        new PerformanceObserver((list, observer) => {
          const entry = list.getEntriesByName("first-contentful-paint")[0];
          if (!entry) return;
          clearTimeout(timer);
          observer.disconnect();
          resolve(entry);
        }).observe({ type: "paint", buffered: true });
      } catch {
        // No paint timing in this engine: the timer resolves undefined.
      }
    });
    const readyAt = (window as unknown as { __readyAt?: number }).__readyAt ?? performance.now();
    return { domContentLoaded: Math.round(nav.domContentLoadedEventEnd), readyAt: Math.round(readyAt), fcp: paint ? Math.round(paint.startTime) : null };
  });
  page.off("requestfinished", recordScript);
  const bytes: Record<string, number> = {};
  for (const request of scripts) {
    const response = await request.response();
    if (response) bytes[new URL(request.url()).pathname.split("/").pop()!] = (await response.body()).length;
  }
  results.startup = { ...t, scriptBytesUncompressed: bytes };
});

test("engine micro-benchmarks", async ({ page }) => {
  await page.goto("lib/");
  const r = await page.evaluate(async () => {
    const coreUrl = "/lib/core.js";
    const core = (await import(coreUrl)) as typeof import("../../src/core/index.js");
    const { PixelDocument, rgba, floodFill, documentToGif, projectToJSON } = core;
    const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    // Each sample repeats `fn` until it lasts at least 5 ms and reports the time per call, so
    // sub-millisecond work still measures in engines whose timers step in whole milliseconds
    // (Firefox and WebKit on a page that is not cross-origin isolated).
    const time = (fn: () => void, n = 7) => {
      let reps = 1;
      for (;;) {
        const t0 = performance.now();
        for (let i = 0; i < reps; i++) fn();
        if (performance.now() - t0 >= 5 || reps >= 4096) break;
        reps *= 2;
      }
      const xs: number[] = [];
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        for (let r = 0; r < reps; r++) fn();
        xs.push((performance.now() - t0) / reps);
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
    // The first save also starts the compression path (workers or streams); later saves show the
    // steady cost, so both are recorded.
    const saves: number[] = [];
    let json = "";
    for (let i = 0; i < 6; i++) {
      const t0 = performance.now();
      json = await projectToJSON(proj);
      saves.push(performance.now() - t0);
    }
    out.project_serialize_512x512x4_ms = Math.round(saves[0]!);
    out.project_serialize_512x512x4_warm_ms = Math.round(median(saves.slice(1)) * 10) / 10;
    out.project_serialize_512x512x4_bytes = json.length;
    return out;
  });
  results.engine = r;
});

test("interaction: pointer stroke on a 1024×1024, 8-layer document", async ({ page, browserName }) => {
  await page.goto("pixiful/");
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { open(i: ImageData): Promise<void> };
    const data = new Uint8ClampedArray(1024 * 1024 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([i & 255, (i >> 8) & 255, 120, 255], i);
    await el.open(new ImageData(data, 1024, 1024));
  });
  for (let i = 0; i < 7; i++) await page.keyboard.press("Shift+n");
  const canvas = page.locator("pixiful-editor .stage canvas");
  const box = (await canvas.boundingBox())!;
  // Frame-paced series: animation-frame intervals and, where the engine has it, the
  // long-animation-frame entries while Playwright drags the real mouse. Playwright's WebKit on
  // Windows paces frames at about 30 ms, so its intervals say little about the work.
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __loaf: number[] };
    w.__frames = [];
    w.__loaf = [];
    let last = performance.now();
    const loop = () => {
      const now = performance.now();
      w.__frames.push(now - last);
      last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    if (PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame")) {
      new PerformanceObserver((list) => w.__loaf.push(...list.getEntries().map((e) => e.duration))).observe({ type: "long-animation-frame" });
    }
  });
  const x0 = box.x + box.width * 0.3;
  const y0 = box.y + box.height * 0.3;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  const t0 = Date.now();
  for (let i = 0; i < 120; i++) await page.mouse.move(x0 + i * 3, y0 + Math.sin(i / 8) * 60);
  const strokeMs = Date.now() - t0;
  await page.mouse.up();
  const paced = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __loaf: number[] };
    return {
      frames: w.__frames.slice(5),
      loaf: PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame") ? w.__loaf : null,
    };
  });
  const frames = paced.frames.sort((a, b) => a - b);
  const p = (q: number) => frames.length ? Math.round(frames[Math.min(frames.length - 1, Math.floor(frames.length * q))]! * 10) / 10 : null;
  const interaction: Record<string, unknown> = {
    note: `${browserName}, headless; frame intervals while dragging 120 pointer moves${browserName === "webkit" ? " (Playwright WebKit on Windows paces frames at about 30 ms: frame-paced numbers are not the work)" : ""}`,
    moves: 120,
    stroke_wall_ms: strokeMs,
    frame_interval_p50_ms: p(0.5),
    frame_interval_p95_ms: p(0.95),
    frame_interval_max_ms: p(1),
    // null: the engine has no long-animation-frame entries (Chromium only).
    long_animation_frames: paced.loaf && { count: paced.loaf.length, max_ms: paced.loaf.length ? Math.round(Math.max(...paced.loaf)) : 0 },
  };
  results.interaction = interaction;
  if (browserName !== "webkit") expect(frames.length).toBeGreaterThan(5); // headless WebKit throttles rAF
  // undo of the whole stroke must be fast
  const undoMs = await page.evaluate(() => {
    const el = document.querySelector("pixiful-editor") as unknown as { undo(): void };
    const t = performance.now();
    el.undo();
    return performance.now() - t;
  });
  interaction.undo_stroke_ms = Math.round(undoMs * 100) / 100;

  // Work-time series, the same in every engine: a second stroke of 120 synthetic pointermoves
  // dispatched in the page, one per animation frame. Per move it records the script time of the
  // dispatch plus its microtasks, and the animation-frame callback time that follows (the editor's
  // draw), from a callback registered before the move to one registered after it. Neither waits
  // for a frame interval, so WebKit's 30 ms frames do not enter them.
  const work = await page.evaluate(async ({ x0, y0 }) => {
    const el = document.querySelector("pixiful-editor")!;
    const stage = el.shadowRoot!.querySelector<HTMLCanvasElement>(".stage canvas")!;
    // Synthetic pointers have no active pointer to capture.
    for (const name of ["setPointerCapture", "releasePointerCapture"] as const) {
      const orig = HTMLElement.prototype[name];
      stage[name] = function (this: HTMLElement, id: number) {
        try {
          orig.call(this, id);
        } catch {
          // no active pointer
        }
      };
    }
    const pointer = (type: string, x: number, y: number) => stage.dispatchEvent(new PointerEvent(type, {
      clientX: x, clientY: y, pointerId: 1, pointerType: "mouse", isPrimary: true,
      button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, bubbles: true, composed: true, cancelable: true,
    }));
    const frame = () => new Promise<number>(requestAnimationFrame);
    const drain = async () => {
      for (let i = 0; i < 8; i++) await Promise.resolve();
    };
    const dispatchMs: number[] = [];
    const drawMs: number[] = [];
    await frame();
    pointer("pointerdown", x0, y0 + 80);
    await drain();
    for (let i = 0; i < 120; i++) {
      await frame();
      let start = 0;
      requestAnimationFrame(() => (start = performance.now()));
      const t = performance.now();
      pointer("pointermove", x0 + i * 3, y0 + 80 + Math.cos(i / 8) * 60);
      await drain();
      dispatchMs.push(performance.now() - t);
      drawMs.push(await new Promise<number>((resolve) => requestAnimationFrame(() => resolve(performance.now() - start))));
    }
    pointer("pointerup", x0 + 360, y0 + 80);
    await frame();
    const nowRes = (() => {
      // Smallest nonzero step of performance.now(): the timer resolution of this page.
      let min = Infinity;
      let last = performance.now();
      for (let i = 0; i < 2e5 && min > 0.001; i++) {
        const n = performance.now();
        if (n > last) min = Math.min(min, n - last);
        last = n;
      }
      return min;
    })();
    return { dispatchMs, drawMs, timerResolutionMs: nowRes, crossOriginIsolated };
  }, { x0, y0 });
  const stats = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    const at = (q: number) => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * q))]! * 1000) / 1000;
    return { mean_ms: Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 1000) / 1000, p50_ms: at(0.5), p95_ms: at(0.95), max_ms: at(1) };
  };
  interaction.work = {
    note: "120 in-page pointermoves, one per frame: script time per dispatch (with microtasks) and animation-frame callback time after it (the draw)",
    timer_resolution_ms: Math.round(work.timerResolutionMs * 1000) / 1000,
    cross_origin_isolated: work.crossOriginIsolated,
    dispatch: stats(work.dispatchMs),
    draw: stats(work.drawMs),
  };
  // Nested writes bypass the results proxy, so write the entry again.
  results.interaction = interaction;
  expect(work.dispatchMs).toHaveLength(120);
});

test("interaction: sustained Move keyboard repeat across a sparse host clip", async ({ page, browserName }) => {
  await page.goto("healthz");
  const report = await page.evaluate(async () => {
    const modulePath = "/lib/index.js";
    const { createPixelEditor }: typeof import("../../src/index.js") = await import(modulePath);
    const size = 128;
    const frameCount = 32;
    const steps = 20;
    const repeatMs = 25;
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;inset:0";
    document.body.replaceChildren(host);
    // Keep all steps undoable even with the original full-cel patches.
    const editor = await createPixelEditor(host, { historyLimitMB: 192 });
    const controller = await editor.getController();
    const frames = Array.from({ length: frameCount }, (_, index) => ({ key: `walk-${index}` }));
    const sprite = (index: number, shift = 0) => {
      const width = index === frameCount - 1 ? size - 8 : size;
      const x = size - width;
      const data = new Uint8ClampedArray(width * size * 4);
      for (let y = 48; y < 64; y++) {
        for (let px = 32; px < 52; px++) data.set([index + 20, px, y, 255], (y * width + px + shift) * 4);
      }
      if (x) data.set([20, 220, 100, 255], (64 * width + width - 1 - steps + shift) * 4);
      return { x, width, height: size, data };
    };
    const context = sprite(0);
    const ids = controller.load({
      width: size,
      height: size,
      layers: [{ key: "context" }, { key: "gear" }],
      frames,
      cels: [
        ...frames.map(({ key }, index) => ({ layer: "gear", frame: key, ...sprite(index) })),
        { layer: "context", frame: frames[0]!.key, ...context },
      ],
      policy: { preset: "fixed-structure" },
    });
    const group = frames.map(({ key }) => ({ layerId: ids.layers.gear!, frameId: ids.frames[key]! }));
    controller.setPolicy({ preset: "fixed-structure", moveGroup: () => group });
    const occurrences = group.flatMap(({ frameId }, index) => index % 2 ? [{ frameId }] : [{ frameId }, { frameId }]);
    controller.setClips([{ key: "walk", name: "Walk", occurrences }]);
    controller.setActiveClip("walk");
    controller.setTool("move");
    const canvas = editor.shadowRoot!.querySelector<HTMLCanvasElement>(".stage canvas")!;
    canvas.focus();
    const events: import("../../src/index.js").HostEditorEvent[] = [];
    controller.subscribe((event) => {
      if (event.type === "commit" || event.type === "refused") events.push(event);
    });

    const settle = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const dispatch = (key: string, options: KeyboardEventInit) => {
      return !canvas.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, composed: true, cancelable: true, ...options }));
    };
    const measure = async (key: string) => {
      const dispatchMs: number[] = [];
      const framesMs: number[] = [];
      let last = await new Promise<number>(requestAnimationFrame);
      const sampleFrame = (now: number) => {
        framesMs.push(now - last);
        last = now;
        raf = requestAnimationFrame(sampleFrame);
      };
      let raf = requestAnimationFrame(sampleFrame);
      const start = performance.now();
      let handled = 0;
      try {
        for (let i = 0; i < steps; i++) {
          // In-page cadence keeps runner round-trips out of both timing series.
          const deadline = start + (i + 1) * repeatMs;
          await new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, deadline - performance.now())));
          const before = performance.now();
          if (dispatch(key, { repeat: i > 0 })) handled++;
          dispatchMs.push(performance.now() - before);
        }
        await settle();
      } finally {
        cancelAnimationFrame(raf);
      }
      return { handled, dispatchMs, framesMs, wallMs: performance.now() - start };
    };
    const equal = (actual: Uint8ClampedArray, expected: Uint8ClampedArray) =>
      actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
    const checkPixels = (shift: number) => group.flatMap((address, index) => {
      const actual = controller.readCel(address)!;
      const expected = sprite(index, shift);
      return actual.x === expected.x && actual.width === expected.width && equal(actual.data, expected.data) ? [] : [index];
    });
    const thumbs = () => [...editor.shadowRoot!.querySelectorAll<HTMLCanvasElement>(".frame-list canvas[data-frame]")]
      .filter((thumbnail) => thumbnail.dataset.frame === group[0]!.frameId)
      .map((thumbnail) => thumbnail.getContext("2d")!.getImageData(0, 0, thumbnail.width, thumbnail.height).data);

    const waitForThumbs = async (ready: (thumbnails: Uint8ClampedArray[]) => boolean) => {
      const deadline = performance.now() + 1000;
      let current = thumbs();
      while (!ready(current) && performance.now() < deadline) {
        await new Promise<number>(requestAnimationFrame);
        current = thumbs();
      }
      return current;
    };
    const originalThumbs = await waitForThumbs((images) => images.length === 2 && images.every((data) => data.some((byte) => byte > 0)));
    const right = await measure("ArrowRight");
    const moved = checkPixels(steps);
    const movedThumbs = await waitForThumbs((images) =>
      images.length === 2 && images.every((data, index) => !!originalThumbs[index] && !equal(data, originalThumbs[index]!)) && equal(images[0]!, images[1]!)
    );
    for (let i = 0; i < 3; i++) dispatch("ArrowRight", { repeat: true });
    await settle();
    const atEdge = checkPixels(steps);
    const left = await measure("ArrowLeft");
    const reversed = checkPixels(0);
    const reversedThumbs = await waitForThumbs((images) =>
      images.length === 2 && images.every((data, index) => !!originalThumbs[index] && equal(data, originalThumbs[index]!))
    );
    const undo = [1, 2].map((shift) => {
      dispatch("z", { ctrlKey: true });
      return checkPixels(shift);
    });
    await settle();

    const expectedFrames = group.map(({ frameId }) => frameId).sort().join();
    const commits = events.flatMap((event) => event.type === "commit" ? [{
      origin: event.origin,
      label: event.label,
      wholeGroup: event.changes.flatMap((change) => change.kind === "pixels" && change.layerId === ids.layers.gear ? [change.frameId] : []).sort().join() === expectedFrames
        && event.changes.length === frameCount,
    }] : []);
    const refusals = events.filter((event) => event.type === "refused");
    return {
      size, frameCount, repeatMs, steps, right, left, moved, atEdge, reversed, undo, commits, refusals,
      contextUnchanged: equal(controller.readCel({ layerId: ids.layers.context!, frameId: group[0]!.frameId })!.data, context.data),
      thumbnails: {
        occurrences: originalThumbs.length,
        updated: movedThumbs.length === 2 && movedThumbs.every((data, index) => !!originalThumbs[index] && !equal(data, originalThumbs[index]!)) && equal(movedThumbs[0]!, movedThumbs[1]!),
        reversed: reversedThumbs.length === 2 && reversedThumbs.every((data, index) => !!originalThumbs[index] && equal(data, originalThumbs[index]!)),
      },
    };
  });
  const timing = (samples: number[]) => {
    const sorted = [...samples].sort((a, b) => a - b);
    const percentile = (q: number) => sorted[Math.ceil(sorted.length * q) - 1] ?? null;
    return { samples: sorted.length, p50_ms: percentile(0.5), p95_ms: percentile(0.95), max_ms: percentile(1) };
  };
  const summarize = (run: typeof report.right) => ({ wall_ms: run.wallMs, dispatch: timing(run.dispatchMs), frame_interval: timing(run.framesMs) });
  results.moveKeyboardRepeat = {
    note: `${browserName}, headless; browser keydown dispatch and requestAnimationFrame intervals`,
    size: report.size, cels: report.frameCount, steps_per_direction: report.steps, target_repeat_interval_ms: report.repeatMs,
    right: summarize(report.right), left: summarize(report.left),
  };
  expect([report.right.handled, report.left.handled]).toEqual([report.steps, report.steps]);
  expect([report.right.framesMs.length > 0, report.left.framesMs.length > 0]).toEqual([true, true]);
  expect([report.moved, report.atEdge, report.reversed, ...report.undo]).toEqual([[], [], [], [], []]);
  expect(report.contextUnchanged).toBe(true);
  expect(report.thumbnails).toEqual({ occurrences: 2, updated: true, reversed: true });
  expect(report.refusals).toEqual([]);
  expect(report.commits).toEqual([
    ...Array.from({ length: 2 * report.steps }, () => ({ origin: "user", label: "Move", wholeGroup: true })),
    ...Array.from({ length: 2 }, () => ({ origin: "undo", label: "Move", wholeGroup: true })),
  ]);
});

// Counts the history's own retained bytes, so it runs in every engine (it never used performance.memory).
test("memory: long session of 500 strokes stays within budget", async ({ page }) => {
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
