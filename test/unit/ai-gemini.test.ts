import { describe, expect, it, vi } from "vitest";
import { createGeminiProvider } from "../../src/ai/providers/gemini.js";
import { chooseRatio } from "../../src/ai/ai-image.js";
import { redact } from "../../src/ai/ai-http.js";
import type { AiFailure, AiRequest } from "../../src/ai/types.js";
import { KEY, context, fakeFetch, fullMask, json, leaks, queue, raster, readFake } from "./fixtures/ai/harness.js";
import { POTION_32 } from "./fixtures/ai/samples.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const signal = new AbortController().signal;
const req = (over: Partial<AiRequest> = {}): AiRequest => ({
  model: "gemini-3.1-flash-image",
  prompt: "a red potion",
  size: { width: 32, height: 32 },
  background: "transparent",
  count: 1,
  ...over,
});
const ok = (parts: object[] = [{ inlineData: { mimeType: "image/png", data: POTION_32 } }]) =>
  json(200, {
    candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 1290, totalTokenCount: 1310 },
    modelVersion: "gemini-3.1-flash-image",
  });

const seen: unknown[] = [];
async function run(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
  const f = fakeFetch(queue(...responses));
  const { ctx } = context(f);
  const result = await createGeminiProvider(KEY).run(req(over), ctx);
  seen.push(result.sentPrompt, ...f.calls.map((c) => c.url));
  return { result, calls: f.calls };
}
async function failure(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
  const f = fakeFetch(queue(...responses));
  const { ctx } = context(f);
  const error = (await createGeminiProvider(KEY).run(req(over), ctx).catch((e) => e)) as AiFailure;
  seen.push(error.message, error.detail, ...f.calls.map((c) => c.url));
  return error;
}

describe("Gemini models", () => {
  it("filters the seeds by GET /models with the key in a header", async () => {
    const f = fakeFetch(queue(json(200, { models: [{ name: "models/gemini-2.5-flash-image" }, { name: "models/gemini-3-pro-image" }, { name: "models/gemini-2.5-pro" }] })));
    const models = await createGeminiProvider(KEY).models({ signal, fetch: f });
    expect(models.map((m) => m.id)).toEqual(["gemini-3-pro-image", "gemini-2.5-flash-image"]);
    expect(models[0]).toMatchObject({ kind: "image", edit: "source", palette: "hint" });
    // Defaults: one image per call, no native transparency.
    expect(models[0]!.maxCount).toBeUndefined();
    expect(models[0]!.transparency).toBeUndefined();
    expect(f.calls[0]!.url).toBe(`${BASE}/models?pageSize=1000`);
    expect(f.calls[0]!.headers["x-goog-api-key"]).toBe(KEY);
    expect(f.calls[0]!.url).not.toContain("key=");
  });

  it("offers listed image models when no seed matches", async () => {
    const list = {
      models: [
        { name: "models/gemini-4-flash-image", supportedGenerationMethods: ["generateContent", "countTokens"] },
        { name: "models/gemini-4-image-embed", supportedGenerationMethods: ["embedContent"] },
        { name: "models/gemini-4-pro", supportedGenerationMethods: ["generateContent"] },
      ],
    };
    const models = await createGeminiProvider(KEY).models({ signal, fetch: fakeFetch(queue(json(200, list))) });
    expect(models.map((m) => m.id)).toEqual(["gemini-4-flash-image"]);
    expect(models[0]).toMatchObject({ kind: "image", edit: "source" });
    const none = await createGeminiProvider(KEY).models({ signal, fetch: fakeFetch(queue(json(200, { models: [{ name: "models/gemini-4-pro" }] }))) });
    expect(none.map((m) => m.id)).toContain("gemini-nano-banana-2.1");
  });

  it("falls back to the seeds silently, but reports a bad key", async () => {
    const down = await createGeminiProvider(KEY).models({ signal, fetch: fakeFetch(queue(new TypeError("Failed to fetch"))) });
    expect(down.map((m) => m.id)).toContain("gemini-3.1-flash-image");
    const bad = json(400, { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } });
    await expect(createGeminiProvider(KEY).models({ signal, fetch: fakeFetch(queue(bad)) })).rejects.toMatchObject({ code: "auth" });
  });

  it("chooses the closest supported aspect ratio", () => {
    expect(chooseRatio(32, 32)).toBe("1:1");
    expect(chooseRatio(64, 36)).toBe("16:9");
    expect(chooseRatio(100, 400)).toBe("9:16");
    expect(chooseRatio(100, 400, ["1:1", "1:4"])).toBe("1:4");
  });
});

