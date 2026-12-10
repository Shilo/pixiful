/**
 * Live Gemini check of every request the adapter makes. Opt-in: set GEMINI_API_KEY_AGENT_DEV in .env (see
 * agent-key.ts), then `npx vitest run --config vitest.live.config.ts test/live/gemini.live.test.ts --silent=false`.
 * Spent about $0.29 on 9 December 2026: seven 1K images on the cheapest image models (Nano Banana 2 Lite, Nano Banana 3, about $0.034 each
 * plus thinking tokens) and two Enhance prompt calls (under $0.001). The model list, the key checks, an unknown model
 * and the stops are free. gemini-all.live.test.ts tries every other image model once.
 * Set GEMINI_OUT to a folder to keep the results. The key is read once and never logged; on failure only the error
 * code and status are reported. Each response's shape (part kinds, finish reason, tokens) is logged, never its data.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentKey } from "./agent-key.js";
import { describe, expect, it } from "vitest";
import { createGeminiProvider } from "../../src/ai/providers/gemini.js";
import type { AiCost, AiEnhanceContext, AiOutputImage, AiRaster, AiRequest, AiRunContext } from "../../src/ai/types.js";
import { decodePng, nodeCodec } from "./node-codec.js";

const SECRET = agentKey("GEMINI_API_KEY_AGENT_DEV");
const OUT = process.env.GEMINI_OUT ?? "";
const LITE = "gemini-3.1-flash-lite-image";
const ALPHA = "gemini-nano-banana-3";

/** Rethrows with only code and status, so nothing else from the provider reaches the reporter. */
async function safe<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    const f = e as { code?: unknown; status?: unknown };
    throw new Error(`Gemini call failed: code=${String(f.code)} status=${String(f.status)}`);
  }
}

/** fetch that logs the shape of each generateContent answer: never a URL, header or data. */
const logged: typeof fetch = async (input, init) => {
  const res = await globalThis.fetch(input, init);
  if (/:generateContent$/.test(String(input))) {
    const body = (await res.clone().json().catch(() => ({}))) as {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean; inlineData?: { mimeType?: string } }[] }; finishReason?: string }[];
      usageMetadata?: { totalTokenCount?: number; thoughtsTokenCount?: number };
      modelVersion?: string;
    };
    const c = body.candidates?.[0];
    const parts = (c?.content?.parts ?? []).map((p) => `${p.thought ? "thought:" : ""}${p.inlineData ? p.inlineData.mimeType : p.text !== undefined ? "text" : "?"}`);
    console.log(`live: ${res.status} ${body.modelVersion ?? ""} parts=[${parts.join(", ")}] finish=${c?.finishReason ?? "-"} tokens=${body.usageMetadata?.totalTokenCount ?? "-"} (thoughts ${body.usageMetadata?.thoughtsTokenCount ?? 0})`);
  }
  return res;
};

const ctx = (signal = AbortSignal.timeout(300_000)): AiRunContext => ({ signal, fetch: logged, codec: nodeCodec(), progress: () => {} });
const ectx = (maxLength: number, signal = AbortSignal.timeout(60_000)): AiEnhanceContext => ({ signal, fetch: logged, codec: nodeCodec(), maxLength });

const S = 32;
function paint(f: (x: number, y: number) => readonly number[] | null): AiRaster {
  const data = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const c = f(x, y);
      if (c) data.set(c, (y * S + x) * 4);
    }
  return { width: S, height: S, data };
}
/** A red ball with eyes, low on the canvas. */
const ball = (dy = 0) =>
  paint((x, y) => {
    const d = Math.hypot(x - 16, y - 18 - dy);
    if (d < 9) return Math.hypot(x - 13, y - 16 - dy) < 1.5 || Math.hypot(x - 19, y - 16 - dy) < 1.5 ? [255, 255, 255, 255] : [200, 40, 50, 255];
    return d < 10 ? [40, 20, 30, 255] : null;
  });
