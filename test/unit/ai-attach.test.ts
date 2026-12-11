import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { PixelDocument, rgba, Selection } from "../../src/core/index.js";
import { AiRuntime } from "../../src/ai/ai-runtime.js";
import { createCodec } from "../../src/ai/ai-codec.js";
import { actionPictures, attachFor, attachMax, attachRoles, NOT_USED, pickEffort, picturesWhy, planPictures } from "../../src/ai/ai-attach.js";
import { runParts } from "../../src/ai/ai-parts.js";
import { FILL_BETWEEN } from "../../src/ai/ai-shared.js";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import { fitted, inside, sideBySide } from "../../src/ai/providers/pixellab-util.js";
import { createOpenAiProvider } from "../../src/ai/providers/openai.js";
import { createGeminiProvider } from "../../src/ai/providers/gemini.js";
import { fitPicture } from "../../src/ui/ai/ai-pics.js";
import { CAPTION_MAX, caption, withCaptions } from "../../src/ai/ai-captions.js";
import type { AiActivity, AiAttachment, AiModelInfo, AiRaster, AiRequest, AiScope, AiStorage } from "../../src/ai/types.js";
import { KEY, context, fakeFetch, fullMask, json, pngHeader, queue, raster, readFake, settle, type Call } from "./fixtures/ai/harness.js";
import { POTION_32, STAR_32 } from "./fixtures/ai/samples.js";
import { fakeProvider, pixelModel, solid } from "./fixtures/ai/fake-provider.js";

const pic = (w = 40, h = 40): AiAttachment => ({ image: raster(w, h) });
const pics = (n: number) => Array.from({ length: n }, (_, i) => pic(40 + i * 4, 40));
const signal = new AbortController().signal;
const body = (c: Call | undefined) => c?.body as Record<string, any>;
const path = (c: Call | undefined, base: string) => c?.url.replace(base, "");

// ───────── which pictures a request sends ─────────

describe("attachment capability", () => {
  const model = (attachments?: AiModelInfo["attachments"]): AiModelInfo => ({ ...pixelModel, ...(attachments && { attachments }) });

  it("reads the per-kind maximum from the model only; a model without it takes none", () => {
    expect(attachMax(model(), "create")).toBe(0);
    const m = model({ max: { create: 4, layer: 1 } });
    expect([attachMax(m, "create"), attachMax(m, "layer"), attachMax(m, "selection"), attachMax(m, undefined)]).toEqual([4, 1, 0, 0]);
    expect(attachMax(model({ max: { create: -2 } } as never), "create")).toBe(0);
    expect(attachMax(model({ max: { create: 99 } }), "create")).toBe(16);
    expect(attachMax(model({ max: "x" } as never), "create")).toBe(0);
  });

  it("an empty prompt reads the wordless maximum where the model has one", () => {
    const m = model({ max: { create: 1 }, wordless: { layer: 1 } });
    expect([attachMax(m, "layer"), attachMax(m, "layer", false), attachMax(m, "create", false)]).toEqual([0, 1, 1]);
  });

  it("keeps looks and content pictures up to each cap, saying why the rest stay home", () => {
    const m = model({ max: { create: 5 }, roles: { scopes: ["create"], look: 1, content: 4 } });
    const list: AiAttachment[] = [pic(), pic(), { ...pic(), role: "content" }, ...Array.from({ length: 4 }, () => ({ ...pic(), role: "content" as const }))];
    const plan = planPictures(m, "create", true, list);
    expect(plan.sent.map((a) => a.role)).toEqual(["look", "content", "content", "content", "content"]);
    expect(plan.why).toEqual(["", "Only 1 look is used here.", "", "", "", "", "Only 4 content pictures are used here."]);
    expect(plan.all).toBe(false);
    expect(attachRoles(m, "create")).toBe(true);
    expect(attachRoles(m, "layer")).toBe(false);
    expect(attachFor(m, "layer", true, list)).toEqual([]);
  });

  it("a model without roles sends the first max, unmarked", () => {
    const m = model({ max: { create: 2, layer: 2 }, note: "Not here." });
    const plan = planPictures(m, "layer", true, [{ ...pic(), role: "content" }, pic(), pic()]);
    expect(plan.sent.map((a) => a.role)).toEqual([undefined, undefined]);
    expect(plan.why).toEqual(["", "", "Only the first 2 are used here."]);
    expect(planPictures(m, "selection", true, [pic()]).why).toEqual(["Not here."]);
    expect(planPictures(model(), "create", true, [pic()]).why).toEqual(["This model can't use pictures."]);
  });
});

// ───────── matching the effort to the pictures ─────────

