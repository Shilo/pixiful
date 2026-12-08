/**
 * Enhance prompt: the runtime's guard, capture and clean-up of the rewrite, and each built-in provider's
 * request and reply (PixelLab's enhancers, OpenAI Responses, Gemini generateContent). Every call is faked.
 */
import { describe, expect, it, vi } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { PixelDocument, rgba, Selection } from "../../src/core/index.js";
import { AiRuntime, cleanEnhanced, enhanceFor, fitWords, type AiStartParams } from "../../src/ai/ai-runtime.js";
import { wholeWords } from "../../src/ai/ai-captions.js";
import { createCodec } from "../../src/ai/ai-codec.js";
import { AiError } from "../../src/ai/ai-http.js";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import { enhanceBody, enhancedText, enhanceSize, sideBySideFrames } from "../../src/ai/providers/pixellab-util.js";
import { createOpenAiProvider } from "../../src/ai/providers/openai.js";
import { ENHANCE_MODELS, responseRefusal, responseText } from "../../src/ai/providers/openai-util.js";
import { createGeminiProvider } from "../../src/ai/providers/gemini.js";
import { enhanceInstruction } from "../../src/ai/ai-shared.js";
import type { AiActionInfo, AiActivity, AiModelInfo, AiRequest } from "../../src/ai/types.js";
import { fakeProvider, pixelModel, solid } from "./fixtures/ai/fake-provider.js";
import { KEY, context, fakeFetch, json, leaks, queue, raster, readFake } from "./fixtures/ai/harness.js";

const BLUE = rgba(0, 0, 255);
const codec = createCodec({ encodePng: async () => new Blob([]), decodeImage: async () => solid(1, 1, [0, 0, 0, 255]) });
const enhancing: AiModelInfo = { ...pixelModel, maxPromptLength: 60, enhance: { costHint: "Under 1¢" } };
const animate: AiActionInfo = { id: "animate", label: "Make it move", input: "image", prompt: "required", output: "frames", enhance: {}, pictures: { max: 1, use: "the last frame" } };
const reduce: AiActionInfo = { id: "reduce", label: "Reduce colors", input: "image", prompt: "optional", output: "image" };

function setup(script: Parameters<typeof fakeProvider>[0] = { enhance: (r) => ({ prompt: `${r.prompt}, detailed`, cost: { usd: 0.0005 } }) }) {
  const fake = fakeProvider({ models: [{ ...enhancing, actions: [animate, reduce] }], ...script });
  const ed = new Editor(new PixelDocument({ width: 16, height: 16, palette: [BLUE] }));
  const keys = new Map([["fake", KEY]]);
  const activity: AiActivity[] = [];
  const rt = new AiRuntime({
    editor: ed, codec, fetch: vi.fn() as unknown as typeof fetch,
    options: { providers: [fake.definition], storage: { getKey: (id) => keys.get(id) ?? null, setKey: () => {}, removeKey: () => {} }, onActivity: (e) => activity.push(e) },
  });
  const params = (extra: Partial<AiStartParams> = {}): AiStartParams => ({ provider: fake.definition, model: { ...enhancing, actions: [animate, reduce] }, prompt: "a red hat", ...extra });
  return { fake, ed, rt, params, activity };
}

