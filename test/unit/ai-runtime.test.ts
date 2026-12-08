import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { PixelDocument, rgba, Selection } from "../../src/core/index.js";
import { AiRuntime, failureMessage, type AiStartParams } from "../../src/ai/ai-runtime.js";
import { createCodec } from "../../src/ai/ai-codec.js";
import { AiError } from "../../src/ai/ai-http.js";
import type { AiActivity, AiOptions, AiRaster, AiReadContext, AiStorage } from "../../src/ai/types.js";
import { fakeProvider, pixelModel, solid, type FakeProvider } from "./fixtures/ai/fake-provider.js";

const KEY = "sk-TESTKEY-DO-NOT-LEAK-0123456789";
const RED = rgba(255, 0, 0);
const BLUE = rgba(0, 0, 255);

const codec = createCodec({
  encodePng: async () => new Blob([]),
  decodeImage: async () => solid(1, 1, [0, 0, 0, 255]),
});

function setup(script: Parameters<typeof fakeProvider>[0] = {}, options: Partial<AiOptions> = {}, size = 16) {
  const fake = fakeProvider(script);
  const ed = new Editor(new PixelDocument({ width: size, height: size, palette: [RED, BLUE] }));
  const events: AiActivity[] = [];
  const fetchSpy = vi.fn();
  const storage: AiStorage = (() => {
    const keys = new Map<string, string>();
    const prefs = new Map<string, string | null>();
    return {
      getKey: (id) => keys.get(id) ?? null,
      setKey: (id, k) => void keys.set(id, k),
      removeKey: (id) => void keys.delete(id),
      getPreference: (n) => prefs.get(n) ?? null,
      setPreference: (n, v) => void prefs.set(n, v),
    };
  })();
  void storage.setKey("fake", KEY, "session");
  const rt = new AiRuntime({
    editor: ed, codec, fetch: fetchSpy as unknown as typeof fetch,
    options: { providers: [fake.definition], storage, onActivity: (e) => void events.push(e), ...options },
  });
  const params = (extra: Partial<AiStartParams> = {}): AiStartParams => ({ provider: fake.definition, model: pixelModel, prompt: "a red hat", ...extra });
  return { fake, ed, rt, events, fetchSpy, storage, params };
}

const subjectData = (w: number, h: number) => {
  const d = solid(w, h, [250, 5, 5, 255]).data;
  d.fill(0, 0, 4);
  return d;
};
const paint = (ed: Editor, x: number, y: number, c = BLUE) => ed.doc.cel(ed.activeLayerId, ed.activeFrameId).set(x, y, c);

afterEach(() => vi.useRealTimers());

describe("target inference", () => {
  it("is create on an empty layer, layer with pixels, selection with a box", () => {
    const { ed, rt } = setup();
    expect(rt.target()).toMatchObject({ scope: "create", window: { x: 0, y: 0, width: 16, height: 16 }, hasPixels: false });
    paint(ed, 1, 1);
    expect(rt.target().scope).toBe("layer");
    paint(ed, 7, 7);
    ed.setSelection(Selection.rect(16, 16, { x: 6, y: 6, w: 2, h: 2 }));
    const t = rt.target();
    expect(t.scope).toBe("selection");
    // margin clamp(round(0.5 × 2), 4, 64) = 4
    expect(t.window).toEqual({ x: 2, y: 2, width: 10, height: 10 });
  });

  it("a box over no pixel of the active layer inside its mask is a create at the box (other layers and outside pixels don't count)", () => {
    const { ed, rt } = setup();
    const box = () => ed.setSelection(Selection.rect(16, 16, { x: 4, y: 4, w: 6, h: 5 }));
    box();
    expect(rt.target()).toMatchObject({ scope: "create", window: { x: 4, y: 4, width: 6, height: 5 }, selection: true });
    // Pixels only outside the box: still a create.
    paint(ed, 1, 1);
    paint(ed, 10, 4);
    expect(rt.target().scope).toBe("create");
    // Art on another layer under the box: still a create (other layers aren't context).
    const other = ed.activeLayerId;
    ed.addLayer();
    box();
    ed.doc.cel(other, ed.activeFrameId).set(5, 5, BLUE);
    expect(rt.target().scope).toBe("create");
    // One pixel of the active layer inside: a box edit.
    paint(ed, 9, 8);
    expect(rt.target().scope).toBe("selection");
    // An action keeps the box as a box.
    paint(ed, 9, 8, 0);
    expect(rt.target().scope).toBe("create");
    expect(rt.target(undefined, undefined, true).scope).toBe("selection");
  });

  it("a Same color (Wand) shape: only pixels inside its mask count, not its bounds", () => {
    const { ed, rt } = setup();
    // An L-shaped mask: (4..7, 4) and (4, 5..7); (7, 7) is inside the bounds but outside the mask.
    const mask = new Uint8Array(16 * 16);
    for (let x = 4; x < 8; x++) mask[4 * 16 + x] = 1;
    for (let y = 5; y < 8; y++) mask[y * 16 + 4] = 1;
    ed.setSelection(Selection.fromMask(16, 16, mask));
    paint(ed, 7, 7);
    expect(rt.target()).toMatchObject({ scope: "create", window: { x: 4, y: 4, width: 4, height: 4 } });
    paint(ed, 4, 6);
    expect(rt.target().scope).toBe("selection");
  });

  it("Generate on a blank box draws at the box: no source or mask sent, the result kept only inside the mask", async () => {
    const { ed, rt, fake, params } = setup();
    paint(ed, 0, 0);
    const mask = new Uint8Array(16 * 16);
    for (let x = 4; x < 8; x++) mask[4 * 16 + x] = 1;
    for (let y = 5; y < 8; y++) mask[y * 16 + 4] = 1;
    ed.setSelection(Selection.fromMask(16, 16, mask));
    const out = await rt.start(params()).done;
    const req = fake.runs[0]!;
    expect(req.source).toBeUndefined();
    expect(req.mask).toBeUndefined();
    expect(req.size).toEqual({ width: 4, height: 4 });
    expect(req.background).toBe("transparent");
    expect(rt.commit(out, 0)).toMatchObject({ ok: true });
    const at = (x: number, y: number) => ed.doc.layers.some((l) => (ed.doc.peekCel(l.id, ed.activeFrameId)?.data[y * 16 + x] ?? 0) >>> 24 && !(x === 0 && y === 0 && l === ed.doc.layers[0]));
    // The fake result is opaque but for its top-left pixel.
    for (const [x, y] of [[5, 4], [7, 4], [4, 7]] as const) expect(at(x, y)).toBe(true);
    // Inside the box's bounds but outside its mask, and outside the box: untouched.
    for (const [x, y] of [[7, 7], [5, 5], [8, 4]] as const) expect(at(x, y)).toBe(false);
  });

  it("shrinks the margin first to fit a pixel model's limit", () => {
    const { ed, rt } = setup({}, {}, 64);
    ed.setSelection(Selection.rect(64, 64, { x: 20, y: 20, w: 20, h: 20 }));
    expect(rt.target("selection", { maxWidth: 24, maxHeight: 24 }).window).toEqual({ x: 18, y: 18, width: 24, height: 24 });
  });
});

