/**
 * Live PixelLab smoke test. Opt-in: set PIXELLAB_API_KEY_AGENT_DEV in .env (see
 * agent-key.ts), then `npm run test:live`.
 * Spends about $0.014 (one 32×32 create, one 32×32 inpaint). The key is read
 * once, never logged, and never appears in a title or snapshot; on failure only
 * the error code and status are reported.
 */
import { agentKey } from "./agent-key.js";
import { describe, expect, it } from "vitest";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import type { AiCost, AiOutputImage, AiRaster, AiRequest, AiRunContext } from "../../src/ai/types.js";
import { nodeCodec, pngInfo } from "./node-codec.js";

const SECRET = agentKey();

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
  signal: AbortSignal.timeout(240_000),
  fetch: (i, init) => globalThis.fetch(i, init),
  codec: nodeCodec(),
  progress: () => {},
});

/** A 32×32 red disc on transparency. */
function disc(): AiRaster {
  const data = new Uint8ClampedArray(32 * 32 * 4);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) if ((x - 15.5) ** 2 + (y - 17.5) ** 2 < 100) data.set([200, 30, 40, 255], (y * 32 + x) * 4);
  return { width: 32, height: 32, data };
}

const fmt = (c?: AiCost) => (c?.usd !== undefined ? `$${c.usd.toFixed(5)}` : c?.units ? `${c.units.amount} ${c.units.unit}` : "none");

async function info(img: AiOutputImage) {
  expect(img.fit).toBe("exact");
  expect(img.image).toBeInstanceOf(Blob);
  return pngInfo(img.image as Blob);
}

describe.skipIf(!SECRET)("PixelLab live", () => {
  const provider = createPixelLabProvider(SECRET);
  const base: AiRequest = {
    model: "pixel-art",
    prompt: "red health potion bottle with cork",
    size: { width: 32, height: 32 },
    background: "transparent",
    count: 1,
  };

  it("verifies the key with /balance", async () => {
    const account = await safe(provider.verify!({ signal: AbortSignal.timeout(30_000), fetch }));
    expect(account?.summary).toMatch(/credits/);
    console.log(`live: balance ${account?.summary}`);
  });

  it("creates a 32×32 image with Pixel art", async () => {
    const result = await safe(provider.run(base, ctx()));
    expect(result.images).toHaveLength(1);
    const png = await info(result.images[0]!);
    expect(png).toEqual({ width: 32, height: 32, colorType: 6 });
    expect(result.cost?.usd ?? result.cost?.units?.amount).toBeGreaterThan(0);
    console.log(`live: create ${png.width}×${png.height} cost ${fmt(result.cost)}`);
  });

  it("inpaints a 32×32 masked area with Pixel art", async () => {
    const mask = new Uint8Array(32 * 32);
    for (let y = 0; y < 12; y++) for (let x = 8; x < 24; x++) mask[y * 32 + x] = 1;
    const result = await safe(
      provider.run({ ...base, prompt: "red potion with a golden star stopper", source: disc(), mask: { width: 32, height: 32, data: mask } }, ctx()),
    );
    const png = await info(result.images[0]!);
    expect([png.width, png.height]).toEqual([32, 32]);
    expect(result.cost?.usd ?? result.cost?.units?.amount).toBeGreaterThan(0);
    console.log(`live: inpaint ${png.width}×${png.height} cost ${fmt(result.cost)}`);
  });

  it("rejects a bad key without echoing it", async () => {
    const bad = `pl-BADKEY-${Date.now()}-do-not-echo`;
    const e = (await createPixelLabProvider(bad)
      .verify!({ signal: AbortSignal.timeout(30_000), fetch })
      .catch((x: unknown) => x)) as { code?: string; status?: number; message?: string; detail?: string };
    expect(e.code).toBe("auth");
    expect(e.status).toBe(401);
    expect(`${e.message} ${e.detail}`).not.toContain(bad);
    console.log(`live: bad key → ${e.code} ${e.status}`);
  });
});
