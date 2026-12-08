/**
 * Every PixelLab model path and action once, through the real adapter, at the
 * smallest valid size. Opt-in twice: set PIXELLAB_API_KEY_AGENT_DEV in .env and PIXELLAB_LIVE_ALL=1,
 * then `npm run test:live`. Spent $0.63 on 6 December 2026 before the round-4
 * actions, which add about $0.45 (not yet run live); stops at $1.40.
 * STEPS=a,b runs only those steps. The key is read once and never logged; a
 * failure reports the code, status, redacted provider detail and call list.
 */
import { agentKey } from "./agent-key.js";
import { describe, expect, it } from "vitest";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import type { AiMask, AiRaster, AiRequest, AiResult, AiRunContext } from "../../src/ai/types.js";
import { BLUE_32, POTION_32, SLIME_32 } from "../unit/fixtures/ai/samples.js";
import { decodePng, nodeCodec } from "./node-codec.js";

const SECRET = agentKey();
const CAP = 1.4;
const want = new Set((process.env.STEPS ?? "").split(",").filter(Boolean));
let spent = 0;

const png = (b64: string) => decodePng(new Blob([Buffer.from(b64, "base64")]));

function upscale(r: AiRaster, k: number): AiRaster {
  const w = r.width * k;
  const h = r.height * k;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (Math.floor(y / k) * r.width + Math.floor(x / k)) * 4;
      d.set(r.data.subarray(i, i + 4), (y * w + x) * 4);
    }
  return { width: w, height: h, data: d };
}

function crop(r: AiRaster, w: number, h: number): AiRaster {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) d.set(r.data.subarray(((y + 4) * r.width + 4) * 4, ((y + 4) * r.width + 4 + w) * 4), y * w * 4);
  return { width: w, height: h, data: d };
}

/** The top third, middle half: the potion's cork. */
function topMask(w: number, h: number): AiMask {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < Math.floor(h / 3); y++) for (let x = Math.floor(w / 4); x < Math.ceil((3 * w) / 4); x++) m[y * w + x] = 1;
  return { width: w, height: h, data: m };
}

const calls: string[] = [];
function ctx(signal: AbortSignal, onPoll?: () => void): AiRunContext {
  return {
    signal,
    fetch: async (i, init) => {
      const url = String(i).replace(/^https:\/\/api\.pixellab\.ai\/v2/, "");
      const res = await globalThis.fetch(i, init);
      calls.push(`${init?.method ?? "GET"} ${url.replace(/[0-9a-f-]{20,}/, "<id>")} ${res.status}`);
      if (url.startsWith("/background-jobs/") && (init?.method ?? "GET") === "GET") onPoll?.();
      return res;
    },
    codec: nodeCodec(),
    progress: () => {},
  };
}