describe("Enhance prompt in the runtime", () => {
  it("knows which providers can enhance, without a network request", async () => {
    expect(await setup().rt.enhancer(setup().fake.definition)).toBe(true);
    const plain = setup({});
    expect(await plain.rt.enhancer(plain.fake.definition)).toBe(false);
  });

  it("sends the request a run would send and answers the rewrite, its cost and nothing else", async () => {
    const { rt, fake, ed, params } = setup();
    ed.doc.cel(ed.activeLayerId, ed.activeFrameId).set(3, 3, BLUE);
    const out = await rt.enhance(params({ attachments: [{ image: solid(4, 4, [1, 2, 3, 255]), note: "this hat" }] })).done;
    expect(out).toEqual({ prompt: "a red hat, detailed", max: expect.any(Number), cost: { usd: 0.0005 } });
    const { req, ctx } = fake.enhances[0]!;
    // The limit the rewrite is asked to keep to.
    expect(ctx.maxLength).toBe(out.max);
    // A layer edit: the layer's pixels go, as a run would send them; no run is made.
    expect(req).toMatchObject({ model: "pixel", prompt: "a red hat", size: { width: 16, height: 16 } });
    expect(req.source?.width).toBe(16);
    expect(ctx.codec).toBeDefined();
    expect(fake.runs).toEqual([]);
    expect(rt.busy).toBe(false);
  });

  it("sends Make it move its first frame and the picture it ends on", async () => {
    const { rt, fake, ed, params } = setup();
    ed.doc.cel(ed.activeLayerId, ed.activeFrameId).set(3, 3, BLUE);
    await rt.enhance(params({ action: animate, prompt: "jump", attachments: [{ image: solid(4, 4, [1, 2, 3, 255]) }] })).done;
    const { req } = fake.enhances[0]!;
    expect(req.action).toBe("animate");
    expect(req.source).toBeDefined();
    expect(req.attachments).toHaveLength(1);
  });

  it("refuses where the model or action doesn't enhance, before any call", async () => {
    const { rt, fake, ed, params } = setup();
    ed.doc.cel(ed.activeLayerId, ed.activeFrameId).set(3, 3, BLUE);
    await expect(rt.enhance(params({ action: reduce, prompt: "fewer" })).done).rejects.toMatchObject({ code: "unsupported" });
    const boxOnly = { ...enhancing, enhance: { scopes: ["create" as const] } };
    ed.setSelection(Selection.rect(16, 16, { x: 2, y: 2, w: 4, h: 4 }));
    await expect(rt.enhance(params({ model: boxOnly })).done).rejects.toMatchObject({ code: "unsupported" });
    await expect(rt.enhance(params({ prompt: "  " })).done).rejects.toMatchObject({ code: "invalid" });
    expect(fake.enhances).toEqual([]);
    expect(enhanceFor(boxOnly, null, "create")).toEqual({ scopes: ["create"] });
    expect(enhanceFor(boxOnly, null, "selection")).toBeUndefined();
    expect(enhanceFor(boxOnly, animate, "selection")).toEqual({});
  });

  it("stops at once and says so; one at a time", async () => {
    const { rt, fake, params } = setup({ enhance: "hang" });
    const h = rt.enhance(params());
    await expect(rt.enhance(params()).done).rejects.toMatchObject({ code: "busy" });
    await vi.waitFor(() => expect(fake.enhances).toHaveLength(1));
    h.stop();
    await expect(h.done).rejects.toMatchObject({ code: "cancelled" });
    expect(fake.enhances[0]!.ctx.signal.aborted).toBe(true);
    // Free again.
    const again = rt.enhance(params());
    again.stop();
    await expect(again.done).rejects.toMatchObject({ code: "cancelled" });
  });

  it("Stop and the timeout settle even when the provider or its connect never answers", async () => {
    vi.useFakeTimers();
    try {
      const deaf = setup({ enhance: "deaf" });
      const h = deaf.rt.enhance(deaf.params());
      await vi.waitFor(() => expect(deaf.fake.enhances).toHaveLength(1));
      h.stop();
      await expect(h.done).rejects.toMatchObject({ code: "cancelled" });
      // Free again at once.
      const late = deaf.rt.enhance(deaf.params());
      await vi.waitFor(() => expect(deaf.fake.enhances).toHaveLength(2));
      vi.advanceTimersByTime(60_000);
      await expect(late.done).rejects.toMatchObject({ code: "timeout" });
      const stuck = setup();
      (stuck.fake.definition as unknown as { connect: () => Promise<never> }).connect = () => new Promise<never>(() => {});
      const c = stuck.rt.enhance(stuck.params());
      c.stop();
      await expect(c.done).rejects.toMatchObject({ code: "cancelled" });
      expect(stuck.fake.enhances).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells onActivity, marked as an enhance, with its cost", async () => {
    const ok = setup();
    await ok.rt.enhance(ok.params()).done;
    expect(ok.activity.map((e) => [e.type, "enhance" in e && e.enhance])).toEqual([["start", true], ["result", true]]);
    expect(ok.activity[1]).toMatchObject({ images: 0, cost: { usd: 0.0005 } });
    const off = setup({ enhance: "hang" });
    const h = off.rt.enhance(off.params());
    h.stop();
    await h.done.catch(() => {});
    expect(off.activity.map((e) => e.type)).toEqual(["start", "cancel"]);
  });

  it("a bad answer speaks of words, keeping the provider's own sentence", async () => {
    const empty = setup({ enhance: () => ({ prompt: "" }) });
    await expect(empty.rt.enhance(empty.params()).done).rejects.toMatchObject({ code: "bad-response", message: "Fake didn't send back usable words. Try again." });
    const said = setup({ enhance: () => { throw new AiError("bad-response", "Fake ran out of room before it finished the words.", { detail: "MAX_TOKENS" }); } });
    await expect(said.rt.enhance(said.params()).done).rejects.toMatchObject({ code: "bad-response", message: "Fake ran out of room before it finished the words.", detail: "MAX_TOKENS" });
  });

  it("classifies a provider's failure, with the key redacted", async () => {
    const { rt, params } = setup({ enhance: () => { throw new AiError("quota", "", { detail: `no credit for ${KEY}` }); } });
    const e = await rt.enhance(params()).done.catch((x) => x);
    expect(e.code).toBe("quota");
    expect(leaks([e.message, e.detail])).toEqual([]);
  });

  it("answers bad-response for an empty rewrite, and trims a long one to the limit, keeping the whole rewrite", async () => {
    const empty = setup({ enhance: () => ({ prompt: " \n " }) });
    await expect(empty.rt.enhance(empty.params()).done).rejects.toMatchObject({ code: "bad-response" });
    const full = "A tall hat. With a feather and a band of gold thread around the brim.";
    const long = setup({ enhance: () => ({ prompt: full }) });
    // Cut at a word (a sentence end this early would drop most of it).
    expect(await long.rt.enhance(long.params()).done).toEqual({ prompt: "A tall hat. With a feather and a band of gold thread around", full, max: 60 });
    // The field's own limit, when lower.
    const low = setup({ enhance: () => ({ prompt: full }) });
    expect((await low.rt.enhance(low.params(), { max: 30 }).done).prompt).toBe("A tall hat. With a feather and");
  });

  it("trims at the last sentence, else the last clause, else the last word; never inside a word", () => {
    expect(fitWords("short", 10)).toBe("short");
    expect(fitWords("One two three. Four five six seven eight.", 26)).toBe("One two three.");
    expect(fitWords("A knight in silver plate, a red cape, holding a sword", 40)).toBe("A knight in silver plate, a red cape");
    expect(fitWords("A knight in silver plate — holding a long sword", 34)).toBe("A knight in silver plate");
    expect(fitWords("A knight in silver plate holding a sword", 22)).toBe("A knight in silver");
    expect(fitWords("Supercalifragilistic", 10)).toBe("Supercalif");
  });

  it("never splits a character, and knows CJK sentence and clause marks", () => {
    // A long word (or text without spaces) is cut at a whole character, never half a surrogate pair or emoji.
    expect(fitWords("🐉🐉🐉🐉🐉", 5)).toBe("🐉🐉");
    expect(fitWords("👩‍🚀👩‍🚀", 6)).toBe("👩‍🚀");
    expect(fitWords("一个骑士。穿着银色盔甲，手持长剑", 10)).toBe("一个骑士。");
    expect(fitWords("一个穿着银色盔甲的骑士，手持长剑和盾牌", 14)).toBe("一个穿着银色盔甲的骑士");
  });

  it("keeps only the whole sentences, or clauses, of a reply cut off by its limit", () => {
    expect(wholeWords("A knight in plate. He holds a sw")).toBe("A knight in plate.");
    expect(wholeWords("A knight in silver plate, holding a sw")).toBe("A knight in silver plate");
    expect(wholeWords("A knight in plate.")).toBe("A knight in plate.");
    expect(wholeWords("A knight in silv")).toBe("");
  });

  it("cleans the rewrite to one line the field takes", () => {
    expect(cleanEnhanced('"A **red** hat,\nwith a feather."')).toBe("A red hat, with a feather.");
    expect(cleanEnhanced("Prompt: a knight")).toBe("a knight");
    expect(cleanEnhanced(42)).toBe("");
    // Quotes inside the words stay.
    expect(cleanEnhanced('a sign that says "hi"')).toBe('a sign that says "hi"');
  });
});

// ───────── PixelLab ─────────

const PL = "https://api.pixellab.ai/v2";
const plReq = (over: Partial<AiRequest> = {}): AiRequest => ({ model: "pixel-art", prompt: "a knight", size: { width: 64, height: 64 }, background: "transparent", count: 1, ...over });
const png = async (r: { width: number; height: number }) => `png${r.width}x${r.height}`;

describe("PixelLab Enhance prompt", () => {
  it("declares it on every tier for its own requests, Make it move, Edit all frames and Fill in between", async () => {
    const models = await createPixelLabProvider(KEY).models({ signal: new AbortController().signal, fetch });
    for (const m of models) {
      expect(m.enhance?.costHint).toBe("under 0.1¢");
      expect(m.actions?.filter((a) => a.enhance).map((a) => a.id).sort()).toEqual(["animate", "edit-frames", "fill-between"]);
      expect(m.actions?.find((a) => a.id === "animate")?.enhance?.costHint).toBe("about 0.1¢");
    }
  });

  it("creates: the Pixen enhancer with the size, background and only the style the person set", async () => {
    const b = await enhanceBody(plReq({ options: { outline: "lineless", detail: "", view: "side" } }), 500, png);
    expect(b).toEqual({
      path: "enhance-pixen-prompt", field: "enhanced_prompt",
      body: { description: "a knight", image_size: { width: 64, height: 64 }, no_background: true, outline: "lineless", view: "side" },
    });
    // No facing unless set: the enhancer would invent one.
    expect((await enhanceBody(plReq({ background: "opaque" }), 500, png)).body).toEqual({ description: "a knight", image_size: { width: 64, height: 64 }, no_background: false });
    expect(enhanceSize({ width: 20, height: 10 })).toEqual({ width: 20, height: 20 });
    expect(enhanceSize({ width: 792, height: 688 })).toEqual({ width: 548, height: 476 });
  });

  it("changes art (a layer, a box, Edit all frames): image-to-text shown the art, asked for the change only", async () => {
    const b = await enhanceBody(plReq({ prompt: "add a red hat", source: raster(64, 64), options: { outline: "lineless" } }), 500, png);
    expect(b).toMatchObject({ path: "image-to-text", field: "text", body: { image: { type: "base64", base64: "png64x64", format: "png" } } });
    const ask = b.body.prompt as string;
    expect(ask).toContain('this pixel art: "add a red hat"');
    expect(ask).toContain("Describe only the change");
    // Capped below image-to-text's own limit, whatever the field takes.
    expect(ask).toContain("At most 450 characters");
    expect(((await enhanceBody(plReq({ source: raster(8, 8), mask: { width: 8, height: 8, data: new Uint8Array(64) } }), 300, png)).body.prompt as string)).toMatch(/selected area.*At most 300 characters/);
    // Quotes in the words can't end the quoted words early.
    expect(((await enhanceBody(plReq({ prompt: 'say "hi"', source: raster(8, 8) }), 500, png)).body.prompt as string)).toContain('"say \\"hi\\""');
    const frames = await enhanceBody(plReq({ action: "edit-frames", frames: [raster(8, 8), raster(12, 12)], current: 1 }), 500, png);
    expect(frames.body.image).toMatchObject({ base64: "png12x12" });
  });

  it("Fill in between: image-to-text shown both frames side by side", async () => {
    const b = await enhanceBody(plReq({ action: "fill-between", prompt: "swings the sword", frames: [raster(16, 8), raster(16, 8)] }), 500, png);
    expect(b).toMatchObject({ path: "image-to-text", field: "text", body: { image: { base64: "png32x8" } } });
    expect(b.body.prompt).toMatch(/first on the left, the last on the right.*"swings the sword".*At most 450 characters/);
    const a = raster(2, 1), z = raster(2, 1);
    a.data.fill(1);
    z.data.fill(2);
    const both = sideBySideFrames(a, z);
    expect([both.width, both.height]).toEqual([4, 1]);
    expect([...both.data.slice(0, 8)].every((v) => v === 1) && [...both.data.slice(8)].every((v) => v === 2)).toBe(true);
  });

  it("reads the words: a transparent create loses the Pixen enhancer's background clause", () => {
    expect(enhancedText({ enhanced_prompt: "A knight in silver plate, on a solid color background." }, "enhanced_prompt")).toBe("A knight in silver plate.");
    expect(enhancedText({ enhanced_prompt: "A knight against a plain white background" }, "enhanced_prompt")).toBe("A knight.");
    expect(enhancedText({ text: " Add a red hat. " }, "text")).toBe("Add a red hat.");
    expect(enhancedText({ text: 5 }, "text")).toBe("");
  });

  it("Make it move: the animation enhancer with its first frame, the end pose and the engine of the tier", async () => {
    const fast = await enhanceBody(plReq({ action: "animate", prompt: "jump", source: raster(48, 40), options: { frames: 9 } }), 1000, png);
    expect(fast).toEqual({ path: "enhance-animation-v3-prompt", field: "enhanced_prompt", body: { first_frame: { type: "base64", base64: "png48x40", format: "png" }, action: "jump", engine: "v3", frame_count: 10 } });
    const best = await enhanceBody(plReq({ model: "pixel-art-pro", action: "animate", prompt: "x".repeat(900), source: raster(48, 40), attachments: [{ image: raster(8, 8) }] }), 1000, png);
    expect(best.body).toMatchObject({ last_frame: { base64: "png64x64" }, engine: "pixminimax", frame_count: 16 });
    expect((best.body.action as string).length).toBe(500);
  });

  it("posts once and answers the words and PixelLab's usage", async () => {
    const f = fakeFetch(queue(json(200, { enhanced_prompt: "A knight in silver plate.", usage: { type: "usd", usd: 0.0003 } })));
    const { ctx: run } = context(f);
    const ctx = { ...run, maxLength: 500 };
    const out = await createPixelLabProvider(KEY).enhance!(plReq(), ctx);
    expect(out).toEqual({ prompt: "A knight in silver plate.", cost: { usd: 0.0003 } });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.url).toBe(`${PL}/enhance-pixen-prompt`);
    expect(f.calls[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect((f.calls[0]!.body as { enhance_prompt?: unknown }).enhance_prompt).toBeUndefined();
  });

  it("asks image-to-text for an edit and reads its text", async () => {
    const f = fakeFetch(queue(json(200, { text: "Add a red hat on top of the grey head.", usage: { type: "usd", usd: 0.00035 } })));
    const { ctx: run } = context(f);
    const out = await createPixelLabProvider(KEY).enhance!(plReq({ prompt: "add a red hat", source: raster(16, 16) }), { ...run, maxLength: 200 });
    expect(out).toEqual({ prompt: "Add a red hat on top of the grey head.", cost: { usd: 0.00035 } });
    expect(f.calls[0]!.url).toBe(`${PL}/image-to-text`);
    expect((f.calls[0]!.body as { prompt: string }).prompt).toContain("At most 200 characters");
  });

  it("sends Make it move's first frame through the codec; refuses other actions before any call", async () => {
    const f = fakeFetch(queue(json(200, { enhanced_prompt: "Crouches, leaps, lands." })));
    const { ctx: run } = context(f);
    const ctx = { ...run, maxLength: 500 };
    const pl = createPixelLabProvider(KEY);
    await pl.enhance!(plReq({ action: "animate", prompt: "jump", source: raster(32, 32) }), ctx);
    const body = f.calls[0]!.body as { first_frame: { base64: string } };
    expect(readFake(body.first_frame.base64)).toMatchObject({ png: { width: 32, height: 32 } });
    await expect(pl.enhance!(plReq({ action: "resize", source: raster(32, 32) }), ctx)).rejects.toMatchObject({ code: "unsupported" });
    expect(f.calls).toHaveLength(1);
  });

  it("an empty answer is a bad response; a refusal of the plan says PixelLab's words", async () => {
    const f = fakeFetch(queue(json(200, { enhanced_prompt: "" }), json(402, { detail: "Not enough credits" })));
    const { ctx: run } = context(f);
    const ctx = { ...run, maxLength: 500 };
    const pl = createPixelLabProvider(KEY);
    await expect(pl.enhance!(plReq(), ctx)).rejects.toMatchObject({ code: "bad-response" });
    await expect(pl.enhance!(plReq(), ctx)).rejects.toMatchObject({ code: "quota", message: "Not enough credits" });
  });
});

// ───────── OpenAI ─────────

const oaReq = (over: Partial<AiRequest> = {}): AiRequest => ({ model: "gpt-image-2", prompt: "a red potion", size: { width: 32, height: 32 }, background: "transparent", count: 1, ...over });
const reply = (text: string) => json(200, { status: "completed", output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text }] }], usage: { total_tokens: 210 } });