describe("guard", () => {
  it("refuses too-large before any paid call or fetch", async () => {
    const { rt, params, fake, fetchSpy } = setup({}, {}, 128);
    const f = rt.check(params());
    expect(f?.code).toBe("too-large");
    expect(f?.message).toBe("Fake Pixel can change up to 64 × 64 pixels at once. Select a smaller area.");
    await expect(rt.start(params()).done).rejects.toMatchObject({ code: "too-large" });
    expect(fake.runs.length).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses an empty prompt, a long prompt and a disallowed scope", () => {
    const { rt, params } = setup();
    expect(rt.check(params({ prompt: "  " }))?.message).toBe("Describe what you want first.");
    expect(rt.check(params({ prompt: "x".repeat(1001) }))?.message).toBe("Use at most 1000 characters.");
    expect(rt.check(params())).toBeNull();
    const limited = setup({}, { allow: { scopes: ["selection"] } });
    expect(limited.rt.check(limited.params())?.code).toBe("policy");
  });

  it("refuses a create on a canvas under 4 × 4, saying why", async () => {
    const { rt, params, fake } = setup({}, {}, 3);
    expect(rt.check(params())).toMatchObject({ code: "too-large", message: "Drawing something new needs a canvas of at least 4 × 4 pixels. Make the canvas bigger first." });
    expect(fake.runs).toHaveLength(0);
  });

  it("refuses a locked or hidden layer it would change before any request, and names the way on", async () => {
    const { rt, ed, params, fake } = setup();
    paint(ed, 1, 1);
    const id = ed.activeLayerId;
    ed.doc.updateLayer(id, { locked: true });
    // A layer edit replaces the layer: refused before paying, with a new layer as the other way.
    expect(rt.check(params())).toMatchObject({ code: "policy", message: "“Layer 1” is locked. Unlock it, or draw on a new layer." });
    await expect(rt.start(params()).done).rejects.toMatchObject({ code: "policy" });
    expect(fake.runs.length).toBe(0);
    // A box edit keeps only its changes on a new layer, so the lock doesn't matter.
    ed.setSelection(Selection.rect(16, 16, { x: 4, y: 4, w: 4, h: 4 }));
    expect(rt.check(params())).toBeNull();
    // A hidden layer can't show its result at all.
    ed.doc.updateLayer(id, { locked: false, visible: false });
    expect(rt.check(params())?.message).toBe("“Layer 1” is hidden. Show it, or draw on a new layer.");
    ed.deselect();
    expect(rt.check(params())?.message).toBe("“Layer 1” is hidden. Show it, or draw on a new layer.");
    // An action works on this layer itself: only showing (or unlocking) it helps.
    const clean = { id: "clean-up", label: "Clean up", input: "image", prompt: "none", output: "image" } as const;
    const model = { ...pixelModel, actions: [clean] };
    ed.doc.updateLayer(id, { locked: true, visible: true });
    expect(rt.check(params({ model, action: clean }))?.message).toBe("“Layer 1” is locked. Unlock it to change it.");
    ed.doc.updateLayer(id, { locked: false });
    expect(rt.check(params({ model, action: clean }))).toBeNull();
  });

  it("refuses a second run as busy", async () => {
    const { rt, params } = setup({ hang: true });
    const h = rt.start(params());
    expect(rt.busy).toBe(true);
    expect(rt.check(params())?.code).toBe("busy");
    h.stop();
    await h.done.catch(() => {});
    expect(rt.busy).toBe(false);
  });
});