/** w = 0: any size (the provider chose it). */
type Expect = { w: number; h: number; frames: number | [number, number]; fit?: "exact" | "resample" };
const GB = { colors: ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"], strict: true };

describe.skipIf(!SECRET || process.env.PIXELLAB_LIVE_ALL !== "1")("PixelLab live, every path", () => {
  const p = createPixelLabProvider(SECRET);
  const base = { prompt: "red health potion bottle with cork", size: { width: 32, height: 32 }, background: "transparent" as const, count: 1 };

  async function step(name: string, req: Partial<AiRequest> & { model?: string }, out: Expect) {
    if (want.size && !want.has(name)) return;
    if (spent >= CAP) throw new Error(`spend cap reached: $${spent.toFixed(4)}`);
    calls.length = 0;
    const t = Date.now();
    let res: AiResult;
    try {
      res = await p.run({ model: "pixel-art", ...base, ...req } as AiRequest, ctx(AbortSignal.timeout(600_000)));
    } catch (e) {
      const f = e as { code?: string; status?: number; detail?: string };
      throw new Error(`${name}: code=${f.code} status=${f.status} detail=${String(f.detail ?? "").split(SECRET).join("••••").slice(0, 300)} calls=${calls.join(" | ")}`);
    }
    const sizes: string[] = [];
    for (const img of res.images) {
      const r = img.image instanceof Blob ? await decodePng(img.image) : img.image;
      sizes.push(`${r.width}x${r.height}/${img.fit}`);
    }
    const usd = res.cost?.usd ?? 0;
    spent += usd;
    const n = res.images.length;
    const note = `n=${n} sizes=${[...new Set(sizes)].join(",")} cost=$${usd.toFixed(4)} warnings=${res.warnings?.length ?? 0} ${Date.now() - t} ms`;
    console.log(`live: ${name} ${note}`);
    expect(sizes.every((s) => (!out.w || s.startsWith(`${out.w}x${out.h}/`)) && (!out.fit || s.endsWith(out.fit))), note).toBe(true);
    if (Array.isArray(out.frames)) expect(n >= out.frames[0] && n <= out.frames[1], note).toBe(true);
    else expect(n, note).toBe(out.frames);
    expect(usd).toBeGreaterThan(0);
  }

  const one = { w: 32, h: 32, frames: 1, fit: "exact" } as const;

  it("balance", async () => console.log(`live: balance ${(await p.verify!({ signal: AbortSignal.timeout(30_000), fetch }))?.summary}`));

  // Pixel art
  it("pixen create", () => step("pixen-create", {}, one));
  it("pixflux create with a strict palette", () => step("pixflux-strict", { palette: GB }, one));
  it("pixflux below a 32×32 area pads", () => step("pixflux-16", { size: { width: 16, height: 16 }, palette: GB }, { ...one, w: 16, h: 16 }));
  it("inpaint", async () => step("inpaint", { prompt: "golden star stopper", source: await png(POTION_32), mask: topMask(32, 32) }, one));
  it("inpaint at 16×16", async () => step("inpaint-16", { prompt: "golden star", size: { width: 16, height: 16 }, source: crop(await png(POTION_32), 16, 16), mask: topMask(16, 16) }, { ...one, w: 16, h: 16 }));
  it("edit-image-pixen job", async () => step("edit-pixen", { prompt: "make the potion blue", source: await png(POTION_32) }, one));
  // Pro Flash
  it("pro flash create", () => step("flash-create", { model: "pixel-art-pro-flash" }, one));
  it("pro flash edit", async () => step("flash-edit", { model: "pixel-art-pro-flash", prompt: "make the potion green", source: await png(POTION_32) }, one));
  it("pro flash inpaint", async () => step("flash-inpaint", { model: "pixel-art-pro-flash", prompt: "golden star stopper", source: await png(POTION_32), mask: topMask(32, 32) }, one));
  // Pro
  it("pro generate-image-v2", () => step("pro-generate", { model: "pixel-art-pro", prompt: "green slime monster", palette: GB }, { ...one, frames: [1, 64] }));
  it("pro inpaint-v3", async () => step("pro-inpaint", { model: "pixel-art-pro", prompt: "golden star stopper", source: await png(POTION_32), mask: topMask(32, 32) }, { ...one, frames: [1, 64] }));
  it("pro edit-images-v2", async () => step("pro-edit", { model: "pixel-art-pro", prompt: "make the potion purple", source: await png(POTION_32) }, { ...one, frames: [1, 16] }));
  // Actions
  const act = async (action: string, over: Partial<AiRequest> = {}) => ({ action, prompt: "", source: await png(POTION_32), ...over });
  it("pixelate", async () => step("pixelate", await act("pixelate"), one));
  it("remove background", async () => step("remove-background", await act("remove-background", { prompt: "slime", source: await png(SLIME_32) }), one));
  it("reduce colors", async () => step("reduce-colors", await act("reduce-colors", { options: { colors: 4, dithering: "2x2" } }), one));
  it("clean up", async () => step("clean-up", await act("clean-up"), one));
  it("unzoom", async () => step("unzoom", await act("unzoom", { size: { width: 256, height: 256 }, source: upscale(await png(POTION_32), 8) }), { ...one, fit: "resample" }));
  it("resize", async () => step("resize", await act("resize", { prompt: "red potion", options: { width: 48, height: 48 } }), { ...one, w: 48, h: 48 }));
  it("rotate", async () => step("rotate", await act("rotate"), one));
  it("rotate pads 24×24 to 32×32", async () => step("rotate-24", await act("rotate", { size: { width: 24, height: 24 }, source: crop(await png(POTION_32), 24, 24) }), { ...one, w: 24, h: 24 }));
  it("8 directions", async () => step("rotations", await act("rotations", { prompt: "potion" }), { w: 32, h: 32, frames: 8 }));
  it("animate", async () => step("animate", await act("animate", { prompt: "bubbling", options: { frames: 4 } }), { w: 32, h: 32, frames: 4 }));
  it("match style", async () => step("match-style", await act("match-style", { prompt: "a treasure chest", source: await png(SLIME_32) }), { w: 32, h: 32, frames: [1, 64] }));
  it("edit all frames", async () =>
    step("edit-frames", { action: "edit-frames", prompt: "make it green", frames: [await png(POTION_32), await png(BLUE_32)] }, { ...one, frames: 2 }));
  // Round 4: every PixelLab action that fits a pixel editor.
  const two = async () => [await png(POTION_32), await png(BLUE_32)];
  it("pixelate, staying close", async () => step("pixelate-faithful", await act("pixelate", { options: { fixer: true } }), one));
  it("pixelate pro", async () => step("pixelate-pro", { ...(await act("pixelate", { prompt: "soft shading" })), model: "pixel-art-pro" }, { w: 0, h: 0, frames: 1, fit: "resample" }));
  it("pixelate pro flash", async () => step("pixelate-flash", { ...(await act("pixelate")), model: "pixel-art-pro-flash" }, { w: 0, h: 0, frames: 1, fit: "resample" }));
  it("reduce colors, automatic", async () => step("reduce-auto", await act("reduce-colors", { options: { from: "auto" } }), one));
  it("reduce colors to my palette", async () =>
    step("reduce-palette", await act("reduce-colors", { palette: GB, options: { from: "palette", dithering: "2x2", ditherStrength: 3 } }), one));
  it("reduce colors in all frames", async () => step("reduce-frames", { action: "reduce-colors-frames", prompt: "", frames: await two(), options: { colors: 6 } }, { ...one, frames: 2 }));
  it("unzoom, keeping every color", async () =>
    step("unzoom-keep", await act("unzoom", { size: { width: 256, height: 256 }, source: upscale(await png(POTION_32), 8), options: { quantize: "-1" } }), { ...one, fit: "resample" }));
  it("long animation (Make it move on Better)", async () => step("animate-long", await act("animate", { model: "pixel-art-pro-flash", prompt: "bubbling", options: { frames: 4 } }), { w: 32, h: 32, frames: 4 }));
  it("normal map", async () => step("normal-map", await act("normal-map"), one));
  it("normal map, detailed", async () => step("normal-map-pro", await act("normal-map", { options: { mode: "pro", kind: "object", convention: "directx" } }), one));
  it("fill in between", async () => step("fill-between", { action: "fill-between", prompt: "morphing", frames: await two() }, { w: 32, h: 32, frames: 14 }));
  it("copy this frame's look", async () =>
    step("copy-look", { action: "copy-look", prompt: "", frames: [...(await two()), await png(POTION_32)], current: 1 }, { w: 32, h: 32, frames: 3 }));
  it("pro flash color limit", () => step("flash-color-limit", { model: "pixel-art-pro-flash", options: { maxColors: "4" } }, one));
  it("pro flash edit keeping its colors", async () =>
    step("flash-keep-colors", { model: "pixel-art-pro-flash", prompt: "make the potion green", source: await png(POTION_32), options: { keepColors: true } }, one));

  it("cancel sends DELETE and rejects cancelled", async () => {
    if (want.size && !want.has("cancel")) return;
    calls.length = 0;
    const ac = new AbortController();
    const e = await p
      .run({ ...base, model: "pixel-art", prompt: "make the potion blue", source: await png(POTION_32) }, ctx(ac.signal, () => ac.abort()))
      .then(() => undefined, (x: unknown) => x as { code?: string });
    await new Promise((r) => setTimeout(r, 3000)); // the DELETE is best effort, not awaited by the run
    console.log(`live: cancel code=${e?.code} calls=${calls.join(" | ")}`);
    expect(e?.code).toBe("cancelled");
    expect(calls.some((c) => /^DELETE \/background-jobs\/<id> 200$/.test(c))).toBe(true);
  });

  it("balance after", async () => console.log(`live: balance ${(await p.verify!({ signal: AbortSignal.timeout(30_000), fetch }))?.summary}; reported $${spent.toFixed(4)}`));
});