/** A small yellow crown. */
const crown = paint((x, y) => (y >= 10 && y <= 20 && x >= 8 && x <= 24 && (y >= 15 || (x - 8) % 6 < 2) ? [240, 200, 40, 255] : null));

const fmt = (c?: AiCost) => (c?.units ? `${c.units.amount} ${c.units.unit}` : "none");

/** Saves the image under GEMINI_OUT and returns its type and byte size. */
async function keep(name: string, img: AiOutputImage) {
  expect(img.fit).toBe("resample");
  expect(img.image).toBeInstanceOf(Blob);
  const blob = img.image as Blob;
  expect(blob.type).toMatch(/^image\//);
  expect(blob.size).toBeGreaterThan(1000);
  if (OUT) writeFileSync(join(OUT, `gemini-${name}.${blob.type.split("/")[1]}`), new Uint8Array(await blob.arrayBuffer()));
  return blob;
}

describe.skipIf(!SECRET)("Gemini live", () => {
  const provider = createGeminiProvider(SECRET);
  const base: AiRequest = { model: LITE, prompt: "red health potion bottle with a cork", size: { width: S, height: S }, background: "transparent", count: 1 };

  it("lists every seeded image model the key can see (free)", async () => {
    const models = await safe(Promise.resolve(provider.models({ signal: AbortSignal.timeout(30_000), fetch })));
    const ids = models.map((m) => m.id);
    console.log(`live: models ${ids.join(", ")}`);
    expect(ids).toContain(LITE);
    expect(ids).toContain(ALPHA);
    expect(models.find((m) => m.id === ALPHA)?.transparency).toBe("native");
    expect(models.find((m) => m.id === LITE)?.transparency).toBeUndefined();
    await expect(provider.verify!({ signal: AbortSignal.timeout(30_000), fetch })).resolves.toEqual({});
  });

  it("rejects bad keys of both shapes without echoing them (free)", async () => {
    // A bad classic key is a 400 API_KEY_INVALID; a bad newer "AQ." key a 401 ACCESS_TOKEN_TYPE_UNSUPPORTED.
    for (const [bad, status] of [[`AIzaSyBADKEY${"x".repeat(27)}`, 400], [`AQ.BADKEY${"x".repeat(44)}`, 401]] as const) {
      const e = (await createGeminiProvider(bad)
        .verify!({ signal: AbortSignal.timeout(30_000), fetch })
        .catch((x: unknown) => x)) as { code?: string; status?: number; message?: string; detail?: string };
      expect(e).toMatchObject({ code: "auth", status });
      expect(`${e.message} ${e.detail}`).not.toContain(bad);
      console.log(`live: bad ${bad.slice(0, 4)} key → ${e.code} ${e.status}`);
    }
  });

  it("maps an unknown model to unsupported (free)", async () => {
    const e = (await provider.run({ ...base, model: "gemini-no-such-image" }, ctx()).catch((x: unknown) => x)) as { code?: string; status?: number };
    console.log(`live: unknown model → ${e.code} ${e.status}`);
    expect(e.code).toBe("unsupported");
  });

  it("stops before sending when already cancelled (free)", async () => {
    const stop = new AbortController();
    stop.abort();
    await expect(provider.run(base, ctx(stop.signal))).rejects.toMatchObject({ code: "cancelled" });
  });

  it("creates with Nano Banana 2 Lite", async () => {
    const r = await safe(provider.run(base, ctx()));
    expect(r.images).toHaveLength(1);
    await keep("create", r.images[0]!);
    expect(r.cost?.units?.amount).toBeGreaterThan(0);
    expect(r.sentPrompt).toMatch(/plain single-color background/);
    console.log(`live: create model ${r.model} cost ${fmt(r.cost)}`);
  });

  it("edits a layer, its art as the source", async () => {
    const r = await safe(provider.run({ ...base, prompt: "make the ball blue", source: ball() }, ctx()));
    await keep("edit-layer", r.images[0]!);
    console.log(`live: edit cost ${fmt(r.cost)}`);
  });

  it("edits a selection with an attached reference picture", async () => {
    const mask = { width: S, height: S, data: new Uint8Array(S * S).fill(1, 0, S * 12) };
    const r = await safe(
      provider.run({ ...base, prompt: "put the crown on its head", source: ball(), mask, attachments: [{ image: crown, note: "this crown" }] }, ctx()),
    );
    await keep("edit-selection-picture", r.images[0]!);
    expect(r.sentPrompt).toMatch(/this crown/);
    console.log(`live: selection + picture cost ${fmt(r.cost)}`);
  });

  it("creates with native alpha on Nano Banana 3", async () => {
    const r = await safe(provider.run({ ...base, model: ALPHA }, ctx()));
    const blob = await keep("alpha", r.images[0]!);
    expect(blob.type).toBe("image/png");
    expect(r.sentPrompt).not.toMatch(/background/);
    const px = await decodePng(blob);
    let clear = 0;
    for (let i = 3; i < px.data.length; i += 4) if (px.data[i]! < 16) clear++;
    console.log(`live: alpha ${px.width}×${px.height}, ${((100 * clear) / (px.width * px.height)).toFixed(1)}% transparent, cost ${fmt(r.cost)}`);
    expect(clear).toBeGreaterThan(0);
  });

  it("edits a selection with native alpha on Nano Banana 3", async () => {
    const mask = { width: S, height: S, data: new Uint8Array(S * S).fill(1, 0, S * 12) };
    const r = await safe(provider.run({ ...base, model: ALPHA, prompt: "put a small yellow crown on its head", source: ball(), mask }, ctx()));
    const blob = await keep("alpha-edit-selection", r.images[0]!);
    expect(blob.type).toBe("image/png");
    expect(r.sentPrompt).not.toMatch(/background/);
    const px = await decodePng(blob);
    let clear = 0;
    for (let i = 3; i < px.data.length; i += 4) if (px.data[i]! < 16) clear++;
    console.log(`live: alpha edit ${px.width}×${px.height}, ${((100 * clear) / (px.width * px.height)).toFixed(1)}% transparent, cost ${fmt(r.cost)}`);
    expect(clear).toBeGreaterThan(0);
  });

  it("fills in between two frames (two calls, Nano Banana 3 for PNG frames)", async () => {
    const r = await safe(provider.run({ ...base, model: ALPHA, action: "fill-between", prompt: "the ball bounces up", frames: [ball(), ball(-8)], options: { frames: 2 } }, ctx()));
    expect(r.images).toHaveLength(2);
    expect(r.sentPrompt).not.toMatch(/background/);
    for (const [i, img] of r.images.entries()) await keep(`between-${i}`, img);
    expect(r.cost?.units?.amount).toBeGreaterThan(0);
    console.log(`live: fill between cost ${fmt(r.cost)}`);
  });

  it("enhances the words of something new", async () => {
    const out = await safe(provider.enhance!(base, ectx(400)));
    expect(out.prompt.length).toBeGreaterThan(10);
    expect(out.cost?.units?.amount).toBeGreaterThan(0);
    console.log(`live: enhance ${out.prompt.length} characters, cost ${fmt(out.cost)}`);
  });

  it("enhances an edit, shown the art", async () => {
    const out = await safe(provider.enhance!({ ...base, prompt: "add a hat", source: ball() }, ectx(300)));
    expect(out.prompt).toMatch(/hat/i);
    console.log(`live: enhance edit ${out.prompt.length} characters, cost ${fmt(out.cost)}`);
  });

  it("stops an Enhance prompt in flight", async () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 30);
    await expect(provider.enhance!(base, ectx(400, stop.signal))).rejects.toMatchObject({ code: "cancelled" });
  });
});