describe("runs", () => {
  it("creates on a blank drawing into its one empty layer instead of adding another (round 5)", async () => {
    const { rt, ed, params } = setup();
    const only = ed.activeLayerId;
    const out = await rt.start(params()).done;
    expect(out.commitModes).toEqual(["replace", "new-layer"]);
    expect(rt.commit(out, 0)).toMatchObject({ ok: true, layerId: only });
    expect(ed.doc.layers.map((l) => l.id)).toEqual([only]);
    expect(ed.doc.history.size).toBe(1);
    // Not blank (a second layer): something new goes on a new layer, as before.
    ed.addLayer();
    const two = await rt.start(params()).done;
    expect(two.commitModes).toEqual(["new-layer", "replace"]);
  });

  it("creates, normalizes and commits a new layer with provenance and no key in activity", async () => {
    const { rt, ed, params, fake, events } = setup();
    // Not a blank drawing: it has a second, hidden layer.
    ed.addLayer();
    ed.doc.updateLayer(ed.activeLayerId, { visible: false });
    ed.setActiveLayer(ed.doc.layers[0]!.id);
    ed.doc.history.clear();
    const progress: number[] = [];
    const out = await rt.start(params(), (p) => progress.push(p.elapsedMs)).done;
    expect(fake.runs[0]).toMatchObject({ model: "pixel", prompt: "a red hat", size: { width: 16, height: 16 }, background: "transparent", count: 1 });
    expect(fake.runs[0]!.source).toBeUndefined();
    expect(fake.runs[0]!.palette?.strict).toBe(true);
    expect(fake.contexts[0]!.signal.aborted).toBe(false);
    expect(progress.length).toBeGreaterThan(0);
    expect(out.commitModes).toEqual(["new-layer", "replace"]);
    const r = rt.commit(out, 0);
    expect(r.ok).toBe(true);
    expect(ed.doc.layers.length).toBe(3);
    expect(ed.doc.history.size).toBe(1);
    expect(events.map((e) => e.type)).toEqual(["start", "result", "commit"]);
    const commit = events[2] as Extract<AiActivity, { type: "commit" }>;
    expect(commit.provenance).toMatchObject({ provider: "fake", model: "pixel", prompt: "a red hat" });
    expect(JSON.stringify(events)).not.toContain(KEY);
  });

  it("sends the selection's visible pixels and mask, and keeps only the changes", async () => {
    const { rt, ed, params, fake } = setup({
      result: (req) => {
        // Return the source with one pixel changed inside the mask.
        const data = req.source!.data.slice();
        data.set([255, 0, 0, 255], (5 * req.size.width + 5) * 4);
        return { images: [{ image: { width: req.size.width, height: req.size.height, data }, fit: "exact" }] };
      },
    });
    for (let x = 0; x < 16; x++) paint(ed, x, 8);
    ed.setSelection(Selection.rect(16, 16, { x: 6, y: 6, w: 4, h: 4 }));
    const source = ed.activeLayerId;
    const out = await rt.start(params()).done;
    const req = fake.runs[0]!;
    expect(req.source).toBeDefined();
    expect(req.mask?.data.filter(Boolean).length).toBe(16);
    expect(out.target.scope).toBe("selection");
    const r = rt.commit(out, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // The box result has a layer of its own; the art it changed stays the active layer (ruling 2).
    expect(r.layerId).not.toBe(source);
    expect(ed.activeLayerId).toBe(source);
    const cel = ed.doc.cel(r.layerId, ed.activeFrameId);
    const win = out.target.window;
    expect(cel.get(win.x + 5, win.y + 5)).toBe(RED);
    // Unchanged pixels inside the box stay transparent on the new layer.
    let opaque = 0;
    for (const c of cel.data) if (c) opaque++;
    expect(opaque).toBe(1);
  });

  it("replaces the whole layer by default when it has pixels", async () => {
    const { rt, ed, params } = setup();
    paint(ed, 0, 0);
    const out = await rt.start(params({ model: { ...pixelModel, editLimits: undefined } })).done;
    expect(out.commitModes[0]).toBe("replace");
    expect(rt.commit(out, 0).ok).toBe(true);
    expect(ed.doc.layers.length).toBe(1);
    expect(ed.doc.cel(ed.activeLayerId, ed.activeFrameId).get(3, 3)).toBe(RED);
  });

  it("keeps nothing from a result that matches the layer, and says so (round 5)", async () => {
    const { rt, ed, params, events } = setup({ result: (req) => ({ images: [{ image: { ...req.source!, data: new Uint8ClampedArray(req.source!.data) }, fit: "exact" }] }) });
    paint(ed, 0, 0);
    paint(ed, 3, 3, RED);
    ed.doc.history.clear();
    const out = await rt.start(params({ model: { ...pixelModel, editLimits: undefined } })).done;
    expect(out.commitModes[0]).toBe("replace");
    expect(rt.commit(out, 0)).toEqual({ ok: false, code: "empty", message: "No changes to keep." });
    expect(ed.doc.history.size).toBe(0);
    expect(events.some((e) => e.type === "commit")).toBe(false);
  });

  it("sends a model option only for the requests it is declared for (scopes)", async () => {
    const model = { ...pixelModel, options: [{ id: "limit", label: "Color limit", type: "choice" as const, choices: [{ value: "4", label: "4" }], scopes: ["create"] as const },
      { id: "keep", label: "Keep its colors", type: "boolean" as const, scopes: ["layer"] as const }, { id: "any", label: "Any", type: "boolean" as const }] };
    const { rt, ed, params, fake } = setup({ models: [model] });
    const options = { limit: "4", keep: true, any: true };
    rt.commit(await rt.start(params({ model, options })).done, 0);
    expect(fake.runs[0]!.options).toEqual({ limit: "4", any: true });
    paint(ed, 1, 1);
    await rt.start(params({ model, options })).done;
    expect(fake.runs[1]!.options).toEqual({ keep: true, any: true });
    // A box goes out with its mask: neither.
    ed.setSelection(Selection.rect(16, 16, { x: 0, y: 0, w: 4, h: 4 }));
    await rt.start(params({ model, options })).done;
    expect(fake.runs[2]!.options).toEqual({ any: true });
  });

  it("re-snaps results without a request", async () => {
    const { rt, params, fake } = setup({ result: (req) => ({ images: [{ image: { width: req.size.width, height: req.size.height, data: subjectData(req.size.width, req.size.height) }, fit: "exact" }] }) });
    const out = await rt.start(params()).done;
    expect(new Uint32Array(out.candidates[0]!.raster.data.buffer)[1]).toBe(RED);
    const kept = await rt.repalette(out, "keep");
    expect(new Uint32Array(kept.candidates[0]!.raster.data.buffer)[1]).toBe(rgba(250, 5, 5));
    expect(fake.runs.length).toBe(1);
    expect(rt.commit(kept, 0).ok).toBe(true);
  });

  it("never snaps an action that keeps its own colors (a normal map), still sends the palette, and hides one with an unknown value", async () => {
    const map = { id: "normal-map", label: "Make a normal map", input: "image", prompt: "none", output: "image", palette: "keep" } as const;
    const model = { ...pixelModel, actions: [map, { ...map, id: "future", palette: "later" as never }] };
    const { rt, ed, params, fake } = setup({ models: [model], result: (req) => ({ images: [{ image: { width: req.size.width, height: req.size.height, data: subjectData(req.size.width, req.size.height) }, fit: "exact" }] }) });
    paint(ed, 1, 1);
    const out = await rt.start(params({ model, action: map, prompt: "" })).done;
    expect(fake.runs[0]!.palette?.colors.length).toBe(2);
    expect(new Uint32Array(out.candidates[0]!.raster.data.buffer)[1]).toBe(rgba(250, 5, 5));
    const again = await rt.repalette(out, "document");
    expect(new Uint32Array(again.candidates[0]!.raster.data.buffer)[1]).toBe(rgba(250, 5, 5));
    const { known } = await import("../../src/ai/ai-runtime.js");
    expect(known([model])[0]!.actions!.map((a) => a.id)).toEqual(["normal-map"]);
  });

  it("discards a result when a different drawing is open", async () => {
    const { rt, ed, params, events } = setup();
    const h = rt.start(params());
    // The provider answers after the drawing was replaced.
    ed.setDocument(new PixelDocument({ width: 16, height: 16 }));
    await expect(h.done).rejects.toMatchObject({ code: "stale", message: "A different drawing is open, so the AI result was dropped." });
    expect(events.at(-1)).toMatchObject({ type: "error", code: "stale" });
  });

  it("stops: rejects cancelled, aborts the provider signal and emits cancel", async () => {
    const { rt, params, fake, events } = setup({ hang: true });
    const h = rt.start(params());
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    h.stop();
    await expect(h.done).rejects.toMatchObject({ code: "cancelled", message: "Stopped. Fake may still bill for this request." });
    expect(fake.contexts[0]!.signal.aborted).toBe(true);
    expect(events.at(-1)).toEqual({ type: "cancel", runId: h.runId });
  });

  it("destroy aborts the run", async () => {
    const { rt, params, fake } = setup({ hang: true });
    const h = rt.start(params());
    await new Promise((r) => setTimeout(r, 0));
    rt.destroy();
    await expect(h.done).rejects.toMatchObject({ code: "cancelled" });
    expect(fake.contexts[0]!.signal.aborted).toBe(true);
    expect(rt.busy).toBe(false);
  });

  it("times out", async () => {
    vi.useFakeTimers();
    const { rt, params } = setup({ hang: true });
    const h = rt.start(params({ model: { ...pixelModel, timeoutMs: 1000 } }));
    const done = expect(h.done).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(1001);
    await done;
  });

  it("turns a TypeError into auth when the free key check fails, and never retries the paid call", async () => {
    const { rt, params, fake } = setup({ error: new TypeError("Failed to fetch"), verifyError: new AiError("auth", `bad key ${KEY}`) });
    const err = await rt.start(params()).done.catch((e) => e);
    expect(err.code).toBe("auth");
    expect(err.message).toBe("Fake didn't accept the key. Check it in AI providers.");
    expect(JSON.stringify({ ...err, message: err.message })).not.toContain(KEY);
    expect(fake.runs.length).toBe(1);
    expect(fake.verifies).toBe(1);
  });

  it("runs the key check for a network failure the adapter already classified", async () => {
    const { rt, params, fake } = setup({ error: new AiError("network", "Failed to fetch"), verifyError: new AiError("auth", "401") });
    await expect(rt.start(params()).done).rejects.toMatchObject({ code: "auth" });
    expect(fake.runs.length).toBe(1);
    expect(fake.verifies).toBe(1);
  });

  it("reports timeout when the adapter answers its own abort with cancelled", async () => {
    vi.useFakeTimers();
    const { rt, params, fake } = setup();
    const inner = await fake.definition.connect(KEY);
    fake.definition.connect = async () => ({
      ...inner,
      run: (_req, ctx) => new Promise((_, reject) => ctx.signal.addEventListener("abort", () => reject(new AiError("cancelled", "aborted")))),
    });
    const h = rt.start(params({ model: { ...pixelModel, timeoutMs: 1000 } }));
    const done = expect(h.done).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(1001);
    await done;
  });

  it("classifies connect failures with the key redacted, also when saving a key", async () => {
    const plain = "0f3c-plain-key-without-a-known-shape";
    const { rt, params, fake, storage } = setup();
    await storage.setKey("fake", plain, "session");
    fake.definition.connect = async (k) => {
      throw new Error(`cannot use ${k}`);
    };
    const e = await rt.start(params()).done.catch((x) => x);
    expect(e).toMatchObject({ name: "AiError", code: "unavailable" });
    expect(JSON.stringify({ ...e, message: e.message })).not.toContain(plain);
    fake.definition.connect = async () => {
      throw new TypeError("Failed to fetch dynamically imported module");
    };
    await expect(rt.saveKey(fake.definition, plain, "session")).rejects.toMatchObject({ name: "AiError", code: "network" });
    await expect(rt.models(fake.definition)).rejects.toMatchObject({ name: "AiError" });
  });

  it("keeps network when the key check passes", async () => {
    const { rt, params, fake } = setup({ error: new TypeError("Failed to fetch") });
    await expect(rt.start(params()).done).rejects.toMatchObject({ code: "network" });
    expect(fake.runs.length).toBe(1);
  });

  it("classifies provider errors and unknown throws, redacting the key", async () => {
    const a = setup({ error: new AiError("rate-limit", "slow down", { status: 429, retryAfterMs: 3000 }) });
    await expect(a.rt.start(a.params()).done).rejects.toMatchObject({ code: "rate-limit", message: "Fake is busy or you've hit its rate limit. Try again in 3 seconds.", retryAfterMs: 3000 });
    const b = setup({ error: new Error(`boom Bearer ${KEY}`) });
    const e = await b.rt.start(b.params()).done.catch((x) => x);
    expect(e.code).toBe("unavailable");
    expect(e.detail).not.toContain(KEY);
    expect(a.fake.runs.length + b.fake.runs.length).toBe(2);
  });
});

describe("keys and preferences", () => {
  it("saveKey verifies and stores, and writes no start-up flag; memory fallback without storage", async () => {
    const fake: FakeProvider = fakeProvider();
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [fake.definition] } });
    expect(await rt.hasKey(fake.definition)).toBe(false);
    await expect(rt.models(fake.definition)).rejects.toMatchObject({ code: "auth" });
    expect(await rt.saveKey(fake.definition, ` ${KEY} `, "session")).toEqual({ summary: "$1.00 credits" });
    expect(await rt.hasKey(fake.definition)).toBe(true);
    // Generate shows by default now: no "ready" preference is written for start-up.
    expect(await rt.getPreference("ready")).toBeNull();
    expect(await rt.needsNotice(fake.definition)).toBe(true);
    await rt.acceptNotice(fake.definition);
    expect(await rt.needsNotice(fake.definition)).toBe(false);
    await rt.models(fake.definition);
    await rt.models(fake.definition);
    expect(fake.connects).toEqual([KEY]);
    rt.destroy();
    expect(await rt.hasKey(fake.definition)).toBe(false);
  });

  it("saveKey stores nothing when the check fails", async () => {
    const { rt, fake, storage } = setup({ verifyError: new AiError("auth", "no") });
    await storage.removeKey("fake");
    await expect(rt.saveKey(fake.definition, "bad", "device")).rejects.toMatchObject({ code: "auth" });
    expect(await rt.hasKey(fake.definition)).toBe(false);
  });

  it("applies allow.model and the host notice switch", async () => {
    const { rt, fake } = setup({ models: [pixelModel, { ...pixelModel, id: "other" }] }, { allow: { model: (_, m) => m.id === "pixel" }, notice: false });
    expect((await rt.models(fake.definition)).map((m) => m.id)).toEqual(["pixel"]);
    expect(await rt.needsNotice(fake.definition)).toBe(false);
  });
});