describe("effort switching", () => {
  const efforts = createPixelLabProvider(KEY).models({ signal, fetch }) as readonly AiModelInfo[];
  const [fast, better, best] = efforts as [AiModelInfo, AiModelInfo, AiModelInfo];
  const look = pic();
  const content: AiAttachment = { ...pic(), role: "content" };
  const pick = (chosen: AiModelInfo, kind: AiScope, list: AiAttachment[], words = true, fits?: (m: AiModelInfo) => boolean) => {
    const r = pickEffort(efforts, chosen, kind, words, list, fits);
    return { model: r.model.id, refused: r.refused?.id };
  };

  it("keeps the chosen effort with no pictures, or when it uses them all", () => {
    expect(pick(fast, "create", [])).toEqual({ model: fast.id, refused: undefined });
    expect(pick(better, "create", [look])).toEqual({ model: better.id, refused: undefined });
    expect(pick(best, "create", [look, content, content])).toEqual({ model: best.id, refused: undefined });
  });

  it("moves up to the lowest effort that uses them all, never down", () => {
    expect(pick(fast, "create", [look]).model).toBe(better.id);
    expect(pick(fast, "create", [content]).model).toBe(best.id);
    expect(pick(better, "create", [content, content]).model).toBe(best.id);
    expect(pick(better, "create", [look, look]).model).toBe(better.id);
    // Best can't restyle a layer without words, and Better is lower: Best stays.
    expect(pick(best, "layer", [look], false).model).toBe(best.id);
  });

  it("an edit with one picture moves to Better, with more to Best; without words to Better", () => {
    for (const kind of ["layer", "selection"] as const) {
      expect(pick(fast, kind, [look]).model).toBe(better.id);
      expect(pick(fast, kind, [look, content]).model).toBe(best.id);
      expect(pick(better, kind, [look, content, content, content]).model).toBe(best.id);
    }
    // Without words Better still takes one: a restyle on a layer, the picture as inpaint context on a box.
    expect(pick(fast, "layer", [look], false).model).toBe(better.id);
    expect(pick(fast, "selection", [look], false).model).toBe(better.id);
  });

  it("removing the pictures or a box that can't use them restores the chosen effort (it is recomputed from it)", () => {
    expect(pick(better, "create", [content]).model).toBe(best.id);
    expect(pick(better, "create", []).model).toBe(better.id);
    expect(pick(better, "selection", [content, content], false).model).toBe(better.id);
  });

  it("refuses an effort the canvas is too big for, keeping the chosen one", () => {
    expect(pick(fast, "create", [look], true, (m) => m !== better)).toEqual({ model: best.id, refused: undefined });
    expect(pick(fast, "create", [content], true, (m) => m !== best)).toEqual({ model: fast.id, refused: best.id });
  });

  it("disables an effort that can't use the pictures only when another can, with one short reason", () => {
    const why = (m: AiModelInfo, kind: AiScope, list: AiAttachment[], words = true) => picturesWhy(efforts, m, kind, words, list);
    expect(why(fast, "create", [look])).toBe(`${fast.label} can't use pictures.`);
    expect(why(better, "create", [content, content])).toBe(`${better.label} uses 1 picture as a look.`);
    expect(why(best, "create", [content, content])).toBeNull();
    expect(why(fast, "layer", [look])).toBe(planPictures(fast, "layer", true, [look]).why[0]);
    expect(why(fast, "selection", [look], false)).toBe(planPictures(fast, "selection", false, [look]).why[0]);
    expect(why(best, "selection", [look], false)).not.toBeNull();
    expect(why(fast, "create", [])).toBeNull();
    expect(planPictures(fast, "layer", true, [look]).why[0]).toBe(`${fast.label} can't use pictures when changing art. ${better.label} takes one, ${best.label} up to 4.`);
  });

  it("names no model in any reason", () => {
    const text = efforts.map((m) => m.attachments!.note).join(" ");
    expect(text).not.toMatch(/pixen|pro flash|bitforge|pixflux|v2|v3/i);
  });
});

// ───────── the runtime ─────────

describe("runtime", () => {
  const codec = createCodec({ encodePng: async () => new Blob([]), decodeImage: async () => solid(1, 1, [0, 0, 0, 255]) });
  function setup(model: AiModelInfo) {
    const fake = fakeProvider({ models: [model] });
    const ed = new Editor(new PixelDocument({ width: 16, height: 16, palette: [rgba(255, 0, 0)] }));
    const prefs = new Map<string, string | null>();
    const keys = new Map<string, string>([["fake", KEY]]);
    const storage: AiStorage = {
      getKey: (id) => keys.get(id) ?? null, setKey: (id, k) => void keys.set(id, k), removeKey: (id) => void keys.delete(id),
      getPreference: (n) => prefs.get(n) ?? null, setPreference: (n, v) => void prefs.set(n, v),
    };
    const events: AiActivity[] = [];
    const rt = new AiRuntime({ editor: ed, codec, fetch: vi.fn() as never, options: { providers: [fake.definition], storage, onActivity: (e) => void events.push(e) } });
    return { fake, ed, rt, prefs, events };
  }
  const model: AiModelInfo = { ...pixelModel, attachments: { max: { create: 2, layer: 1 }, wordless: { layer: 2 }, roles: { scopes: ["create"], look: 1, content: 1 } } };

  it("sends what the model takes for the request's kind, and nothing with an action", async () => {
    const action = { id: "x", label: "X", input: "image" as const, prompt: "none" as const, output: "image" as const };
    const m = { ...model, actions: [action] };
    const { fake, ed, rt } = setup(m);
    const list: AiAttachment[] = [pic(), { ...pic(), role: "content" }, pic()];
    await rt.start({ provider: fake.definition, model, prompt: "hat", attachments: list }).done;
    expect(fake.runs[0]!.attachments!.map((a) => a.role)).toEqual(["look", "content"]);
    ed.doc.cel(ed.activeLayerId, ed.activeFrameId).set(1, 1, rgba(255, 0, 0));
    await rt.start({ provider: fake.definition, model, prompt: "hat", attachments: list }).done;
    expect(fake.runs[1]!.attachments).toHaveLength(1);
    expect(fake.runs[1]!.attachments![0]!.role).toBeUndefined();
    // No words: the wordless cap, and the prompt may be empty.
    await rt.start({ provider: fake.definition, model, prompt: "", attachments: list }).done;
    expect(fake.runs.at(-1)!.attachments).toHaveLength(2);
    await expect(rt.start({ provider: fake.definition, model, prompt: "" }).done).rejects.toMatchObject({ message: "Describe what you want first." });
    fake.runs.splice(2, 1);
    // Art inside the box: a box edit (over nothing it would be a create).
    ed.doc.cel(ed.activeLayerId, ed.activeFrameId).set(3, 3, rgba(255, 0, 0));
    ed.setSelection(Selection.rect(16, 16, { x: 2, y: 2, w: 4, h: 4 }));
    await rt.start({ provider: fake.definition, model, prompt: "hat", attachments: list }).done;
    expect(fake.runs[2]!.attachments).toBeUndefined();
    ed.deselect();
    await rt.start({ provider: fake.definition, model: m, prompt: "", action, attachments: list }).done;
    expect(fake.runs[3]!.attachments).toBeUndefined();
  });

  it("never saves a picture: not in storage, provenance or the drawing's history", async () => {
    const { fake, ed, rt, prefs, events } = setup(model);
    const marked: AiRaster = { width: 2, height: 1, data: new Uint8ClampedArray([1, 2, 3, 77, 4, 5, 6, 77]) };
    const out = await rt.start({ provider: fake.definition, model, prompt: "hat", attachments: [{ image: marked }] }).done;
    expect(fake.runs[0]!.attachments).toHaveLength(1);
    rt.commit(out, 0);
    const text = JSON.stringify([...prefs.entries(), events]);
    expect(text).not.toMatch(/attach|"77"|1,2,3,77/);
    expect(ed.doc.layers.some((l) => /pic/i.test(l.name))).toBe(false);
  });
});

