import { describe, expect, it } from "vitest";
import { chooseSize, createOpenAiProvider } from "../../src/ai/providers/openai.js";
import type { AiFailure, AiRequest } from "../../src/ai/types.js";
import { KEY, context, fakeFetch, fullMask, json, leaks, pngHeader, queue, raster, readFake, type Call } from "./fixtures/ai/harness.js";

const BASE = "https://api.openai.com/v1";
const signal = new AbortController().signal;
const req = (over: Partial<AiRequest> = {}): AiRequest => ({
  model: "gpt-image-1.5",
  prompt: "a red potion",
  size: { width: 32, height: 32 },
  background: "transparent",
  count: 1,
  ...over,
});
const ok = (w = 1024, h = 1024, n = 1) =>
  json(200, { created: 1, data: Array.from({ length: n }, () => ({ b64_json: pngHeader(w, h) })), usage: { input_tokens: 40, output_tokens: 4120, total_tokens: 4160 } });

const seen: unknown[] = [];
async function run(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
  const f = fakeFetch(queue(...responses));
  const { ctx, codec, progress } = context(f);
  const result = await createOpenAiProvider(KEY, { fetch: f }).run(req(over), ctx);
  seen.push(result.sentPrompt, result.warnings, ...f.calls.map((c) => c.url));
  return { result, calls: f.calls, codec, progress };
}
async function failure(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
  const f = fakeFetch(queue(...responses));
  const { ctx } = context(f);
  const error = (await createOpenAiProvider(KEY, { fetch: f }).run(req(over), ctx).catch((e) => e)) as AiFailure;
  seen.push(error.message, error.detail, ...f.calls.map((c) => c.url));
  return error;
}
const form = (c: Call) => Object.fromEntries([...(c.body as FormData).entries()].map(([k, v]) => [k, typeof v === "string" ? v : v]));