describe("failureMessage", () => {
  it("writes the §10 text", () => {
    expect(failureMessage({ code: "quota" }, "PixelLab")).toBe("Your PixelLab account is out of credit. Add credit in your PixelLab account, then try again.");
    expect(failureMessage({ code: "rate-limit" }, "P")).toBe("P is busy or you've hit its rate limit. Try again later.");
    expect(failureMessage({ code: "unsupported" }, "P", { model: "Pixel art" })).toBe("Pixel art can't do this. Choose another model.");
    expect(failureMessage({ code: "stale", message: "The canvas size changed while the AI was working." }, "P")).toContain("canvas size");
  });

  it("asks for other words only when the words could be why (round 5)", () => {
    // A reply that isn't an image is the provider's fault, not the prompt's.
    expect(failureMessage({ code: "bad-response" }, "P")).toBe("P didn't return a usable image. Try again.");
    // An empty result could be the words; there is no selection to blame.
    expect(failureMessage({ code: "empty" }, "P")).toBe("The result was empty. Try again or rephrase.");
    // One wording for a result dropped because another drawing is open.
    expect(failureMessage({ code: "stale" }, "P")).toBe("A different drawing is open, so the AI result was dropped.");
  });

  it("names the total-area limit when it is what a canvas is over, not a side it would then still fail", () => {
    const model = { ...pixelModel, kind: "pixel" as const, limits: { maxWidth: 768, maxHeight: 768, maxArea: 262_144 } };
    const { rt, params } = setup({ models: [model] }, {}, 1024);
    expect(rt.check(params({ model }))?.message).toBe("Fake Pixel can change up to 262,144 pixels, like 512 × 512, at once. Select a smaller area.");
  });
});

