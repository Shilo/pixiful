/**
 * Live PixelLab check of attached pictures. Opt-in: set PIXELLAB_API_KEY_AGENT_DEV in .env, then
 * `npx vitest run --config vitest.live.config.ts test/live/pixellab-pictures.live.test.ts`.
 * Spends about $0.20 (a Better box and create, a Best edit and create, all 64×64).
 * Set PL_OUT to a folder to keep the results as PNGs. The key is never logged.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentKey } from "./agent-key.js";
import { describe, expect, it } from "vitest";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import type { AiOutputImage, AiRaster, AiRequest, AiRunContext } from "../../src/ai/types.js";
import { encodePng, nodeCodec, pngInfo } from "./node-codec.js";

const SECRET = agentKey();
const OUT = process.env.PL_OUT ?? "";
const S = 64;

/** Rethrows with only code and status, so nothing else from the provider reaches the reporter. */
async function safe<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    const f = e as { code?: unknown; status?: unknown };
    throw new Error(`PixelLab call failed: code=${String(f.code)} status=${String(f.status)}`);
  }
}

const ctx = (): AiRunContext => ({
  signal: AbortSignal.timeout(300_000),
  fetch: (i, init) => globalThis.fetch(i, init),
  codec: nodeCodec(),
  progress: () => {},
});

function paint(f: (x: number, y: number) => readonly number[] | null): AiRaster {
  const data = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const c = f(x, y);
      if (c) data.set(c, (y * S + x) * 4);
    }
  return { width: S, height: S, data };
}

/** A red ball with eyes. */
const ball = paint((x, y) => {
  const d = Math.hypot(x - 32, y - 36);
  if (d < 18) return Math.hypot(x - 26, y - 32) < 3 || Math.hypot(x - 38, y - 32) < 3 ? [255, 255, 255, 255] : [200, 40, 50, 255];
  return d < 20 ? [40, 20, 30, 255] : null;
});

/** A green-striped crown with three spikes. */
const crown = paint((x, y) => {
  const band = y >= 30 && y <= 44 && x >= 14 && x <= 50;
  const spike = y >= 14 && y < 30 && x >= 14 && x <= 50 && Math.abs(((x - 14) % 12) - 6) <= (y - 14) / 2.7;
  if (!band && !spike) return null;
  if (y === 44 || x === 14 || x === 50) return [10, 40, 20, 255];
  return Math.floor(y / 3) % 2 ? [40, 160, 70, 255] : [120, 230, 220, 255];
});

/** The area above and on the head. */
const head = (() => {
  const data = new Uint8Array(S * S);
  for (let y = 4; y <= 26; y++) for (let x = 12; x <= 52; x++) data[y * S + x] = 1;
  return { width: S, height: S, data };
})();

async function keep(name: string, img: AiOutputImage) {
  const blob = img.image instanceof Blob ? img.image : encodePng(img.image);
  if (OUT) writeFileSync(join(OUT, `${name}.png`), new Uint8Array(await blob.arrayBuffer()));
  return pngInfo(blob);
}

describe.skipIf(!SECRET)("PixelLab live pictures", () => {
  const provider = createPixelLabProvider(SECRET);
  const base: Omit<AiRequest, "model"> = { prompt: "", size: { width: S, height: S }, background: "transparent", count: 1 };
  const pic = { image: crown, note: "the crown" };

  it("Better box: the picture beside the art in the inpaint context", async () => {
    const r = await safe(provider.run({ ...base, model: "pixel-art-pro-flash", prompt: "put the crown on its head", source: ball, mask: head, attachments: [pic] }, ctx()));
    expect((await keep("better-box", r.images[0]!)).width).toBe(S);
  });

  it("Best layer: an edit with the picture as its reference", async () => {
    const r = await safe(provider.run({ ...base, model: "pixel-art-pro", prompt: "put the crown on its head and make it blue", source: ball, attachments: [pic] }, ctx()));
    expect((await keep("best-layer", r.images[0]!)).width).toBe(S);
  });

  it("Better create: a look", async () => {
    const r = await safe(provider.run({ ...base, model: "pixel-art-pro-flash", prompt: "a small potion bottle", attachments: [{ image: crown, role: "look" }] }, ctx()));
    expect((await keep("better-create", r.images[0]!)).width).toBe(S);
  });

  /** The ball squashed flat, as the end pose. */
  const squashed = paint((x, y) => {
    const d = Math.hypot((x - 32) / 1.4, (y - 46) / 0.6);
    if (d < 18) return Math.hypot(x - 24, y - 44) < 2.5 || Math.hypot(x - 40, y - 44) < 2.5 ? [255, 255, 255, 255] : [200, 40, 50, 255];
    return d < 20 ? [40, 20, 30, 255] : null;
  });

  for (const [model, name] of [["pixel-art", "fast"], ["pixel-art-pro", "best"]] as const) {
    it(`Make it move (${name}): a picture as the last frame`, async () => {
      const r = await safe(provider.run({ ...base, model, action: "animate", prompt: "squashes down flat", source: ball, options: { frames: 4 }, attachments: [{ image: squashed }] }, ctx()));
      expect(r.images).toHaveLength(4);
      for (const [i, img] of r.images.entries()) expect((await keep(`animate-${name}-${i}`, img)).width).toBe(S);
    });
  }

  it("Best create: two content pictures", async () => {
    const r = await safe(
      provider.run({ ...base, model: "pixel-art-pro", prompt: "the ball wearing the crown", attachments: [{ image: ball, role: "content" }, { image: crown, role: "content" }] }, ctx()),
    );
    expect((await keep("best-create", r.images[0]!)).width).toBe(S);
  });
});