describe("OpenAI models", () => {
  it("keeps seed ids the key can see, plus new family members", async () => {
    const f = fakeFetch(
      queue(json(200, { data: [{ id: "gpt-4o" }, { id: "gpt-image-1.5" }, { id: "gpt-image-2" }, { id: "gpt-image-2-2026-04-21" }, { id: "gpt-image-1" }, { id: "gpt-image-3" }] })),
    );
    const models = await createOpenAiProvider(KEY, { fetch: f }).models(signal);
    expect(models.map((m) => m.id)).toEqual(["gpt-image-2", "gpt-image-1.5", "gpt-image-3"]);
    expect(models[1]).toMatchObject({ output: "image", edit: "mask", transparency: "native", palette: "hint" });
    expect(models[0]!.transparency).toBe("none");
    expect(f.calls[0]!.url).toBe(`${BASE}/models`);
    expect(f.calls[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
  });

  it("falls back to the seeds for a compatible service without the family, but reports a bad key", async () => {
    const svc = fakeFetch(queue(json(200, { data: [{ id: "flux" }] })));
    expect((await createOpenAiProvider(KEY, { fetch: svc, baseURL: "https://llm.example.com/v1/" }).models(signal)).length).toBeGreaterThan(3);
    expect(svc.calls[0]!.url).toBe("https://llm.example.com/v1/models");
    const bad = fakeFetch(queue(json(401, { error: { message: "Incorrect API key provided: sk-TESTK***6789", code: "invalid_api_key" } })));
    await expect(createOpenAiProvider(KEY, { fetch: bad }).models(signal)).rejects.toMatchObject({ code: "auth" });
    await expect(createOpenAiProvider(KEY, { fetch: fakeFetch(queue(json(401, {}))) }).verify!(signal)).rejects.toMatchObject({ code: "auth" });
  });

  it("chooses the size closest in aspect", () => {
    expect(chooseSize({ width: 32, height: 32 })).toEqual({ width: 1024, height: 1024 });
    expect(chooseSize({ width: 64, height: 32 })).toEqual({ width: 1536, height: 1024 });
    expect(chooseSize({ width: 16, height: 48 })).toEqual({ width: 1024, height: 1536 });
    expect(chooseSize({ width: 64, height: 32 }, true)).toEqual({ width: 1024, height: 512 });
    expect(chooseSize({ width: 400, height: 10 }, true)).toEqual({ width: 1024, height: 336 });
  });
});

describe("OpenAI create", () => {
  it("posts JSON to /images/generations with the wrapped prompt", async () => {
    const { calls, result } = await run({ options: { quality: "high" }, count: 2 }, ok(1024, 1024, 2));
    expect(calls[0]!.url).toBe(`${BASE}/images/generations`);
    expect(calls[0]!.body).toEqual({
      model: "gpt-image-1.5",
      prompt: "a red potion\n\nPixel art, 32×32 pixels, hard edges, no anti-aliasing, flat colors.",
      n: 2,
      size: "1024x1024",
      quality: "high",
      background: "transparent",
      output_format: "png",
    });
    expect(result.images).toHaveLength(2);
    expect(result.images[0]!.fit).toBe("resample");
    expect(result.sentPrompt).toBe((calls[0]!.body as { prompt: string }).prompt);
    expect(result.cost).toEqual({ units: { amount: 4160, unit: "tokens" }, note: "Billed by OpenAI" });
    expect(result.cost?.usd).toBeUndefined();
  });

  it("asks for a plain background when the model has no transparency, and lists the palette", async () => {
    const { calls } = await run({ model: "gpt-image-2", size: { width: 64, height: 32 }, palette: { colors: ["#000000"], strict: true } }, ok(1024, 512));
    const b = calls[0]!.body as Record<string, unknown>;
    expect(b.background).toBeUndefined();
    expect(b.size).toBe("1024x512");
    expect(b.quality).toBe("medium");
    expect(b.prompt).toBe("a red potion\n\nPixel art, 64×32 pixels, hard edges, no anti-aliasing, flat colors, only these colors: #000000, plain single-color background.");
  });
});

describe("OpenAI edit", () => {
  it("uploads the upscaled, padded source and mask (alpha 0 = change), then crops the content box", async () => {
    const { calls, result, codec } = await run({ size: { width: 32, height: 16 }, source: raster(32, 16), mask: fullMask(32, 16) }, ok(1536, 1024));
    expect(calls[0]!.url).toBe(`${BASE}/images/edits`);
    expect(calls[0]!.headers["content-type"]).toBeUndefined();
    const fd = form(calls[0]!);
    expect(fd).toMatchObject({ model: "gpt-image-1.5", n: "1", size: "1536x1024", quality: "medium", background: "transparent", output_format: "png" });
    expect(fd.prompt).toMatch(/^a red potion\n\nPixel art, 32×16 pixels/);
    const img = readFake(Buffer.from(await (fd["image[]"] as Blob).arrayBuffer()).toString("base64"));
    expect(img.png).toEqual({ width: 32, height: 16, scale: 48, pad: { width: 1536, height: 1024 } });
    const mask = readFake(Buffer.from(await (fd.mask as Blob).arrayBuffer()).toString("base64"));
    expect(mask.mask).toEqual({ width: 32, height: 16, change: "transparent", scale: 48, pad: { width: 1536, height: 1024 } });
    // 32×48 = 1536 wide, 16×48 = 768 high, centered at y = 128.
    expect(codec.crops).toEqual([[0, 128, 1536, 768]]);
    expect(result.images[0]).toMatchObject({ fit: "resample", image: { width: 1536, height: 768 } });
  });

  it("edits without a mask and scales the crop when the output size differs", async () => {
    const { calls, codec } = await run({ size: { width: 16, height: 16 }, source: raster(16, 16) }, ok(512, 512));
    expect(form(calls[0]!).mask).toBeUndefined();
    expect(codec.crops).toEqual([[0, 0, 512, 512]]);
  });

  it("refuses actions", async () => {
    expect((await failure({ action: "pixelate" })).code).toBe("unsupported");
  });
});

describe("OpenAI errors", () => {
  const cases: [number, unknown, string][] = [
    [400, { error: { message: "Your request was rejected by the safety system.", type: "image_generation_user_error", code: "moderation_blocked" } }, "refused"],
    [429, { error: { message: "You exceeded your current quota", type: "insufficient_quota", code: "insufficient_quota" } }, "quota"],
    [429, { error: { message: "Rate limit reached", type: "requests", code: "rate_limit_exceeded" } }, "rate-limit"],
    [403, { error: { message: "Your organization must be verified to use the model `gpt-image-1.5`." } }, "forbidden"],
    [404, { error: { message: "The model does not exist", code: "model_not_found" } }, "unsupported"],
    [401, { error: { message: `Incorrect API key provided: ${KEY}`, code: "invalid_api_key" } }, "auth"],
    [400, { error: { message: "Invalid size", code: "invalid_value" } }, "invalid"],
    [500, { error: { message: "server" } }, "unavailable"],
  ];
  it.each(cases)("HTTP %i → %s", async (status, body, code) => {
    const e = await failure({}, json(status, body));
    expect(e.code).toBe(code);
    expect(e.status).toBe(status);
  });

  it("a blocked POST (no CORS on 401) is a network error", async () => {
    expect((await failure({}, new TypeError("Failed to fetch"))).code).toBe("network");
  });

  it("no image is bad-response", async () => {
    expect((await failure({}, json(200, { data: [{}] }))).code).toBe("bad-response");
  });

  it("never leaks the key", () => {
    expect(seen.length).toBeGreaterThan(10);
    expect(leaks(seen)).toEqual([]);
  });
});