describe("Gemini run", () => {
  it("creates with text only and IMAGE modality", async () => {
    const { calls, result } = await run({ size: { width: 64, height: 36 } }, ok());
    expect(calls[0]!.url).toBe(`${BASE}/models/gemini-3.1-flash-image:generateContent`);
    expect(calls[0]!.headers["x-goog-api-key"]).toBe(KEY);
    expect(calls[0]!.body).toEqual({
      contents: [{ role: "user", parts: [{ text: "a red potion\n\nPixel art, 64×36 pixels, hard edges, no anti-aliasing, flat colors, plain single-color background." }] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "16:9" } },
    });
    expect(result.images).toHaveLength(1);
    expect(result.images[0]!.fit).toBe("resample");
    expect(result.cost).toEqual({ units: { amount: 1310, unit: "tokens" }, note: "Billed by Google" });
    expect(result.sentPrompt).toMatch(/plain single-color background/);
  });

  it("edits with the upscaled source as inline data and never sends the mask", async () => {
    const { calls } = await run({ size: { width: 24, height: 16 }, source: raster(24, 16), mask: fullMask(24, 16) }, ok());
    const parts = (calls[0]!.body as { contents: { parts: any[] }[] }).contents[0]!.parts;
    expect(parts).toHaveLength(2);
    expect(parts[1].inlineData.mimeType).toBe("image/png");
    expect(readFake(parts[1].inlineData.data).png).toEqual({ width: 24, height: 16, scale: 42 });
  });

  it("box-downscales a source over 1024 pixels instead of sending it whole", async () => {
    const { calls } = await run({ size: { width: 2048, height: 2048 }, source: raster(2048, 2048) }, ok());
    const parts = (calls[0]!.body as { contents: { parts: any[] }[] }).contents[0]!.parts;
    expect(readFake(parts[1].inlineData.data).png).toEqual({ width: 1024, height: 1024, scale: 1 });
  });

  it("skips thought parts and accepts snake_case inline data", async () => {
    const { result } = await run({}, ok([{ thought: true, inlineData: { mimeType: "image/png", data: "AAAA" } }, { text: "Here it is" }, { inline_data: { mime_type: "image/png", data: POTION_32 } }]));
    expect(result.images).toHaveLength(1);
    expect((result.images[0]!.image as Blob).size).toBeGreaterThan(100);
  });

  it("decodes only the first returned image", async () => {
    const part = { inlineData: { mimeType: "image/png", data: POTION_32 } };
    const { ctx } = context(fakeFetch(queue(ok([part, part]))));
    const decode = vi.spyOn(ctx.codec, "blob");
    try {
      const result = await createGeminiProvider(KEY).run(req(), ctx);
      expect(result.images).toHaveLength(1);
      expect(decode).toHaveBeenCalledTimes(1);
    } finally {
      decode.mockRestore();
    }
  });

  it("maps safety blocks to refused and text-only answers to bad-response", async () => {
    expect((await failure({}, json(200, { promptFeedback: { blockReason: "SAFETY" } }))).code).toBe("refused");
    expect((await failure({}, json(200, { candidates: [{ finishReason: "IMAGE_SAFETY" }] }))).code).toBe("refused");
    expect((await failure({}, json(200, { candidates: [{ finishReason: "PROHIBITED_CONTENT" }] }))).code).toBe("refused");
    const e = await failure({}, ok([{ text: "I can't draw that, but here is a description." }]));
    expect(e.code).toBe("bad-response");
    expect(e.detail).toBe("I can't draw that, but here is a description.");
    expect((await failure({}, json(200, { candidates: [{ finishReason: "NO_IMAGE" }] }))).code).toBe("bad-response");
  });

  it("maps HTTP errors", async () => {
    const quota = await failure(
      {},
      json(429, { error: { code: 429, message: "Resource has been exhausted", status: "RESOURCE_EXHAUSTED", details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "23s" }] } }),
    );
    expect(quota).toMatchObject({ code: "rate-limit", retryAfterMs: 23000 });
    expect((await failure({}, json(400, { error: { message: "API key not valid", details: [{ reason: "API_KEY_INVALID" }] } }))).code).toBe("auth");
    expect((await failure({}, json(403, { error: { message: `Permission denied for ${KEY}`, status: "PERMISSION_DENIED" } }))).code).toBe("forbidden");
    expect((await failure({}, json(404, { error: { message: "models/x is not found" } }))).code).toBe("unsupported");
    expect((await failure({}, json(400, { error: { message: "Invalid aspect ratio" } }))).code).toBe("invalid");
    expect((await failure({}, json(503, { error: { message: "overloaded" } }))).code).toBe("unavailable");
    expect((await failure({ action: "x" })).code).toBe("unsupported");
  });

  it("never leaks the key", () => {
    expect(seen.length).toBeGreaterThan(10);
    expect(leaks(seen)).toEqual([]);
  });
});

