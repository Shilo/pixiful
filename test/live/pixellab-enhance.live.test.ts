/**
 * Live Enhance prompt on PixelLab. Opt-in: set PIXELLAB_SECRET, then
 * `npx vitest run -c vitest.live.config.ts test/live/pixellab-enhance.live.test.ts`.
 * Two calls, under 0.1¢ each: the Pixen enhancer for a create, and image-to-text
 * for an edit. The key is read once, never logged, and never appears in a title
 * or snapshot; on failure only the error code and status are reported.
 */
import { describe, expect, it } from "vitest";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import { cleanEnhanced, fitWords } from "../../src/ai/ai-runtime.js";
import type { AiEnhanceContext, AiRaster, AiRequest } from "../../src/ai/types.js";
import { nodeCodec } from "./node-codec.js";

const SECRET = process.env.PIXELLAB_SECRET ?? "";

/** Rethrows with only code and status, so nothing else from the provider reaches the reporter. */
async function safe<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    const f = e as { code?: unknown; status?: unknown };
    throw new Error(`PixelLab call failed: code=${String(f.code)} status=${String(f.status)}`);
  }
}

const ctx = (maxLength: number): AiEnhanceContext => ({
  signal: AbortSignal.timeout(60_000),
  fetch: (i, init) => globalThis.fetch(i, init),
  codec: nodeCodec(),
  maxLength,
});

/** A 32×32 grey head on a blue body, on transparency. */
function figure(): AiRaster {
  const data = new Uint8ClampedArray(32 * 32 * 4);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      if ((x - 15.5) ** 2 + (y - 9.5) ** 2 < 36) data.set([150, 150, 160, 255], (y * 32 + x) * 4);
      else if (y >= 16 && y < 30 && x >= 10 && x < 22) data.set([40, 70, 200, 255], (y * 32 + x) * 4);
    }
  return { width: 32, height: 32, data };
}

describe.skipIf(!SECRET)("PixelLab Enhance prompt live", () => {
  const provider = createPixelLabProvider(SECRET);
  const base: AiRequest = { model: "pixel-art", prompt: "a knight", size: { width: 64, height: 64 }, background: "transparent", count: 1 };

  it("rewrites the words of something new, without the background clause", async () => {
    const out = await safe(provider.enhance!(base, ctx(500)));
    const words = fitWords(cleanEnhanced(out.prompt), 500);
    expect(words.length).toBeGreaterThan(10);
    expect(words).not.toMatch(/solid color background\.?$/i);
    expect(out.cost?.usd).toBeGreaterThan(0);
    console.log(`live: create ${out.prompt.length} characters, cost $${out.cost?.usd?.toFixed(6)}`);
  });

  it("rewrites an edit as the change, shown the art (image-to-text)", async () => {
    const out = await safe(provider.enhance!({ ...base, prompt: "add a red hat", size: { width: 32, height: 32 }, source: figure() }, ctx(300)));
    expect(out.prompt).toMatch(/hat/i);
    expect(out.prompt.length).toBeLessThanOrEqual(600);
    expect(out.cost?.usd).toBeGreaterThan(0);
    console.log(`live: edit ${out.prompt.length} characters, cost $${out.cost?.usd?.toFixed(6)}`);
  });
});