describe("OpenAI Enhance prompt", () => {
  it("one Responses call to the small text model, with the instruction and no stored response", async () => {
    const f = fakeFetch(queue(reply("A small round red potion bottle.")));
    const { ctx: run } = context(f);
    const ctx = { ...run, maxLength: 500 };
    const out = await createOpenAiProvider(KEY).enhance!(oaReq(), ctx);
    expect(out).toEqual({ prompt: "A small round red potion bottle.", cost: { units: { amount: 210, unit: "tokens" }, note: "Billed by OpenAI" } });
    const c = f.calls[0]!;
    expect(c.url).toBe("https://api.openai.com/v1/responses");
    expect(c.headers.authorization).toBe(`Bearer ${KEY}`);
    const body = c.body as { model: string; instructions: string; input: { content: { type: string; text?: string }[] }[]; reasoning: unknown; store: boolean; max_output_tokens: number };
    expect(body.model).toBe(ENHANCE_MODELS[0]);
    expect(body).toMatchObject({ reasoning: { effort: "none" }, store: false });
    expect(body.max_output_tokens).toBeGreaterThan(200);
    expect(body.input[0]!.content).toEqual([{ type: "input_text", text: "a red potion" }]);
    expect(body.instructions).toContain("32×32 pixel-art sprite on a transparent background");
    expect(body.instructions).toContain("at most 400 characters");
    expect(body.instructions).toContain("Keep it brief");
  });

  it("an edit sends the art and asks for the change only", async () => {
    const f = fakeFetch(queue(reply("A feathered red hat on the head.")));
    const { ctx: run } = context(f);
    const ctx = { ...run, maxLength: 500 };
    await createOpenAiProvider(KEY).enhance!(oaReq({ prompt: "add a hat", source: raster(16, 16) }), ctx);
    const body = f.calls[0]!.body as { instructions: string; input: { content: { type: string; image_url?: string; detail?: string }[] }[] };
    expect(body.instructions).toContain("describe only the change to make");
    const img = body.input[0]!.content[1]!;
    expect(img).toMatchObject({ type: "input_image", detail: "low" });
    expect(img.image_url).toMatch(/^data:image\/png;base64,/);
  });

  it("tries the next model when the key can't use one; other failures are not retried", async () => {
    const f = fakeFetch(queue(json(404, { error: { code: "model_not_found", message: "no" } }), reply("ok words")));
    const { ctx: run } = context(f);
    const ctx = { ...run, maxLength: 500 };
    expect((await createOpenAiProvider(KEY).enhance!(oaReq(), ctx)).prompt).toBe("ok words");
    expect(f.calls.map((c) => (c.body as { model: string }).model)).toEqual([...ENHANCE_MODELS]);
    const g = fakeFetch(queue(json(429, { error: { message: "slow down" } })));
    await expect(createOpenAiProvider(KEY).enhance!(oaReq(), { ...context(g).ctx, maxLength: 500 })).rejects.toMatchObject({ code: "rate-limit" });
    expect(g.calls).toHaveLength(1);
  });

  it("tries the next model when the project may not use one (403 model_not_found)", async () => {
    const f = fakeFetch(queue(json(403, { error: { code: "model_not_found", message: "Project does not have access to model gpt-6-luna" } }), reply("ok words")));
    expect((await createOpenAiProvider(KEY).enhance!(oaReq(), { ...context(f).ctx, maxLength: 500 })).prompt).toBe("ok words");
    expect(f.calls.map((c) => (c.body as { model: string }).model)).toEqual([...ENHANCE_MODELS]);
  });

  it("a reply cut off by its limit keeps its whole sentences, else says it ran out of room", async () => {
    const cut = (text: string) => json(200, { status: "incomplete", output: [{ type: "message", content: [{ type: "output_text", text }] }] });
    const f = fakeFetch(queue(cut("A red potion bottle. With a cork and a gold la"), cut("A red potion bott")));
    const p = createOpenAiProvider(KEY);
    expect((await p.enhance!(oaReq(), { ...context(f).ctx, maxLength: 500 })).prompt).toBe("A red potion bottle.");
    await expect(p.enhance!(oaReq(), { ...context(f).ctx, maxLength: 500 })).rejects.toMatchObject({ code: "bad-response", message: "OpenAI ran out of room before it finished the words." });
  });

  it("says when the model declined, in its own words", async () => {
    const no = json(200, { status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "I can't help with that." }] }] });
    expect(responseRefusal({ output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] })).toBe("no");
    const e = await createOpenAiProvider(KEY).enhance!(oaReq(), { ...context(fakeFetch(queue(no))).ctx, maxLength: 500 }).catch((x) => x);
    expect(e).toMatchObject({ code: "refused", message: "OpenAI wouldn't rewrite these words.", detail: "I can't help with that." });
  });

  it("reads output_text, and refuses an answer without text", async () => {
    expect(responseText({ output_text: " hi " })).toBe("hi");
    const f = fakeFetch(queue(json(200, { status: "incomplete", output: [] })));
    await expect(createOpenAiProvider(KEY).enhance!(oaReq(), { ...context(f).ctx, maxLength: 500 })).rejects.toMatchObject({ code: "bad-response" });
  });

  it("a compatible service (baseURL) has no Enhance prompt", async () => {
    expect(createOpenAiProvider(null, { baseURL: "http://localhost:9000/v1" }).enhance).toBeUndefined();
    const models = await createOpenAiProvider(KEY).models({ signal: new AbortController().signal, fetch: fakeFetch(queue(json(200, { data: [{ id: "gpt-image-2" }] }))) });
    expect(models[0]!.enhance).toBeDefined();
    expect(models[0]!.actions?.[0]?.enhance).toBeDefined();
  });
});

