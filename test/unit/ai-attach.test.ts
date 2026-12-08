import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { PixelDocument, rgba, Selection } from "../../src/core/index.js";
import { AiRuntime } from "../../src/ai/ai-runtime.js";
import { createCodec } from "../../src/ai/ai-codec.js";
import { attachFor, attachMax, attachRoles, pickEffort, picturesWhy, planPictures } from "../../src/ai/ai-attach.js";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import { createOpenAiProvider } from "../../src/ai/providers/openai.js";
import { createGeminiProvider } from "../../src/ai/providers/gemini.js";
import { fitPicture } from "../../src/ui/ai/ai-pics.js";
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

  it("an edit with words keeps the chosen effort (no effort takes pictures there); without words Better restyles", () => {
    for (const kind of ["layer", "selection"] as const) expect(pick(fast, kind, [look]).model).toBe(fast.id);
    expect(pick(fast, "layer", [look], false).model).toBe(better.id);
    expect(pick(fast, "selection", [look], false).model).toBe(fast.id);
  });

  it("removing the pictures or a box that can't use them restores the chosen effort (it is recomputed from it)", () => {
    expect(pick(better, "create", [content]).model).toBe(best.id);
    expect(pick(better, "create", []).model).toBe(better.id);
    expect(pick(better, "selection", [content]).model).toBe(better.id);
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
    expect(why(fast, "layer", [look])).toBeNull();
    expect(why(fast, "create", [])).toBeNull();
    expect(planPictures(fast, "layer", true, [look]).why[0]).toBe(`Pictures can't be combined with words when changing art. Clear the prompt to restyle with one (${better.label}), or select an empty area to create.`);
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
    expect(["pixel-art", "pixel-art-pro-flash", "pixel-art-pro"].map((id) => [max(id, "create"), max(id, "layer"), max(id, "selection")])).toEqual([[0, 0, 0], [1, 0, 0], [5, 0, 0]]);
    const wordless = (id: string) => attachMax(models.find((m) => m.id === id), "layer", false);
    expect(["pixel-art", "pixel-art-pro-flash", "pixel-art-pro"].map(wordless)).toEqual([0, 1, 0]);
    expect(models.map((m) => m.attachments!.efforts)).toEqual([true, true, true]);
    expect(models.map((m) => m.attachments!.roles && [m.attachments!.roles.look, m.attachments!.roles.content])).toEqual([undefined, [1, 0], [1, 4]]);
  });

  it("Fast: Pixen for every kind, the box as a window edit, no picture field", async () => {
    for (const over of [{}, { source: raster(32, 32), mask: fullMask(32, 32) }, { source: raster(32, 32) }]) {
      const { calls } = await run({ ...over, attachments: [pic()] }, sync(), submitted(), done());
      expect(path(calls[0], BASE)).toMatch(/^\/(create-image-pixen|edit-image-pixen)$/);
      expect(path(calls[0], BASE) === "/create-image-pixen").toBe(!("source" in over));
      expect(JSON.stringify(body(calls[0]))).not.toMatch(/style_image|reference_image/);
    }
  });

  it("Better create: one look as style_image { image, size, usage_description }, shrunk to the output; its edits with words send none", async () => {
    const zero = await run({ model: "pixel-art-pro-flash" }, submitted(), done());
    expect(body(zero.calls[0]).style_image).toBeUndefined();
    const c = await run({ model: "pixel-art-pro-flash", attachments: [{ ...pic(64, 48), role: "look" }] }, submitted(), done());
    expect(path(c.calls[0], BASE)).toBe("/create-image-pro-flash");
    expect(body(c.calls[0]).style_image).toEqual({ image: expect.objectContaining({ type: "base64" }), size: { width: 32, height: 24 }, usage_description: expect.stringMatching(/style/) });
    const l = await run({ model: "pixel-art-pro-flash", source: raster(32, 32), attachments: [pic()] }, submitted(), done());
    expect(path(l.calls[0], BASE)).toBe("/edit-image-pro-flash");
    expect(body(l.calls[0]).method).toBe("text");
    expect(body(l.calls[0]).reference_image).toBeUndefined();
    const b = await run({ model: "pixel-art-pro-flash", source: raster(32, 32), mask: fullMask(32, 32), attachments: [pic()] }, submitted(), done());
    expect(path(b.calls[0], BASE)).toBe("/inpaint-image-pro-flash");
    expect(JSON.stringify(body(b.calls[0]))).not.toMatch(/style_image|reference_image|context_image/);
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
    const l = await run({ model: "pixel-art-pro", source: raster(32, 32), attachments: [pic()] }, submitted(), done());
    expect(body(l.calls[0])).toMatchObject({ method: "edit_with_text" });
    expect(body(l.calls[0]).reference_image).toBeUndefined();
    const b = await run({ model: "pixel-art-pro", source: raster(32, 32), mask: fullMask(32, 32), attachments: [pic()] }, submitted(), done());
    expect(path(b.calls[0], BASE)).toBe("/inpaint-v3");
    expect(JSON.stringify(body(b.calls[0]))).not.toMatch(/style_image|reference_image|context_image/);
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

  it("an edit sends the source first, then the pictures; the mask stays (it applies to the first image)", async () => {
    for (const n of [0, 1, 4]) {
      const c = await run({ source: raster(32, 32), mask: fullMask(32, 32), attachments: pics(n) });
      expect(path(c, BASE)).toBe("/images/edits");
      expect(images(c).map((f) => f.name)).toEqual(["image.png", ...Array.from({ length: n }, (_, i) => `picture-${i + 1}.png`)]);
      expect((c.body as FormData).has("mask")).toBe(true);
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

  it("takes up to 3 in every kind", async () => {
    const f = fakeFetch(queue(json(200, { models: [{ name: "models/gemini-2.5-flash-image", supportedGenerationMethods: ["generateContent"] }] })));
    const m = (await createGeminiProvider(KEY).models({ signal, fetch: f }))[0]!;
    expect(["create", "layer", "selection"].map((k) => attachMax(m, k as AiScope))).toEqual([3, 3, 3]);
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
});