describe("Gemini listing with a restricted key (round 3)", () => {
  const denied = () => json(403, { error: { code: 403, message: "Method doesn't allow unregistered callers.", status: "PERMISSION_DENIED" } });
  it("falls back to the known models when the key may not list them, and the check still passes", async () => {
    const models = await createGeminiProvider(KEY).models({ signal, fetch: fakeFetch(queue(denied())) });
    expect(models.map((m) => m.id)).toContain("gemini-nano-banana-2.1");
    await expect(createGeminiProvider(KEY).verify!({ signal, fetch: fakeFetch(queue(denied())) })).resolves.toEqual({});
  });

  it("fails the check, with the fix, when the project lacks the API or the key is limited to websites", async () => {
    const off = () => json(403, { error: { code: 403, message: "Generative Language API has not been used in project 1 before or it is disabled.", status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } });
    const web = () => json(403, { error: { code: 403, message: "Requests from referer <empty> are blocked.", status: "PERMISSION_DENIED", details: [{ reason: "API_KEY_HTTP_REFERRER_BLOCKED" }] } });
    await expect(createGeminiProvider(KEY).verify!({ signal, fetch: fakeFetch(queue(off())) })).rejects.toMatchObject({ code: "forbidden", message: "Turn on the Gemini API for this key." });
    await expect(createGeminiProvider(KEY).verify!({ signal, fetch: fakeFetch(queue(web())) })).rejects.toMatchObject({ code: "forbidden", message: "Use a key without website limits." });
  });

  it("still reports a bad key from both", async () => {
    const bad = () => json(400, { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } });
    await expect(createGeminiProvider(KEY).models({ signal, fetch: fakeFetch(queue(bad())) })).rejects.toMatchObject({ code: "auth" });
    await expect(createGeminiProvider(KEY).verify!({ signal, fetch: fakeFetch(queue(bad())) })).rejects.toMatchObject({ code: "auth" });
  });
});