// ───────── Gemini ─────────

const GEM = "https://generativelanguage.googleapis.com/v1beta";
const gReq = (over: Partial<AiRequest> = {}): AiRequest => ({ model: "gemini-3.1-flash-image", prompt: "walk", size: { width: 32, height: 32 }, background: "transparent", count: 1, ...over });
const gReply = (text: string) => json(200, { candidates: [{ content: { parts: [{ text: "thinking…", thought: true }, { text }] }, finishReason: "STOP" }], usageMetadata: { totalTokenCount: 300 } });

describe("Gemini Enhance prompt", () => {
  it("one generateContent call to the small text model, the key in a header", async () => {
    const f = fakeFetch(queue(gReply("Steps forward, left foot first.")));
    const { ctx: run } = context(f);
    const ctx = { ...run, maxLength: 500 };
    const out = await createGeminiProvider(KEY).enhance!(gReq({ action: "fill-between", frames: [raster(32, 32), raster(32, 32)] }), ctx);
    expect(out).toEqual({ prompt: "Steps forward, left foot first.", cost: { units: { amount: 300, unit: "tokens" }, note: "Billed by Google" } });
    const c = f.calls[0]!;
    expect(c.url).toBe(`${GEM}/models/gemini-3.1-flash-lite:generateContent`);
    expect(c.url).not.toContain("key=");
    expect(c.headers["x-goog-api-key"]).toBe(KEY);
    const body = c.body as { systemInstruction: { parts: { text: string }[] }; contents: { parts: object[] }[]; generationConfig: { responseMimeType: string; mediaResolution?: string; thinkingConfig?: unknown } };
    expect(body.systemInstruction.parts[0]!.text).toContain("describe how the subject moves between them");
    // The words, then the first frame and the end.
    expect(body.contents[0]!.parts).toHaveLength(3);
    expect(body.generationConfig.responseMimeType).toBe("text/plain");
    // Pictures at low resolution: a fraction of the tokens.
    expect(body.generationConfig.mediaResolution).toBe("MEDIA_RESOLUTION_LOW");
    // No thinking setting: minimal is the default on Flash-Lite.
    expect(body.generationConfig.thinkingConfig).toBeUndefined();
  });

  it("tries the next model on 404, and a blocked prompt is refused", async () => {
    const f = fakeFetch(queue(json(404, { error: { status: "NOT_FOUND" } }), gReply("ok")));
    expect((await createGeminiProvider(KEY).enhance!(gReq(), { ...context(f).ctx, maxLength: 500 })).prompt).toBe("ok");
    expect(f.calls[1]!.url).toBe(`${GEM}/models/gemini-3.5-flash-lite:generateContent`);
    // Words only: no media resolution.
    expect((f.calls[1]!.body as { generationConfig: object }).generationConfig).not.toHaveProperty("mediaResolution");
    const g = fakeFetch(queue(json(200, { promptFeedback: { blockReason: "SAFETY" } })));
    await expect(createGeminiProvider(KEY).enhance!(gReq(), { ...context(g).ctx, maxLength: 500 })).rejects.toMatchObject({ code: "refused", message: "Gemini wouldn't rewrite these words." });
    const part = fakeFetch(queue(json(200, { candidates: [{ content: { parts: [{ text: "Steps forward. Then the left fo" }] }, finishReason: "MAX_TOKENS" }] })));
    expect((await createGeminiProvider(KEY).enhance!(gReq(), { ...context(part).ctx, maxLength: 500 })).prompt).toBe("Steps forward.");
    const cut = fakeFetch(queue(json(200, { candidates: [{ content: { parts: [{ text: "Steps forw" }] }, finishReason: "MAX_TOKENS" }] })));
    await expect(createGeminiProvider(KEY).enhance!(gReq(), { ...context(cut).ctx, maxLength: 500 })).rejects.toMatchObject({ code: "bad-response", message: expect.stringContaining("ran out of room") });
  });
});

describe("the text-model instruction", () => {
  it("names the captions so the rewrite doesn't repeat them, and a box edit as a box", () => {
    const t = enhanceInstruction(oaReq({ source: raster(8, 8), mask: { width: 8, height: 8, data: new Uint8Array(64) }, attachments: [{ image: raster(2, 2), note: "the sword" }] }), 1000);
    expect(t).toContain("inside a selected area");
    expect(t).toContain("don't repeat them): the sword.");
    expect(t).toContain("no Markdown");
  });
});