// ───────── PixelLab ─────────

describe("PixelLab routes with pictures", () => {
  const BASE = "https://api.pixellab.ai/v2";
  const usd = (v: number) => ({ type: "usd", usd: v });
  const sync = () => json(200, { usage: usd(0.01), image: { type: "base64", base64: POTION_32, format: "png" } });
  const submitted = () => json(202, { usage: null, background_job_id: "job-1", status: "processing" });
  const done = () => json(200, { id: "job-1", status: "completed", usage: usd(0.08), last_response: { type: "message_done", images: [{ type: "base64", width: 32, height: 32, base64: STAR_32 }] } });
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  async function run(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
    const f = fakeFetch(queue(...responses));
    const { ctx } = context(f);
    const result = await settle(createPixelLabProvider(KEY).run({ model: "pixel-art", prompt: "hat", size: { width: 32, height: 32 }, background: "transparent", count: 1, ...over }, ctx));
    return { result, calls: f.calls.filter((c) => c.method === "POST") };
  }
  const models = createPixelLabProvider(KEY).models({ signal, fetch }) as readonly AiModelInfo[];
  const max = (id: string, kind: AiScope) => attachMax(models.find((m) => m.id === id), kind);

  it("declares what each effort takes, by request kind", () => {
    expect(["pixel-art", "pixel-art-pro-flash", "pixel-art-pro"].map((id) => [max(id, "create"), max(id, "layer"), max(id, "selection")])).toEqual([[0, 0, 0], [1, 1, 1], [5, 4, 4]]);
    const wordless = (id: string) => attachMax(models.find((m) => m.id === id), "layer", false);
    expect(["pixel-art", "pixel-art-pro-flash", "pixel-art-pro"].map(wordless)).toEqual([0, 1, 0]);
    expect(models.map((m) => m.attachments!.efforts)).toEqual([true, true, true]);
    expect(models.map((m) => m.attachments!.roles && [m.attachments!.roles.look, m.attachments!.roles.content])).toEqual([undefined, [1, 0], [1, { create: 4, layer: 3, selection: 3 }]]);
  });

  it("Fast: Pixen for every kind, the box as a window edit, no picture field", async () => {
    for (const over of [{}, { source: raster(32, 32), mask: fullMask(32, 32) }, { source: raster(32, 32) }]) {
      const { calls } = await run({ ...over, attachments: [pic()] }, sync(), submitted(), done());
      expect(path(calls[0], BASE)).toMatch(/^\/(create-image-pixen|edit-image-pixen)$/);
      expect(path(calls[0], BASE) === "/create-image-pixen").toBe(!("source" in over));
      expect(JSON.stringify(body(calls[0]))).not.toMatch(/style_image|reference_image/);
    }
  });

  it("Better create: one look as style_image { image, size, usage_description }, shrunk to the output", async () => {
    const zero = await run({ model: "pixel-art-pro-flash" }, submitted(), done());
    expect(body(zero.calls[0]).style_image).toBeUndefined();
    const c = await run({ model: "pixel-art-pro-flash", attachments: [{ ...pic(64, 48), role: "look" }] }, submitted(), done());
    expect(path(c.calls[0], BASE)).toBe("/create-image-pro-flash");
    expect(body(c.calls[0]).style_image).toEqual({ image: expect.objectContaining({ type: "base64" }), size: { width: 32, height: 24 }, usage_description: expect.stringMatching(/style/) });
  });

  it("Better layer with words and one picture: edit-image-pro-flash method reference with the description", async () => {
    const e = await run({ model: "pixel-art-pro-flash", source: raster(32, 32), attachments: [{ ...pic(), note: "the crown" }] }, submitted(), done());
    expect(path(e.calls[0], BASE)).toBe("/edit-image-pro-flash");
    expect(body(e.calls[0])).toMatchObject({ method: "reference", reference_image: expect.objectContaining({ type: "base64" }), description: "hat\nPicture: the crown." });
    expect(body(e.calls[0]).mask_image).toBeUndefined();
    // Without a picture the box stays the plain inpaint, the layer the text edit.
    const b = await run({ model: "pixel-art-pro-flash", source: raster(32, 32), mask: fullMask(32, 32) }, submitted(), done());
    expect(path(b.calls[0], BASE)).toBe("/inpaint-image-pro-flash");
    expect(body(b.calls[0]).context_image).toBeUndefined();
    expect(body(b.calls[0]).description).toBe("hat");
    const l = await run({ model: "pixel-art-pro-flash", source: raster(32, 32) }, submitted(), done());
    expect(body(l.calls[0])).toMatchObject({ method: "text", description: "hat" });
  });

  it("Better box with one picture: the inpaint with the picture left of the window as context_image, with or without words", async () => {
    for (const prompt of ["hat", ""]) {
      const e = await run({ model: "pixel-art-pro-flash", prompt, source: raster(32, 32), mask: fullMask(32, 32), attachments: [{ ...pic(16, 8), note: "the crown" }] }, submitted(), done());
      expect(path(e.calls[0], BASE)).toBe("/inpaint-image-pro-flash");
      const b = body(e.calls[0]);
      expect(b).toMatchObject({ mask_image: expect.objectContaining({ type: "base64" }), context_image: expect.objectContaining({ type: "base64" }) });
      // A 16 × 8 picture fit to the 32 px window's height is 64 wide (twice the window, the most): the window sits at x 64.
      expect(b.bounding_box).toEqual({ x: 64, y: 0, width: 32, height: 32 });
      expect(b.description).toMatch(prompt ? /^hat\nPicture: shown on the left of the context image: the crown\.$/ : /^Draw what the picture shows.*\nPicture: shown on the left/);
    }
  });

  it("sideBySide: the picture nearest-neighbor fit beside the window, within 3× the window", () => {
    const pic = { width: 2, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]) };
    const win = { width: 4, height: 4, data: new Uint8ClampedArray(64).fill(9) };
    const { raster: r, box } = sideBySide(pic, win);
    expect([r.width, r.height, box]).toEqual([12, 4, { x: 8, y: 0, width: 4, height: 4 }]);
    // Red on the left half, blue on the right, rows 0–3 (8 × 4, centered vertically).
    expect([...r.data.slice(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...r.data.slice(7 * 4, 8 * 4)]).toEqual([0, 0, 255, 255]);
    expect([...r.data.slice(8 * 4, 9 * 4)]).toEqual([9, 9, 9, 9]);
    const tall = sideBySide({ width: 1, height: 8, data: new Uint8ClampedArray(32).fill(1) }, win);
    expect([tall.raster.width, tall.raster.height]).toEqual([5, 4]);
  });

  it("Better layer without words: a restyle, method reference with the picture and no description", async () => {
    const l = await run({ model: "pixel-art-pro-flash", prompt: "", source: raster(32, 32), attachments: [pic()] }, submitted(), done());
    expect(path(l.calls[0], BASE)).toBe("/edit-image-pro-flash");
    expect(body(l.calls[0])).toMatchObject({ method: "reference", reference_image: expect.objectContaining({ type: "base64" }) });
    expect(body(l.calls[0]).description).toBeUndefined();
  });

  it("Best create: content pictures as reference_images (≤ 4) and one look as style_image, each described", async () => {
    const zero = await run({ model: "pixel-art-pro" }, submitted(), done());
    expect(body(zero.calls[0]).reference_images).toBeUndefined();
    expect(body(zero.calls[0]).style_image).toBeUndefined();
    const look = await run({ model: "pixel-art-pro", attachments: [pic(48, 48)] }, submitted(), done());
    expect(body(look.calls[0]).reference_images).toBeUndefined();
    expect(body(look.calls[0]).style_image).toEqual({ image: expect.objectContaining({ type: "base64" }), size: { width: 48, height: 48 }, usage_description: expect.stringMatching(/style/) });
    const content = (n: number) => pics(n).map((a) => ({ ...a, role: "content" as const }));
    const four = await run({ model: "pixel-art-pro", attachments: [...content(4), pic(48, 48)] }, submitted(), done());
    expect(body(four.calls[0]).reference_images).toHaveLength(4);
    expect(body(four.calls[0]).reference_images[0]).toEqual({ image: expect.objectContaining({ type: "base64" }), size: { width: 40, height: 40 }, usage_description: expect.stringMatching(/subject/) });
    expect(body(four.calls[0]).style_image.size).toEqual({ width: 48, height: 48 });
    // Without pictures its edits stay as they were.
    const plain = await run({ model: "pixel-art-pro", source: raster(32, 32) }, submitted(), done());
    expect(body(plain.calls[0])).toMatchObject({ method: "edit_with_text" });
    const plainBox = await run({ model: "pixel-art-pro", source: raster(32, 32), mask: fullMask(32, 32) }, submitted(), done());
    expect(path(plainBox.calls[0], BASE)).toBe("/inpaint-v3");
  });

  it("Best layer or box with words and one picture: edit-images-v2 edit_with_reference with the description", async () => {
    for (const over of [{}, { mask: fullMask(32, 32) }]) {
      const e = await run({ model: "pixel-art-pro", source: raster(32, 32), ...over, attachments: [pic(48, 40)] }, submitted(), done());
      expect(path(e.calls[0], BASE)).toBe("/edit-images-v2");
      expect(body(e.calls[0])).toMatchObject({ method: "edit_with_reference", description: "hat\nPicture: use the reference picture.", reference_image: { image: expect.objectContaining({ type: "base64" }), width: 48, height: 40 } });
    }
  });

  it("Best layer or box with words and pictures: generate-image-v2, the art first (to keep), then up to 3 pictures and a look", async () => {
    const content = (n: number) => pics(n).map((a) => ({ ...a, role: "content" as const }));
    for (const over of [{}, { mask: fullMask(32, 32) }]) {
      const e = await run({ model: "pixel-art-pro", source: raster(32, 32), ...over, attachments: [...content(4), pic(48, 48)] }, submitted(), done());
      expect(path(e.calls[0], BASE)).toBe("/generate-image-v2");
      const b = body(e.calls[0]);
      expect(b.description).toBe("hat");
      expect(b.reference_images).toHaveLength(4);
      expect(b.reference_images[0]).toEqual({ image: expect.objectContaining({ type: "base64" }), size: { width: 32, height: 32 }, usage_description: expect.stringMatching(/existing art to keep/i) });
      expect(b.reference_images.slice(1).map((r: { usage_description: string }) => r.usage_description)).toEqual(Array(3).fill(expect.stringMatching(/add or change/i)));
      expect(b.style_image.size).toEqual({ width: 48, height: 48 });
      expect(b.mask_image).toBeUndefined();
    }
  });
});

