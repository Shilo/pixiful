import { describe, expect, it } from "vitest";
import { createOpenAiProvider } from "../../src/ai/providers/openai.js";
import { chooseSize } from "../../src/ai/providers/openai-util.js";
import * as entry from "../../src/ai/index.js";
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
  const result = await createOpenAiProvider(KEY).run(req(over), ctx);
  seen.push(result.sentPrompt, result.warnings, ...f.calls.map((c) => c.url));
  return { result, calls: f.calls, codec, progress };
}
async function failure(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
  const f = fakeFetch(queue(...responses));
  const { ctx } = context(f);
  const error = (await createOpenAiProvider(KEY).run(req(over), ctx).catch((e) => e)) as AiFailure;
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
    const models = await createOpenAiProvider(KEY).models({ signal, fetch: f });
    expect(models.map((m) => m.id)).toEqual(["gpt-image-2.5-flare", "gpt-image-2", "gpt-image-3"]);
    // "source": live, GPT Image left a mask's change area blank and changed the art outside it (core clips instead).
    expect(models[0]).toMatchObject({ kind: "image", edit: "source", transparency: "native", palette: "hint" });
    expect(models[1]!.transparency).toBe("none");
    expect(f.calls[0]!.url).toBe(`${BASE}/models`);
    expect(f.calls[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
  });

  it("skips a model whose shutdown_date has come; the RETIRED names stay out without one", async () => {
    // GET /models gives every model a shutdown_date ("YYYY-MM-DD" or null; seen live 9 December 2026).
    const list = (data: object[]) => fakeFetch(queue(json(200, { data })));
    const models = await createOpenAiProvider(KEY).models({
      signal,
      fetch: list([
        { id: "gpt-image-2.6-flare", shutdown_date: null },
        { id: "gpt-image-2", shutdown_date: "2020-01-01" },
        { id: "gpt-image-2.5-flare", shutdown_date: "2999-01-01" },
        { id: "gpt-image-3", shutdown_date: "2020-01-01" },
        { id: "gpt-image-4", shutdown_date: "not a date" },
        { id: "gpt-image-1" },
      ]),
    });
    expect(models.map((m) => m.id)).toEqual(["gpt-image-2.6-flare", "gpt-image-2.5-flare", "gpt-image-4"]);
    // Nothing usable listed: the seeds, less the ones the list says are shut down.
    const fallback = await createOpenAiProvider(KEY).models({ signal, fetch: list([{ id: "gpt-image-2", shutdown_date: "2020-01-01" }]) });
    expect(fallback.map((m) => m.id)).toEqual(["gpt-image-2.6-sunburst", "gpt-image-2.6-flare", "gpt-image-2.5-sunburst", "gpt-image-2.5-flare"]);
    const svc = await createOpenAiProvider(KEY, { baseURL: "https://llm.example.com/v1" }).models({ signal, fetch: list([{ id: "old", shutdown_date: "2020-01-01" }, { id: "flux" }]) });
    expect(svc.map((m) => m.id)).toEqual(["flux"]);
  });

  it("lists every model a compatible service names, never the GPT Image seeds, and reports a bad key", async () => {
    const svc = fakeFetch(queue(json(200, { data: [{ id: "flux" }, { id: "gpt-image-2" }, { id: 7 }] })));
    const models = await createOpenAiProvider(KEY, { baseURL: "https://llm.example.com/v1/" }).models({ signal, fetch: svc });
    expect(models.map((m) => m.id)).toEqual(["flux", "gpt-image-2"]);
    expect(models[0]).toMatchObject({ label: "flux", kind: "image", edit: "source" });
    expect(models[0]!.options).toBeUndefined();
    expect(models[0]!.costHint).toBeUndefined();
    expect(models[1]).toMatchObject({ edit: "source", maxCount: 4 });
    expect(svc.calls[0]!.url).toBe("https://llm.example.com/v1/models");
    // A list failure is reported, not papered over with OpenAI's own models.
    const down = fakeFetch(queue(json(404, { error: { message: "no list" } })));
    await expect(createOpenAiProvider(KEY, { baseURL: "https://llm.example.com/v1" }).models({ signal, fetch: down })).rejects.toMatchObject({ code: "unsupported" });
    const bad = fakeFetch(queue(json(401, { error: { message: "Incorrect API key provided: sk-TESTK***6789", code: "invalid_api_key" } })));
    await expect(createOpenAiProvider(KEY).models({ signal, fetch: bad })).rejects.toMatchObject({ code: "auth" });
    await expect(createOpenAiProvider(KEY).verify!({ signal, fetch: fakeFetch(queue(json(401, {}))) })).rejects.toMatchObject({ code: "auth" });
  });

  it("offers the models the app names instead of reading the list", async () => {
    const f = fakeFetch(queue());
    const models = await createOpenAiProvider(KEY, { baseURL: "http://localhost:8080/v1", models: ["sdxl", { id: "flux", label: "Flux", maxCount: 2 }] }).models({ signal, fetch: f });
    expect(models).toMatchObject([{ id: "sdxl", label: "sdxl" }, { id: "flux", label: "Flux", maxCount: 2, kind: "image" }]);
    expect(f.calls).toHaveLength(0);
  });

  it("refuses a base URL that would send the key in clear text", () => {
    expect(() => createOpenAiProvider(KEY, { baseURL: "http://llm.example.com/v1" })).toThrow(/https/);
    for (const ok of ["http://localhost:1234/v1", "http://127.0.0.1:1234", "https://llm.example.com/v1"]) expect(() => createOpenAiProvider(KEY, { baseURL: ok })).not.toThrow();
  });

  it("chooses the size closest in aspect", () => {
    expect(chooseSize({ width: 32, height: 32 })).toEqual({ width: 1024, height: 1024 });
    expect(chooseSize({ width: 64, height: 32 })).toEqual({ width: 1536, height: 1024 });
    expect(chooseSize({ width: 16, height: 48 })).toEqual({ width: 1024, height: 1536 });
    expect(chooseSize({ width: 32, height: 32 }, true)).toEqual({ width: 816, height: 816 });
    expect(chooseSize({ width: 64, height: 32 }, true)).toEqual({ width: 1152, height: 576 });
    expect(chooseSize({ width: 10, height: 400 }, true)).toEqual({ width: 480, height: 1408 });
    // A canvas over the minimum keeps its own pixel count, up to 1024².
    expect(chooseSize({ width: 900, height: 900 }, true)).toEqual({ width: 912, height: 912 });
    expect(chooseSize({ width: 2048, height: 2048 }, true)).toEqual({ width: 1024, height: 1024 });
  });

  it("keeps flexible sizes within the documented pixel and aspect limits", () => {
    // Regression: 1024 on the long side gave 1024×336 at 3:1, under the 655,360-pixel minimum.
    for (const w of [...Array.from({ length: 64 }, (_, i) => i + 1), 700, 1500, 4000])
      for (const h of [1, 7, 16, 33, 64, 700, 1500]) {
        const s = chooseSize({ width: w, height: h }, true);
        expect(s.width % 16 + (s.height % 16)).toBe(0);
        expect(s.width * s.height).toBeGreaterThanOrEqual(655_360);
        expect(s.width * s.height).toBeLessThanOrEqual(1_100_000);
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
      size: "816x816",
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

  it("sends GPT Image 2.6 a transparent background and a flexible size (checked live 9 December 2026)", async () => {
    // Regression: 2.6 was seeded without either, so it got 1536x1024 and a painted backdrop for core to key out.
    const models = await createOpenAiProvider(KEY).models({ signal, fetch: fakeFetch(queue(json(200, { data: [{ id: "gpt-image-2.6-sunburst" }, { id: "gpt-image-2.6-flare" }] }))) });
    expect(models.map((m) => [m.id, m.transparency])).toEqual([["gpt-image-2.6-sunburst", "native"], ["gpt-image-2.6-flare", "native"]]);
    const { calls } = await run({ model: "gpt-image-2.6-flare", size: { width: 64, height: 32 } }, ok(1152, 576));
    expect(calls[0]!.body).toMatchObject({ size: "1152x576", background: "transparent", prompt: "a red potion\n\nPixel art, 64×32 pixels, hard edges, no anti-aliasing, flat colors." });
  });

  it("asks for a plain background when the model has no transparency, and lists the palette", async () => {
    const { calls } = await run({ model: "gpt-image-2", size: { width: 64, height: 32 }, palette: { colors: ["#000000"], strict: true } }, ok(1152, 576));
    const b = calls[0]!.body as Record<string, unknown>;
    expect(b.background).toBeUndefined();
    expect(b.size).toBe("1152x576");
    expect(b.quality).toBe("medium");
    expect(b.prompt).toBe("a red potion\n\nPixel art, 64×32 pixels, hard edges, no anti-aliasing, flat colors, only these colors: #000000, plain single-color background.");
  });
});

describe("OpenAI edit", () => {
  it("uploads the upscaled, padded source without the box's mask, then crops the content box", async () => {
    const { calls, result, codec } = await run({ size: { width: 32, height: 16 }, source: raster(32, 16), mask: fullMask(32, 16) }, ok(1152, 576));
    expect(calls[0]!.url).toBe(`${BASE}/images/edits`);
    expect(calls[0]!.headers["content-type"]).toBeUndefined();
    const fd = form(calls[0]!);
    expect(fd).toMatchObject({ model: "gpt-image-2.5-flare", n: "1", size: "1152x576", quality: "medium", background: "transparent", output_format: "png" });
    expect(fd.prompt).toMatch(/^a red potion\n\nPixel art, 32×16 pixels/);
    const img = readFake(Buffer.from(await (fd["image[]"] as Blob).arrayBuffer()).toString("base64"));
    expect(img.png).toEqual({ width: 32, height: 16, scale: 36, pad: { width: 1152, height: 576 } });
    // GPT Image never gets a mask, even one a caller passes: live it blanked the change area (core clips to the box).
    expect(fd.mask).toBeUndefined();
    // 32×36 = 1152 wide, 16×36 = 576 high: the whole canvas.
    expect(codec.crops).toEqual([[0, 0, 1152, 576]]);
    expect(result.images[0]).toMatchObject({ fit: "resample", image: { width: 1152, height: 576 } });
  });

  it("sends a small canvas at OpenAI's fewest pixels, padded, and never sends complexity", async () => {
    const { calls, codec } = await run({ size: { width: 32, height: 32 }, source: raster(32, 32), mask: fullMask(32, 32) }, ok(816, 816));
    const fd = form(calls[0]!);
    expect(fd.size).toBe("816x816");
    // Live, complexity "low" changed art outside the mask that the default kept.
    expect(fd.complexity).toBeUndefined();
    const img = readFake(Buffer.from(await (fd["image[]"] as Blob).arrayBuffer()).toString("base64"));
    expect(img.png).toEqual({ width: 32, height: 32, scale: 25, pad: { width: 816, height: 816 } });
    // 32×25 = 800, centered at 8.
    expect(codec.crops).toEqual([[8, 8, 800, 800]]);
  });

  it("edits without a mask and scales the crop when the output size differs", async () => {
    const { calls, codec } = await run({ size: { width: 16, height: 16 }, source: raster(16, 16) }, ok(512, 512));
    expect(form(calls[0]!).mask).toBeUndefined();
    expect(codec.crops).toEqual([[0, 0, 512, 512]]);
  });

  it("box-downscales a source over 1024 pixels before upscaling", async () => {
    const { calls } = await run({ size: { width: 2048, height: 2048 }, source: raster(2048, 2048), mask: fullMask(2048, 2048) }, ok());
    const fd = form(calls[0]!);
    const img = readFake(Buffer.from(await (fd["image[]"] as Blob).arrayBuffer()).toString("base64"));
    expect(img.png).toMatchObject({ width: 1024, height: 1024, scale: 1 });
    expect(fd.mask).toBeUndefined();
  });

  it("still sends a mask (alpha 0 = change, downscaled with a large source) to another service's model a host marks edit \"mask\"", async () => {
    const f = fakeFetch(queue(ok()));
    const { ctx } = context(f);
    const p = createOpenAiProvider(KEY, { baseURL: "https://llm.example.com/v1", models: [{ id: "flux", edit: "mask" }] });
    expect((await p.models({ signal, fetch: f }))[0]).toMatchObject({ id: "flux", edit: "mask" });
    await p.run(req({ model: "flux", size: { width: 2048, height: 2048 }, source: raster(2048, 2048), mask: fullMask(2048, 2048) }), ctx);
    const fd = form(f.calls[0]!);
    expect(fd.image).toBeInstanceOf(Blob);
    const mask = readFake(Buffer.from(await (fd.mask as Blob).arrayBuffer()).toString("base64"));
    expect(mask.mask).toMatchObject({ width: 1024, height: 1024, change: "transparent", scale: 1 });
  });

  it("fill in between asks a transparent model for no backdrop, and others for a plain one", async () => {
    const frames = [raster(32, 32), raster(32, 32)];
    const between = { action: "fill-between", frames, options: { frames: 2, quality: "low" } } as const;
    const t = await run({ ...between, model: "gpt-image-2.6-flare" }, ok(), ok());
    for (const c of t.calls) expect(form(c)).toMatchObject({ background: "transparent", quality: "low", prompt: expect.stringMatching(/flat colors\.$/) });
    const o = await run({ ...between, model: "gpt-image-2" }, ok(), ok());
    for (const c of o.calls) expect(form(c).background).toBeUndefined(), expect(form(c).prompt).toMatch(/plain single-color background\.$/);
  });

  it("refuses actions", async () => {
    expect((await failure({ action: "pixelate" })).code).toBe("unsupported");
  });
});

describe("OpenAI-compatible services", () => {
  const COMPAT = "https://llm.example.com/v1";
  async function compat(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
    const f = fakeFetch(queue(...responses));
    const { ctx } = context(f);
    const result = await createOpenAiProvider(KEY, { baseURL: COMPAT, label: "Acme" }).run(req({ model: "flux", ...over }), ctx);
    return { result, calls: f.calls };
  }

  it("creates with response_format b64_json and no GPT Image fields", async () => {
    const { calls, result } = await compat({ options: { quality: "high" } }, ok());
    expect(calls[0]!.url).toBe(`${COMPAT}/images/generations`);
    expect(calls[0]!.body).toEqual({ model: "flux", prompt: expect.stringMatching(/^a red potion/), n: 1, size: "1024x1024", response_format: "b64_json" });
    expect(result.cost).toEqual({ units: { amount: 4160, unit: "tokens" }, note: "Billed by Acme" });
  });

  it("edits with an `image` field and no GPT Image fields", async () => {
    const { calls } = await compat({ source: raster(32, 32) }, ok());
    const fd = form(calls[0]!);
    expect(fd).toMatchObject({ model: "flux", n: "1", size: "1024x1024", response_format: "b64_json" });
    expect(fd.image).toBeInstanceOf(Blob);
    expect(fd["image[]"]).toBeUndefined();
    for (const k of ["quality", "output_format", "background"]) expect(fd[k]).toBeUndefined();
  });

  it("still sends GPT Image fields to a gpt-image model behind a compatible URL", async () => {
    const { calls } = await compat({ model: "gpt-image-2.5-flare" }, ok());
    expect(calls[0]!.body).toMatchObject({ quality: "medium", output_format: "png", background: "transparent" });
    expect((calls[0]!.body as Record<string, unknown>).response_format).toBeUndefined();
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
    // The raw reply stays in detail; the message is either empty (standard text) or curated.
    expect(e.detail).toBeTruthy();
    expect(e.message).not.toContain("error");
  });

  it("a model the Images API doesn't know (400, param model) can't do this, not a Pixiful bug", async () => {
    const e = await failure({ model: "gpt-image-9" }, json(400, { error: { message: "The model 'gpt-image-9' does not exist.", type: "image_generation_user_error", param: "model", code: "invalid_value" } }));
    expect([e.code, e.status]).toEqual(["unsupported", 400]);
    // Another 400 is still invalid.
    const size = await failure({}, json(400, { error: { message: "Invalid size '16x16'.", type: "image_generation_user_error", param: "size", code: "invalid_value" } }));
    expect(size.code).toBe("invalid");
  });

  it("names the fix for an unverified organization", async () => {
    const e = await failure({}, json(403, { error: { message: "Your organization must be verified to use the model `gpt-image-2.5-flare`." } }));
    expect(e.message).toBe("Verify your OpenAI organization to use this model, then try again.");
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

describe("OpenAI-compatible services (round 3)", () => {
  const COMPAT_URL = "https://llm.example.com/v1";
  it("verifies a key without GET /models when the app names the models", async () => {
    for (const status of [404, 405]) {
      const f = fakeFetch(queue(json(status, { error: { message: "Not Found" } })));
      await expect(createOpenAiProvider(KEY, { baseURL: COMPAT_URL, models: ["flux"] }).verify!({ signal, fetch: f })).resolves.toEqual({});
    }
    const bad = fakeFetch(queue(json(401, { error: { message: "bad key" } })));
    await expect(createOpenAiProvider(KEY, { baseURL: COMPAT_URL, models: ["flux"] }).verify!({ signal, fetch: bad })).rejects.toMatchObject({ code: "auth" });
    const denied = fakeFetch(queue(json(403, { error: { message: "nope" } })));
    await expect(createOpenAiProvider(KEY, { baseURL: COMPAT_URL, models: ["flux"] }).verify!({ signal, fetch: denied })).rejects.toMatchObject({ code: "forbidden" });
    const down = fakeFetch(queue(new TypeError("Failed to fetch")));
    await expect(createOpenAiProvider(KEY, { baseURL: COMPAT_URL, models: ["flux"] }).verify!({ signal, fetch: down })).rejects.toMatchObject({ code: "network" });
    // Without named models the list is the check, so a missing list still fails.
    const none = fakeFetch(queue(json(404, {})));
    await expect(createOpenAiProvider(KEY, { baseURL: COMPAT_URL }).verify!({ signal, fetch: none })).rejects.toMatchObject({ code: "unsupported" });
  });

  it("names a compatible service by its host when the app gives no label", async () => {
    const def = entry.openAi({ baseURL: "https://llm.example.com/v1" });
    expect(def.label).toBe("llm.example.com");
    expect(entry.openAi().label).toBe("OpenAI");
    const f = fakeFetch(queue(json(200, { data: [{ b64_json: pngHeader(1024, 1024) }], usage: { total_tokens: 10 } })));
    const { ctx } = context(f);
    const result = await createOpenAiProvider(KEY, { baseURL: "http://localhost:8080/v1" }).run(req({ model: "flux" }), ctx);
    expect(result.cost?.note).toBe("Billed by localhost:8080");
  });

  it("auth none: a keyless service gets no key field and no Authorization header, and needs a baseURL", async () => {
    expect(() => entry.openAi({ auth: "none" })).toThrow(TypeError);
    const def = entry.openAi({ baseURL: "http://127.0.0.1:8080/v1", auth: "none", models: ["flux"] });
    expect(def).toMatchObject({ auth: "none", origin: "127.0.0.1:8080" });
    expect(def.key).toBeUndefined();
    if (def.auth !== "none") return expect.unreachable();
    const provider = await def.connect();
    const f = fakeFetch(queue(json(200, { data: [{ b64_json: pngHeader(1024, 1024) }] })));
    await provider.run(req({ model: "flux" }), context(f).ctx);
    expect(f.calls[0]!.url).toBe("http://127.0.0.1:8080/v1/images/generations");
    expect(f.calls[0]!.headers.authorization).toBeUndefined();
  });
});
