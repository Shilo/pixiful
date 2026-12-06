import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import { padSize, toCost } from "../../src/ai/providers/pixellab-util.js";
import type { AiFailure, AiRequest } from "../../src/ai/types.js";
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

async function run(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
  const f = fakeFetch(queue(...responses));
  const { ctx, progress, codec } = context(f);
  const p = createPixelLabProvider(KEY, { fetch: f }).run(req(over), ctx);
  try {
    const result = await settle(p);
    seen.push(result.warnings, result.sentPrompt);
    return { result, calls: f.calls, progress, codec };
  } finally {
    seen.push(...f.calls.map((c) => c.url));
  }
}

async function failure(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>): Promise<{ error: AiFailure; calls: Call[] }> {
  const f = fakeFetch(queue(...responses));
  const { ctx } = context(f);
  const error = (await settle(createPixelLabProvider(KEY, { fetch: f }).run(req(over), ctx)).then(
    () => expect.unreachable("should fail"),
    (e: AiFailure) => e,
  )) as AiFailure;
  seen.push(error.message, error.detail, ...f.calls.map((c) => c.url));
  return { error, calls: f.calls };
}

const endpoint = (c: Call | undefined) => c?.url.replace(BASE, "");
const body = (c: Call | undefined) => c?.body as Record<string, any>;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("PixelLab models", () => {
  it("declares three models with limits and the shared action list", () => {
    const models = createPixelLabProvider(KEY).models(new AbortController().signal) as readonly any[];
    expect(models.map((m) => m.id)).toEqual(["pixel-art", "pixel-art-pro-flash", "pixel-art-pro"]);
    expect(models.map((m) => m.label)).toEqual(["Pixel art", "Pixel art Pro Flash", "Pixel art Pro"]);
    expect(models[0].editLimits).toEqual({ maxWidth: 200, maxHeight: 200 });
    expect(models[1].description).toMatch(/PixelLab gallery/);
    expect(models[2].maxCount).toBe(64);
    expect(models[0].actions.map((a: any) => a.id)).toEqual([
      // The order people reach for them (the More list shows this order).
      "remove-background",
      "pixelate",
      "animate",
      "rotations",
      "rotate",
      "resize",
      "reduce-colors",
      "clean-up",
      "unzoom",
      "match-style",
      "edit-frames",
    ]);
    const frames = models[0].actions.filter((a: any) => a.output === "frames").map((a: any) => a.id);
    expect(frames).toEqual(["animate", "rotations", "edit-frames"]);
    expect(models[0].actions.find((a: any) => a.id === "resize").size).toBe("options");
    expect(models[0].actions.find((a: any) => a.id === "edit-frames").input).toBe("frames");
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
    const account = await createPixelLabProvider(KEY, { fetch: f }).verify!(new AbortController().signal);
    expect(account).toEqual({ summary: "$24.21 credits · 0 generations left" });
    const c = f.calls[0]!;
    expect(c.url).toBe(`${BASE}/balance`);
    expect(c.method).toBe("GET");
    expect(c.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(c.init).toMatchObject({ mode: "cors", credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" });
  });

  it("throws auth on 401 without echoing the key", async () => {
    const f = fakeFetch(queue(json(401, { detail: `Invalid API token ${KEY}` })));
    const e = (await createPixelLabProvider(KEY, { fetch: f }).verify!(new AbortController().signal).catch((x) => x)) as AiFailure;
    expect(e.code).toBe("auth");
    expect(e.status).toBe(401);
    expect(e.detail).toBe("Invalid API token ••••");
    seen.push(e.message, e.detail);
  });
});

describe("PixelLab Pixel art", () => {
  it("creates with pixen at 32×32 (golden body)", async () => {
    const { result, calls, progress } = await run({ seed: 42, options: { outline: "single color black outline", detail: "" } }, syncOk());
    expect(calls).toHaveLength(1);
    expect(endpoint(calls[0])).toBe("/create-image-pixen");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.headers["content-type"]).toBe("application/json");
    expect(body(calls[0])).toEqual({
      description: "red health potion",
      image_size: { width: 32, height: 32 },
      no_background: true,
      outline: "single color black outline",
      seed: 42,
    });
    expect(result.images).toHaveLength(1);
    expect(result.images[0]!.fit).toBe("exact");
    expect(result.images[0]!.image).toBeInstanceOf(Blob);
    expect(result.cost).toEqual({ usd: 0.00603 });
    expect(result.model).toBe("pixel-art");
    expect(progress.map((p) => p.stage)).toEqual(["sending", "receiving"]);
  });

  it("pads 30×30 to 32×32 and crops the center back", async () => {
    const { result, calls, codec } = await run({ size: { width: 30, height: 30 } }, syncOk());
    expect(body(calls[0]).image_size).toEqual({ width: 32, height: 32 });
    expect(codec.crops).toEqual([[1, 1, 30, 30]]);
    expect(result.images[0]).toMatchObject({ fit: "exact", image: { width: 30, height: 30 } });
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
    expect(small.codec.crops).toEqual([[8, 8, 16, 16]]);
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

  it("refuses a masked edit over 200 before any request", async () => {
    const { error, calls } = await failure({ size: { width: 201, height: 100 }, source: raster(201, 100), mask: fullMask(201, 100) });
    expect(error.code).toBe("too-large");
    expect(error.message).toMatch(/200×200/);
    expect(calls).toHaveLength(0);
  });

  it("edits the whole source with the edit-image-pixen job and reports the queue", async () => {
    const { calls, result, progress } = await run(
      { size: { width: 32, height: 32 }, source: raster(32, 32), seed: 5 },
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
      seed: 5,
    });
    expect(result.images).toHaveLength(1);
    expect(result.cost).toEqual({ usd: 0.00699 });
    expect(progress).toContainEqual({ stage: "queued", queuePosition: 2, etaSeconds: 30 });
    expect(progress).toContainEqual({ stage: "running" });
    expect(progress.some((p) => "fraction" in p)).toBe(false);
  });

  it("polls at 2 s, then ×1.5 up to 8 s", async () => {
    const times: number[] = [];
    const replies = [submitted(), processing(), processing(), processing(), processing(), processing(), processing(), completed({ image: { base64: POTION_32 } })];
    const f = fakeFetch((_c, i) => {
      times.push(Date.now());
      return replies[i]!;
    });
    const { ctx } = context(f);
    await settle(createPixelLabProvider(KEY, { fetch: f }).run(req({ source: raster(32, 32) }), ctx), 250);
    expect(times.slice(1).map((t, i) => t - times[i]!)).toEqual([2000, 3000, 4500, 6750, 8000, 8000, 8000]);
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
    const p = createPixelLabProvider(KEY, { fetch: f }).run(req({ source: raster(32, 32) }), ctx);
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
      seed: 0,
    });
    expect(result.images).toHaveLength(1);
    expect(calls.some((c) => c.url.includes("backblaze"))).toBe(false);
    expect(result.cost).toEqual({ usd: 0.02259 });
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
      { model: "pixel-art-pro", palette: { colors: ["#081820", "#346856"], strict: true }, seed: 11 },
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
      seed: 11,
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
    const { calls } = await run({ ...src, action: "remove-background", prompt: "potion", options: { complex: true } }, syncOk());
    expect(endpoint(calls[0])).toBe("/remove-background");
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

  it("Edit all frames sends every frame and limits the count by size", async () => {
    const frames = [raster(32, 32), raster(32, 32), raster(32, 32)];
    const { calls, result } = await run({ action: "edit-frames", prompt: "red cape", frames }, submitted(), completed({ images: frames.map(() => ({ base64: POTION_32 })) }));
    expect(endpoint(calls[0])).toBe("/edit-images-v2");
    expect(body(calls[0]).edit_images).toHaveLength(3);
    expect(result.images).toHaveLength(3);
    const many = await failure({ size: { width: 100, height: 100 }, action: "edit-frames", prompt: "x", frames: Array.from({ length: 5 }, () => raster(100, 100)) });
    expect(many.error.code).toBe("too-large");
    expect(many.calls).toHaveLength(0);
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

