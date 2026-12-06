import { describe, expect, it } from "vitest";
import { chooseSize, createOpenAiProvider } from "../../src/ai/providers/openai.js";
import type { AiFailure, AiRequest } from "../../src/ai/types.js";
import { KEY, context, fakeFetch, fullMask, json, leaks, pngHeader, queue, raster, readFake, type Call } from "./fixtures/ai/harness.js";

const BASE = "https://api.openai.com/v1";
const signal = new AbortController().signal;
const req = (over: Partial<AiRequest> = {}): AiRequest => ({
  model: "gpt-image-2.5-flare",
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
      queue(
        json(200, {
          data: [
            { id: "gpt-4o" },
            { id: "gpt-image-2.5-flare" },
            { id: "gpt-image-2" },
            { id: "gpt-image-2-2026-04-21" },
            { id: "gpt-image-1" },
            { id: "gpt-image-1.5" },
            { id: "gpt-image-1-mini" },
            { id: "gpt-image-3" },
          ],
        }),
      ),
    );
    const models = await createOpenAiProvider(KEY, { fetch: f }).models(signal);
    expect(models.map((m) => m.id)).toEqual(["gpt-image-2.5-flare", "gpt-image-2", "gpt-image-3"]);
    expect(models[0]).toMatchObject({ output: "image", edit: "mask", transparency: "native", palette: "hint" });
    expect(models[1]!.transparency).toBe("none");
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
    expect(chooseSize({ width: 32, height: 32 }, true)).toEqual({ width: 1024, height: 1024 });
    expect(chooseSize({ width: 64, height: 32 }, true)).toEqual({ width: 1456, height: 720 });
    expect(chooseSize({ width: 10, height: 400 }, true)).toEqual({ width: 592, height: 1776 });
  });

  it("keeps flexible sizes within the documented pixel and aspect limits", () => {
    // Regression: 1024 on the long side gave 1024×336 at 3:1, under the 655,360-pixel minimum.
    for (let w = 1; w <= 64; w++)
      for (const h of [1, 7, 16, 33, 64]) {
        const s = chooseSize({ width: w, height: h }, true);
        expect(s.width % 16 + (s.height % 16)).toBe(0);
        expect(s.width * s.height).toBeGreaterThanOrEqual(655_360);
        expect(Math.max(s.width / s.height, s.height / s.width)).toBeLessThanOrEqual(3);
      }
  });
});

describe("OpenAI create", () => {
  it("posts JSON to /images/generations with the wrapped prompt", async () => {
    const { calls, result } = await run({ options: { quality: "high" }, count: 2 }, ok(1024, 1024, 2));
    expect(calls[0]!.url).toBe(`${BASE}/images/generations`);
    expect(calls[0]!.body).toEqual({
      model: "gpt-image-2.5-flare",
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
    const { calls } = await run({ model: "gpt-image-2", size: { width: 64, height: 32 }, palette: { colors: ["#000000"], strict: true } }, ok(1456, 720));
    const b = calls[0]!.body as Record<string, unknown>;
    expect(b.background).toBeUndefined();
    expect(b.size).toBe("1456x720");
    expect(b.quality).toBe("medium");
    expect(b.prompt).toBe("a red potion\n\nPixel art, 64×32 pixels, hard edges, no anti-aliasing, flat colors, only these colors: #000000, plain single-color background.");
  });
});

describe("OpenAI edit", () => {
  it("uploads the upscaled, padded source and mask (alpha 0 = change), then crops the content box", async () => {
    const { calls, result, codec } = await run({ size: { width: 32, height: 16 }, source: raster(32, 16), mask: fullMask(32, 16) }, ok(1456, 720));
    expect(calls[0]!.url).toBe(`${BASE}/images/edits`);
    expect(calls[0]!.headers["content-type"]).toBeUndefined();
    const fd = form(calls[0]!);
    expect(fd).toMatchObject({ model: "gpt-image-2.5-flare", n: "1", size: "1456x720", quality: "medium", background: "transparent", output_format: "png" });
    expect(fd.prompt).toMatch(/^a red potion\n\nPixel art, 32×16 pixels/);
    const img = readFake(Buffer.from(await (fd["image[]"] as Blob).arrayBuffer()).toString("base64"));
    expect(img.png).toEqual({ width: 32, height: 16, scale: 45, pad: { width: 1456, height: 720 } });
    const mask = readFake(Buffer.from(await (fd.mask as Blob).arrayBuffer()).toString("base64"));
    expect(mask.mask).toEqual({ width: 32, height: 16, change: "transparent", scale: 45, pad: { width: 1456, height: 720 } });
    // 32×45 = 1440 wide, 16×45 = 720 high, centered at x = 8.
    expect(codec.crops).toEqual([[8, 0, 1440, 720]]);
    expect(result.images[0]).toMatchObject({ fit: "resample", image: { width: 1440, height: 720 } });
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
    [403, { error: { message: "Your organization must be verified to use the model `gpt-image-2.5-flare`." } }, "forbidden"],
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