// ───────── OpenAI ─────────

describe("OpenAI with pictures", () => {
  const BASE = "https://api.openai.com/v1";
  const ok = () => json(200, { created: 1, data: [{ b64_json: pngHeader(1024, 1024) }], usage: { total_tokens: 10 } });
  async function run(over: Partial<AiRequest>) {
    const f = fakeFetch(queue(ok()));
    const { ctx } = context(f);
    await createOpenAiProvider(KEY).run({ model: "gpt-image-2.5-flare", prompt: "hat", size: { width: 32, height: 32 }, background: "transparent", count: 1, ...over }, ctx);
    return f.calls[0]!;
  }
  const images = (c: Call) => (c.body as FormData).getAll("image[]") as File[];

  it("takes up to 4 in every kind", async () => {
    const m = (await createOpenAiProvider(KEY, { models: ["gpt-image-2.5-flare"] }).models({ signal, fetch }))[0]!;
    expect(["create", "layer", "selection"].map((k) => attachMax(m, k as AiScope))).toEqual([4, 4, 4]);
  });

  it("a create without pictures stays on /images/generations; with them it goes to /images/edits with only the pictures, no mask", async () => {
    expect(path(await run({}), BASE)).toBe("/images/generations");
    for (const n of [1, 4]) {
      const c = await run({ attachments: pics(n) });
      expect(path(c, BASE)).toBe("/images/edits");
      expect(images(c).map((f) => f.name)).toEqual(Array.from({ length: n }, (_, i) => `picture-${i + 1}.png`));
      expect((c.body as FormData).has("mask")).toBe(false);
    }
  });

  it("an edit sends the source first, then the pictures, and never a mask (core clips a box edit)", async () => {
    for (const n of [0, 1, 4]) {
      const c = await run({ source: raster(32, 32), mask: fullMask(32, 32), attachments: pics(n) });
      expect(path(c, BASE)).toBe("/images/edits");
      expect(images(c).map((f) => f.name)).toEqual(["image.png", ...Array.from({ length: n }, (_, i) => `picture-${i + 1}.png`)]);
      expect((c.body as FormData).has("mask")).toBe(false);
    }
    const layer = await run({ source: raster(32, 32), attachments: pics(1) });
    expect(images(layer)).toHaveLength(2);
    // Scaled up whole like the source, so the model never sees a blur.
    expect(readFake(Buffer.from(await images(layer)[1]!.arrayBuffer()).toString("base64")).png).toMatchObject({ width: 40, height: 40, scale: 25 });
  });
});

