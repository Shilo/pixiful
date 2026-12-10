/**
 * Live OpenAI Images and Enhance prompt. Opt-in: set OPENAI_API_KEY_AGENT_DEV in .env (see agent-key.ts), then
 * `npx vitest run -c vitest.live.config.ts test/live/openai.live.test.ts` (add `-t <name>` for one case, `--silent=false` to see the spend).
 * Every image call uses the Fast tier (`quality: "low"`), n = 1 unless said, and the adapter's own size (OpenAI's
 * fewest pixels, 816² for a square canvas). A whole run spends about $0.40 (9 December 2026: GPT Image 2.6 low is
 * 719 output tokens at 816², $0.022, and 824 at 1024²; gpt-image-2 about $0.006; edits add the input pictures at
 * $8 per million tokens). The
 * model list, the bad key, an unknown model and a rejected option are free. Node has no CORS, so this does not
 * prove the browser path (docs/architecture/ai-providers.md §15). The key is read once, never logged, and never
 * appears in a title or snapshot; on failure only the error code and status are reported.
 */
import { agentKey } from "./agent-key.js";
import { describe, expect, it } from "vitest";
import { createOpenAiProvider } from "../../src/ai/providers/openai.js";
import type { AiCost, AiEnhanceContext, AiOutputImage, AiRaster, AiRequest, AiRunContext } from "../../src/ai/types.js";
import { decodePng, nodeCodec } from "./node-codec.js";

const SECRET = agentKey("OPENAI_API_KEY_AGENT_DEV");
/** The model for the broad cases: GPT Image 2.6 Flare, the first seed. */
const MAIN = "gpt-image-2.6-flare";
const SEEDS = ["gpt-image-2.6-sunburst", "gpt-image-2.6-flare", "gpt-image-2.5-sunburst", "gpt-image-2.5-flare", "gpt-image-2"];

/** Rethrows with only code and status, so nothing else from the provider reaches the reporter. */
async function safe<T>(p: Promise<T> | T): Promise<T> {
  try {
    return await p;
  } catch (e) {
    const f = e as { code?: unknown; status?: unknown };
    throw new Error(`OpenAI call failed: code=${String(f.code)} status=${String(f.status)}`);
  }
}

/** The usage of every 2xx reply, priced at OpenAI's list rates per million tokens (text in $5, image in $8, image out $30). */
const spent: { path: string; usd: number }[] = [];
const recording: typeof fetch = async (input, init) => {
  const res = await globalThis.fetch(input, init);
  if (res.ok) {
    const u = ((await res.clone().json().catch(() => ({}))) as { usage?: Usage }).usage;
    if (u) spent.push({ path: new URL(String(input)).pathname, usd: price(u, String(input).endsWith("/responses")) });
  }
  return res;
};
interface Usage {
  input_tokens?: number;
  output_tokens?: number;
  input_tokens_details?: { image_tokens?: number; text_tokens?: number };
}
/** Images: text in $5, image in $8, image out $30. Responses (GPT-6 Luna): $0.10 in, $0.50 out. */
function price(u: Usage, text: boolean): number {
  if (text) return ((u.input_tokens ?? 0) * 0.1 + (u.output_tokens ?? 0) * 0.5) / 1e6;
  const img = u.input_tokens_details?.image_tokens ?? 0;
  return ((u.input_tokens ?? 0) - img) * 5e-6 + img * 8e-6 + (u.output_tokens ?? 0) * 30e-6;
}
const last = () => `≈ $${(spent.at(-1)?.usd ?? 0).toFixed(4)}`;

const ctx = (signal = AbortSignal.timeout(240_000)): AiRunContext => ({ signal, fetch: recording, codec: nodeCodec(), progress: () => {} });
const ectx = (maxLength: number): AiEnhanceContext => ({ signal: AbortSignal.timeout(60_000), fetch: recording, codec: nodeCodec(), maxLength });
const read = { signal: AbortSignal.timeout(30_000), fetch: recording };