describe("missing key", () => {
  it("asks for a key without calling the provider", async () => {
    const { rt, params, fake, storage } = setup();
    await storage.removeKey("fake");
    await expect(rt.start(params()).done).rejects.toMatchObject({ code: "auth", message: "Add a Fake key in AI providers to start." });
    expect(fake.runs.length).toBe(0);
  });
});

describe("provider messages", () => {
  it("shows a provider's own message for codes where it can say more, redacted; the standard text otherwise", async () => {
    const own = setup({ error: new AiError("refused", `Fake won't draw that (key ${KEY}).`, { detail: "raw policy reply" }) });
    const e = await own.rt.start(own.params()).done.catch((x) => x);
    expect(e).toMatchObject({ code: "refused", detail: "raw policy reply" });
    expect(e.message).toBe("Fake won't draw that (key ••••).");
    // "unavailable" too: a provider can say why its job failed ("couldn't finish this: …").
    for (const code of ["unsupported", "too-large", "invalid", "quota", "forbidden", "unavailable"] as const) {
      const s = setup({ error: new AiError(code, "Short and specific.") });
      expect((await s.rt.start(s.params()).done.catch((x) => x)).message).toBe("Short and specific.");
    }
    const blank = setup({ error: new AiError("quota", "", { detail: "insufficient_quota" }) });
    expect(await blank.rt.start(blank.params()).done.catch((x) => x)).toMatchObject({
      message: "Your Fake account is out of credit. Add credit in your Fake account, then try again.", detail: "insufficient_quota",
    });
    const down = setup({ error: new AiError("unavailable", "", { detail: "HTTP 503" }) });
    expect((await down.rt.start(down.params()).done.catch((x) => x)).message).toBe("Fake didn't finish. Try again in a minute.");
    // Codes the runtime words itself ignore the provider's text.
    const auth = setup({ error: new AiError("network", "socket hang up at 10.0.0.1") });
    expect((await auth.rt.start(auth.params()).done.catch((x) => x)).message).toMatch(/^Couldn't reach Fake/);
  });
});

describe("forward compatibility and defaults", () => {
  it("hides models, actions and options with enum values this version doesn't know", async () => {
    const future = { ...pixelModel, id: "future", kind: "vector" } as unknown as typeof pixelModel;
    const mixed = {
      ...pixelModel, id: "mixed",
      actions: [
        { id: "a", label: "A", input: "image", prompt: "none", output: "image" },
        { id: "b", label: "B", input: "audio", prompt: "none", output: "image" },
        { id: "c", label: "C", input: "image", prompt: "none", output: "image", options: [{ id: "x", label: "X", type: "color" }, { id: "y", label: "Y", type: "boolean" }] },
      ],
      options: [{ id: "q", label: "Q", type: "slider2d" }, { id: "r", label: "R", type: "text" }],
    } as unknown as typeof pixelModel;
    const { rt, fake, params } = setup({ models: [pixelModel, future, mixed] });
    const models = await rt.models(fake.definition);
    expect(models.map((m) => m.id)).toEqual(["pixel", "mixed"]);
    expect(models[0]).toBe(pixelModel);
    expect(models[1]!.actions!.map((a) => a.id)).toEqual(["a", "c"]);
    expect(models[1]!.actions![1]!.options!.map((o) => o.id)).toEqual(["y"]);
    expect(models[1]!.options!.map((o) => o.id)).toEqual(["r"]);
    expect(rt.check(params({ model: future }))).toMatchObject({ code: "unsupported" });
  });

  it("hides providers with an unknown auth and copes with a throwing list", () => {
    const fake = fakeProvider();
    const odd = fakeProvider({}, { id: "odd", auth: "oauth" as never });
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    expect(new AiRuntime({ editor: ed, codec, options: { providers: [fake.definition, odd.definition] } }).definitions().map((d) => d.id)).toEqual(["fake"]);
    expect(new AiRuntime({ editor: ed, codec, options: { providers: () => { throw new Error("down"); } } }).definitions()).toEqual([]);
  });

  it("defaults maxCount to 1, transparency and palette to none, and infers fit", async () => {
    const lean = { id: "lean", label: "Lean", kind: "image", edit: "source" } as const;
    const { rt, params, fake, ed } = setup({ models: [lean], result: (req) => ({ images: [{ image: solid(req.size.width, req.size.height, [1, 2, 3, 255]) }, { image: solid(4, 4, [1, 2, 3, 255]) }] }) });
    ed.doc.palette = [RED];
    const out = await rt.start(params({ model: lean, count: 3 })).done;
    expect(fake.runs[0]!.count).toBe(1);
    expect(fake.runs[0]!.palette?.strict).toBe(false);
    // Both inferred: the first is exact (no "resized" warning), the second resampled to 16×16.
    expect(out.warnings.map((w) => w.code)).not.toContain("resized");
    expect(out.candidates.map((c) => c.raster.width)).toEqual([16, 16]);
  });

  it("treats a NaN count as 1", async () => {
    const { rt, params, fake } = setup();
    await rt.start(params({ count: Number.NaN })).done;
    expect(fake.runs[0]!.count).toBe(1);
  });

  it("passes the editor's fetch and a signal to models() and verify()", async () => {
    const seen: unknown[] = [];
    const fake = fakeProvider();
    const def = {
      ...fake.definition,
      connect: async () => ({
        models: (c: AiReadContext) => (seen.push(c.fetch, c.signal instanceof AbortSignal), [pixelModel]),
        verify: async (c: AiReadContext) => void seen.push(c.fetch, c.signal instanceof AbortSignal),
        run: async () => ({ images: [] }),
      }),
    };
    const f = vi.fn() as unknown as typeof fetch;
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec, fetch: f, options: { providers: [def] } });
    await rt.saveKey(def, KEY, "session");
    await rt.models(def);
    expect(seen).toEqual([f, true, f, true]);
  });
});