// ───────── Gemini ─────────

describe("Gemini with pictures", () => {
  const BASE = "https://generativelanguage.googleapis.com/v1beta";
  async function run(over: Partial<AiRequest>) {
    const f = fakeFetch(queue(json(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: POTION_32 } }] } }] })));
    const { ctx } = context(f);
    await createGeminiProvider(KEY).run({ model: "gemini-2.5-flash-image", prompt: "hat", size: { width: 32, height: 32 }, background: "transparent", count: 1, ...over }, ctx);
    return body(f.calls[0]).contents[0].parts as { text?: string; inlineData?: { data: string } }[];
  }

  it("takes up to 3 in every kind (Nano Banana: 2 beside the art, its cap being 3 images per prompt)", async () => {
    const f = fakeFetch(queue(json(200, { models: [{ name: "models/gemini-nano-banana-3" }, { name: "models/gemini-2.5-flash-image", supportedGenerationMethods: ["generateContent"] }] })));
    const [m, banana] = await createGeminiProvider(KEY).models({ signal, fetch: f });
    expect(["create", "layer", "selection"].map((k) => attachMax(m!, k as AiScope))).toEqual([3, 3, 3]);
    expect(["create", "layer", "selection"].map((k) => attachMax(banana!, k as AiScope))).toEqual([3, 2, 2]);
    expect(path(f.calls[0], BASE)).toMatch(/^\/models/);
  });

  it("sends the text, the source, then each picture as inlineData", async () => {
    const kinds = (parts: Awaited<ReturnType<typeof run>>) => parts.map((p) => (p.text ? "text" : `${readFake(p.inlineData!.data).png!.width}`));
    expect(kinds(await run({}))).toEqual(["text"]);
    expect(kinds(await run({ attachments: pics(1) }))).toEqual(["text", "40"]);
    expect(kinds(await run({ attachments: pics(3) }))).toEqual(["text", "40", "44", "48"]);
    expect(kinds(await run({ source: raster(32, 32), attachments: pics(3) }))).toEqual(["text", "32", "40", "44", "48"]);
  });
});