/** A 32×32 red disc on transparency, moved `dx` pixels right. */
function disc(dx = 0): AiRaster {
  const data = new Uint8ClampedArray(32 * 32 * 4);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) if ((x - 9.5 - dx) ** 2 + (y - 17.5) ** 2 < 49) data.set([200, 30, 40, 255], (y * 32 + x) * 4);
  return { width: 32, height: 32, data };
}

const fmt = (c?: AiCost) => (c?.units ? `${c.units.amount} ${c.units.unit}` : "none");

/** The decoded image, and the share of its pixels that are fully transparent. */
async function decoded(img: AiOutputImage) {
  expect(img.fit).toBe("resample");
  const r = img.image instanceof Blob ? await decodePng(img.image) : img.image;
  let clear = 0;
  for (let i = 3; i < r.data.length; i += 4) if (r.data[i] === 0) clear++;
  return { width: r.width, height: r.height, clear: clear / (r.width * r.height) };
}

describe.skipIf(!SECRET)("OpenAI live", () => {
  const provider = createOpenAiProvider(SECRET);
  const base: AiRequest = {
    model: MAIN,
    prompt: "red health potion bottle with cork",
    size: { width: 32, height: 32 },
    background: "transparent",
    count: 1,
    options: { quality: "low" },
  };

  it("verifies the key and lists every seed model (free)", async () => {
    await safe(provider.verify!(read));
    const models = await safe(provider.models(read));
    expect(models.map((m) => m.id)).toEqual(SEEDS);
    for (const m of models) expect(m).toMatchObject({ kind: "image", edit: "source", maxCount: 4, costHint: "Billed by OpenAI" });
    expect(models.filter((m) => m.transparency === "native").map((m) => m.id)).toEqual(SEEDS.slice(0, 4));
    console.log(`live: models ${models.map((m) => m.id).join(", ")}`);
  });

  it("rejects a bad key, an unknown model and a bad option without spending (free)", async () => {
    const bad = `sk-BADKEY-${Date.now()}-do-not-echo`;
    const e = (await createOpenAiProvider(bad).run(base, ctx()).catch((x: unknown) => x)) as { code?: string; status?: number; message?: string; detail?: string };
    expect([e.code, e.status]).toEqual(["auth", 401]);
    expect(`${e.message} ${e.detail}`).not.toContain(bad);
    await expect(createOpenAiProvider(bad).verify!(read)).rejects.toMatchObject({ code: "auth", status: 401 });
    // A model the Images API does not know is a 400 naming the model: "can't do this", not "a Pixiful bug".
    await expect(provider.run({ ...base, model: "gpt-image-9-unknown" }, ctx())).rejects.toMatchObject({ code: "unsupported", status: 400 });
    await expect(provider.run({ ...base, options: { quality: "bogus" } }, ctx())).rejects.toMatchObject({ code: "invalid", status: 400 });
    console.log("live: bad key → auth 401, unknown model → unsupported, bad quality → invalid");
  });

  it.each(SEEDS)("creates on %s at Fast", async (model) => {
    const transparent = model !== "gpt-image-2";
    const result = await safe(provider.run({ ...base, model }, ctx()));
    expect(result.images).toHaveLength(1);
    const img = await decoded(result.images[0]!);
    expect([img.width, img.height]).toEqual([816, 816]);
    // A transparent background comes back as real alpha, not a painted backdrop core must key out.
    if (transparent) expect(img.clear).toBeGreaterThan(0.2);
    expect(result.cost?.units?.amount).toBeGreaterThan(0);
    expect(result.sentPrompt).toMatch(transparent ? /flat colors\.$/ : /plain single-color background\.$/);
    console.log(`live: create ${model} ${img.width}×${img.height} clear ${(img.clear * 100).toFixed(0)}% ${fmt(result.cost)} ${last()}`);
  });

  it("makes two at once (count 2)", async () => {
    const result = await safe(provider.run({ ...base, prompt: "blue mana potion", count: 2 }, ctx()));
    expect(result.images).toHaveLength(2);
    console.log(`live: count 2 → ${result.images.length} images ${fmt(result.cost)} ${last()}`);
  });

  it("edits a layer (source, no mask) and crops the content box back out", async () => {
    const result = await safe(provider.run({ ...base, prompt: "turn the red disc into a green apple with a leaf", source: disc() }, ctx()));
    const img = await decoded(result.images[0]!);
    // 32 px scaled ×25 is 800, centered in the 816² canvas and cropped back out.
    expect([img.width, img.height]).toEqual([800, 800]);
    console.log(`live: edit layer ${img.width}×${img.height} ${fmt(result.cost)} ${last()}`);
  });

  it("edits a selection on a non-square canvas (GPT Image is sent no mask; core clips)", async () => {
    const mask = new Uint8Array(32 * 16);
    for (let y = 0; y < 8; y++) for (let x = 4; x < 16; x++) mask[y * 32 + x] = 1;
    const src = disc();
    const half = { width: 32, height: 16, data: src.data.slice(8 * 32 * 4, 24 * 32 * 4) };
    const result = await safe(
      provider.run({ ...base, size: { width: 32, height: 16 }, prompt: "add a small golden star above the disc", source: half, mask: { width: 32, height: 16, data: mask } }, ctx()),
    );
    const img = await decoded(result.images[0]!);
    // 1152×576 canvas; 32×16 scaled ×36 fills it.
    expect([img.width, img.height]).toEqual([1152, 576]);
    console.log(`live: edit selection ${img.width}×${img.height} ${fmt(result.cost)} ${last()}`);
  });

  it("creates with an attached picture (the pictures go to /images/edits)", async () => {
    const result = await safe(provider.run({ ...base, prompt: "a potion in the same colors as the picture", attachments: [{ image: disc(), note: "use this red" }] }, ctx()));
    const img = await decoded(result.images[0]!);
    expect(spent.at(-1)?.path).toBe("/v1/images/edits");
    expect(result.sentPrompt).toMatch(/use this red/);
    console.log(`live: create with a picture ${img.width}×${img.height} ${fmt(result.cost)} ${last()}`);
  });

  it("fills in between two frames (2 new frames, one call each)", async () => {
    const result = await safe(
      provider.run({ ...base, prompt: "the disc rolls to the right", action: "fill-between", options: { quality: "low", frames: 2 }, frames: [disc(0), disc(12)] }, ctx()),
    );
    expect(result.images).toHaveLength(2);
    // A transparent model is asked for no backdrop, so the frames come back with real alpha.
    for (const i of result.images) {
      const img = await decoded(i);
      expect([img.width, img.height]).toEqual([800, 800]);
      expect(img.clear).toBeGreaterThan(0.2);
    }
    console.log(`live: fill between → ${result.images.length} frames ${fmt(result.cost)} ≈ $${spent.slice(-2).reduce((s, x) => s + x.usd, 0).toFixed(4)}`);
  });

  it("enhances the words of a create and of an edit (Responses, gpt-6-luna)", async () => {
    const a = await safe(provider.enhance!({ ...base, prompt: "a knight" }, ectx(400)));
    expect(a.prompt.length).toBeGreaterThan(10);
    expect(a.cost?.units?.amount).toBeGreaterThan(0);
    const b = await safe(provider.enhance!({ ...base, prompt: "add a red hat", source: disc() }, ectx(300)));
    expect(b.prompt).toMatch(/hat/i);
    console.log(`live: enhance ${a.prompt.length} and ${b.prompt.length} characters, ${fmt(a.cost)} + ${fmt(b.cost)} ≈ $${spent.slice(-2).reduce((s, x) => s + x.usd, 0).toFixed(5)}`);
  });

  it("stops a run in flight (cancelled)", async () => {
    const c = new AbortController();
    setTimeout(() => c.abort(), 1500);
    const t = Date.now();
    await expect(provider.run({ ...base, prompt: "green slime" }, ctx(c.signal))).rejects.toMatchObject({ code: "cancelled" });
    expect(Date.now() - t).toBeLessThan(5000);
    console.log("live: abort → cancelled");
  });

  it("reports the estimated spend", () => {
    console.log(`live: ${spent.length} billed replies ≈ $${spent.reduce((s, x) => s + x.usd, 0).toFixed(4)}`);
  });
});