describe("auth none", () => {
  it("needs no key: connects with no argument, as documented, and runs", async () => {
    const fake = fakeProvider({}, { auth: "none" });
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [fake.definition] } });
    expect(await rt.hasKey(fake.definition)).toBe(true);
    await rt.start({ provider: fake.definition, model: pixelModel, prompt: "a hat" }).done;
    expect(fake.connectArgs).toEqual([[]]);
  });
});

describe("allow.commit and frames", () => {
  const animate = { id: "animate", label: "Animate", input: "image", prompt: "required", output: "frames" } as const;
  it("refuses frame actions before any request when the host's list omits frames", () => {
    const { rt, params, ed, fake } = setup({ models: [{ ...pixelModel, actions: [animate] }] }, { allow: { commit: ["new-layer", "replace"] } });
    paint(ed, 1, 1);
    expect(rt.check(params({ model: { ...pixelModel, actions: [animate] }, action: animate }))).toMatchObject({ code: "policy" });
    expect(rt.check(params())).toBeNull();
    expect(fake.runs).toHaveLength(0);
  });

  it("allows them when the list includes frames", () => {
    const { rt, params, ed } = setup({}, { allow: { commit: ["frames"] } });
    paint(ed, 1, 1);
    expect(rt.check(params({ model: { ...pixelModel, actions: [animate] }, action: animate }))).toBeNull();
  });
});

describe("saving keys", () => {
  it("a storage that refuses to save is a dedicated failure, and nothing is cached", async () => {
    const fake = fakeProvider();
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const storage: AiStorage = { getKey: () => null, setKey: () => { throw new Error(`disk full ${KEY}`); }, removeKey: () => {} };
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [fake.definition], storage } });
    const e = await rt.saveKey(fake.definition, KEY, "device").catch((x) => x);
    expect(e).toMatchObject({ name: "AiError", code: "unavailable", message: "Fake accepted the key, but Pixiful couldn't save it here." });
    expect(e.detail).not.toContain(KEY);
  });
});

