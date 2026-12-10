/**
 * Every other seeded Gemini image model once (gemini.live.test.ts covers Nano Banana 2 Lite and 3), each at an
 * aspect ratio it should take, and Nano Banana 2 Lite at 4:1. Opt-in: set GEMINI_API_KEY_AGENT_DEV in .env, then
 * `npx vitest run --config vitest.live.config.ts test/live/gemini-all.live.test.ts --silent=false`.
 * Spends about $0.34 at 1K (Nano Banana 2.1 $0.034, Nano Banana 2 $0.067, Nano Banana Pro $0.134, Nano Banana $0.039,
 * Nano Banana 2 Lite about $0.034, plus thinking tokens); a model the key can't see is skipped. The key is read once and never logged; on failure only
 * the error code and status are reported.
 */
import { agentKey } from "./agent-key.js";
import { describe, expect, it } from "vitest";
import { createGeminiProvider } from "../../src/ai/providers/gemini.js";
import type { AiRunContext } from "../../src/ai/types.js";
import { nodeCodec } from "./node-codec.js";

const SECRET = agentKey("GEMINI_API_KEY_AGENT_DEV");

/** Rethrows with only code and status, so nothing else from the provider reaches the reporter. */
async function safe<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    const f = e as { code?: unknown; status?: unknown };
    throw new Error(`Gemini call failed: code=${String(f.code)} status=${String(f.status)}`);
  }
}

const ctx = (): AiRunContext => ({ signal: AbortSignal.timeout(300_000), fetch: (i, init) => globalThis.fetch(i, init), codec: nodeCodec(), progress: () => {} });

/** Width and height of a PNG or baseline/progressive JPEG. */
async function dims(b: Blob): Promise<[number, number]> {
  const d = new Uint8Array(await b.arrayBuffer());
  const v = new DataView(d.buffer);
  if (v.getUint32(0) === 0x89504e47) return [v.getUint32(16), v.getUint32(20)];
  for (let o = 2; o + 9 < d.length; o += 2 + v.getUint16(o + 2)) {
    if (d[o] !== 0xff) throw new Error("not a JPEG");
    if (d[o + 1]! >= 0xc0 && d[o + 1]! <= 0xc3) return [v.getUint16(o + 7), v.getUint16(o + 5)];
  }
  throw new Error("no image size");
}

/** Each model with a size whose closest ratio it should take: the wide ones up to 8:1, the rest up to 21:9. */
const CASES = [
  { id: "gemini-3.1-flash-lite-image", size: { width: 64, height: 16 }, ratio: 4 },
  { id: "gemini-nano-banana-2.1", size: { width: 64, height: 16 }, ratio: 4 },
  { id: "gemini-3.1-flash-image", size: { width: 16, height: 128 }, ratio: 1 / 8 },
  { id: "gemini-3-pro-image", size: { width: 64, height: 36 }, ratio: 16 / 9 },
  { id: "gemini-2.5-flash-image", size: { width: 36, height: 64 }, ratio: 9 / 16 },
] as const;

describe.skipIf(!SECRET)("Gemini live, every model", async () => {
  const provider = createGeminiProvider(SECRET);
  const listed = SECRET ? new Set((await provider.models({ signal: AbortSignal.timeout(30_000), fetch })).map((m) => m.id)) : new Set<string>();

  for (const c of CASES) {
    it.skipIf(!listed.has(c.id))(`creates with ${c.id}`, async () => {
      const r = await safe(provider.run({ model: c.id, prompt: "a small green slime monster", size: c.size, background: "transparent", count: 1 }, ctx()));
      expect(r.images).toHaveLength(1);
      const [w, h] = await dims(r.images[0]!.image as Blob);
      console.log(`live: ${c.id} → ${r.model}, ${w}×${h} ${(r.images[0]!.image as Blob).type}, ${r.cost?.units?.amount} tokens`);
      expect(Math.abs(Math.log(w / h / c.ratio))).toBeLessThan(0.1);
      expect(r.cost?.units?.amount).toBeGreaterThan(0);
    });
  }
});
