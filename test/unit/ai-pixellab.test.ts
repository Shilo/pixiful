import { writeFileSync } from "node:fs";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import { padSize, toCost } from "../../src/ai/providers/pixellab-util.js";
import type { AiFailure, AiRaster, AiRequest } from "../../src/ai/types.js";
import { KEY, context, fakeFetch, fullMask, json, leaks, pngHeader, queue, raster, readFake, settle, type Call } from "./fixtures/ai/harness.js";
import { MASK_TOP_32, POTION_32, SLIME_32, STAR_32 } from "./fixtures/ai/samples.js";

const BASE = "https://api.pixellab.ai/v2";
const usd = (v: number) => ({ type: "usd", usd: v });
const syncOk = (base64 = POTION_32, cost = 0.00603) => json(200, { usage: usd(cost), image: { type: "base64", base64, format: "png" } });
const submitted = (id = "job-1", status = 202) => json(status, { usage: null, background_job_id: id, status: "processing" });
const processing = (lr: object = {}) => json(200, { id: "job-1", status: "processing", usage: null, last_response: lr });
const completed = (lr: object, usage: object | null = usd(0.00699)) =>
  json(200, { id: "job-1", status: "completed", created_at: "2026-12-06T17:47:14Z", usage, last_response: { type: "message_done", ...lr } });

const req = (over: Partial<AiRequest> = {}): AiRequest => ({
  model: "pixel-art",
  prompt: "red health potion",
  size: { width: 32, height: 32 },
  background: "transparent",
  count: 1,
  ...over,
});

const seen: unknown[] = [];
/** Every POST body sent; PIXELLAB_BODIES=<file> writes them out for a check against the OpenAPI schemas. */
const posts: { path: string; body: unknown }[] = [];
const record = (calls: readonly Call[]) => posts.push(...calls.filter((c) => c.method === "POST").map((c) => ({ path: c.url.replace(BASE, ""), body: c.body })));
afterAll(() => {
  if (process.env.PIXELLAB_BODIES) writeFileSync(process.env.PIXELLAB_BODIES, JSON.stringify(posts));
});

async function run(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
  const f = fakeFetch(queue(...responses));
  const { ctx, progress, codec } = context(f);
  const p = createPixelLabProvider(KEY).run(req(over), ctx);
  try {
    const result = await settle(p);
    seen.push(result.warnings, result.sentPrompt);
    return { result, calls: f.calls, progress, codec };
  } finally {
    seen.push(...f.calls.map((c) => c.url));
    record(f.calls);
  }
}

async function failure(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>): Promise<{ error: AiFailure; calls: Call[] }> {
  const f = fakeFetch(queue(...responses));
  const { ctx } = context(f);
  const error = (await settle(createPixelLabProvider(KEY).run(req(over), ctx)).then(
    () => expect.unreachable("should fail"),
    (e: AiFailure) => e,
  )) as AiFailure;
  seen.push(error.message, error.detail, ...f.calls.map((c) => c.url));
  record(f.calls);
  return { error, calls: f.calls };
}

const endpoint = (c: Call | undefined) => c?.url.replace(BASE, "");
const body = (c: Call | undefined) => c?.body as Record<string, any>;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("PixelLab models", () => {
  it("states prices as the size-dependent ranges measured or listed in docs/research/ai/pixellab-api.md", () => {
    const models = createPixelLabProvider(KEY).models({ signal: new AbortController().signal, fetch: fetch }) as readonly any[];
    expect(Object.fromEntries(models.map((m) => [m.id, m.costHint]))).toEqual({
      "pixel-art": "≈ $0.006–0.02 per image", "pixel-art-pro-flash": "≈ $0.02–0.04 per image", "pixel-art-pro": "≈ $0.08–0.15 per run",
    });
    expect(Object.fromEntries(models[0].actions.map((a: any) => [a.id, a.costHint]))).toEqual({
      "remove-background": "≈ $0.005–0.01", pixelate: "≈ $0.006–0.012", animate: "≈ $0.02–0.18", "animate-long": "≈ $0.01–0.06",
      rotations: "≈ $0.03–0.04", rotate: "≈ $0.01–0.02", resize: "≈ $0.01–0.02",
      // 0.1 generation each.
      "reduce-colors": "≈ $0.005", "clean-up": "≈ $0.005", unzoom: "≈ $0.005", "reduce-colors-frames": "≈ $0.005",
      "match-style": "≈ $0.08–0.15", "normal-map": "≈ $0.001–0.005", "edit-frames": "≈ $0.08–0.15", "fill-between": "≈ $0.08", "copy-look": "≈ $0.08–0.15",
    });
  });

  it("declares three models with limits and the shared action list", () => {
    const models = createPixelLabProvider(KEY).models({ signal: new AbortController().signal, fetch: fetch }) as readonly any[];
    expect(models.map((m) => m.id)).toEqual(["pixel-art", "pixel-art-pro-flash", "pixel-art-pro"]);
    expect(models.map((m) => m.label)).toEqual(["Fast", "Better", "Best"]);
    // A model option shows only for the requests whose endpoint takes it: style words for a create or a box (the layer edit takes none), Color limit for a create, Keep its colors for a layer edit.
    expect(models.map((m) => Object.fromEntries((m.options ?? []).map((o: any) => [o.id, o.scopes])))).toEqual([
      { outline: ["create", "selection"], detail: ["create", "selection"], view: ["create", "selection"], direction: ["create", "selection"] },
      { maxColors: ["create"], keepColors: ["layer"] },
      { maxColors: ["create"] },
    ]);
    // A Pixel art edit goes up to 256: a box inpaints the 200 × 200 around it, or uses edit-image-pixen when larger.
    expect(models[0].editLimits).toEqual({ maxWidth: 256, maxHeight: 256 });
    expect(models[1].description).toMatch(/PixelLab gallery/);
    expect(models[2].maxCount).toBe(64);
    // Results whose colors are the point (a normal map, a chosen color count) are never snapped to the palette.
    expect(models[0].actions.filter((a: { palette?: string }) => a.palette === "keep").map((a: { id: string }) => a.id)).toEqual(["reduce-colors", "normal-map", "reduce-colors-frames"]);
    const ids = [
      // The order people reach for them (the More list shows this order within each group).
      "remove-background",
      "pixelate",
      "animate",
      "animate-long",
      "rotations",
      "rotate",
      "resize",
      "reduce-colors",
      "clean-up",
      "unzoom",
      "match-style",
      "normal-map",
      "edit-frames",
      "fill-between",
      "copy-look",
      "reduce-colors-frames",
    ];
    for (const m of models) expect(m.actions.map((a: any) => a.id)).toEqual(ids);
    const frames = models[0].actions.filter((a: any) => a.output === "frames").map((a: any) => a.id);
    expect(frames).toEqual(["animate", "animate-long", "rotations", "edit-frames", "fill-between", "copy-look", "reduce-colors-frames"]);
    const a = (id: string, m = 0) => models[m].actions.find((x: any) => x.id === id);
    expect(a("resize").size).toBe("options");
    expect(a("edit-frames").input).toBe("frames");
    // Actions that draw something new add a layer; the others change the art in place.
    expect(models[0].actions.filter((x: any) => x.commit === "new-layer").map((x: any) => x.id)).toEqual(["match-style", "normal-map"]);
    expect(a("edit-frames").limits).toEqual({ maxWidth: 256, maxHeight: 256 });
    // Every action the editor's id table doesn't know names its group.
    for (const id of ["animate-long", "fill-between", "copy-look", "reduce-colors-frames"]) expect(a(id).group).toBe("Frames");
    expect(a("normal-map")).toMatchObject({ group: "Redraw", commit: "new-layer", prompt: "none", input: "image", output: "image" });
    expect(a("fill-between")).toMatchObject({ input: "frames", insert: "between", output: "frames", maxPromptLength: 500, limits: { maxWidth: 128, maxHeight: 128 } });
    expect(a("copy-look")).toMatchObject({ input: "frames", prompt: "optional", output: "frames" });
    // The motion prompt is at most 1000 on every model (animate-with-text-v3 and animate-pixminimax).
    for (let m = 0; m < 3; m++) for (const id of ["animate", "animate-long"]) expect(a(id, m).maxPromptLength).toBe(1000);
    expect(a("animate-long").options.find((o: any) => o.id === "frames")).toMatchObject({ min: 4, max: 40, step: 4 });
    // Area-limited, not side-limited (the API states only a total area).
    expect(a("reduce-colors").limits).toEqual({ maxWidth: 4096, maxHeight: 4096, maxArea: 262_144 });
    expect(a("clean-up").limits).toEqual({ maxWidth: 4096, maxHeight: 4096, maxArea: 1_048_576 });
    expect(a("unzoom").limits).toEqual({ maxWidth: 4096, maxHeight: 4096, maxArea: 4_194_304, minSide: 32, minArea: 65_536 });
    // Convert to pixel art follows the model: Pro and Pro Flash choose the size and take a style hint.
    expect(a("pixelate", 0)).toMatchObject({ prompt: "none", costHint: "≈ $0.006–0.012" });
    expect(a("pixelate", 1)).toMatchObject({ prompt: "optional", costHint: "≈ $0.03" });
    expect(a("pixelate", 2)).toMatchObject({ prompt: "optional", costHint: "≈ $0.16" });
    expect(models[1].options.map((o: any) => o.id)).toEqual(["maxColors", "keepColors"]);
    expect(models[2].options.map((o: any) => o.id)).toEqual(["maxColors"]);
    expect(models[2].options[0].choices.map((c: any) => c.value)).toEqual(["", "2", "4", "8", "16", "32", "64"]);
    expect(models[2].options[0].choices[0].label).toBe("No limit");
  });

  it("pads to the endpoint's grid", () => {
    expect(padSize({ width: 30, height: 30 }, 16, 4, 32)).toEqual({ width: 32, height: 32 });
    expect(padSize({ width: 20, height: 40 }, 16, 4, 32)).toEqual({ width: 40, height: 40 });
    expect(padSize({ width: 10, height: 70 }, 16, 4)).toEqual({ width: 16, height: 72 });
    expect(padSize({ width: 33, height: 33 }, 16, 4, 32)).toEqual({ width: 36, height: 36 });
  });

  it("maps usage to cost", () => {
    expect(toCost(usd(0.006))).toEqual({ usd: 0.006 });
    expect(toCost({ type: "generations", generations: 1 })).toEqual({ units: { amount: 1, unit: "generations" } });
    expect(toCost(null)).toBeUndefined();
  });
});