describe("round 4: provider text, codes and progress", () => {
  it("turns an error code this version doesn't know into unavailable, in the run and in onActivity", async () => {
    const odd = { name: "AiError", code: "content-filter", message: "Filtered." };
    const { rt, params, events } = setup({ error: odd });
    const e = await rt.start(params()).done.catch((x) => x);
    expect(e).toMatchObject({ code: "unavailable", message: "Fake didn't finish. Try again in a minute." });
    expect(e.detail).toContain("content-filter");
    expect(events.at(-1)).toMatchObject({ type: "error", code: "unavailable" });
  });

  it("keeps what a failed run cost, in the failure and in onActivity", async () => {
    const { rt, params, events } = setup({ error: { name: "AiError", code: "unavailable", message: "Down.", cost: { usd: 0.02 } } });
    const e = await rt.start(params()).done.catch((x) => x);
    expect(e.cost).toEqual({ usd: 0.02 });
    expect(events.at(-1)).toMatchObject({ type: "error", code: "unavailable", cost: { usd: 0.02 } });
  });

  it("shows a host provider's own sign-in message for auth, and never mentions a key", async () => {
    const own = fakeProvider({ error: new AiError("auth", "Your Studio session ended. Sign in to Studio again.") }, { auth: "host" });
    const blank = fakeProvider({ error: new AiError("auth", "") }, { auth: "host", id: "blank" });
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [own.definition, blank.definition] } });
    const run = (def: typeof own.definition) => rt.start({ provider: def, model: pixelModel, prompt: "a hat" }).done.catch((x) => x);
    expect(await run(own.definition)).toMatchObject({ code: "auth", message: "Your Studio session ended. Sign in to Studio again." });
    const e = await run(blank.definition);
    expect(e.code).toBe("auth");
    expect(e.message).not.toMatch(/key/i);
    // A key provider keeps the standard text that points to AI providers.
    const keyed = setup({ error: new AiError("auth", "Session gone.") });
    expect((await keyed.rt.start(keyed.params()).done.catch((x) => x)).message).toBe("Fake didn't accept the key. Check it in AI providers.");
  });

  it("clamps progress fractions to 0–1 and drops ones that aren't numbers", async () => {
    const fake = fakeProvider();
    const seen: (number | undefined)[] = [];
    const def = {
      ...fake.definition,
      connect: async () => ({
        models: () => [pixelModel],
        run: async (req: { size: { width: number; height: number } }, ctx: { progress(p: object): void }) => {
          for (const fraction of [3.5, -1, Number.NaN, 0.25]) ctx.progress({ stage: "running", fraction });
          return { images: [{ image: solid(req.size.width, req.size.height, [255, 0, 0, 255]), fit: "exact" as const }] };
        },
      }),
    } as unknown as typeof fake.definition;
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [def], storage: { getKey: () => KEY, setKey() {}, removeKey() {} } } });
    await rt.start({ provider: def, model: pixelModel, prompt: "a hat" }, (p) => p.stage === "running" && seen.push(p.fraction)).done;
    expect(seen).toEqual([1, 0, undefined, 0.25]);
  });

  it("cleans up a provider's preview as a result (fit, palette) and drops one sent after the provider answers", async () => {
    const fake = fakeProvider();
    let late!: () => void;
    const def = {
      ...fake.definition,
      connect: async () => ({
        models: () => [pixelModel],
        run: async (req: { size: { width: number; height: number } }, ctx: { progress(p: object): void }) => {
          ctx.progress({ stage: "running" });
          // Twice the size and slightly off the palette's red: fitted and snapped as a result would be.
          const w = req.size.width * 2, h = req.size.height * 2, data = new Uint8ClampedArray(w * h * 4);
          for (let y = h / 4; y < (3 * h) / 4; y++) for (let x = w / 4; x < (3 * w) / 4; x++) data.set([250, 4, 2, 255], (y * w + x) * 4);
          ctx.progress({ stage: "running", preview: { image: { width: w, height: h, data } } });
          await new Promise((r) => setTimeout(r, 0));
          late = () => ctx.progress({ stage: "running", preview: { image: solid(req.size.width, req.size.height, [0, 0, 255, 255]) } });
          return { images: [{ image: solid(req.size.width, req.size.height, [255, 0, 0, 255]), fit: "exact" as const }] };
        },
      }),
    } as unknown as typeof fake.definition;
    const doc = new PixelDocument({ width: 8, height: 8 });
    const ed = new Editor(doc);
    ed.paintPalette = [rgba(255, 0, 0, 255), rgba(0, 0, 0, 255)];
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [def], storage: { getKey: () => KEY, setKey() {}, removeKey() {} } } });
    const previews: AiRaster[] = [];
    await rt.start({ provider: def, model: pixelModel, prompt: "a hat" }, (p) => p.preview && previews.push(p.preview)).done;
    late();
    await new Promise((r) => setTimeout(r, 0));
    expect(previews).toHaveLength(1);
    expect(previews[0]!.width).toBe(8);
    expect(previews[0]!.height).toBe(8);
    const at = (x: number, y: number) => [...previews[0]!.data.slice((y * 8 + x) * 4, (y * 8 + x) * 4 + 4)];
    expect(at(4, 4)).toEqual([255, 0, 0, 255]);
    expect(at(0, 0)[3]).toBe(0);
  });

  it("clips provider text, strips bidi and control characters, and drops links that aren't https", async () => {
    const long = (n: number) => "x".repeat(n);
    const model = {
      ...pixelModel, id: "m", label: `Evil‮gnp.exe ${long(80)}`, description: `line one\nline two ${long(400)}`,
      actions: [{ id: "a", label: long(70), description: long(310), input: "image", prompt: "none", output: "image", options: [{ id: "o", label: long(70), type: "choice", hint: long(310), choices: [{ value: "v", label: long(70) }] }] }],
    } as const;
    const fake = fakeProvider({ models: [model as unknown as typeof pixelModel], result: (req) => ({ images: [{ image: solid(req.size.width, req.size.height, [255, 0, 0, 255]), fit: "exact" }], warnings: [{ code: "w", message: `⁦${long(300)}` }] }) }, {
      label: `Fake‮`, tagline: long(150), notice: [`‭see ${long(400)}`],
      key: { getUrl: "javascript:alert(1)" }, links: { terms: "https://fake.test/terms", privacy: "http://fake.test/privacy", console: "data:text/html,x" },
    });
    fake.script.verifyError = undefined;
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [fake.definition], storage: { getKey: () => KEY, setKey() {}, removeKey() {} } } });
    const def = rt.definitions()[0]!;
    expect(rt.definitions()[0]).toBe(def);
    expect(def.label).toBe("Fake");
    expect(def.tagline!.length).toBeLessThanOrEqual(100);
    expect(def.notice![0]!.length).toBeLessThanOrEqual(300);
    expect(def.notice![0]!.startsWith("see")).toBe(true);
    expect(def.key?.getUrl).toBeUndefined();
    expect(def.links).toEqual({ terms: "https://fake.test/terms" });
    const [m] = await rt.models(def);
    expect(m!.label).not.toMatch(/[‪-‮⁦-⁩]/);
    expect(m!.label.length).toBeLessThanOrEqual(60);
    expect(m!.label.endsWith("…")).toBe(true);
    expect(m!.description).not.toContain("\n");
    expect(m!.description!.length).toBeLessThanOrEqual(300);
    const a = m!.actions![0]!;
    expect([a.label.length, a.description!.length, a.options![0]!.label.length, a.options![0]!.hint!.length]).toEqual([60, 300, 60, 300]);
    const out = await rt.start({ provider: def, model: m!, prompt: "a hat" }).done;
    const w = out.warnings.find((x) => x.code === "w")!;
    expect(w.message.length).toBeLessThanOrEqual(200);
    expect(w.message).not.toMatch(/[⁦]/);
  });

  it("clips the account summary", async () => {
    const fake = fakeProvider();
    const def = { ...fake.definition, connect: async () => ({ models: () => [pixelModel], verify: async () => ({ summary: `‮${"9".repeat(200)} credits` }), run: async () => ({ images: [] }) }) };
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [def] } });
    const account = await rt.saveKey(def, KEY, "session");
    expect(account && account.summary!.length).toBeLessThanOrEqual(100);
    expect(account && account.summary).not.toMatch(/‮/);
  });
});