describe("Gemini against the live API (9 December 2026)", () => {
  it("seeds Nano Banana 3 first, with native transparency", async () => {
    const f = fakeFetch(queue(json(200, { models: [{ name: "models/gemini-nano-banana-3" }, { name: "models/gemini-3.1-flash-lite-image" }] })));
    const models = await createGeminiProvider(KEY).models({ signal, fetch: f });
    expect(models.map((m) => m.id)).toEqual(["gemini-nano-banana-3", "gemini-3.1-flash-lite-image"]);
    expect(models[0]).toMatchObject({ label: "Nano Banana 3", transparency: "native" });
    expect(models[1]!.transparency).toBeUndefined();
  });

  it("asks Nano Banana 3 for alpha instead of a plain background, and only when transparency is wanted", async () => {
    const config = (c: { body: unknown }) => (c.body as { generationConfig: object }).generationConfig;
    const text = (c: { body: unknown }) => (c.body as { contents: { parts: { text: string }[] }[] }).contents[0]!.parts[0]!.text;
    const alpha = await run({ model: "gemini-nano-banana-3", size: { width: 64, height: 16 } }, ok());
    expect(config(alpha.calls[0]!)).toEqual({ responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:1", background: "transparent" } });
    expect(text(alpha.calls[0]!)).toMatch(/flat colors\.$/);
    expect(alpha.result.sentPrompt).not.toMatch(/background/);
    const opaque = await run({ model: "gemini-nano-banana-3", background: "opaque" }, ok());
    expect(config(opaque.calls[0]!)).toEqual({ responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } });
    // Other models keep the plain background for core to key out, and never get the field.
    const lite = await run({ model: "gemini-3.1-flash-lite-image" }, ok());
    expect(config(lite.calls[0]!)).toEqual({ responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } });
    expect(text(lite.calls[0]!)).toMatch(/plain single-color background\.$/);
  });

  it("keeps Nano Banana's edits within its 3 images per prompt, the art included", async () => {
    const f = fakeFetch(queue(json(200, { models: [{ name: "models/gemini-nano-banana-3" }, { name: "models/gemini-2.5-flash-image" }] })));
    const [banana3, banana] = await createGeminiProvider(KEY).models({ signal, fetch: f });
    expect(banana3!.attachments?.max).toEqual({ create: 3, layer: 3, selection: 3 });
    expect(banana!.attachments?.max).toEqual({ create: 3, layer: 2, selection: 2 });
  });

  it("sends Nano Banana 2 Lite the ratios up to 8:1 (4:1 checked live)", async () => {
    const ratio = (c: { body: unknown }) => (c.body as { generationConfig: { imageConfig: { aspectRatio: string } } }).generationConfig.imageConfig.aspectRatio;
    const wide = await run({ model: "gemini-3.1-flash-lite-image", size: { width: 64, height: 16 } }, ok());
    expect(ratio(wide.calls[0]!)).toBe("4:1");
    const tall = await run({ model: "gemini-3.1-flash-lite-image", size: { width: 16, height: 128 } }, ok());
    expect(ratio(tall.calls[0]!)).toBe("1:8");
    // Nano Banana Pro stops at 21:9.
    expect(ratio((await run({ model: "gemini-3-pro-image", size: { width: 64, height: 16 } }, ok())).calls[0]!)).toBe("21:9");
  });

  it("asks Nano Banana 3 for alpha on an edit too, and for no plain background when transparency isn't wanted", async () => {
    const config = (c: { body: unknown }) => (c.body as { generationConfig: { imageConfig: object } }).generationConfig.imageConfig;
    const mask = fullMask(32, 32);
    const edit = await run({ model: "gemini-nano-banana-3", source: raster(32, 32), mask }, ok());
    expect(config(edit.calls[0]!)).toEqual({ aspectRatio: "1:1", background: "transparent" });
    expect(edit.result.sentPrompt).not.toMatch(/background/);
    // Opaque: nothing for core to key out on any model, so no backdrop clause either.
    for (const model of ["gemini-nano-banana-3", "gemini-3.1-flash-lite-image"]) {
      const opaque = await run({ model, background: "opaque", source: raster(32, 32) }, ok());
      expect(config(opaque.calls[0]!)).toEqual({ aspectRatio: "1:1" });
      expect(opaque.result.sentPrompt).not.toMatch(/background/);
    }
  });

  it("fills in between on Nano Banana 3 with alpha and no plain background", async () => {
    const between = { action: "fill-between", frames: [raster(16, 16), raster(16, 16)], options: { frames: 2 } } as const;
    const t = await run({ ...between, model: "gemini-nano-banana-3" }, ok(), ok());
    expect(t.calls).toHaveLength(2);
    for (const c of t.calls) {
      const body = c.body as { contents: { parts: { text?: string }[] }[]; generationConfig: { imageConfig: object } };
      expect(body.generationConfig.imageConfig).toEqual({ aspectRatio: "1:1", background: "transparent" });
      expect(body.contents[0]!.parts[0]!.text).not.toMatch(/background/);
    }
  });

  it("reports a bad newer \"AQ.\" key (401 ACCESS_TOKEN_TYPE_UNSUPPORTED) as auth", async () => {
    const bad = () =>
      json(401, {
        error: { code: 401, message: "API key not valid. Please pass a valid API key.", status: "UNAUTHENTICATED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "ACCESS_TOKEN_TYPE_UNSUPPORTED" }] },
      });
    await expect(createGeminiProvider(KEY).models({ signal, fetch: fakeFetch(queue(bad())) })).rejects.toMatchObject({ code: "auth", status: 401 });
    await expect(createGeminiProvider(KEY).verify!({ signal, fetch: fakeFetch(queue(bad())) })).rejects.toMatchObject({ code: "auth" });
    expect((await failure({}, bad())).code).toBe("auth");
  });

  it("maps used-up prepaid credit (402) and a zero quota (429, no free tier) to quota, not a wait", async () => {
    const prepay = json(402, { error: { code: 402, message: "Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing.", status: "RESOURCE_EXHAUSTED" } });
    expect(await failure({}, prepay)).toMatchObject({ code: "quota", status: 402 });
    const zero = json(429, {
      error: {
        code: 429,
        message: "You exceeded your current quota, please check your plan and billing details.\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-2.5-flash-image",
        status: "RESOURCE_EXHAUSTED",
        details: [
          { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "0" }] },
          { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "30s" },
        ],
      },
    });
    const e = await failure({}, zero);
    expect(e).toMatchObject({ code: "quota", status: 429 });
    expect(e.retryAfterMs).toBeUndefined();
    // A quota that frees up stays a wait.
    const busy = json(429, {
      error: { code: 429, message: "Quota exceeded, limit: 10", status: "RESOURCE_EXHAUSTED", details: [{ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaValue: "10" }] }, { retryDelay: "5s" }] },
    });
    expect(await failure({}, busy)).toMatchObject({ code: "rate-limit", retryAfterMs: 5000 });
  });

  it("redacts a newer \"AQ.\" Google key from text, as it does a classic one", () => {
    const aq = `AQ.${"Ab8RN6x".repeat(7)}`;
    expect(redact(`key ${aq} and AIza${"y".repeat(35)}`)).toBe("key •••• and ••••");
  });
});