// ───────── sizing in the browser ─────────

describe("fitPicture", () => {
  const checker = (w: number, h: number, block: number): AiRaster => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(((x / block) ^ (y / block)) & 1 ? [255, 255, 255, 255] : [0, 0, 0, 255], (y * w + x) * 4);
    return { width: w, height: h, data: d };
  };

  it("keeps 64–512 px pictures as they are", () => {
    const r = raster(300, 120);
    expect(fitPicture(r)).toBe(r);
  });

  it("shrinks pixel art drawn at a whole scale by the smallest whole step that fits, nearest neighbor", () => {
    const out = fitPicture(checker(1024, 768, 4));
    expect([out.width, out.height]).toEqual([512, 384]);
    expect([...out.data.slice(0, 4), ...out.data.slice(8, 12)]).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
    const three = fitPicture(checker(1536, 768, 3));
    expect([three.width, three.height]).toEqual([512, 256]);
    expect(new Set(three.data).size).toBe(2);
  });

  it("averages anything else down to 512 on the longer side", () => {
    const out = fitPicture(checker(1000, 500, 1));
    expect([out.width, out.height]).toEqual([512, 256]);
    // Mixed grays, not only the source's black and white.
    expect([...out.data].some((v) => v > 50 && v < 205)).toBe(true);
  });

  it("scales a tiny picture up whole (nearest neighbor) to at least 64 px", () => {
    const out = fitPicture(checker(16, 8, 1));
    expect([out.width, out.height]).toEqual([64, 32]);
    expect([...out.data.slice(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...out.data.slice(16, 20)]).toEqual([255, 255, 255, 255]);
  });

  it.each([1, 4])("samples a detached result from an input offset by %i bytes", (offset) => {
    const input = checker(1024, 512, 2);
    const data = new Uint8ClampedArray(new ArrayBuffer(input.data.length + offset + 4), offset, input.data.length);
    data.set(input.data);
    data.set([7, 11, 13, 0], 0);
    data.set([7, 11, 13, 0], 4);
    data.set([7, 11, 13, 0], 1024 * 4);
    data.set([7, 11, 13, 0], 1024 * 4 + 4);
    const result = fitPicture({ ...input, data });
    expect([result.width, result.height]).toEqual([512, 256]);
    expect([...result.data.subarray(0, 8)]).toEqual([7, 11, 13, 0, 255, 255, 255, 255]);
    result.data.fill(0);
    expect([...data.subarray(0, 4)]).toEqual([7, 11, 13, 0]);
  });
});

// ───────── captions ─────────

describe("picture captions", () => {
  it("one clean line, at most 120 characters; empty or not text: none", () => {
    expect(caption({ note: "  use\nthis ‮sword\u0007  " })).toBe("use this sword");
    expect(caption({ note: "x".repeat(200) })).toHaveLength(CAPTION_MAX);
    expect(caption({ note: "   " })).toBe("");
    expect(caption({ note: 5 as never })).toBe("");
    expect(caption({})).toBe("");
  });

  it("adds a line per captioned picture after the prompt, numbered when more than one is sent, within the limit", () => {
    expect(withCaptions("a knight", [{}, {}])).toBe("a knight");
    expect(withCaptions("a knight", [{ note: "use this sword" }])).toBe("a knight\nPicture: use this sword.");
    expect(withCaptions("a knight", [{}, { note: "use this sword!" }, { note: "the shield" }])).toBe("a knight\nPicture 2: use this sword!\nPicture 3: the shield.");
    expect(withCaptions("", [{ note: "the crown" }])).toBe("Picture: the crown.");
    // A line that doesn't fit is left out; the person's words are never cut.
    expect(withCaptions("x".repeat(990), [{ note: "a long caption here" }], 1000)).toBe("x".repeat(990));
  });

  it("PixelLab: a caption replaces the fixed usage_description; the art slot keeps its own", async () => {
    vi.useFakeTimers();
    try {
      const submitted = () => json(202, { usage: null, background_job_id: "job-1", status: "processing" });
      const done = () => json(200, { id: "job-1", status: "completed", usage: { type: "usd", usd: 0.08 }, last_response: { type: "message_done", images: [{ type: "base64", width: 32, height: 32, base64: STAR_32 }] } });
      const go = async (over: Partial<AiRequest>) => {
        const f = fakeFetch(queue(submitted(), done()));
        await settle(createPixelLabProvider(KEY).run({ model: "pixel-art-pro", prompt: "hat", size: { width: 32, height: 32 }, background: "transparent", count: 1, ...over }, context(f).ctx));
        return body(f.calls.find((c) => c.method === "POST"));
      };
      const create = await go({ attachments: [{ ...pic(), role: "content", note: "the sword" }, { ...pic(), note: "" }] });
      expect(create.reference_images[0].usage_description).toBe("the sword");
      expect(create.style_image.usage_description).toMatch(/style/);
      const edit = await go({ source: raster(32, 32), attachments: [{ ...pic(), role: "content", note: "the crown" }, { ...pic(), note: "stripes" }] });
      expect(edit.reference_images.map((r: { usage_description: string }) => r.usage_description)).toEqual([expect.stringMatching(/existing art/i), "the crown"]);
      expect(edit.style_image.usage_description).toBe("stripes");
    } finally {
      vi.useRealTimers();
    }
  });
});