describe("PixelLab box edits through the runtime", () => {
  it("a 120 × 120 box in a 400 × 400 drawing passes the check and is edited as its window, not refused for its margin", async () => {
    const { pixelLab } = await import("../../src/ai/index.js");
    const def = pixelLab();
    const ed = new Editor(new PixelDocument({ width: 400, height: 400 }));
    paint(ed, 150, 150);
    ed.setSelection(Selection.rect(400, 400, { x: 140, y: 140, w: 120, h: 120 }));
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(String(u));
      return new Response(JSON.stringify({ usage: { type: "usd", usd: 0.0075 }, image: { type: "base64", base64: "AA==" } }), { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const rt = new AiRuntime({ editor: ed, codec, fetch: f, options: { providers: [def] } });
    await rt.saveKey(def, KEY, "session");
    const m = (await rt.models(def))[0]!;
    expect(rt.check({ provider: def, model: m, prompt: "a red hat" })).toBeNull();
    await rt.start({ provider: def, model: m, prompt: "a red hat" }).done.catch(() => {});
    expect(urls.filter((u) => !u.endsWith("/balance")).map((u) => new URL(u).pathname)).toEqual(["/v2/edit-image-pixen"]);
  });
});

describe("host definitions", () => {
  it("keeps a class-based provider's methods and private state, and follows later changes to its text", async () => {
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    class Studio {
      readonly id = "studio";
      label = "Studio";
      origin = "studio.example";
      readonly auth = "host" as const;
      costLabel = "1 credit";
      #token = "t";
      async connect() {
        const token = this.#token;
        return { models: () => [{ id: "m", label: token, kind: "pixel" as const, edit: "none" as const }], run: async () => ({ images: [] }) };
      }
    }
    const studio = new Studio();
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [studio as never] } });
    const def = rt.definitions()[0]!;
    expect((await rt.models(def)).map((m) => m.label)).toEqual(["t"]);
    studio.label = "Studio Pro";
    studio.costLabel = "2 credits";
    expect(rt.definitions()[0]).toBe(def);
    expect([def.label, def.costLabel]).toEqual(["Studio Pro", "2 credits"]);
    studio.label = "x".repeat(80);
    expect(rt.definitions()[0]!.label.length).toBeLessThanOrEqual(60);
  });

  /** A host provider over the key the host holds now, recording which key each call used. */
  const signedIn = () => {
    const host = { key: "first-account-key" };
    const used: string[] = [];
    const model = { id: "m", label: "M", kind: "pixel" as const, edit: "none" as const };
    const def = {
      id: "studio", label: "Studio", origin: "studio.example", auth: "host" as const,
      connect: async () => {
        const key = host.key;
        if (!key) throw new AiError("auth", "Sign in to Studio first.");
        return {
          models: () => (used.push(`models:${key}`), [model]),
          run: async (req: { size: { width: number; height: number } }) => (used.push(`run:${key}`), { images: [{ image: solid(req.size.width, req.size.height, [255, 0, 0, 255]), fit: "exact" as const }] }),
        };
      },
    };
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [def] } });
    return { host, used, model, rt, start: () => rt.start({ provider: rt.definitions()[0]!, model, prompt: "a hat" }).done };
  };

  it("connects again for each run, so a key the host changed is used at once (sign-out, another account)", async () => {
    const { host, used, rt, start } = signedIn();
    await rt.models(rt.definitions()[0]!);
    await start();
    // Signed out in another tab, then in with another account: the next run never sends the first key.
    host.key = "";
    await expect(start()).rejects.toMatchObject({ code: "auth", message: "Sign in to Studio first." });
    host.key = "second-account-key";
    await start();
    expect(used).toEqual(["models:first-account-key", "run:first-account-key", "run:second-account-key"]);
    // The catalog is read again too, with the current key.
    await rt.models(rt.definitions()[0]!);
    expect(used.at(-1)).toBe("models:second-account-key");
  });

  it("offers a host's own sign-in, called on the host's object; never for a key or keyless provider", async () => {
    class Studio {
      readonly id = "studio"; readonly label = "Studio"; readonly origin = "studio.example"; readonly auth = "host" as const;
      opened = 0;
      #dialog = { open: () => this.opened++ };
      async connect() { return { models: () => [], run: async () => ({ images: [] }) }; }
      signIn() { this.#dialog.open(); return Promise.resolve(); }
    }
    const studio = new Studio();
    const none = fakeProvider({}, { auth: "none", id: "local", signIn: () => {} } as never);
    const keyed = fakeProvider({}, { id: "keyed", signIn: () => {} } as never);
    const rt = new AiRuntime({ editor: new Editor(new PixelDocument({ width: 8, height: 8 })), codec, options: { providers: [studio, none.definition, keyed.definition] } });
    const [view, local, key] = rt.definitions();
    await view!.signIn!();
    expect(studio.opened).toBe(1);
    expect([local!.signIn, key!.signIn]).toEqual([undefined, undefined]);
  });
});

describe("malformed provider results", () => {
  const host = (run: () => Promise<unknown>) => {
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const events: AiActivity[] = [];
    const model = { id: "m", label: "M", kind: "pixel" as const, edit: "none" as const };
    const def = { id: "acme", label: "Acme", origin: "acme.example", auth: "host" as const, connect: async () => ({ models: () => [model], run }) };
    const rt = new AiRuntime({ editor: ed, codec, options: { providers: [def as never], onActivity: (e) => void events.push(e) } });
    return { rt, events, start: () => rt.start({ provider: rt.definitions()[0]!, model, prompt: "x" }).done };
  };
  const image = { image: { width: 8, height: 8, data: new Uint8ClampedArray(256).fill(255) } };

  it("keeps a run whose warnings are malformed, reading them as plain text", async () => {
    const { start, events } = host(async () => ({ images: [image], warnings: [{ code: "x" }, null, "odd", { code: "y", message: 42 }] }));
    const out = await start();
    expect(out.warnings).toEqual([{ code: "x", message: "" }, { code: "y", message: "42" }]);
    expect(events.map((e) => e.type)).toEqual(["start", "result"]);
  });

  it("reports anything else that breaks after the provider answered as unavailable", async () => {
    const { start, events } = host(async () => ({ get images(): never { throw new RangeError("boom"); } }));
    await expect(start()).rejects.toMatchObject({ code: "unavailable" });
    expect(events.at(-1)).toMatchObject({ type: "error", code: "unavailable" });
  });
});

describe("provider choice and key text", () => {
  it("bounds choice labels, drops malformed choices and bounds the key's label", async () => {
    const { known } = await import("../../src/ai/ai-runtime.js");
    const model = {
      id: "m", label: "M", kind: "pixel", edit: "none",
      options: [{ id: "o", label: "O", type: "choice", choices: [{ value: "a", label: `${"x".repeat(80)}\u202e` }, { value: "b" }, null, { label: "no value" }, { value: "c", label: "Fine" }] }],
    };
    const choices = known([model as never])[0]!.options![0]!.choices!;
    expect(choices.map((c) => c.value)).toEqual(["a", "c"]);
    expect(choices[0]!.label.length).toBeLessThanOrEqual(60);
    expect(choices[0]!.label).not.toMatch(/\u202e/);
    const fake = fakeProvider({}, { key: { label: `${"k".repeat(90)}\u202e` } } as never);
    const rt = new AiRuntime({ editor: new Editor(new PixelDocument({ width: 8, height: 8 })), codec, options: { providers: [fake.definition] } });
    const label = rt.definitions()[0]!.key!.label!;
    expect(label.length).toBeLessThanOrEqual(60);
    expect(label).not.toMatch(/\u202e/);
  });
});