describe("PixelLab verify", () => {
  it("reads the balance with safe fetch defaults", async () => {
    const f = fakeFetch(queue(json(200, { credits: { type: "usd", usd: 24.2147 }, subscription: { type: "generations", status: "active", generations: 0, total: 10000 } })));
    const account = await createPixelLabProvider(KEY).verify!({ signal: new AbortController().signal, fetch: f });
    // No generations left is not news while credits pay (M7).
    expect(account).toEqual({ summary: "$24.21 credits" });
    const c = f.calls[0]!;
    expect(c.url).toBe(`${BASE}/balance`);
    expect(c.method).toBe("GET");
    expect(c.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(c.init).toMatchObject({ mode: "cors", credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" });
  });

  it("throws auth on 401 without echoing the key", async () => {
    const f = fakeFetch(queue(json(401, { detail: `Invalid API token ${KEY}` })));
    const e = (await createPixelLabProvider(KEY).verify!({ signal: new AbortController().signal, fetch: f }).catch((x) => x)) as AiFailure;
    expect(e.code).toBe("auth");
    expect(e.status).toBe(401);
    expect(e.detail).toBe("Invalid API token ••••");
    seen.push(e.message, e.detail);
  });
});

describe("PixelLab Pixel art", () => {
  it("creates with pixen at 32×32 (golden body)", async () => {
    const { result, calls, progress } = await run({ options: { outline: "single color black outline", detail: "" } }, syncOk());
    expect(calls).toHaveLength(1);
    expect(endpoint(calls[0])).toBe("/create-image-pixen");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.headers["content-type"]).toBe("application/json");
    expect(body(calls[0])).toEqual({
      description: "red health potion",
      image_size: { width: 32, height: 32 },
      no_background: true,
      outline: "single color black outline",
    });
    expect(result.images).toHaveLength(1);
    expect(result.images[0]!.fit).toBe("exact");
    expect(result.images[0]!.image).toBeInstanceOf(Blob);
    expect(result.cost).toEqual({ usd: 0.00603 });
    expect(result.model).toBe("pixel-art");
    expect(progress.map((p) => p.stage)).toEqual(["sending", "receiving"]);
  });

  it("pads a 30×30 create to 32×32 and hands the whole canvas back for core to fit around the subject", async () => {
    const { result, calls, codec } = await run({ size: { width: 30, height: 30 } }, syncOk());
    expect(body(calls[0]).image_size).toEqual({ width: 32, height: 32 });
    // A center crop cut a subject drawn off center (live: 17 × 9); core keys the background out first, then fits.
    expect(codec.crops).toEqual([]);
    expect(result.images[0]!.fit).toBe("subject");
  });

  it("squares a side below 32", async () => {
    const { calls, codec } = await run({ size: { width: 20, height: 40 } }, syncOk(POTION_32));
    expect(body(calls[0]).image_size).toEqual({ width: 40, height: 40 });
    // The sample is 32×32, not the 40×40 canvas: returned for core to resample.
    expect(codec.crops).toEqual([]);
  });

  it("sends no_background only up to 65,536 px", async () => {
    const small = await run({ size: { width: 256, height: 256 } }, syncOk());
    expect(body(small.calls[0]).no_background).toBe(true);
    expect(small.result.warnings).toBeUndefined();
    const big = await run({ size: { width: 512, height: 256 } }, syncOk());
    expect(body(big.calls[0]).no_background).toBe(false);
    expect(big.result.warnings?.[0]?.code).toBe("background");
    const opaque = await run({ background: "opaque" }, syncOk());
    expect(body(opaque.calls[0]).no_background).toBe(false);
  });

  it("uses pixflux with a palette strip when the palette is strict", async () => {
    const palette = { colors: ["#081820", "#346856", "#88c070", "#e0f8d0"], strict: true };
    const { calls } = await run({ palette }, syncOk());
    expect(endpoint(calls[0])).toBe("/create-image-pixflux");
    const b = body(calls[0]);
    expect(b.image_size).toEqual({ width: 32, height: 32 });
    expect(b.no_background).toBe(true);
    expect(b.color_image.type).toBe("base64");
    expect(b.color_image.format).toBe("png");
    expect(readFake(b.color_image.base64).png).toEqual({
      width: 4,
      height: 1,
      pixels: [8, 24, 32, 255, 52, 104, 86, 255, 136, 192, 112, 255, 224, 248, 208, 255],
    });
  });

  it("pads pixflux to a 32×32 area (live: 422 \"Canvas must be size 32x32 area or larger\")", async () => {
    const palette = { colors: ["#000000"], strict: true };
    const small = await run({ size: { width: 16, height: 16 }, palette }, syncOk(pngHeader(32, 32)));
    expect(body(small.calls[0]).image_size).toEqual({ width: 32, height: 32 });
    expect(small.codec.crops).toEqual([]);
    expect(small.result.images[0]!.fit).toBe("subject");
    const tall = await run({ size: { width: 16, height: 64 }, palette }, syncOk(pngHeader(16, 64)));
    expect(body(tall.calls[0]).image_size).toEqual({ width: 16, height: 64 });
  });

  it("falls back to pixen with a warning when a strict palette is over 400", async () => {
    const { calls, result } = await run({ size: { width: 480, height: 320 }, palette: { colors: ["#000000"], strict: true } }, syncOk());
    expect(endpoint(calls[0])).toBe("/create-image-pixen");
    expect(result.warnings?.map((w) => w.code)).toContain("palette");
  });

  it("inpaints a masked edit with white = change, padded and with color_image", async () => {
    const { calls, result } = await run(
      { size: { width: 12, height: 12 }, source: raster(12, 12), mask: fullMask(12, 12), palette: { colors: ["#ff0000"], strict: false } },
      syncOk(STAR_32, 0.00753),
    );
    expect(endpoint(calls[0])).toBe("/inpaint");
    const b = body(calls[0]);
    expect(b.image_size).toEqual({ width: 16, height: 16 });
    expect(readFake(b.inpainting_image.base64).png).toEqual({ width: 12, height: 12, pad: { width: 16, height: 16 } });
    expect(readFake(b.mask_image.base64).mask).toEqual({ width: 12, height: 12, change: "white", pad: { width: 16, height: 16 } });
    expect(readFake(b.color_image.base64).png?.width).toBe(1);
    expect(b.no_background).toBe(true);
    expect(result.cost).toEqual({ usd: 0.00753 });
  });

  it("inpaints a box in a window over 200 by sending only the 200 × 200 around the box, and puts it back", async () => {
    // A 120 × 120 box at (60, 60) in a 240 × 240 window (the box plus its margin).
    const mask = { width: 240, height: 240, data: new Uint8Array(240 * 240) };
    for (let y = 60; y < 180; y++) mask.data.fill(1, y * 240 + 60, y * 240 + 180);
    const source = raster(240, 240);
    source.data.fill(7);
    const { calls, result, codec } = await run({ size: { width: 240, height: 240 }, source, mask }, syncOk(pngHeader(200, 200), 0.00753));
    expect(endpoint(calls[0])).toBe("/inpaint");
    const b = body(calls[0]);
    expect(b.image_size).toEqual({ width: 200, height: 200 });
    expect(readFake(b.inpainting_image.base64).png).toMatchObject({ width: 200, height: 200 });
    expect(readFake(b.mask_image.base64).mask).toMatchObject({ width: 200, height: 200, change: "white" });
    expect(codec.crops).toEqual([]);
    const img = result.images[0]!;
    expect(img.fit).toBe("exact");
    const r = img.image as { width: number; height: number; data: Uint8ClampedArray };
    expect([r.width, r.height]).toEqual([240, 240]);
    // Outside the part sent, the window keeps its source pixels; inside, the result's.
    expect(r.data[0]).toBe(7);
    expect(r.data[(120 * 240 + 120) * 4]).toBe(0);
    expect(result.cost).toEqual({ usd: 0.00753 });
  });

  it("edits a box too large for inpaint with the unmasked edit (core clips it to the box), and refuses over 256", async () => {
    const { calls } = await run({ size: { width: 240, height: 240 }, source: raster(240, 240), mask: fullMask(240, 240) }, submitted(), completed({ image: { type: "base64", base64: pngHeader(240, 240) } }));
    expect(endpoint(calls[0])).toBe("/edit-image-pixen");
    const { error, calls: none } = await failure({ size: { width: 257, height: 100 }, source: raster(257, 100), mask: fullMask(257, 100) });
    expect(error.code).toBe("too-large");
    expect(none).toHaveLength(0);
  });

  it("edits the whole source with the edit-image-pixen job and reports the queue", async () => {
    const { calls, result, progress } = await run(
      { size: { width: 32, height: 32 }, source: raster(32, 32) },
      submitted(),
      processing({ type: "connected", queue_position: 2, estimated_wait_seconds: 30, progress: 0.1 }),
      processing({ type: "message_progress", queue_position: 0, progress: 0.4 }),
      completed({ image: { type: "base64", width: 32, height: 32, base64: POTION_32 }, quantized_image: { base64: POTION_32 } }),
    );
    expect(calls.map((c) => `${c.method} ${endpoint(c)}`)).toEqual([
      "POST /edit-image-pixen",
      "GET /background-jobs/job-1",
      "GET /background-jobs/job-1",
      "GET /background-jobs/job-1",
    ]);
    expect(body(calls[0])).toEqual({
      image: { type: "base64", base64: expect.any(String), format: "png" },
      description: "red health potion",
      no_background: true,
    });
    expect(result.images).toHaveLength(1);
    expect(result.cost).toEqual({ usd: 0.00699 });
    expect(progress).toContainEqual({ stage: "queued", queuePosition: 2, etaSeconds: 30 });
    expect(progress).toContainEqual({ stage: "running" });
    expect(progress.some((p) => "fraction" in p)).toBe(false);
  });

  it("passes a picture sent mid-job on as a preview, once per picture, and never PixelLab's progress number (live: edit-image-pixen's message_progress_image)", async () => {
    const shot = { type: "message_progress_image", progress: 0.13, image: { type: "base64", base64: STAR_32 } };
    const { progress, result } = await run(
      { size: { width: 32, height: 32 }, source: raster(32, 32) },
      submitted(),
      processing({ type: "message_progress", progress: 0.05 }),
      processing(shot),
      processing({ ...shot, type: "message_progress", progress: 0.6 }),
      completed({ image: { type: "base64", base64: POTION_32 } }),
    );
    const previews = progress.filter((p) => p.preview);
    expect(previews).toHaveLength(1);
    expect(previews[0]).toMatchObject({ stage: "running", preview: { fit: "exact" } });
    expect(progress.some((p) => "fraction" in p)).toBe(false);
    expect(result.images).toHaveLength(1);
  });

  it("polls at 2 s, then ×1.5 up to 8 s", async () => {
    const times: number[] = [];
    const replies = [submitted(), processing(), processing(), processing(), processing(), processing(), processing(), completed({ image: { base64: POTION_32 } })];
    const f = fakeFetch((_c, i) => {
      times.push(Date.now());
      return replies[i]!;
    });
    const { ctx } = context(f);
    await settle(createPixelLabProvider(KEY).run(req({ source: raster(32, 32) }), ctx), 250);
    expect(times.slice(1).map((t, i) => t - times[i]!)).toEqual([2000, 3000, 4500, 6750, 8000, 8000, 8000]);
  });

  it("a job that disappears (404 on its poll) says so, without blaming the words", async () => {
    // Read again like any failed poll (it may only be late), then given up on.
    const gone = () => json(404, { detail: "Job not found" });
    const f = await failure({ source: raster(32, 32) }, submitted(), gone(), gone(), gone(), gone());
    expect(f.error.code).toBe("unavailable");
    expect(f.error.message).toBe("PixelLab lost track of this job. Try again.");
    expect(f.error.message).not.toMatch(/words/);
  });

  it("retries a failed poll on 503 but never the submit", async () => {
    const ok = await run(
      { source: raster(32, 32) },
      submitted(),
      json(503, { detail: "busy" }),
      new TypeError("Failed to fetch"),
      completed({ image: { base64: POTION_32 } }),
    );
    expect(ok.calls).toHaveLength(4);
    expect(ok.result.images).toHaveLength(1);

    const { error, calls } = await failure({ source: raster(32, 32) }, json(503, { detail: "down" }));
    expect(error.code).toBe("unavailable");
    expect(calls).toHaveLength(1);
  });

  it("gives up after three failed polls in a row", async () => {
    const { error, calls } = await failure(
      { source: raster(32, 32) },
      submitted(),
      json(500, {}),
      json(502, {}),
      json(503, {}),
      json(504, { detail: "gateway" }),
    );
    expect(error.code).toBe("unavailable");
    expect(calls).toHaveLength(5);
  });

  it("cancels the remote job on abort with DELETE and throws cancelled", async () => {
    const ac = new AbortController();
    const f = fakeFetch((c) => (c.method === "DELETE" ? json(200, {}) : c.url.endsWith("/edit-image-pixen") ? submitted() : processing({ queue_position: 1 })));
    const { ctx } = context(f, ac.signal);
    const p = createPixelLabProvider(KEY).run(req({ source: raster(32, 32) }), ctx);
    p.catch(() => {});
    await vi.advanceTimersByTimeAsync(2100);
    ac.abort();
    const e = (await settle(p).catch((x) => x)) as AiFailure;
    expect(e.code).toBe("cancelled");
    const del = f.calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe(`${BASE}/background-jobs/job-1`);
    expect(del.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(del.init.signal).toBeUndefined();
    expect(del.init.keepalive).toBeUndefined();
  });

  it("reports a failed job as unavailable", async () => {
    const { error } = await failure(
      { source: raster(32, 32) },
      submitted(),
      json(200, { id: "job-1", status: "failed", usage: null, last_response: { error: "GPU fault" } }),
    );
    expect(error.code).toBe("unavailable");
    expect(error.detail).toBe("GPU fault");
    expect(error.message).toBe("PixelLab couldn't finish this: GPU fault.");
    // What PixelLab says the failed job cost goes with the failure.
    const paid = await failure({ source: raster(32, 32) }, submitted(), json(200, { id: "job-1", status: "failed", usage: usd(0.02), last_response: { error: "GPU fault" } }));
    expect(paid.error.cost).toEqual({ usd: 0.02 });
  });

  it("says why a job failed only when PixelLab's text is short and plain", async () => {
    const why = async (e: unknown) =>
      (await failure({ source: raster(32, 32) }, submitted(), json(200, { id: "job-1", status: "failed", last_response: { error: e } }))).error;
    expect((await why("Prompt flagged by the safety filter.")).message).toBe("PixelLab couldn't finish this: Prompt flagged by the safety filter.");
    expect((await why("‮evil‬ text")).message).toBe("PixelLab couldn't finish this: evil text.");
    expect((await why(`bad ${KEY}`)).message).toBe("PixelLab couldn't finish this: bad ••••.");
    for (const e of ["<html><body>502</body></html>", { code: 5, trace: "x" }, "x".repeat(300), "line one\nline two", ""]) {
      const err = await why(e);
      expect(err.message, String(e)).toBe("");
      expect(err.code).toBe("unavailable");
    }
  });
});

describe("PixelLab Pro Flash", () => {
  const done = () =>
    completed(
    {
      images: [{ type: "base64", width: 32, height: 32, base64: STAR_32 }],
      original_images: [{ base64: POTION_32 }],
      image_url: "https://s3.eu-central-003.backblazeb2.com/x.png",
      creator_image_saved: true,
    },
    usd(0.02259),
  );

  it("creates with target_palette", async () => {
    const { calls, result } = await run(
      { model: "pixel-art-pro-flash", palette: { colors: ["#000000", "#ffffff"], strict: false } },
      json(202, { usage: null, background_job_id: "job-1", image_id: "i", source_image_id: "s", status: "processing", estimated_generations: 5 }),
      done,
    );
    expect(endpoint(calls[0])).toBe("/create-image-pro-flash");
    expect(body(calls[0])).toEqual({
      description: "red health potion",
      image_size: { width: 32, height: 32 },
      no_background: true,
      target_palette: { colors: ["#000000", "#ffffff"] },
      seed: expect.any(Number),
    });
    expect(result.images).toHaveLength(1);
    expect(calls.some((c) => c.url.includes("backblaze"))).toBe(false);
    expect(result.cost).toEqual({ usd: 0.02259 });
  });

  it("sends Pro Flash a new random seed each run and records it, so Try again gives another result (round 5)", async () => {
    const seeds: number[] = [];
    for (const r of [0.25, 0.75]) {
      const spy = vi.spyOn(Math, "random").mockReturnValue(r);
      const { calls, result } = await run(
        { model: "pixel-art-pro-flash" },
        json(202, { usage: null, background_job_id: "job-1", image_id: "i", source_image_id: "s", status: "processing", estimated_generations: 5 }),
        done,
      );
      spy.mockRestore();
      const seed = (body(calls[0]) as { seed: number }).seed;
      expect(Number.isInteger(seed) && seed >= 0).toBe(true);
      expect(result.images[0]!.seed).toBe(seed);
      seeds.push(seed);
    }
    expect(seeds[0]).not.toBe(seeds[1]);
  });

  it("inpaints and edits at ≥ 32 in steps of 4", async () => {
    const ip = await run({ model: "pixel-art-pro-flash", size: { width: 30, height: 30 }, source: raster(30, 30), mask: fullMask(30, 30) }, submitted(), done);
    expect(endpoint(ip.calls[0])).toBe("/inpaint-image-pro-flash");
    expect(readFake(body(ip.calls[0]).mask_image.base64).mask).toMatchObject({ change: "white", pad: { width: 32, height: 32 } });
    expect(ip.codec.crops).toEqual([[1, 1, 30, 30]]);
    const ed = await run({ model: "pixel-art-pro-flash", source: raster(32, 32) }, submitted(), done);
    expect(endpoint(ed.calls[0])).toBe("/edit-image-pro-flash");
    expect(body(ed.calls[0])).toMatchObject({ method: "text", description: "red health potion", no_background: true });
  });

  it("refuses over 256", async () => {
    const { error, calls } = await failure({ model: "pixel-art-pro-flash", size: { width: 260, height: 64 } });
    expect(error.code).toBe("too-large");
    expect(calls).toHaveLength(0);
  });
});

describe("PixelLab Pro", () => {
  it("returns every generate-image-v2 candidate", async () => {
    const images = Array.from({ length: 64 }, () => ({ type: "base64", width: 32, height: 32, base64: SLIME_32 }));
    const { calls, result } = await run(
      { model: "pixel-art-pro", palette: { colors: ["#081820", "#346856"], strict: true } },
      submitted(),
      completed({ images }, usd(0.08214)),
    );
    expect(endpoint(calls[0])).toBe("/generate-image-v2");
    expect(body(calls[0])).toEqual({
      description: "red health potion",
      image_size: { width: 32, height: 32 },
      no_background: true,
      target_palette: { colors: ["#081820", "#346856"] },
      style_options: { color_palette: false },
    });
    expect(result.images).toHaveLength(64);
  });

  it("inpaints with inpaint-v3 wrappers and edits with edit-images-v2", async () => {
    const ip = await run({ model: "pixel-art-pro", source: raster(32, 32), mask: fullMask(32, 32) }, submitted(), completed({ images: [{ base64: STAR_32 }] }));
    expect(endpoint(ip.calls[0])).toBe("/inpaint-v3");
    const b = body(ip.calls[0]);
    expect(b.inpainting_image.size).toEqual({ width: 32, height: 32 });
    expect(b.inpainting_image.image.type).toBe("base64");
    expect(b.mask_image.size).toEqual({ width: 32, height: 32 });
    expect(readFake(b.mask_image.image.base64).mask?.change).toBe("white");

    const ed = await run({ model: "pixel-art-pro", source: raster(32, 32) }, submitted(), completed({ images: [{ base64: STAR_32 }] }));
    expect(endpoint(ed.calls[0])).toBe("/edit-images-v2");
    expect(body(ed.calls[0])).toMatchObject({ method: "edit_with_text", image_size: { width: 32, height: 32 }, description: "red health potion" });
    expect(body(ed.calls[0]).edit_images[0]).toMatchObject({ width: 32, height: 32, image: { type: "base64" } });
  });
});

describe("PixelLab actions", () => {
  const src = { source: raster(32, 32), prompt: "" };

  it("Convert to pixel art: image-to-pixelart with the output scale", async () => {
    const { calls, result } = await run({ ...src, size: { width: 128, height: 64 }, source: raster(128, 64), action: "pixelate", options: { scale: "4", fixer: true } }, syncOk());
    expect(endpoint(calls[0])).toBe("/image-to-pixelart");
    expect(body(calls[0])).toMatchObject({ image_size: { width: 128, height: 64 }, output_size: { width: 32, height: 16 }, fixer: true });
    expect(result.images[0]!.fit).toBe("resample");
  });

  it("Remove background", async () => {
    const { calls, result } = await run({ ...src, action: "remove-background", prompt: "potion", options: { complex: true } }, syncOk());
    expect(endpoint(calls[0])).toBe("/remove-background");
    // An action names the endpoint that answered, not the model picked for words (round 5).
    expect(result.model).toBe("remove-background");
    expect(body(calls[0])).toMatchObject({ image_size: { width: 32, height: 32 }, background_removal_task: "remove_complex_background", text: "potion" });
  });

  it("Reduce colors and Clean up read their images arrays", async () => {
    const rc = await run({ ...src, action: "reduce-colors", options: { colors: 8, dithering: "2x2" } }, json(200, { usage: usd(0.0006), images: [{ base64: POTION_32 }], palette: { base64: POTION_32 }, n_colors: 8 }));
    expect(endpoint(rc.calls[0])).toBe("/reduce-colors");
    expect(body(rc.calls[0])).toMatchObject({ num_colors: 8, dithering: "2x2" });
    expect(body(rc.calls[0]).images).toHaveLength(1);
    expect(rc.result.images).toHaveLength(1);
    const cu = await run({ ...src, action: "clean-up", options: { strength: 0.3 } }, json(200, { usage: usd(0.0006), images: [{ base64: POTION_32 }] }));
    expect(endpoint(cu.calls[0])).toBe("/correct-pixelart");
    expect(body(cu.calls[0]).strength).toBe(0.3);
  });

  it("Unzoom refuses small images and returns resample", async () => {
    const small = await failure({ ...src, action: "unzoom" });
    expect(small.error.code).toBe("unsupported");
    expect(small.calls).toHaveLength(0);
    const { calls, result } = await run({ ...src, size: { width: 256, height: 256 }, source: raster(256, 256), action: "unzoom" }, syncOk());
    expect(endpoint(calls[0])).toBe("/unzoom");
    expect(result.images[0]!.fit).toBe("resample");
  });

  it("Resize reads width and height from its options", async () => {
    const { calls, result } = await run({ ...src, action: "resize", prompt: "potion", options: { width: 48, height: 64 } }, syncOk());
    expect(endpoint(calls[0])).toBe("/resize");
    expect(body(calls[0])).toMatchObject({ description: "potion", reference_image_size: { width: 32, height: 32 }, target_size: { width: 48, height: 64 } });
    expect(result.images[0]!.fit).toBe("exact");
  });

  it("Rotate", async () => {
    const { calls } = await run({ ...src, action: "rotate", options: { from: "south", to: "west" } }, syncOk());
    expect(endpoint(calls[0])).toBe("/rotate");
    expect(body(calls[0])).toMatchObject({ from_direction: "south", to_direction: "west", from_view: "side", to_view: "side", image_size: { width: 32, height: 32 } });
  });

  it("Rotate pads to the square 16, 32, 64 or 128 canvas (live: 422 for 24×24) and crops back", async () => {
    const { calls, codec } = await run({ size: { width: 24, height: 20 }, source: raster(24, 20), prompt: "", action: "rotate" }, syncOk(pngHeader(32, 32)));
    expect(body(calls[0]).image_size).toEqual({ width: 32, height: 32 });
    expect(readFake(body(calls[0]).from_image.base64).png).toEqual({ width: 24, height: 20, pad: { width: 32, height: 32 } });
    expect(codec.crops).toEqual([[4, 6, 24, 20]]);
    const big = await failure({ size: { width: 130, height: 64 }, source: raster(130, 64), prompt: "", action: "rotate" });
    expect(big.error.code).toBe("too-large");
    expect(big.calls).toHaveLength(0);
  });

  it("8 directions returns frames from a job answered with 200", async () => {
    const frames = Array.from({ length: 8 }, () => ({ base64: POTION_32, width: 32, height: 32 }));
    const { calls, result } = await run({ ...src, action: "rotations" }, submitted("job-1", 200), completed({ images: frames }));
    expect(endpoint(calls[0])).toBe("/generate-8-rotations-v3");
    expect(body(calls[0]).first_frame_direction).toBe("south");
    expect(result.images).toHaveLength(8);
  });

  it("Animate clamps the frame count to the area limit", async () => {
    const { calls, result } = await run(
      { ...src, size: { width: 256, height: 256 }, source: raster(256, 256), action: "animate", prompt: "walking", options: { frames: 16 } },
      submitted("job-1", 200),
      completed({ images: Array.from({ length: 8 }, () => ({ base64: POTION_32 })) }),
    );
    expect(endpoint(calls[0])).toBe("/animate-with-text-v3");
    expect(body(calls[0])).toMatchObject({ action: "walking", frame_count: 8 });
    expect(result.warnings?.[0]?.code).toBe("frames");
    const odd = await run({ ...src, action: "animate", prompt: "jump", options: { frames: 5 } }, submitted("job-1", 200), completed({ images: [{ base64: POTION_32 }] }));
    expect(body(odd.calls[0]).frame_count).toBe(6);
  });

  it("Animate drops the unchanged first frame the job echoes back", async () => {
    // Live, 6 December 2026: frame_count 4 answered 5 images, the first identical to first_frame.
    const images = [{ base64: POTION_32 }, ...Array.from({ length: 4 }, () => ({ base64: STAR_32 }))];
    const { result } = await run({ ...src, action: "animate", prompt: "bubbling", options: { frames: 4 } }, submitted("job-1", 200), completed({ images }));
    expect(result.images).toHaveLength(4);
    const first = Buffer.from(await (result.images[0]!.image as Blob).arrayBuffer()).toString("base64");
    expect(first).toBe(STAR_32);
  });

  it("Match style sends the image as the style", async () => {
    const { calls, result } = await run({ ...src, action: "match-style", prompt: "a sword" }, submitted(), completed({ images: [{ base64: SLIME_32 }, { base64: SLIME_32 }] }));
    expect(endpoint(calls[0])).toBe("/generate-with-style-v2");
    expect(body(calls[0]).style_images[0]).toMatchObject({ width: 32, height: 32, image: { type: "base64" } });
    expect(result.images.map((i) => i.fit)).toEqual(["resample", "resample"]);
  });

  it("Edit all frames sends every frame to edit-animation-v2 and limits the count by size", async () => {
    const frames = [raster(32, 32), raster(32, 32), raster(32, 32)];
    const palette = { colors: ["#000000", "#ffffff"], strict: true };
    const { calls, result } = await run(
      { action: "edit-frames", prompt: "red cape", frames, current: 1, palette },
      submitted(),
      completed({ images: frames.map(() => ({ base64: POTION_32 })) }),
    );
    expect(endpoint(calls[0])).toBe("/edit-animation-v2");
    const b = body(calls[0]);
    expect(Object.keys(b).sort()).toEqual(["description", "frames", "image_size", "no_background", "target_palette"]);
    expect(b).toMatchObject({ description: "red cape", image_size: { width: 32, height: 32 }, no_background: true, target_palette: { colors: ["#000000", "#ffffff"] } });
    expect(b.frames).toHaveLength(3);
    expect(b.frames[0]).toEqual({ image: { type: "base64", base64: expect.any(String), format: "png" }, size: { width: 32, height: 32 } });
    expect(result.images).toHaveLength(3);
    expect(result.model).toBe("edit-animation-v2");
  });

  it("Edit all frames refuses a reply with a different number of frames than it sent", async () => {
    const frames = [raster(32, 32), raster(32, 32), raster(32, 32)];
    for (const n of [2, 4]) {
      const f = await failure({ action: "edit-frames", prompt: "x", frames }, submitted(), completed({ images: Array.from({ length: n }, () => ({ base64: POTION_32 })) }));
      expect(f.error.code, String(n)).toBe("bad-response");
    }
  });

  it("Edit all frames takes 4 frames up to 256 px, where edit-images-v2 took only one above 128 (bug A1)", async () => {
    const four = Array.from({ length: 4 }, () => raster(200, 160));
    const { calls, codec, result } = await run(
      { size: { width: 200, height: 160 }, action: "edit-frames", prompt: "x", frames: four },
      submitted(),
      completed({ images: four.map(() => ({ base64: pngHeader(200, 160) })) }),
    );
    expect(endpoint(calls[0])).toBe("/edit-animation-v2");
    expect(body(calls[0]).image_size).toEqual({ width: 200, height: 160 });
    expect(result.images).toHaveLength(4);
    expect(codec.crops).toEqual([]);
    // Tiers by the padded side: 16 frames ≤ 64 px, 9 ≤ 80, 4 above; more frames run in even parts, one after another.
    for (const [side, parts] of [[64, [16]], [64, [9, 8]], [80, [9]], [80, [5, 5]], [81, [4]], [81, [3, 2]]] as const) {
      const frames = Array.from({ length: parts.reduce((a, b) => a + b, 0) }, () => raster(side, side));
      const replies = parts.flatMap((n) => [submitted(), completed({ images: Array.from({ length: n }, () => ({ base64: POTION_32 })) }, usd(0.08))]);
      const res = await run({ size: { width: side, height: side }, action: "edit-frames", prompt: "x", frames }, ...replies);
      const posts = res.calls.filter((c) => c.method === "POST");
      expect(posts.map((c) => body(c).frames.length)).toEqual([...parts]);
      expect(posts.every((c) => endpoint(c) === "/edit-animation-v2")).toBe(true);
      expect(res.result.images).toHaveLength(frames.length);
      expect(res.result.cost).toEqual({ usd: 0.08 * parts.length });
    }
    const big = await failure({ size: { width: 257, height: 64 }, action: "edit-frames", prompt: "x", frames: [raster(257, 64), raster(257, 64)] });
    expect(big.error.code).toBe("too-large");
    expect(big.calls).toHaveLength(0);
  });

  it("Edit all frames pads below 16 and crops each frame back", async () => {
    const frames = [raster(12, 12), raster(12, 12)];
    const { calls, codec } = await run({ size: { width: 12, height: 12 }, action: "edit-frames", prompt: "x", frames }, submitted(), completed({ images: frames.map(() => ({ base64: pngHeader(16, 16) })) }));
    expect(body(calls[0]).image_size).toEqual({ width: 16, height: 16 });
    expect(body(calls[0]).frames[1].size).toEqual({ width: 16, height: 16 });
    expect(readFake(body(calls[0]).frames[1].image.base64).png).toEqual({ width: 12, height: 12, pad: { width: 16, height: 16 } });
    expect(codec.crops).toEqual([[2, 2, 12, 12], [2, 2, 12, 12]]);
  });

  it("Edit all frames with a lone frame is a plain edit-images-v2 call", async () => {
    const { calls } = await run({ action: "edit-frames", prompt: "x", frames: [raster(32, 32)] }, submitted(), completed({ images: [{ base64: POTION_32 }] }));
    expect(endpoint(calls[0])).toBe("/edit-images-v2");
  });
});

describe("PixelLab round-4 actions", () => {
  const src = { source: raster(32, 32), prompt: "" };
  const strip = (b: any) => readFake(b.base64).png;

  it("Make a long animation: animate-pixminimax, frames in steps of 4, the echoed first frame dropped", async () => {
    const images = [{ base64: POTION_32 }, ...Array.from({ length: 12 }, () => ({ base64: STAR_32 }))];
    const { calls, result } = await run(
      { ...src, action: "animate-long", prompt: "swinging a sword", options: { frames: 13, direction: "east", view: "" } },
      submitted(),
      completed({ images }),
    );
    expect(endpoint(calls[0])).toBe("/animate-pixminimax");
    expect(body(calls[0])).toEqual({
      first_frame: { type: "base64", base64: expect.any(String), format: "png" },
      description: "swinging a sword",
      frame_count: 12,
      no_background: true,
      direction: "east",
    });
    expect(result.images).toHaveLength(12);
    expect(Buffer.from(await (result.images[0]!.image as Blob).arrayBuffer()).toString("base64")).toBe(STAR_32);
    for (const [asked, sent] of [[2, 4], [40, 40], [99, 40], [18, 20]] as const) {
      const r = await run({ ...src, action: "animate-long", prompt: "x", options: { frames: asked } }, submitted(), completed({ images: [{ base64: POTION_32 }] }));
      expect(body(r.calls[0]).frame_count).toBe(sent);
    }
  });

  it("Make a long animation shows PixelLab's own words for a plan refusal (402/403)", async () => {
    for (const status of [402, 403]) {
      const { error } = await failure({ ...src, action: "animate-long", prompt: "x" }, json(status, { detail: `PixMiniMax needs a Tier 1 plan. ${KEY}` }));
      expect(error.code).toBe(status === 402 ? "quota" : "forbidden");
      expect(error.message).toBe("PixMiniMax needs a Tier 1 plan. ••••");
    }
    // Other actions keep the editor's standard text.
    const other = await failure({ ...src, action: "animate", prompt: "x" }, json(403, { detail: "Tier" }));
    expect(other.error.message).toBe("");
    const empty = await failure({ ...src, action: "animate-long", prompt: "x" }, json(403, {}));
    expect(empty.error.message).toBe("");
  });

  it("refuses a motion over 1000 characters before paying on every model (bug A2)", async () => {
    for (const model of ["pixel-art", "pixel-art-pro-flash", "pixel-art-pro"])
      for (const action of ["animate", "animate-long"]) {
        const { error, calls } = await failure({ ...src, model, action, prompt: "x".repeat(1001) });
        expect(error.code).toBe("invalid");
        expect(error.message).toBe("Use at most 1000 characters.");
        expect(calls).toHaveLength(0);
      }
    const fill = await failure({ action: "fill-between", prompt: "x".repeat(501), frames: [raster(32, 32), raster(32, 32)] });
    expect(fill.error.message).toBe("Use at most 500 characters.");
  });

  it("Make a normal map: normal-map job with the engine, quality and kind", async () => {
    const { calls, result } = await run(
      { ...src, action: "normal-map", options: { convention: "directx", mode: "pro", kind: "iso" } },
      submitted(),
      completed({ image: { type: "base64", base64: POTION_32 }, look: { strength: 1 } }, usd(0.0031)),
    );
    expect(endpoint(calls[0])).toBe("/normal-map");
    expect(body(calls[0])).toEqual({ image: { type: "base64", base64: expect.any(String), format: "png" }, convention: "directx", mode: "pro", kind: "iso" });
    expect(readFake(body(calls[0]).image.base64).png).toEqual({ width: 32, height: 32 });
    expect(result.images).toHaveLength(1);
    expect(result.images[0]!.fit).toBe("exact");
    expect(result.cost).toEqual({ usd: 0.0031 });
    const auto = await run({ ...src, action: "normal-map", options: { kind: "" } }, submitted(), completed({ image: { base64: POTION_32 } }));
    expect(body(auto.calls[0])).toEqual({ image: expect.any(Object), convention: "opengl", mode: "lite" });
    const big = await failure({ ...src, size: { width: 513, height: 8 }, source: raster(513, 8), action: "normal-map" });
    expect(big.error.code).toBe("too-large");
    expect(big.calls).toHaveLength(0);
  });

  it("Fill in between: interpolation-v2 with the two keyframes, every in-between returned in order", async () => {
    const frames = [raster(32, 32), raster(32, 32)];
    const between = Array.from({ length: 14 }, (_, i) => ({ base64: i % 2 ? STAR_32 : POTION_32 }));
    const { calls, result } = await run(
      { action: "fill-between", prompt: "jumping", frames, palette: { colors: ["#000000", "#ffffff", "#ff0000"], strict: true }, options: { maxColors: "2" } },
      submitted(),
      completed({ images: between }, usd(0.08)),
    );
    expect(endpoint(calls[0])).toBe("/interpolation-v2");
    expect(body(calls[0])).toEqual({
      start_image: { image: { type: "base64", base64: expect.any(String), format: "png" }, size: { width: 32, height: 32 } },
      end_image: { image: { type: "base64", base64: expect.any(String), format: "png" }, size: { width: 32, height: 32 } },
      action: "jumping",
      image_size: { width: 32, height: 32 },
      no_background: true,
      target_palette: { colors: ["#000000", "#ffffff", "#ff0000"], max_colors: 2 },
    });
    expect(result.images).toHaveLength(14);
    const order = await Promise.all(result.images.map(async (i) => Buffer.from(await (i.image as Blob).arrayBuffer()).toString("base64")));
    expect(order).toEqual(between.map((b) => b.base64));
  });

  it("Fill in between pads to 16, refuses above 128, and needs exactly two keyframes", async () => {
    const small = await run({ size: { width: 10, height: 12 }, action: "fill-between", prompt: "x", frames: [raster(10, 12), raster(10, 12)] }, submitted(), completed({ images: [{ base64: pngHeader(16, 16) }, { base64: pngHeader(16, 16) }] }));
    expect(body(small.calls[0]).image_size).toEqual({ width: 16, height: 16 });
    expect(body(small.calls[0]).end_image.size).toEqual({ width: 16, height: 16 });
    expect(small.codec.crops).toEqual([[3, 2, 10, 12], [3, 2, 10, 12]]);
    const big = await failure({ size: { width: 129, height: 64 }, action: "fill-between", prompt: "x", frames: [raster(129, 64), raster(129, 64)] });
    expect(big.error.code).toBe("too-large");
    expect(big.calls).toHaveLength(0);
    // An older core ignores insert "between" and sends every frame: refused, nothing sent.
    const old = await failure({ action: "fill-between", prompt: "x", frames: [raster(32, 32), raster(32, 32), raster(32, 32)] });
    expect(old.error.code).toBe("unsupported");
    expect(old.calls).toHaveLength(0);
  });

  it("Copy this frame's look: transfer-outfit-v2 with this frame as the reference, the others redrawn, this one kept", async () => {
    const frames = [raster(40, 40), raster(40, 40), raster(40, 40), raster(40, 40)];
    const out = [{ base64: pngHeader(40, 40) }, { base64: pngHeader(40, 40) }, { base64: pngHeader(40, 40) }];
    const { calls, result } = await run(
      { size: { width: 40, height: 40 }, action: "copy-look", prompt: "seen from behind", frames, current: 2, options: { maxColors: "8" } },
      submitted(),
      completed({ images: out }),
    );
    expect(endpoint(calls[0])).toBe("/transfer-outfit-v2");
    const b = body(calls[0]);
    expect(Object.keys(b).sort()).toEqual(["additional_instructions", "frames", "image_size", "no_background", "reference_image", "target_palette"]);
    expect(b.reference_image).toEqual({ image: { type: "base64", base64: expect.any(String), format: "png" }, size: { width: 40, height: 40 } });
    expect(b.frames).toHaveLength(3);
    expect(b).toMatchObject({ image_size: { width: 40, height: 40 }, additional_instructions: "seen from behind", target_palette: { max_colors: 8 } });
    expect(result.images).toHaveLength(4);
    expect(result.images[2]).toEqual({ image: frames[2], fit: "exact" });
    expect(result.images.filter((i) => i.image instanceof Blob)).toHaveLength(3);
  });

  it("Copy this frame's look sends this frame too when only one other exists, pads to 32 and limits by size", async () => {
    const two = [raster(16, 16), raster(16, 16)];
    const { calls, result, codec } = await run(
      { size: { width: 16, height: 16 }, action: "copy-look", prompt: "", frames: two, current: 0 },
      submitted(),
      // A reply that also echoes the reference first: the last ones are the frames.
      completed({ images: [{ base64: pngHeader(32, 32) }, { base64: pngHeader(32, 32) }, { base64: pngHeader(32, 32) }] }),
    );
    expect(body(calls[0]).frames).toHaveLength(2);
    expect(body(calls[0]).image_size).toEqual({ width: 32, height: 32 });
    expect(body(calls[0]).additional_instructions).toBeUndefined();
    expect(result.images).toHaveLength(2);
    expect(result.images[0]).toEqual({ image: two[0], fit: "exact" });
    expect(codec.crops.length).toBeGreaterThan(0);
    // Over 3 others at this size: in parts, each with this frame as the look to copy, and this frame kept.
    const five = Array.from({ length: 5 }, () => raster(100, 100));
    const many = await run({ size: { width: 100, height: 100 }, action: "copy-look", prompt: "", frames: five, current: 1 },
      submitted(), completed({ images: [{ base64: pngHeader(100, 100) }, { base64: pngHeader(100, 100) }] }),
      submitted(), completed({ images: [{ base64: pngHeader(100, 100) }, { base64: pngHeader(100, 100) }] }));
    const sent = many.calls.filter((c) => c.method === "POST").map((c) => body(c));
    expect(sent.map((b) => b.frames.length)).toEqual([2, 2]);
    expect(sent[0]!.reference_image).toEqual(sent[1]!.reference_image);
    expect(many.result.images).toHaveLength(5);
    expect(many.result.images[1]).toEqual({ image: five[1], fit: "exact" });
    const short = await failure({ size: { width: 40, height: 40 }, action: "copy-look", prompt: "", frames: Array.from({ length: 4 }, () => raster(40, 40)), current: 0 }, submitted(), completed({ images: [{ base64: POTION_32 }] }));
    expect(short.error.code).toBe("bad-response");
    // One per frame sent, or those plus the echoed reference first; anything more is not a reply to this request.
    const long = await failure({ size: { width: 40, height: 40 }, action: "copy-look", prompt: "", frames: Array.from({ length: 4 }, () => raster(40, 40)), current: 0 }, submitted(), completed({ images: Array.from({ length: 5 }, () => ({ base64: pngHeader(40, 40) })) }));
    expect(long.error.code).toBe("bad-response");
  });

  it("Reduce colors: automatic, my palette, dithering strength", async () => {
    const ok = () => json(200, { usage: usd(0.0006), images: [{ base64: POTION_32 }], palette: { base64: POTION_32 }, n_colors: 4 });
    const auto = await run({ ...src, action: "reduce-colors", options: { from: "auto", colors: 8 } }, ok());
    expect(body(auto.calls[0])).toEqual({ images: [expect.any(Object)], dithering: "none" });
    const mine = await run({ ...src, action: "reduce-colors", palette: { colors: ["#ff0000", "#00ff00"], strict: true }, options: { from: "palette", dithering: "4x4", ditherStrength: 12 } }, ok());
    const b = body(mine.calls[0]);
    expect(b.num_colors).toBeUndefined();
    expect(strip(b.palette_image)).toEqual({ width: 2, height: 1, pixels: [255, 0, 0, 255, 0, 255, 0, 255] });
    expect(b).toMatchObject({ dithering: "4x4", dithering_strength: 10 });
    const count = await run({ ...src, action: "reduce-colors", options: { colors: 300, dithering: "2x2" } }, ok());
    expect(body(count.calls[0])).toEqual({ images: [expect.any(Object)], num_colors: 256, dithering: "2x2", dithering_strength: 5 });
    // My palette: PixelLab answers with near-duplicates of the palette's colors (live: #c24b40 for #c24a3f), snapped to it exactly.
    const f = fakeFetch(queue(ok()));
    const { ctx, codec } = context(f);
    (codec as { decode: typeof codec.decode }).decode = async () => ({ width: 3, height: 1, data: Uint8ClampedArray.of(254, 1, 0, 255, 1, 250, 2, 255, 0, 0, 0, 0) });
    const snapped = await settle(createPixelLabProvider(KEY).run(req({ ...src, action: "reduce-colors", palette: { colors: ["#ff0000", "#00ff00"], strict: true }, options: { from: "palette" } }), ctx));
    expect([...(snapped.images[0]!.image as AiRaster).data]).toEqual([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 0, 0]);
    expect(snapped.images[0]!.fit).toBe("exact");
    const none = await failure({ ...src, action: "reduce-colors", options: { from: "palette" } });
    expect(none.error.code).toBe("invalid");
    expect(none.error.message).toMatch(/palette has no colors/);
    expect(none.calls).toHaveLength(0);
  });

  it("Reduce colors is limited by area, not by side (bug A4)", async () => {
    const wide = await run({ size: { width: 1024, height: 256 }, source: raster(1024, 256), prompt: "", action: "reduce-colors" }, json(200, { images: [{ base64: POTION_32 }], palette: {}, n_colors: 2 }));
    expect(endpoint(wide.calls[0])).toBe("/reduce-colors");
    const big = await failure({ size: { width: 1024, height: 257 }, source: raster(1024, 257), prompt: "", action: "reduce-colors" });
    expect(big.error.code).toBe("too-large");
    expect(big.error.message).toMatch(/262,144 pixels/);
    expect(big.calls).toHaveLength(0);
  });

  it("Reduce colors in all frames: one call, one shared palette, frames back in order, area across frames", async () => {
    const frames = [raster(64, 64), raster(64, 64), raster(64, 64)];
    const { calls, result } = await run(
      { size: { width: 64, height: 64 }, prompt: "", action: "reduce-colors-frames", frames, current: 1, options: { colors: 6 } },
      json(200, { usage: usd(0.0006), images: [{ base64: POTION_32 }, { base64: STAR_32 }, { base64: SLIME_32 }], palette: { base64: POTION_32 }, n_colors: 6 }),
    );
    expect(calls).toHaveLength(1);
    expect(body(calls[0]).images).toHaveLength(3);
    expect(body(calls[0]).num_colors).toBe(6);
    const order = await Promise.all(result.images.map(async (i) => Buffer.from(await (i.image as Blob).arrayBuffer()).toString("base64")));
    expect(order).toEqual([POTION_32, STAR_32, SLIME_32]);
    const big = await failure({ size: { width: 256, height: 256 }, prompt: "", action: "reduce-colors-frames", frames: Array.from({ length: 5 }, () => raster(256, 256)) });
    expect(big.error.code).toBe("too-large");
    expect(big.error.message).toMatch(/across all frames/);
    expect(big.calls).toHaveLength(0);
  });

  it("Clean up and Fix upscaled are limited by area, not by side (bug A4)", async () => {
    const cu = await run({ size: { width: 2048, height: 512 }, source: raster(2048, 512), prompt: "", action: "clean-up" }, json(200, { images: [{ base64: POTION_32 }] }));
    expect(endpoint(cu.calls[0])).toBe("/correct-pixelart");
    expect((await failure({ size: { width: 2048, height: 513 }, source: raster(2048, 513), prompt: "", action: "clean-up" })).error.code).toBe("too-large");
    const uz = await run({ size: { width: 4096, height: 1024 }, source: raster(4096, 1024), prompt: "", action: "unzoom" }, syncOk());
    expect(endpoint(uz.calls[0])).toBe("/unzoom");
    expect((await failure({ size: { width: 4096, height: 1025 }, source: raster(4096, 1025), prompt: "", action: "unzoom" })).error.code).toBe("too-large");
  });

  it("Fix upscaled pixel art sends the colors setting only when it isn't automatic", async () => {
    const big = { size: { width: 256, height: 256 }, source: raster(256, 256), prompt: "", action: "unzoom" };
    expect(body((await run(big, syncOk())).calls[0])).toEqual({ image: expect.any(Object) });
    expect(body((await run({ ...big, options: { quantize: "0" } }, syncOk())).calls[0]).quantize).toBeUndefined();
    expect(body((await run({ ...big, options: { quantize: "-1" } }, syncOk())).calls[0]).quantize).toBe(-1);
    expect(body((await run({ ...big, options: { quantize: "16" } }, syncOk())).calls[0]).quantize).toBe(16);
  });

  it("Stay close to the original pairs fixer with a high init_image_strength (bug A5)", async () => {
    const on = await run({ ...src, action: "pixelate", options: { fixer: true } }, syncOk());
    expect(body(on.calls[0])).toMatchObject({ fixer: true, init_image_strength: 300 });
    const off = await run({ ...src, action: "pixelate" }, syncOk());
    expect(body(off.calls[0]).fixer).toBe(false);
    expect(body(off.calls[0]).init_image_strength).toBeUndefined();
  });

  it("Convert to pixel art follows the model: image-to-pixelart-pro and -pro-flash choose the size", async () => {
    const palette = { colors: ["#000000", "#ffffff"], strict: true };
    const pro = await run({ ...src, model: "pixel-art-pro", action: "pixelate", prompt: "soft shading", palette, options: { maxColors: "4" } }, submitted(), completed({ image: { base64: pngHeader(16, 16) } }));
    expect(endpoint(pro.calls[0])).toBe("/image-to-pixelart-pro");
    expect(body(pro.calls[0])).toEqual({
      image: { type: "base64", base64: expect.any(String), format: "png" },
      description: "soft shading",
      target_palette: { colors: ["#000000", "#ffffff"], max_colors: 4 },
    });
    expect(pro.result.images[0]!.fit).toBe("resample");
    const flash = await run({ ...src, model: "pixel-art-pro-flash", action: "pixelate" }, submitted(), completed({ images: [{ base64: pngHeader(16, 16) }] }));
    expect(endpoint(flash.calls[0])).toBe("/image-to-pixelart-pro-flash");
    expect(body(flash.calls[0])).toEqual({ image: expect.any(Object), seed: expect.any(Number) });
    expect(flash.result.images[0]!.fit).toBe("resample");
  });

  it("sends target_palette colors only for 2–256 colors (bug A3)", async () => {
    const one = await run({ model: "pixel-art-pro-flash", palette: { colors: ["#000000"], strict: true } }, submitted(), completed({ images: [{ base64: STAR_32 }] }));
    expect(body(one.calls[0]).target_palette).toBeUndefined();
    const many = Array.from({ length: 257 }, (_, i) => `#${i.toString(16).padStart(6, "0")}`);
    const lots = await run({ model: "pixel-art-pro", palette: { colors: many, strict: true } }, submitted(), completed({ images: [{ base64: STAR_32 }] }));
    expect(body(lots.calls[0]).target_palette).toBeUndefined();
    expect(body(lots.calls[0]).style_options).toBeUndefined();
    const style = await run({ ...src, action: "match-style", prompt: "a sword", palette: { colors: ["#000000"], strict: false }, options: { maxColors: "16" } }, submitted(), completed({ images: [{ base64: SLIME_32 }] }));
    expect(body(style.calls[0]).target_palette).toEqual({ max_colors: 16 });
    // A Color limit outside 2–64 is not sent.
    const odd = await run({ model: "pixel-art-pro", options: { maxColors: "65" } }, submitted(), completed({ images: [{ base64: STAR_32 }] }));
    expect(body(odd.calls[0]).target_palette).toBeUndefined();
  });

  it("Color limit on Pro and Pro Flash creates; Keep its colors on the Pro Flash edit", async () => {
    const pro = await run({ model: "pixel-art-pro", options: { maxColors: "8" } }, submitted(), completed({ images: [{ base64: STAR_32 }] }));
    expect(body(pro.calls[0])).toMatchObject({ target_palette: { max_colors: 8 }, style_options: { color_palette: false } });
    const flash = await run({ model: "pixel-art-pro-flash", options: { maxColors: "32" } }, submitted(), completed({ images: [{ base64: STAR_32 }] }));
    expect(body(flash.calls[0]).target_palette).toEqual({ max_colors: 32 });
    const keep = await run({ model: "pixel-art-pro-flash", source: raster(32, 32), options: { keepColors: true } }, submitted(), completed({ images: [{ base64: STAR_32 }] }));
    expect(body(keep.calls[0])).toMatchObject({ method: "text", use_color_palette_correction: true });
    const plain = await run({ model: "pixel-art-pro-flash", source: raster(32, 32) }, submitted(), completed({ images: [{ base64: STAR_32 }] }));
    expect(body(plain.calls[0]).use_color_palette_correction).toBeUndefined();
  });

  it("Pixel art edits without a mask up to 256 (bug A4); a box wider than inpaint's 200 uses that edit too", async () => {
    const ed = await run({ size: { width: 256, height: 200 }, source: raster(256, 200) }, submitted(), completed({ image: { base64: pngHeader(256, 200) } }));
    expect(endpoint(ed.calls[0])).toBe("/edit-image-pixen");
    const masked = await run({ size: { width: 256, height: 200 }, source: raster(256, 200), mask: fullMask(256, 200) }, submitted(), completed({ image: { base64: pngHeader(256, 200) } }));
    expect(endpoint(masked.calls[0])).toBe("/edit-image-pixen");
  });
});

describe("PixelLab errors", () => {
  const table: [number, unknown, string, Record<string, string>?][] = [
    [401, { detail: "Invalid API token" }, "auth"],
    [402, { detail: "Insufficient credits" }, "quota"],
    [400, { detail: "Image too large" }, "invalid"],
    [422, { detail: [{ type: "multiple_of", loc: ["body", "image_size", "width"], msg: "Input should be a multiple of 4" }] }, "invalid"],
    [429, { detail: "Too many requests" }, "rate-limit", { "retry-after": "7" }],
    [529, { detail: "Rate limit exceeded" }, "rate-limit"],
    [500, { detail: "boom" }, "unavailable"],
    [503, "Service Unavailable", "unavailable"],
  ];
  it.each(table)("HTTP %i → %s", async (status, b, code, headers) => {
    const { error } = await failure({}, json(status, b, headers));
    expect(error.code).toBe(code);
    expect(error.status).toBe(status);
    expect((error as unknown as Error).name).toBe("AiError");
    if (status === 422) expect(error.detail).toBe("body.image_size.width: Input should be a multiple of 4");
    if (headers) expect(error.retryAfterMs).toBe(7000);
  });

  it("maps fetch failure to network and a non-JSON success to bad-response", async () => {
    expect((await failure({}, new TypeError("Failed to fetch"))).error.code).toBe("network");
    expect((await failure({}, new Response("<html>", { status: 200 }))).error.code).toBe("bad-response");
    expect((await failure({}, json(200, { usage: null, image: { base64: "" } }))).error.code).toBe("bad-response");
  });
});

describe("PixelLab key safety", () => {
  it("never puts the key in a URL, message, detail, warning or prompt", async () => {
    const echo = { detail: `bad token Bearer ${KEY}` };
    for (const s of [401, 402, 422, 429, 500]) await failure({}, json(s, echo));
    await failure({ source: raster(32, 32) }, submitted(), json(200, { status: "failed", last_response: { error: KEY } }));
    expect(seen.length).toBeGreaterThan(10);
    expect(leaks(seen)).toEqual([]);
  });
});