// ───────── what each picture is used as, end frames and in-betweens ─────────

describe("picture labels, end frames and in-betweens", () => {
  const efforts = createPixelLabProvider(KEY).models({ signal, fetch }) as readonly AiModelInfo[];
  const [fast, better, best] = efforts as [AiModelInfo, AiModelInfo, AiModelInfo];
  const as = (m: AiModelInfo, kind: AiScope, list: AiAttachment[], words = true) => planPictures(m, kind, words, list).as;

  it("names each sent picture as the provider's data says, and the rest Not used", () => {
    expect(as(better, "create", [pic(), pic()])).toEqual([better.attachments!.as!.look, NOT_USED]);
    expect(as(better, "layer", [pic()])).toEqual(["Reference"]);
    expect(as(better, "layer", [pic()], false)).toEqual(["Restyle"]);
    expect(as(better, "selection", [pic()], false)).toEqual(["Context"]);
    expect(as(best, "layer", [pic()])).toEqual(["Reference"]);
    expect(as(fast, "layer", [pic()])).toEqual([NOT_USED]);
    const action = { id: "a", label: "A", input: "image" as const, prompt: "none" as const, output: "frames" as const, pictures: { max: 1, use: "the last frame", as: "Last frame" } };
    expect(actionPictures(action, [pic(), pic()]).as).toEqual(["Last frame", NOT_USED]);
  });

  it("on an edit, Best's roles start at two pictures: the first a look, the rest content, so two go to the redraw", () => {
    expect(attachRoles(best, "layer", true, 1)).toBe(false);
    expect(attachRoles(best, "layer", true, 2)).toBe(true);
    expect(attachRoles(best, "create", true, 1)).toBe(true);
    expect(as(best, "layer", [pic(), pic()])).toEqual([best.attachments!.as!.look, best.attachments!.as!.content]);
    expect(planPictures(best, "selection", true, [pic(), pic()]).sent.map((a) => a.role)).toEqual(["look", "content"]);
    // A chosen role wins over the default.
    expect(planPictures(best, "layer", true, [pic(), { ...pic(), role: "look" }]).sent).toHaveLength(1);
    expect(pickEffort(efforts, fast, "layer", true, [pic(), pic()]).model).toBe(best);
    expect(pickEffort(efforts, fast, "create", true, [pic(), pic()]).model).toBe(better);
  });

  it("counts a per-frame action's runs from its frames option", () => {
    expect(runParts(FILL_BETWEEN, { width: 32, height: 32 }, 2)).toBe(3);
    expect(runParts(FILL_BETWEEN, { width: 32, height: 32 }, 2, { frames: 5 })).toBe(5);
    expect(runParts({}, { width: 32, height: 32 }, 2, { frames: 5 })).toBe(1);
  });

  it("fitted: the picture nearest-neighbor inside the size, centered on transparency", () => {
    const one = { width: 1, height: 2, data: new Uint8ClampedArray([1, 1, 1, 255, 2, 2, 2, 255]) };
    const out = fitted(one, { width: 4, height: 4 });
    expect([out.width, out.height]).toEqual([4, 4]);
    // 2 × 4 in the middle columns.
    expect([...out.data.slice(4, 8)]).toEqual([1, 1, 1, 255]);
    expect([...out.data.slice(0, 4)]).toEqual([0, 0, 0, 0]);
    expect([...out.data.slice((3 * 4 + 2) * 4, (3 * 4 + 3) * 4)]).toEqual([2, 2, 2, 255]);
    expect(inside({ width: 64, height: 64 }, { width: 64, height: 32 })).toBe(32);
    expect(inside({ width: 16, height: 16 }, { width: 64, height: 32 })).toBe(16);
  });

  describe("PixelLab", () => {
    const usd = (v: number) => ({ type: "usd", usd: v });
    const submitted = () => json(202, { usage: null, background_job_id: "job-1", status: "processing" });
    const frames = (n: number) => json(200, { id: "job-1", status: "completed", usage: usd(0.02), last_response: { type: "message_done", images: Array.from({ length: n }, () => ({ type: "base64", base64: pngHeader(32, 32) })) } });
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    async function run(over: Partial<AiRequest>, ...responses: Parameters<typeof queue>) {
      const f = fakeFetch(queue(...responses));
      const { ctx } = context(f);
      await settle(createPixelLabProvider(KEY).run({ model: "pixel-art", prompt: "walk", size: { width: 32, height: 32 }, background: "transparent", count: 1, ...over }, ctx));
      return f.calls.filter((c) => c.method === "POST");
    }

    it("Make it move takes one picture as the last frame, fit to the first frame's size, on both routes", async () => {
      for (const model of efforts) expect(model.actions!.find((a) => a.id === "animate")!.pictures).toMatchObject({ max: 1, as: "Last frame" });
      for (const [model, at] of [["pixel-art", "/animate-with-text-v3"], ["pixel-art-pro", "/animate-pixminimax"]] as const) {
        const calls = await run({ model, action: "animate", source: raster(32, 32), options: { frames: 4 }, attachments: [{ image: raster(20, 10), note: "arms up" }] }, submitted(), frames(5));
        expect(path(calls[0], "https://api.pixellab.ai/v2")).toBe(at);
        const b = body(calls[0]);
        expect(readFake(b.last_frame.base64).png).toMatchObject({ width: 32, height: 32 });
        expect(b.description ?? b.action).toBe("walk\nPicture: arms up.");
        const none = await run({ model, action: "animate", source: raster(32, 32), options: { frames: 4 } }, submitted(), frames(5));
        expect(body(none[0]).last_frame).toBeUndefined();
      }
    });

    it("Fill in between ends on an attached picture instead of the next frame", async () => {
      const calls = await run({ action: "fill-between", frames: [raster(32, 32)], attachments: [{ image: raster(16, 16) }] }, submitted(), frames(2));
      expect(path(calls[0], "https://api.pixellab.ai/v2")).toBe("/interpolation-v2");
      expect(body(calls[0]).end_image.size).toEqual({ width: 32, height: 32 });
    });

    it("Better create fits the look inside the output on both sides; captions use the Pro prompt limit", async () => {
      const c = await run({ model: "pixel-art-pro-flash", size: { width: 64, height: 32 }, attachments: [pic(64, 64)] }, submitted(), frames(1));
      const size = body(c[0]).style_image.size;
      expect(size.width).toBeLessThanOrEqual(64);
      expect(size.height).toBeLessThanOrEqual(32);
      const long = "x".repeat(1500);
      const e = await run({ model: "pixel-art-pro-flash", prompt: long, source: raster(32, 32), attachments: [{ ...pic(), note: "the crown" }] }, submitted(), frames(1));
      expect(body(e[0]).description).toBe(`${long}\nPicture: the crown.`);
    });
  });

  describe("OpenAI and Gemini fill in between", () => {
    it("is offered with frames 2–6 (default 3), one paid run per frame, and an end picture", async () => {
      const m = (await createOpenAiProvider(KEY, { models: ["gpt-image-2.5-flare"] }).models({ signal, fetch }))[0]!;
      const a = m.actions!.find((x) => x.id === "fill-between")!;
      expect(a).toMatchObject({ insert: "between", perFrame: true, pictures: { max: 1, as: "End" } });
      expect(a.options!.find((o) => o.id === "frames")).toMatchObject({ min: 2, max: 6, default: 3 });
    });

    it("OpenAI: one /images/edits call per frame, each with the start, the end, then the frame before", async () => {
      const ok = () => json(200, { data: [{ b64_json: pngHeader(1024, 1024) }], usage: { total_tokens: 10 } });
      const f = fakeFetch(queue(ok(), ok(), ok()));
      const { ctx } = context(f);
      const out = await createOpenAiProvider(KEY).run({ model: "gpt-image-2.5-flare", prompt: "jump", action: "fill-between", size: { width: 32, height: 32 }, frames: [raster(32, 32), raster(32, 32)],
        background: "transparent", count: 1, options: { frames: 3 } }, ctx);
      expect(f.calls.map((c) => c.url)).toEqual(Array(3).fill("https://api.openai.com/v1/images/edits"));
      expect(f.calls.map((c) => (c.body as FormData).getAll("image[]").length)).toEqual([2, 3, 3]);
      expect(String((f.calls[1]!.body as FormData).get("prompt"))).toMatch(/^Frame 2 of 3 of a smooth animation.*third picture is the frame before/);
      // Live, without this sentence each frame drew the subject twice, at the start and the end.
      for (const c of f.calls) expect(String((c.body as FormData).get("prompt"))).toContain("Draw the subject only once, partway between where it is in the first and second pictures, not at both places.");
      expect(out.images).toHaveLength(3);
      expect(out.cost).toMatchObject({ units: { amount: 30, unit: "tokens" } });
      // An attached picture is the end: the last frame alone is enough.
      const g = fakeFetch(queue(ok(), ok()));
      await createOpenAiProvider(KEY).run({ model: "gpt-image-2.5-flare", prompt: "", action: "fill-between", size: { width: 32, height: 32 }, frames: [raster(32, 32)],
        attachments: [{ image: raster(16, 16), note: "landing" }], background: "transparent", count: 1, options: { frames: 2 } }, context(g).ctx);
      expect(g.calls).toHaveLength(2);
      expect(String((g.calls[0]!.body as FormData).get("prompt"))).toContain("Picture: landing.");
    });

    it("Gemini: one generateContent call per frame, with the frame before as the third picture", async () => {
      const ok = () => json(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: POTION_32 } }] } }], usageMetadata: { totalTokenCount: 7 } });
      const f = fakeFetch(queue(ok(), ok()));
      const out = await createGeminiProvider(KEY).run({ model: "gemini-2.5-flash-image", prompt: "", action: "fill-between", size: { width: 32, height: 32 }, frames: [raster(32, 32), raster(32, 32)],
        background: "transparent", count: 1, options: { frames: 2 } }, context(f).ctx);
      const parts = f.calls.map((c) => body(c).contents[0].parts as { text?: string }[]);
      expect(parts.map((p) => p.length)).toEqual([3, 4]);
      expect(parts[1]![0]!.text).toMatch(/^Frame 2 of 2/);
      for (const p of parts) expect(p[0]!.text).toContain("Draw the subject only once, partway between");
      expect(out.images).toHaveLength(2);
      expect(out.cost).toMatchObject({ units: { amount: 14 } });
    });
  });
});
