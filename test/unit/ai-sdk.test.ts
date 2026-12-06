import { describe, expect, it } from "vitest";
import { fromAiSdkImageModel, type AiSdkCallOptions, type AiSdkImageModelLike } from "../../src/ai/ai-sdk.js";
import { createCodec } from "../../src/ai/ai-codec.js";
import type { AiRequest, AiRunContext } from "../../src/ai/types.js";
import { solid } from "./fixtures/ai/fake-provider.js";

const codec = createCodec({ encodePng: async () => new Blob([Uint8Array.of(1, 2, 3)]), decodeImage: async () => solid(1, 1, [0, 0, 0, 255]) });

function model(version: string, result: Partial<Awaited<ReturnType<AiSdkImageModelLike["doGenerate"]>>> = {}, error?: unknown) {
  const calls: AiSdkCallOptions[] = [];
  const m = {
    specificationVersion: version, provider: "fal.image", modelId: "flux", maxImagesPerCall: 2,
    async doGenerate(o: AiSdkCallOptions) {
      calls.push(o);
      if (error) throw error;
      return { images: [btoa("png")], warnings: [{ type: "unsupported", feature: "seed" }], usage: { totalTokens: 42 }, ...result };
    },
  } as unknown as AiSdkImageModelLike;
  return { m, calls };
}

const ctx = (): AiRunContext => ({ signal: new AbortController().signal, fetch: globalThis.fetch, codec, progress: () => {} });
const req = (extra: Partial<AiRequest> = {}): AiRequest => ({ model: "flux", prompt: "a cat", size: { width: 32, height: 16 }, background: "transparent", count: 1, ...extra });

describe("fromAiSdkImageModel", () => {
  it("never throws at creation for an unknown spec version: connect fails as unsupported, so other providers stay", async () => {
    const def = fromAiSdkImageModel(model("v5").m, { id: "x", label: "X" });
    expect(def).toMatchObject({ id: "x", auth: "host" });
    await expect(def.connect(null)).rejects.toMatchObject({ name: "AiError", code: "unsupported", message: "This AI SDK image model uses spec v5. Update Pixiful." });
  });

  it("BYOK: a model factory makes an auth \"key\" definition that builds the model from the user's key at connect", async () => {
    const { m, calls } = model("v3");
    const keys: string[] = [];
    const def = fromAiSdkImageModel((key) => (keys.push(key), m), {
      id: "fal", label: "fal", origin: "fal.run", key: { label: "API key", getUrl: "https://fal.ai/dashboard/keys" }, links: { terms: "https://fal.ai/terms" },
    });
    expect(def).toMatchObject({ id: "fal", auth: "key", origin: "fal.run", key: { getUrl: "https://fal.ai/dashboard/keys" }, links: { terms: "https://fal.ai/terms" } });
    expect(keys).toEqual([]);
    const provider = await def.connect("fal-key-123");
    expect(keys).toEqual(["fal-key-123"]);
    await provider.run(req(), ctx());
    expect(calls).toHaveLength(1);
    const odd = fromAiSdkImageModel(() => model("v9").m, { id: "y", label: "Y", origin: "y.test" });
    await expect(odd.connect("k")).rejects.toMatchObject({ code: "unsupported" });
  });

  it("describes the model: v2 cannot edit, mask only when opted in", async () => {
    const info = async (v: string, mask?: "white") => (await (await fromAiSdkImageModel(model(v).m, { id: "x", label: "X", ...(mask && { mask }) }).connect(null)).models(new AbortController().signal)) as readonly { edit: string; maxCount: number }[];
    expect((await info("v2"))[0]!.edit).toBe("none");
    expect((await info("v3"))[0]!.edit).toBe("source");
    expect((await info("v4", "white"))[0]).toMatchObject({ edit: "mask", maxCount: 2 });
  });

  it("calls doGenerate with aspect ratio, files and the signal, and maps the result", async () => {
    const { m, calls } = model("v3");
    const def = fromAiSdkImageModel(m, { id: "fal", label: "Fal" });
    expect(def).toMatchObject({ auth: "host", origin: "fal.image" });
    const c = ctx();
    const res = await (await def.connect(null)).run(req({ source: solid(32, 16, [1, 2, 3, 255]), mask: { width: 32, height: 16, data: new Uint8Array(512) } }), c);
    expect(calls[0]).toMatchObject({ prompt: "a cat", n: 1, aspectRatio: "16:9", size: undefined, abortSignal: c.signal });
    expect(calls[0]!.files).toHaveLength(1);
    expect(calls[0]!.mask).toBeUndefined();
    // Fit is left to core: exact when the image is the target size, else resampled.
    expect(res.images[0]!.fit).toBeUndefined();
    expect(res.images[0]!.image).toBeInstanceOf(Blob);
    expect(res.cost).toEqual({ units: { amount: 42, unit: "tokens" } });
    expect(res.warnings![0]!.message).toBe("seed isn't supported by this model.");
  });

  it("snaps to the nearest common ratio and never sends the raw size, unless the host maps it", async () => {
    const { m, calls } = model("v3");
    const run = async (info: Parameters<typeof fromAiSdkImageModel>[1], size: { width: number; height: number }) =>
      (await fromAiSdkImageModel(m, info).connect(null)).run(req({ size }), ctx());
    await run({ id: "x", label: "X" }, { width: 37, height: 23 });
    await run({ id: "x", label: "X", model: { limits: { maxWidth: 64, maxHeight: 64 } } }, { width: 64, height: 64 });
    await run({ id: "x", label: "X", size: (t) => `${t.width * 8}x${t.height * 8}` }, { width: 64, height: 32 });
    expect(calls.map((c) => [c.aspectRatio, c.size])).toEqual([["3:2", undefined], ["1:1", undefined], [undefined, "512x256"]]);
  });

  it("box-downscales a source over 1024 pixels", async () => {
    const sizes: number[][] = [];
    const big = createCodec({ encodePng: async (r) => (sizes.push([r.width, r.height]), new Blob([Uint8Array.of(1)])), decodeImage: async () => solid(1, 1, [0, 0, 0, 255]) });
    const { m } = model("v3");
    await (await fromAiSdkImageModel(m, { id: "x", label: "X" }).connect(null)).run(req({ size: { width: 2048, height: 2048 }, source: solid(2048, 2048, [1, 2, 3, 255]) }), { ...ctx(), codec: big });
    expect(sizes).toEqual([[1024, 1024]]);
  });

  it("maps HTTP status errors and empty results", async () => {
    const bad = fromAiSdkImageModel(model("v3", {}, Object.assign(new Error("Unauthorized"), { statusCode: 401 })).m, { id: "x", label: "X" });
    await expect((await bad.connect(null)).run(req(), ctx())).rejects.toMatchObject({ name: "AiError", code: "auth", status: 401 });
    const empty = fromAiSdkImageModel(model("v2", { images: [] }).m, { id: "x", label: "X" });
    await expect((await empty.connect(null)).run(req(), ctx())).rejects.toMatchObject({ code: "bad-response" });
  });
});

describe("fromAiSdkImageModel status mapping (round 3)", () => {
  it("maps 402, 404 and 413 like the transport", async () => {
    for (const [status, code] of [[402, "quota"], [404, "unsupported"], [413, "too-large"], [422, "invalid"], [503, "unavailable"]] as const) {
      const def = fromAiSdkImageModel(model("v3", {}, Object.assign(new Error("nope"), { statusCode: status })).m, { id: "x", label: "X" });
      await expect((await def.connect(null)).run(req(), ctx())).rejects.toMatchObject({ name: "AiError", code, status });
    }
  });
});
