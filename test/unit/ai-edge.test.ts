/**
 * Edge and torture cases for the AI runtime, normalization and commit
 * (docs/architecture/ai-providers.md §5–§7, §10): undo integrity, stale runs,
 * odd provider replies, host policy, big documents and the app's key storage.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { PixelBuffer, PixelDocument, rgba, Selection } from "../../src/core/index.js";
import { AiRuntime, type AiStartParams } from "../../src/ai/ai-runtime.js";
import { createCodec } from "../../src/ai/ai-codec.js";
import { AiError } from "../../src/ai/ai-http.js";
import { fitRaster, normalize, pixels, snapToPalette } from "../../src/ai/ai-normalize.js";
import type { AiActionInfo, AiActivity, AiCodec, AiModelInfo, AiOptions, AiRaster, AiRequest, AiResult, AiStorage } from "../../src/ai/types.js";
import type { EditPolicy } from "../../src/core/session.js";
import { fakeProvider, pixelModel, solid, subject } from "./fixtures/ai/fake-provider.js";

const KEY = "sk-TESTKEY-DO-NOT-LEAK-0123456789";
const RED = rgba(255, 0, 0);
const BLUE = rgba(0, 0, 255);
const GREEN = rgba(0, 255, 0);

const P = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5, button: 0, shift: false, alt: false, ctrl: false });

const okCodec = createCodec({ encodePng: async () => new Blob([]), decodeImage: async () => solid(1, 1, [0, 0, 0, 255]) });

/** No size limits, so whole-document runs on big canvases pass the guard. */
const bigModel: AiModelInfo = { ...pixelModel, id: "big", limits: undefined, editLimits: undefined };

interface SetupOpts {
  width?: number;
  height?: number;
  palette?: number[];
  policy?: EditPolicy;
  options?: Partial<AiOptions>;
  codec?: AiCodec;
  script?: Parameters<typeof fakeProvider>[0];
}

function setup(o: SetupOpts = {}) {
  const fake = fakeProvider(o.script ?? {});
  const doc = new PixelDocument({ width: o.width ?? 16, height: o.height ?? 16, palette: o.palette ?? [RED, BLUE] });
  if (o.policy) doc.host = { layerKeys: new Map(), frameKeys: new Map(), bounds: new Map(), policy: o.policy, ackSequence: 0 };
  const ed = new Editor(doc);
  ed.setPrimary(GREEN);
  const events: AiActivity[] = [];
  const keys = new Map<string, string>([["fake", KEY]]);
  const prefs = new Map<string, string | null>();
  const storage: AiStorage = {
    getKey: (id) => keys.get(id) ?? null,
    setKey: (id, k) => void keys.set(id, k),
    removeKey: (id) => void keys.delete(id),
    getPreference: (n) => prefs.get(n) ?? null,
    setPreference: (n, v) => void prefs.set(n, v),
  };
  const rt = new AiRuntime({
    editor: ed, codec: o.codec ?? okCodec, fetch: vi.fn() as unknown as typeof fetch,
    options: { providers: [fake.definition], storage, onActivity: (e) => void events.push(e), ...o.options },
  });
  const params = (extra: Partial<AiStartParams> = {}): AiStartParams => ({ provider: fake.definition, model: bigModel, prompt: "a red hat", ...extra });
  return { fake, ed, doc: () => ed.doc, rt, events, params, storage };
}

const cel = (ed: Editor, layerId = ed.activeLayerId, frameId = ed.activeFrameId) => ed.doc.peekCel(layerId, frameId);
const px = (ed: Editor, x: number, y: number, layerId = ed.activeLayerId, frameId = ed.activeFrameId) => cel(ed, layerId, frameId)?.get(x, y) ?? 0;
const paint = (ed: Editor, x: number, y: number, c = BLUE) => ed.doc.cel(ed.activeLayerId, ed.activeFrameId).set(x, y, c);
const snapshot = (ed: Editor) => ed.doc.layers.map((l) => ed.doc.frames.map((f) => [...(ed.doc.peekCel(l.id, f.id)?.data ?? [])].join(",")).join("|")).join("/");
const tick = () => new Promise((r) => setTimeout(r, 0));

/** A provider whose runs are resolved by the test, in order (installed once per fake). */
function deferred(fake: ReturnType<typeof fakeProvider>) {
  const pending: Array<{ resolve: (r: AiResult) => void; reject: (e: unknown) => void }> = [];
  const inner = fake.definition.connect;
  fake.definition.connect = async (k) => {
    const p = await inner(k);
    return { ...p, run: (req, ctx) => (fake.runs.push(req), fake.contexts.push(ctx), new Promise<AiResult>((resolve, reject) => void pending.push({ resolve, reject }))) };
  };
  return {
    resolve: (r: AiResult, i = pending.length - 1) => pending[i]!.resolve(r),
    reject: (e: unknown, i = pending.length - 1) => pending[i]!.reject(e),
  };
}

/** Solid color with the LAST pixel clear, so normalization does not key the whole image out. */
function opaqueish(w: number, h: number, c: [number, number, number, number] = [255, 0, 0, 255]): AiRaster {
  const r = solid(w, h, c);
  r.data.fill(0, r.data.length - 4);
  return r;
}

const solidResult = (w: number, h: number, rgbaV: [number, number, number, number] = [255, 0, 0, 255]): AiResult => ({ images: [{ image: opaqueish(w, h, rgbaV), fit: "exact" }] });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ─────────────────────────────────────────────── undo / redo integrity

describe("undo and redo integrity", () => {
  it("new-layer Keep survives many undo/redo cycles with exact pixels and one step", async () => {
    const { rt, ed, params } = setup();
    const before = snapshot(ed);
    const out = await rt.start(params()).done;
    // On a blank drawing a create goes into its layer by default; here, on a new one.
    const r = rt.commit(out, 0, "new-layer");
    expect(r.ok).toBe(true);
    const after = snapshot(ed);
    expect(ed.doc.history.size).toBe(1);
    for (let i = 0; i < 6; i++) {
      ed.undo();
      expect(snapshot(ed)).toBe(before);
      expect(ed.doc.layers.length).toBe(1);
      ed.redo();
      expect(snapshot(ed)).toBe(after);
      expect(ed.doc.layers.length).toBe(2);
    }
  });

  it("replace Keep (layer scope) survives many undo/redo cycles", async () => {
    const { rt, ed, params } = setup();
    paint(ed, 0, 0);
    paint(ed, 15, 15);
    const before = snapshot(ed);
    const out = await rt.start(params()).done;
    expect(out.commitModes[0]).toBe("replace");
    expect(rt.commit(out, 0).ok).toBe(true);
    const after = snapshot(ed);
    expect(after).not.toBe(before);
    for (let i = 0; i < 6; i++) {
      ed.undo();
      expect(snapshot(ed)).toBe(before);
      ed.redo();
      expect(snapshot(ed)).toBe(after);
    }
  });

  it("a second Keep of the same result after undo makes a fresh single step", async () => {
    const { rt, ed, params } = setup();
    const out = await rt.start(params()).done;
    expect(rt.commit(out, 0, "new-layer").ok).toBe(true);
    ed.undo();
    expect(rt.commit(out, 0, "new-layer").ok).toBe(true);
    expect(ed.doc.layers.length).toBe(2);
    ed.undo();
    expect(ed.doc.layers.length).toBe(1);
  });

  it("a stroke drawn during a box run stays outside the mask; replace through the mask is one undo", async () => {
    const { rt, ed, params, fake } = setup({ options: { allow: { commit: ["replace"] } } });
    const d = deferred(fake);
    paint(ed, 0, 0, BLUE);
    // Art inside the box makes it a box edit (over nothing it would draw something new).
    paint(ed, 7, 7, BLUE);
    ed.setSelection(Selection.rect(16, 16, { x: 6, y: 6, w: 2, h: 2 }));
    const h = rt.start(params({ model: pixelModel }));
    await tick();
    // The person draws while the AI works, inside the window but outside the box: the result doesn't write there.
    // (A stroke inside the box is a changed target: see "Keep never overwrites pixels drawn during the run".)
    ed.deselect();
    ed.setTool("pencil");
    ed.pointerDown(P(3, 3));
    ed.pointerUp();
    expect(px(ed, 3, 3)).toBe(GREEN);
    const req = fake.runs[0]!;
    d.resolve(solidResult(req.size.width, req.size.height));
    const out = await h.done;
    const r = rt.commit(out, 0);
    expect(r).toMatchObject({ ok: true });
    expect(ed.doc.layers.length).toBe(1);
    // Outside the box: the person's stroke and earlier pixels are untouched.
    expect(px(ed, 3, 3)).toBe(GREEN);
    expect(px(ed, 0, 0)).toBe(BLUE);
    // Inside the box: the result.
    expect(px(ed, 6, 6)).toBe(RED);
    expect(px(ed, 7, 7)).toBe(RED);
    expect(px(ed, 8, 8)).toBe(0);
    ed.undo();
    expect(px(ed, 6, 6)).toBe(0);
    expect(px(ed, 3, 3)).toBe(GREEN);
  });

  it("Keep writes into the captured frame, not the frame active at Keep", async () => {
    const { rt, ed, params, fake, events } = setup();
    ed.addFrame(false);
    const [f1, f2] = ed.doc.frames.map((f) => f.id);
    ed.setActiveFrame(f1!);
    const d = deferred(fake);
    const h = rt.start(params());
    await tick();
    ed.setActiveFrame(f2!);
    d.resolve(solidResult(16, 16));
    const out = await h.done;
    const r = rt.commit(out, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.frameIds).toEqual([f1]);
    expect(px(ed, 5, 5, r.layerId, f1)).toBe(RED);
    expect(px(ed, 5, 5, r.layerId, f2)).toBe(0);
    expect(events.find((e) => e.type === "commit")).toMatchObject({ frameIds: [f1] });
  });

  it("Keep while a floating paste is active places the paste as its own earlier step", async () => {
    const { rt, ed, params } = setup();
    paint(ed, 15, 15);
    ed.doc.history.clear();
    const out = await rt.start(params({ scope: "create" })).done;
    ed.setTool("move");
    ed.paste(new PixelBuffer(2, 2, new Uint32Array(4).fill(BLUE)), { x: 0, y: 0 });
    expect(ed.floating).not.toBeNull();
    const r = rt.commit(out, 0, "new-layer");
    expect(r.ok).toBe(true);
    expect(ed.floating).toBeNull();
    expect(ed.doc.history.size).toBe(2);
    ed.undo();
    expect(ed.doc.layers.length).toBe(1);
    expect(px(ed, 0, 0)).toBe(BLUE);
    ed.undo();
    expect(px(ed, 0, 0)).toBe(0);
    expect(px(ed, 15, 15)).toBe(BLUE);
  });

  it("the target layer deleted mid-run: only new-layer is offered and it lands on top", async () => {
    const { rt, ed, params, fake } = setup();
    ed.addLayer();
    const [l1, l2] = ed.doc.layers.map((l) => l.id);
    ed.setActiveLayer(l1!);
    paint(ed, 1, 1);
    const d = deferred(fake);
    const h = rt.start(params());
    await tick();
    ed.doc.removeLayer(l1!);
    d.resolve(solidResult(16, 16));
    const out = await h.done;
    expect(out.commitModes).toEqual(["new-layer"]);
    const r = rt.commit(out, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(ed.doc.layers.map((l) => l.id)).toEqual([l2, r.layerId]);
  });

  it("the target layer deleted after the result: Keep (default mode) falls back to a new layer (§6.3)", async () => {
    const { rt, ed, params } = setup();
    ed.addLayer();
    const [l1] = ed.doc.layers.map((l) => l.id);
    ed.setActiveLayer(l1!);
    paint(ed, 1, 1);
    const out = await rt.start(params()).done;
    expect(out.commitModes[0]).toBe("replace");
    ed.doc.removeLayer(l1!);
    // The surface's Keep passes no mode: §6.3 says replace is unavailable then, so a new layer is used.
    const r = rt.commit(out, 0);
    expect(r).toMatchObject({ ok: true });
  });
});

// ─────────────────────────────────────────────── frames

const animate: AiActionInfo = { id: "animate", label: "Animate", input: "image", prompt: "required", output: "frames" };
const editAll: AiActionInfo = { id: "edit-all", label: "Edit all frames", input: "frames", prompt: "required", output: "frames" };
const resizeAction: AiActionInfo = {
  id: "resize", label: "Resize", input: "image", prompt: "none", output: "image", size: "options",
  options: [{ id: "width", label: "W", type: "number", default: 64 }, { id: "height", label: "H", type: "number", default: 64 }],
};
const frameModel: AiModelInfo = { ...bigModel, actions: [animate, editAll, resizeAction] };

describe("frames output", () => {
  it("appends frames after the last frame, copying the captured frame's other layers, in order, one undo", async () => {
    const colors: [number, number, number, number][] = [[255, 0, 0, 255], [0, 0, 255, 255], [0, 255, 0, 255]];
    const { rt, ed, params } = setup({ palette: [RED, BLUE, GREEN], script: { result: (req) => ({ images: colors.map((c) => ({ image: opaqueish(req.size.width, req.size.height, c), fit: "exact" as const })) }) } });
    // Two frames, two layers; the background layer has a pixel the new frames must copy.
    const bg = ed.activeLayerId;
    paint(ed, 0, 0, GREEN);
    ed.addLayer();
    const top = ed.activeLayerId;
    paint(ed, 2, 2, BLUE);
    ed.addFrame(false);
    const [f1, fLast] = ed.doc.frames.map((f) => f.id);
    ed.setActiveFrame(f1!);
    ed.doc.history.clear();
    const out = await rt.start(params({ model: frameModel, action: animate })).done;
    expect(out.output).toBe("frames");
    expect(out.commitModes).toEqual(["frames"]);
    const r = rt.commit(out, 0, "frames");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Never interleaved into the existing animation; the first new frame is shown.
    expect(ed.doc.frames.map((f) => f.id)).toEqual([f1, fLast, ...r.frameIds]);
    expect(ed.activeFrameId).toBe(r.frameIds[0]);
    expect(r.frameIds.map((id) => px(ed, 5, 5, top, id))).toEqual([RED, BLUE, GREEN]);
    // The other layer is copied into each new frame.
    for (const id of r.frameIds) expect(px(ed, 0, 0, bg, id)).toBe(GREEN);
    expect(ed.doc.history.size).toBe(1);
    const snap = snapshot(ed);
    ed.undo();
    expect(ed.doc.frames.map((f) => f.id)).toEqual([f1, fLast]);
    ed.redo();
    expect(snapshot(ed)).toBe(snap);
  });

  it("Edit all frames writes into each frame, leaves other layers, one undo", async () => {
    const { rt, ed, params } = setup({
      script: { result: (req) => ({ images: req.frames!.map((_, i) => ({ image: opaqueish(req.size.width, req.size.height, i ? [0, 0, 255, 255] : [255, 0, 0, 255]), fit: "exact" as const })) }) },
    });
    paint(ed, 1, 1);
    ed.addFrame(true);
    ed.addLayer();
    const other = ed.activeLayerId;
    paint(ed, 0, 0, GREEN);
    ed.setActiveLayer(ed.doc.layers[0]!.id);
    ed.doc.history.clear();
    const before = snapshot(ed);
    const out = await rt.start(params({ model: frameModel, action: editAll })).done;
    const r = rt.commit(out, 0, "frames");
    expect(r.ok).toBe(true);
    const [f1, f2] = ed.doc.frames.map((f) => f.id);
    expect(ed.doc.frames.length).toBe(2);
    expect(px(ed, 4, 4, undefined, f1)).toBe(RED);
    expect(px(ed, 4, 4, undefined, f2)).toBe(BLUE);
    expect(px(ed, 0, 0, other, f2)).toBe(GREEN);
    expect(ed.doc.history.size).toBe(1);
    ed.undo();
    expect(snapshot(ed)).toBe(before);
  });

  it("Edit all frames keeps nothing when every frame comes back as it was, and writes only the frames that changed (round 5)", async () => {
    const frameCopies = (req: AiRequest) => req.frames!.map((f) => ({ image: { ...f, data: new Uint8ClampedArray(f.data) }, fit: "exact" as const }));
    const copies = (req: AiRequest) => ({ images: frameCopies(req) });
    const { rt, ed, params, events, fake } = setup({ script: { result: copies } });
    paint(ed, 1, 1);
    ed.addFrame(true);
    ed.doc.history.clear();
    const out = await rt.start(params({ model: frameModel, action: editAll })).done;
    expect(rt.commit(out, 0, "frames")).toEqual({ ok: false, code: "empty", message: "No changes to keep." });
    expect(ed.doc.history.size).toBe(0);
    expect(events.some((e) => e.type === "commit")).toBe(false);
    // One frame changed: only it is written and reported.
    fake.script.result = (req) => ({ images: frameCopies(req).map((x, i) => (i ? { image: opaqueish(req.size.width, req.size.height, [0, 0, 255, 255]), fit: "exact" as const } : x)) });
    const two = await rt.start(params({ model: frameModel, action: editAll })).done;
    const r = rt.commit(two, 0, "frames");
    expect(r).toMatchObject({ ok: true, frameIds: [ed.doc.frames[1]!.id] });
    expect(ed.doc.history.size).toBe(1);
  });

  it("Edit all frames refuses a locked or hidden target layer, but not another locked layer", async () => {
    for (const patch of [{ locked: true }, { visible: false }]) {
      const { rt, ed, params } = setup();
      paint(ed, 1, 1);
      ed.addFrame(true);
      const target = ed.activeLayerId;
      const out = await rt.start(params({ model: frameModel, action: editAll })).done;
      ed.doc.updateLayer(target, patch);
      const before = snapshot(ed);
      expect(rt.commit(out, 0, "frames")).toMatchObject({ ok: false, code: "policy" });
      expect(snapshot(ed)).toBe(before);
    }
    const { rt, ed, params } = setup();
    paint(ed, 1, 1);
    ed.addFrame(true);
    const target = ed.activeLayerId;
    ed.addLayer();
    ed.doc.updateLayer(ed.activeLayerId, { locked: true });
    ed.setActiveLayer(target);
    const out = await rt.start(params({ model: frameModel, action: editAll })).done;
    expect(rt.commit(out, 0, "frames").ok).toBe(true);
  });

  it("Edit all frames is stale when one of its frames was deleted mid-run", async () => {
    const { rt, ed, params, fake } = setup();
    paint(ed, 1, 1);
    ed.addFrame(true);
    const d = deferred(fake);
    const h = rt.start(params({ model: frameModel, action: editAll }));
    await tick();
    ed.doc.removeFrame(ed.doc.frames[1]!.id);
    d.resolve({ images: [0, 1].map(() => ({ image: opaqueish(16, 16), fit: "exact" as const })) });
    await expect(h.done).rejects.toMatchObject({ code: "stale" });
  });

  it("Resize (size from options) larger than the window: replaces the layer, centered, clipped to the canvas (L3)", async () => {
    const { rt, ed, params } = setup({ script: { result: (req) => solidResult(Number(req.options?.width), Number(req.options?.height)) } });
    paint(ed, 1, 1);
    const layer = ed.activeLayerId;
    const out = await rt.start(params({ model: frameModel, action: resizeAction, prompt: "", options: { width: 64, height: 64 } })).done;
    expect(out.candidates[0]!.raster.width).toBe(64);
    expect(out.commitModes).toEqual(["replace", "new-layer"]);
    const r = rt.commit(out, 0);
    expect(r).toMatchObject({ ok: true, layerId: layer });
    expect(ed.doc.layers).toHaveLength(1);
    expect(px(ed, 0, 0, layer)).toBe(RED);
    expect(px(ed, 15, 15, layer)).toBe(RED);
  });

  it("Resize smaller than the layer replaces all of it, centered, as one undo (L3)", async () => {
    const { rt, ed, params } = setup({ script: { result: (req) => solidResult(Number(req.options?.width), Number(req.options?.height)) } });
    for (let i = 0; i < 16; i++) paint(ed, i, i);
    const layer = ed.activeLayerId;
    ed.doc.history.clear();
    const out = await rt.start(params({ model: frameModel, action: resizeAction, prompt: "", options: { width: 8, height: 8 } })).done;
    const r = rt.commit(out, 0);
    expect(r).toMatchObject({ ok: true, layerId: layer });
    expect(ed.doc.layers).toHaveLength(1);
    // The old art outside the smaller redraw is gone; the redraw sits in the middle.
    expect(px(ed, 0, 0, layer)).toBe(0);
    expect(px(ed, 15, 15, layer)).toBe(0);
    expect(px(ed, 4, 4, layer)).toBe(RED);
    expect(px(ed, 11, 10, layer)).toBe(RED);
    expect(ed.doc.history.size).toBe(1);
    ed.undo();
    expect(px(ed, 0, 0, layer)).toBe(BLUE);
  });
});

// ─────────────────────────────────────────────── windows, shapes, sizes

describe("selection windows and odd shapes", () => {
  it("clamps the margin at every canvas edge and corner", () => {
    const { rt, ed } = setup({ width: 20, height: 12 });
    const at = (x: number, y: number, w: number, h: number) => {
      ed.setSelection(Selection.rect(20, 12, { x, y, w, h }));
      return rt.target("selection").window;
    };
    expect(at(0, 0, 1, 1)).toEqual({ x: 0, y: 0, width: 5, height: 5 });
    expect(at(19, 11, 1, 1)).toEqual({ x: 15, y: 7, width: 5, height: 5 });
    expect(at(0, 0, 20, 12)).toEqual({ x: 0, y: 0, width: 20, height: 12 });
    expect(at(18, 0, 2, 12)).toEqual({ x: 12, y: 0, width: 8, height: 12 });
  });

  it("a limit smaller than the doc keeps the box inside the shrunken window, at edges too", () => {
    const { rt, ed } = setup({ width: 100, height: 100 });
    for (const [x, y] of [[0, 0], [90, 90], [0, 90], [45, 45]] as const) {
      ed.setSelection(Selection.rect(100, 100, { x, y, w: 10, h: 10 }));
      const w = rt.target("selection", { maxWidth: 16, maxHeight: 16 }).window;
      expect(w.width).toBeLessThanOrEqual(16);
      expect(w.height).toBeLessThanOrEqual(16);
      expect(w.x).toBeGreaterThanOrEqual(0);
      expect(w.x + w.width).toBeLessThanOrEqual(100);
      expect(w.x).toBeLessThanOrEqual(x);
      expect(w.x + w.width).toBeGreaterThanOrEqual(x + 10);
      expect(w.y).toBeLessThanOrEqual(y);
      expect(w.y + w.height).toBeGreaterThanOrEqual(y + 10);
    }
  });

  it("a 1×1 box in the corner changes exactly that pixel", async () => {
    const { rt, ed, params } = setup({ script: { result: (req) => solidResult(req.size.width, req.size.height) } });
    paint(ed, 0, 0, BLUE);
    paint(ed, 1, 0, BLUE);
    ed.setSelection(Selection.rect(16, 16, { x: 0, y: 0, w: 1, h: 1 }));
    const out = await rt.start(params({ model: pixelModel })).done;
    expect(out.target.window).toEqual({ x: 0, y: 0, width: 5, height: 5 });
    const r = rt.commit(out, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = cel(ed, r.layerId)!;
    let n = 0;
    for (const v of c.data) if (v) n++;
    expect(n).toBe(1);
    expect(c.get(0, 0)).toBe(RED);
  });

  it("a box covering the whole canvas sends the whole canvas", async () => {
    const { rt, ed, params, fake } = setup({ width: 24, height: 10 });
    paint(ed, 3, 3);
    ed.selectAll();
    const out = await rt.start(params()).done;
    expect(fake.runs[0]!.size).toEqual({ width: 24, height: 10 });
    expect(fake.runs[0]!.mask!.data.every((v) => v === 1)).toBe(true);
    expect(rt.commit(out, 0).ok).toBe(true);
  });

  it("non-square docs: a square or swapped reply is fit to the window, then committed in place", async () => {
    const { rt, ed, params } = setup({ width: 40, height: 10, script: { result: () => ({ images: [{ image: opaqueish(10, 40), fit: "exact" }] }) } });
    const out = await rt.start(params()).done;
    expect(out.candidates[0]!.raster).toMatchObject({ width: 40, height: 10 });
    expect(out.warnings.map((w) => w.code)).toContain("resized");
    const r = rt.commit(out, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(px(ed, 39, 9, r.layerId)).toBe(RED);
  });

  it("refuses a 1×N area a pixel model can't take (minSide) before paying", () => {
    const { rt, ed, params, fake } = setup();
    ed.setSelection(Selection.rect(16, 16, { x: 0, y: 0, w: 1, h: 1 }));
    const m = { ...pixelModel, editLimits: { maxWidth: 32, maxHeight: 32, minSide: 16 } };
    expect(rt.check(params({ model: m }))?.code).toBe("too-large");
    expect(fake.runs.length).toBe(0);
  });

  it("refuses an area smaller than minArea before paying, naming the smallest square", async () => {
    const { rt, params, fake } = setup();
    const m = { ...pixelModel, limits: { maxWidth: 64, maxHeight: 64, minArea: 1000 } };
    const f = rt.check(params({ model: m }));
    expect(f).toMatchObject({ code: "too-large", message: "Fake Pixel needs an area of at least 32 × 32 pixels. Select a larger area or use a bigger canvas." });
    await expect(rt.start(params({ model: m })).done).rejects.toMatchObject({ code: "too-large" });
    expect(fake.runs.length).toBe(0);
    expect(rt.check(params({ model: { ...m, limits: { ...m.limits, minArea: 256 } } }))).toBeNull();
  });
});

describe("big documents (timed)", () => {
  it("a 512×512 create normalizes, snaps and commits quickly", async () => {
    const { rt, ed, params } = setup({ width: 512, height: 512, script: { result: (req) => ({ images: [{ image: subject(req.size.width, req.size.height), fit: "exact" }] }) } });
    const t0 = performance.now();
    const out = await rt.start(params()).done;
    const r = rt.commit(out, 0);
    const ms = performance.now() - t0;
    expect(r.ok).toBe(true);
    expect(ms).toBeLessThan(1500);
    ed.undo();
    ed.redo();
    // A blank drawing: into its one layer (round 5).
    expect(ed.doc.layers.length).toBe(1);
  });

  it("a 1024×768 replace from a 1024×1024 resample is under 3 s", async () => {
    const { rt, ed, params } = setup({ width: 1024, height: 768, script: { result: () => ({ images: [{ image: noise(1024, 1024), fit: "resample" }] }) } });
    paint(ed, 0, 0);
    const t0 = performance.now();
    const out = await rt.start(params()).done;
    expect(rt.commit(out, 0).ok).toBe(true);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(3000);
  });

  it("a 4096² reply for a 64×64 window normalizes in under 3 s", () => {
    const big = solid(4096, 4096, [255, 255, 255, 255]);
    // A subject in the middle so keying has work to do.
    for (let y = 1500; y < 2500; y++) for (let x = 1500; x < 2500; x++) big.data.set([200, 10, 10, 255], (y * 4096 + x) * 4);
    const t0 = performance.now();
    const n = normalize(big, { width: 64, height: 64, fit: "resample", transparent: true, keyAlways: true, label: "X" });
    const ms = performance.now() - t0;
    expect(n.raster.width).toBe(64);
    expect(new Uint32Array(n.raster.data.buffer)[0]).toBe(0);
    expect(new Uint32Array(n.raster.data.buffer)[32 * 64 + 32]! >>> 24).toBe(255);
    expect(ms).toBeLessThan(3000);
  });

  it("snapping 512×512 unique colors to 256 palette entries is under 2 s", () => {
    const pal = Array.from({ length: 256 }, (_, i) => rgba(i, 255 - i, (i * 7) & 255));
    const r = noise(512, 512);
    const t0 = performance.now();
    const s = snapToPalette(r, pal);
    const ms = performance.now() - t0;
    const set = new Set(pal.map((c) => c & 0xffffff));
    expect(new Uint32Array(s.data.buffer).every((c) => set.has(c & 0xffffff))).toBe(true);
    expect(ms).toBeLessThan(2000);
  });

  it("fitRaster to 1×1 and from 1×1 stays in bounds", () => {
    expect(fitRaster(solid(7, 3, [1, 2, 3, 255]), 1, 1).data.length).toBe(4);
    expect(fitRaster(solid(1, 1, [1, 2, 3, 255]), 9, 5).data.length).toBe(9 * 5 * 4);
    expect(fitRaster(solid(3, 1000, [1, 2, 3, 255]), 2, 2).data.length).toBe(16);
  });
});

function noise(w: number, h: number): AiRaster {
  const data = new Uint8ClampedArray(w * h * 4);
  let s = 12345;
  for (let i = 0; i < data.length; i += 4) {
    s = (s * 1103515245 + 12345) >>> 0;
    data[i] = s & 255;
    data[i + 1] = (s >>> 8) & 255;
    data[i + 2] = (s >>> 16) & 255;
    data[i + 3] = 255;
  }
  return { width: w, height: h, data };
}

// ─────────────────────────────────────────────── palettes

describe("palettes", () => {
  it("one color: every opaque pixel becomes it", async () => {
    const { rt, params, fake } = setup({ palette: [GREEN], script: { result: (req) => ({ images: [{ image: noise(req.size.width, req.size.height), fit: "exact" }] }) } });
    const out = await rt.start(params()).done;
    expect(fake.runs[0]!.palette?.colors).toEqual(["#00ff00"]);
    expect(new Uint32Array(out.candidates[0]!.raster.data.buffer).every((c) => c === 0 || c === GREEN)).toBe(true);
  });

  it("transparent entries are neither sent nor snapped to; an all-clear palette sends none and keeps colors", async () => {
    const a = setup({ palette: [0, rgba(1, 2, 3, 0), RED, RED] });
    await a.rt.start(a.params()).done;
    expect(a.fake.runs[0]!.palette?.colors).toEqual(["#ff0000"]);
    const b = setup({ palette: [0, rgba(9, 9, 9, 0)], script: { result: (req) => solidResult(req.size.width, req.size.height, [12, 34, 56, 255]) } });
    // (the last pixel is clear, so the background is not keyed)
    const out = await b.rt.start(b.params()).done;
    expect(b.fake.runs[0]!.palette).toBeUndefined();
    expect(new Uint32Array(out.candidates[0]!.raster.data.buffer)[0]).toBe(rgba(12, 34, 56));
  });

  it("256 colors are all sent", async () => {
    const pal = Array.from({ length: 256 }, (_, i) => rgba(i, 0, 255 - i));
    const { rt, params, fake } = setup({ palette: pal });
    await rt.start(params()).done;
    expect(fake.runs[0]!.palette?.colors.length).toBe(256);
  });

  it("repalette over many candidates round-trips exactly and every version can be kept", async () => {
    const { rt, ed, params } = setup({
      script: { result: (req) => ({ images: Array.from({ length: 4 }, () => ({ image: noise(req.size.width, req.size.height), fit: "exact" as const })) }) },
    });
    const out = await rt.start(params({ count: 4 })).done;
    expect(out.candidates.length).toBe(4);
    const kept = await rt.repalette(out, "keep");
    const back = await rt.repalette(kept, "document");
    const again = await rt.repalette(back, "keep");
    for (let i = 0; i < 4; i++) {
      expect([...back.candidates[i]!.raster.data]).toEqual([...out.candidates[i]!.raster.data]);
      expect([...again.candidates[i]!.raster.data]).toEqual([...kept.candidates[i]!.raster.data]);
    }
    for (const o of [out, kept, back, again]) expect(rt.commit(o, 3, "new-layer").ok).toBe(true);
    expect(ed.doc.layers.length).toBe(5);
  });
});

// ─────────────────────────────────────────────── stale and lifecycle

describe("stale and lifecycle", () => {
  it("a canvas resize mid-run is stale", async () => {
    const { rt, ed, params, fake } = setup();
    const d = deferred(fake);
    const h = rt.start(params());
    await tick();
    ed.doc.resize(20, 20);
    d.resolve(solidResult(16, 16));
    await expect(h.done).rejects.toMatchObject({ code: "stale", message: "The canvas size changed since the AI started." });
  });

  it("a resize after the result, before Keep, refuses Keep as stale and writes nothing", async () => {
    const { rt, ed, params } = setup();
    const out = await rt.start(params()).done;
    ed.doc.resize(10, 10);
    const before = snapshot(ed);
    expect(rt.commit(out, 0)).toMatchObject({ ok: false, code: "stale" });
    expect(snapshot(ed)).toBe(before);
  });

  it("a new document mid-run and after the result is stale both times", async () => {
    const { rt, ed, params, fake } = setup();
    const d = deferred(fake);
    const first = rt.start(params());
    await tick();
    d.resolve(solidResult(16, 16));
    const out = await first.done;
    ed.setDocument(new PixelDocument({ width: 16, height: 16 }));
    expect(rt.commit(out, 0)).toMatchObject({ ok: false, code: "stale" });
    expect(ed.doc.layers.length).toBe(1);
    const h = rt.start(params());
    await tick();
    ed.setDocument(new PixelDocument({ width: 16, height: 16 }));
    d.resolve(solidResult(16, 16));
    await expect(h.done).rejects.toMatchObject({ code: "stale" });
  });

  it("a provider that resolves after Stop is ignored: one cancel event, no result", async () => {
    const { rt, params, fake, events, ed } = setup();
    const d = deferred(fake);
    const h = rt.start(params());
    await tick();
    h.stop();
    d.resolve(solidResult(16, 16));
    await expect(h.done).rejects.toMatchObject({ code: "cancelled" });
    await tick();
    expect(events.map((e) => e.type)).toEqual(["start", "cancel"]);
    expect(ed.doc.layers.length).toBe(1);
  });

  it("Stop then Generate again at once: the second run works and the first's late reply is ignored", async () => {
    const { rt, params, fake } = setup();
    const d = deferred(fake);
    const h1 = rt.start(params());
    await tick();
    h1.stop();
    await h1.done.catch(() => {});
    expect(rt.busy).toBe(false);
    const h2 = rt.start(params({ prompt: "second" }));
    await tick();
    d.resolve(solidResult(16, 16, [0, 0, 255, 255]), 0);
    d.resolve(solidResult(16, 16, [255, 0, 0, 255]), 1);
    const out = await h2.done;
    expect(new Uint32Array(out.candidates[0]!.raster.data.buffer)[0]).toBe(RED);
    expect(out.provenance.prompt).toBe("second");
  });

  it("a provider that never settles and ignores its signal still times out and frees the slot", async () => {
    vi.useFakeTimers();
    const { rt, params, fake } = setup();
    const inner = await fake.definition.connect(KEY);
    fake.definition.connect = async () => ({ ...inner, run: () => new Promise<AiResult>(() => {}) });
    const h = rt.start(params({ model: { ...bigModel, timeoutMs: 500 } }));
    const done = expect(h.done).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(501);
    await done;
    expect(rt.busy).toBe(false);
  });

  it("destroy mid-run cancels, and a later start says the editor was closed", async () => {
    const { rt, params, fake } = setup({ script: { hang: true } });
    const h = rt.start(params());
    await tick();
    rt.destroy();
    await expect(h.done).rejects.toMatchObject({ code: "cancelled" });
    expect(fake.contexts[0]!.signal.aborted).toBe(true);
    await expect(rt.start(params()).done).rejects.toMatchObject({ code: "cancelled", message: "This editor was closed." });
  });

  it("an onProgress or onActivity that throws never breaks a run", async () => {
    const reportError = vi.fn();
    vi.stubGlobal("reportError", reportError);
    const { rt, params } = setup({ options: { onActivity: () => { throw new Error("host bug"); } } });
    const out = await rt.start(params(), () => { throw new Error("ui bug"); }).done;
    expect(rt.commit(out, 0).ok).toBe(true);
    expect(reportError).toHaveBeenCalled();
  });
});

describe("odd provider replies", () => {
  const thrown: Array<[string, unknown]> = [
    ["a string", "boom"], ["null", null], ["undefined", undefined], ["a number", 42],
    ["a plain object", { code: "quota", message: "fake quota" }], ["a symbol", Symbol("x")],
    ["an object without a prototype", Object.create(null)],
    ["an object whose toString throws", { toString() { throw new Error("nope"); } }],
  ];
  for (const [what, value] of thrown) {
    it(`a provider throwing ${what} fails with a classified AiError and frees the slot`, async () => {
      const { rt, params, events, fake } = setup();
      // The fake provider treats a falsy `error` as none, so run is replaced to throw the value itself.
      const inner = await fake.definition.connect(KEY);
      fake.definition.connect = async () => ({ ...inner, run: async () => { throw value; } });
      const e = await rt.start(params()).done.then(() => null, (x: unknown) => x);
      expect(e).toMatchObject({ name: "AiError" });
      expect(typeof (e as { code?: unknown }).code).toBe("string");
      expect(typeof (e as { message?: unknown }).message).toBe("string");
      expect(rt.busy).toBe(false);
      expect(events.at(-1)).toMatchObject({ type: "error" });
      expect(typeof (events.at(-1) as { code?: unknown }).code).toBe("string");
    });
  }

  for (const [what, result] of [["no images", { images: [] }], ["null", null], ["undefined", undefined], ["images: null", { images: null }]] as const) {
    it(`a reply with ${what} is bad-response`, async () => {
      const { rt, params, fake } = setup();
      // The fake provider answers null/undefined with its default, so run is replaced here.
      const inner = await fake.definition.connect(KEY);
      fake.definition.connect = async () => ({ ...inner, run: async () => result as unknown as AiResult });
      await expect(rt.start(params()).done).rejects.toMatchObject({ code: "bad-response" });
    });
  }

  it("a corrupt PNG or non-image blob is bad-response", async () => {
    const codec = createCodec({ encodePng: async () => new Blob([]), decodeImage: async () => { throw new DOMException("The source image cannot be decoded.", "EncodingError"); } });
    const { rt, params } = setup({ codec, script: { result: () => ({ images: [{ image: new Blob(["not a png"], { type: "text/plain" }), fit: "exact" }] }) } });
    await expect(rt.start(params()).done).rejects.toMatchObject({ code: "bad-response" });
    expect(rt.busy).toBe(false);
  });

  it("a raster with the wrong byte count, zero size or NaN size is bad-response", async () => {
    for (const image of [
      { width: 4, height: 4, data: new Uint8ClampedArray(10) },
      { width: 0, height: 0, data: new Uint8ClampedArray(0) },
      { width: Number.NaN, height: 4, data: new Uint8ClampedArray(16) },
    ]) {
      const { rt, params } = setup({ script: { result: () => ({ images: [{ image, fit: "exact" }] }) } });
      await expect(rt.start(params()).done).rejects.toMatchObject({ code: "bad-response" });
    }
  });

  it("wrong-size exact images are scaled with a warning; a mix of sizes still gives same-size candidates", async () => {
    const { rt, params } = setup({ script: { result: () => ({ images: [{ image: solid(8, 8, [255, 0, 0, 255]), fit: "exact" }, { image: solid(33, 17, [0, 0, 255, 255]), fit: "exact" }] }) } });
    const out = await rt.start(params({ count: 2 })).done;
    expect(out.candidates.map((c) => [c.raster.width, c.raster.height])).toEqual([[16, 16], [16, 16]]);
    expect(out.warnings.filter((w) => w.code === "resized").length).toBe(1);
  });

  it("a data view at an odd byte offset is read correctly", async () => {
    const buf = new Uint8ClampedArray(16 * 16 * 4 + 1);
    const view = buf.subarray(1);
    for (let i = 0; i < view.length - 4; i += 4) view.set([255, 0, 0, 255], i);
    const { rt, params } = setup({ script: { result: () => ({ images: [{ image: { width: 16, height: 16, data: view }, fit: "exact" }] }) } });
    const out = await rt.start(params()).done;
    expect(new Uint32Array(out.candidates[0]!.raster.data.buffer)[0]).toBe(RED);
  });

  it("warnings and sentPrompt from the provider never carry the key", async () => {
    const { rt, params, events } = setup({
      script: { result: (req) => ({ images: [{ image: subject(req.size.width, req.size.height), fit: "exact" }], warnings: [{ code: "x", message: `used ${KEY}` }], sentPrompt: `Bearer ${KEY} draw` }) },
    });
    const out = await rt.start(params()).done;
    rt.commit(out, 0);
    const all = JSON.stringify({ events, w: out.warnings, p: out.provenance });
    expect(all).not.toContain(KEY);
  });
});

// ─────────────────────────────────────────────── host policy

describe("host policy", () => {
  it("fixed-structure: create on an empty layer offers replace only and writes only the result's pixels", async () => {
    const { rt, ed, params } = setup({ policy: { preset: "fixed-structure" }, script: { result: (req) => ({ images: [{ image: subject(req.size.width, req.size.height), fit: "exact" }] }) } });
    const out = await rt.start(params()).done;
    expect(out.commitModes).toEqual(["replace"]);
    expect(rt.commit(out, 0, "new-layer")).toMatchObject({ ok: false, code: "policy" });
    expect(rt.commit(out, 0).ok).toBe(true);
    expect(ed.doc.layers.length).toBe(1);
    expect(px(ed, 0, 0)).toBe(0);
    expect(px(ed, 1, 0)).toBe(RED);
  });

  it("fixed-structure refuses an action that adds frames before any request", () => {
    const { rt, params, fake, ed } = setup({ policy: { preset: "fixed-structure" } });
    paint(ed, 1, 1);
    expect(rt.check(params({ model: frameModel, action: animate }))?.code).toBe("policy");
    expect(fake.runs.length).toBe(0);
  });

  it("allow.commit ['new-layer'] on a layer edit: new layer, replace refused", async () => {
    const { rt, ed, params } = setup({ options: { allow: { commit: ["new-layer"] } } });
    paint(ed, 1, 1);
    const out = await rt.start(params()).done;
    expect(out.commitModes).toEqual(["new-layer"]);
    expect(rt.commit(out, 0, "replace")).toMatchObject({ ok: false, code: "policy" });
    expect(rt.commit(out, 0).ok).toBe(true);
    expect(ed.doc.layers.length).toBe(2);
  });

  it("allow.commit [] refuses before any request", () => {
    const { rt, params, fake } = setup({ options: { allow: { commit: [] } } });
    expect(rt.check(params())?.code).toBe("policy");
    expect(fake.runs.length).toBe(0);
  });

  it("allow.scopes and an explicit scope override", () => {
    const { rt, ed, params } = setup({ options: { allow: { scopes: ["selection", "create"] } } });
    paint(ed, 1, 1);
    expect(rt.check(params())?.code).toBe("policy");
    expect(rt.check(params({ scope: "create" }))).toBeNull();
  });

  it("allow.actions false and allow.model", () => {
    const a = setup({ options: { allow: { actions: false } } });
    paint(a.ed, 1, 1);
    expect(a.rt.check(a.params({ model: frameModel, action: animate }))?.code).toBe("policy");
    const b = setup({ options: { allow: { model: (_p, m) => m.id !== "big" } } });
    expect(b.rt.check(b.params())?.code).toBe("policy");
    expect(b.rt.check(b.params({ model: pixelModel }))).toBeNull();
  });

  it("a providers thunk that later returns [] refuses the next run; invalid ids are dropped", () => {
    let on = true;
    const fake = fakeProvider();
    const bad = fakeProvider({}, { id: "Bad ID!" });
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec: okCodec, options: { providers: () => (on ? [fake.definition, bad.definition] : []) } });
    expect(rt.definitions().map((d) => d.id)).toEqual(["fake"]);
    const params: AiStartParams = { provider: fake.definition, model: bigModel, prompt: "x" };
    expect(rt.check(params)).toBeNull();
    on = false;
    expect(rt.check(params)).toMatchObject({ code: "policy" });
  });

  it("a providers thunk that throws does not crash check()", () => {
    const fake = fakeProvider();
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec: okCodec, options: { providers: () => { throw new Error("host down"); } } });
    let threw = false;
    try {
      rt.check({ provider: fake.definition, model: bigModel, prompt: "x" });
    } catch {
      threw = true;
    }
    expect(threw).toBe(false);
  });

  it("a writable() refusal at Keep keeps the result for another try", async () => {
    let block = true;
    const { rt, ed, params } = setup({ policy: { writable: () => (block ? "Protected." : true) } });
    paint(ed, 1, 1);
    const out = await rt.start(params()).done;
    expect(rt.commit(out, 0)).toMatchObject({ ok: false, code: "policy", message: "Protected." });
    block = false;
    expect(rt.commit(out, 0).ok).toBe(true);
  });

  it("activity payloads carry no key and no pixel arrays", async () => {
    const { rt, params, events, ed } = setup();
    paint(ed, 1, 1);
    ed.setSelection(Selection.rect(16, 16, { x: 2, y: 2, w: 4, h: 4 }));
    const out = await rt.start(params({ model: pixelModel })).done;
    rt.commit(out, 0);
    expect(events.map((e) => e.type)).toEqual(["start", "result", "commit"]);
    const hasTyped = (v: unknown): boolean => ArrayBuffer.isView(v) || (!!v && typeof v === "object" && Object.values(v).some(hasTyped));
    for (const e of events) expect(hasTyped(e)).toBe(false);
    expect(JSON.stringify(events)).not.toContain(KEY);
  });
});

// ─────────────────────────────────────────────── storage

function memoryStorage(fail: { get?: boolean; set?: boolean } = {}): Storage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => { if (fail.get) throw new Error("SecurityError"); return map.get(k) ?? null; },
    setItem: (k: string, v: string) => { if (fail.set) throw new DOMException("full", "QuotaExceededError"); map.set(k, String(v)); },
    removeItem: (k: string) => { if (fail.set) throw new Error("blocked"); map.delete(k); },
    clear: () => map.clear(),
  };
}

async function loadStorage(local: Storage, session: Storage) {
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("sessionStorage", session);
  vi.resetModules();
  return (await import("../../app/ai-storage.js")).appAiStorage;
}

describe("app key storage", () => {
  it("device and session keep exactly one copy; Remove clears both", async () => {
    const local = memoryStorage();
    const session = memoryStorage();
    const s = await loadStorage(local, session);
    await s.setKey("pixellab", "k1", "session");
    expect(session.map.get("pixiful:ai-key:pixellab")).toBe("k1");
    expect(local.map.has("pixiful:ai-key:pixellab")).toBe(false);
    await s.setKey("pixellab", "k2", "device");
    expect(local.map.get("pixiful:ai-key:pixellab")).toBe("k2");
    expect(session.map.has("pixiful:ai-key:pixellab")).toBe(false);
    expect(await s.getKey("pixellab")).toBe("k2");
    await s.removeKey("pixellab");
    expect(await s.getKey("pixellab")).toBeNull();
    expect(local.map.size + session.map.size).toBe(0);
  });

  it("recent prompts are kept no more durably than the keys: on the device only while a key is remembered there", async () => {
    const local = memoryStorage();
    const session = memoryStorage();
    // An older build left them on the device with only a tab key: they move to the tab.
    local.map.set("pixiful:ai:prompts", '["a"]');
    const s = await loadStorage(local, session);
    await s.setKey("openai", "k1", "session");
    expect(await s.getPreference!("prompts")).toBe('["a"]');
    await s.setPreference!("prompts", '["b"]');
    expect(session.map.get("pixiful:ai:prompts")).toBe('["b"]');
    expect(local.map.has("pixiful:ai:prompts")).toBe(false);
    // Other preferences are not user text and stay on the device.
    await s.setPreference!("model", "openai/x");
    expect(local.map.get("pixiful:ai:model")).toBe("openai/x");
    // Remember on this device: the prompts follow the key there, and back to the tab once no key is remembered.
    await s.setKey("gemini", "k2", "device");
    expect(local.map.get("pixiful:ai:prompts")).toBe('["b"]');
    expect(session.map.has("pixiful:ai:prompts")).toBe(false);
    await s.removeKey("gemini");
    expect(session.map.get("pixiful:ai:prompts")).toBe('["b"]');
    expect(local.map.has("pixiful:ai:prompts")).toBe(false);
    await s.setPreference!("prompts", null);
    expect(local.map.has("pixiful:ai:prompts") || session.map.has("pixiful:ai:prompts")).toBe(false);
  });

  it("a store that throws on write keeps the key in memory for the page; on read returns null", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = await loadStorage(memoryStorage({ set: true }), memoryStorage({ set: true }));
    await s.setKey("openai", "k", "device");
    expect(await s.getKey("openai")).toBe("k");
    expect(warn).toHaveBeenCalled();
    await s.removeKey("openai");
    expect(await s.getKey("openai")).toBeNull();
    const r = await loadStorage(memoryStorage({ get: true }), memoryStorage({ get: true }));
    expect(await r.getKey("openai")).toBeNull();
    expect(await r.getPreference!("model")).toBeNull();
  });

  it("corrupted values: an empty key counts as no key; junk preferences fall back", async () => {
    const local = memoryStorage();
    local.map.set("pixiful:ai-key:fake", "");
    local.map.set("pixiful:ai:model", "///");
    local.map.set("pixiful:ai:palette", "{garbage");
    const s = await loadStorage(local, memoryStorage());
    const fake = fakeProvider();
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const rt = new AiRuntime({ editor: ed, codec: okCodec, options: { providers: [fake.definition], storage: s } });
    expect(await rt.hasKey(fake.definition)).toBe(false);
    await expect(rt.start({ provider: fake.definition, model: bigModel, prompt: "x" }).done).rejects.toMatchObject({ code: "auth" });
    expect(fake.connects).toEqual([]);
  });

  it("a host storage whose getKey throws makes start fail cleanly, not hang", async () => {
    const fake = fakeProvider();
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const storage: AiStorage = { getKey: () => { throw new Error("vault locked"); }, setKey: () => {}, removeKey: () => {} };
    const rt = new AiRuntime({ editor: ed, codec: okCodec, options: { providers: [fake.definition], storage } });
    const e = await rt.start({ provider: fake.definition, model: bigModel, prompt: "x" }).done.catch((x) => x);
    expect(e).toMatchObject({ name: "AiError" });
    expect(rt.busy).toBe(false);
  });

  it("saveKey with a storage that refuses to save reports an AiError, not a raw throw", async () => {
    const fake = fakeProvider();
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const storage: AiStorage = { getKey: () => null, setKey: () => { throw new Error("quota"); }, removeKey: () => {} };
    const rt = new AiRuntime({ editor: ed, codec: okCodec, options: { providers: [fake.definition], storage } });
    const e = await rt.saveKey(fake.definition, KEY, "device").catch((x) => x);
    expect(e).toMatchObject({ name: "AiError" });
  });
});

// ─────────────────────────────────────────────── misc guards

describe("misc guards", () => {
  it("count is clamped to the model's maxCount and to at least 1", async () => {
    const { rt, params, fake } = setup();
    await rt.start(params({ count: 99 })).done;
    await rt.start(params({ count: 0 })).done;
    expect(fake.runs.map((r) => r.count)).toEqual([4, 1]);
  });

  it("a prompt of exactly maxPromptLength passes; whitespace is trimmed first", () => {
    const { rt, params } = setup();
    expect(rt.check(params({ prompt: `  ${"x".repeat(1000)}  ` }))).toBeNull();
  });

  it("commit with an out-of-range index is empty, not a throw", async () => {
    const { rt, params } = setup();
    const out = await rt.start(params()).done;
    expect(rt.commit(out, 5)).toMatchObject({ ok: false, code: "empty" });
    expect(rt.commit(out, -1)).toMatchObject({ ok: false, code: "empty" });
  });

  it("AiError from a provider keeps its own code (forbidden shows detail, redacted)", async () => {
    const { rt, params } = setup({ script: { error: new AiError("forbidden", `Tier 2 needed for ${KEY}`) } });
    const e = await rt.start(params()).done.catch((x) => x);
    expect(e.code).toBe("forbidden");
    expect(e.message).not.toContain(KEY);
    expect(e.message).toContain("Tier 2");
  });
});

// ─────────────────────────────────────────────── round-3 review fixes

describe("runtime hardening (round 3)", () => {
  it("drops null, non-object and id-less definitions instead of throwing", () => {
    const fake = fakeProvider();
    const junk = [null, undefined, 7, "openai", { label: "No id", auth: "key" }, { id: 5, auth: "key" }, fake.definition];
    const { rt } = setup({ options: { providers: junk as never } });
    expect(rt.definitions().map((d) => d.id)).toEqual(["fake"]);
  });

  it("shows only the first line of a provider message, clipped at a word to about 200 characters", async () => {
    const long = `${"word ".repeat(60)}${KEY} tail`;
    const { rt, params } = setup({ script: { error: new AiError("invalid", `${long}\nsecond line`) } });
    const e = await rt.start(params()).done.catch((x) => x);
    expect(e.code).toBe("invalid");
    expect(e.message.length).toBeLessThanOrEqual(201);
    expect(e.message.endsWith("…")).toBe(true);
    expect(e.message).toMatch(/^word( word)*…$/);
    expect(e.message).not.toContain("second line");
    // Redacted before clipping: no fragment of the key survives the cut.
    expect(e.message).not.toContain("sk-TEST");
  });

  it("falls back to the standard text when a provider message looks like markup", async () => {
    const { rt, params } = setup({ script: { error: new AiError("refused", "<!DOCTYPE html><html><body>blocked</body></html>") } });
    const e = await rt.start(params()).done.catch((x) => x);
    expect(e.message).toBe("Fake declined this prompt or image. Try different words.");
  });

  it("clips detail to 500 characters, after redaction", async () => {
    const a = setup({ script: { error: new Error(`${KEY} ${"x".repeat(2000)}`) } });
    const e1 = await a.rt.start(a.params()).done.catch((x) => x);
    expect(e1.code).toBe("unavailable");
    expect(e1.detail.length).toBeLessThanOrEqual(500);
    expect(e1.detail).toMatch(/^Error: •••• x/);
    const b = setup({ script: { error: new AiError("invalid", "", { detail: `${"y".repeat(495)}${KEY}` }) } });
    const e2 = await b.rt.start(b.params()).done.catch((x) => x);
    expect(e2.detail.length).toBeLessThanOrEqual(500);
    expect(e2.detail).not.toContain("sk-TEST");
  });

  it("a malformed model list is never read as a network error", async () => {
    const odd = [
      null,
      { ...pixelModel, id: "bad-options", options: "quality" },
      { ...pixelModel, id: "bad-actions", actions: { id: "x" } },
      { ...pixelModel, id: "null-action", actions: [null, { id: "a", label: "A", input: "none", prompt: "required", output: "image" }] },
      { ...pixelModel, id: undefined },
      pixelModel,
    ] as unknown as AiModelInfo[];
    const { rt, fake } = setup({ script: { models: odd } });
    const models = await rt.models(fake.definition);
    expect(models.map((m) => m.id)).toEqual(["bad-options", "bad-actions", "null-action", "pixel"]);
    expect(models[0]!.options).toEqual([]);
    expect(models[1]!.actions).toEqual([]);
    expect(models[2]!.actions!.map((a) => a.id)).toEqual(["a"]);
    expect(models[3]).toBe(pixelModel);
    const notList = setup({ script: { models: { length: 1 } as unknown as AiModelInfo[] } });
    await expect(notList.rt.models(notList.fake.definition)).resolves.toEqual([]);
    expect(notList.fake.verifies).toBe(0);
  });

  it("a connect-time auth error carries no key", async () => {
    const fake = fakeProvider({}, {
      connect: async (k) => {
        throw new AiError("auth", `Key ${k} was rejected`, { detail: `raw ${k}` });
      },
    });
    const { rt, params } = setup({ options: { providers: [fake.definition] } });
    const e = await rt.start(params({ provider: fake.definition })).done.catch((x) => x);
    expect(e.code).toBe("auth");
    expect(JSON.stringify({ m: e.message, d: e.detail })).not.toContain(KEY);
  });

  it("Keep after the target layer was deleted, with new layers not allowed, says the layer is gone", async () => {
    const { rt, ed, params } = setup({ options: { allow: { commit: ["replace"] } } });
    ed.addLayer();
    const [l1] = ed.doc.layers.map((l) => l.id);
    ed.setActiveLayer(l1!);
    paint(ed, 1, 1);
    const out = await rt.start(params()).done;
    ed.doc.removeLayer(l1!);
    expect(rt.commit(out, 0)).toEqual({ ok: false, code: "stale", message: "The layer this result was for was deleted." });
  });
});

// ─────────────────────────────────────────────── live PixelLab run (round 3)

describe("live run fixes", () => {
  const SAID = "Fake can't make the background transparent at this size, so Pixiful removed it instead.";
  /** A full scene: every pixel a different opaque color, so no border color is plain. */
  const scene = (w: number, h: number): AiRaster => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) d.set([(i * 37) & 255, (i * 91) & 255, (i * 53) & 255, 255], i * 4);
    return { width: w, height: h, data: d };
  };

  it("a provider's background warning says the background was kept when key-out finds none", async () => {
    const { rt, params } = setup({ script: { result: (req) => ({ images: [{ image: scene(req.size.width, req.size.height), fit: "exact" }], warnings: [{ code: "background", message: SAID }] }) } });
    const out = await rt.start(params({ palette: "keep" })).done;
    expect(out.warnings).toEqual([{ code: "background", message: "Fake can't make the background transparent at this size, so it was kept." }]);
    expect(pixels(out.candidates[0]!.raster).every((c) => c >>> 24 === 255)).toBe(true);
  });

  it("...and that Pixiful removed it only when key-out did", async () => {
    const plain = (w: number, h: number) => {
      const r = solid(w, h, [255, 255, 255, 255]);
      r.data.set([255, 0, 0, 255], ((h >> 1) * w + (w >> 1)) * 4);
      return r;
    };
    const { rt, params } = setup({ script: { result: (req) => ({ images: [{ image: plain(req.size.width, req.size.height), fit: "exact" }], warnings: [{ code: "background", message: SAID }] }) } });
    const out = await rt.start(params()).done;
    expect(out.warnings).toEqual([{ code: "background", message: "Fake can't make the background transparent at this size, so Pixiful removed it instead." }]);
    expect(pixels(out.candidates[0]!.raster).filter((c) => c >>> 24).length).toBe(1);
  });

  const removeBg: AiActionInfo = { id: "remove-background", label: "Remove background", input: "image", prompt: "none", output: "image" };
  const outline: AiActionInfo = { id: "outline", label: "Add outline", input: "image", prompt: "optional", output: "image" };
  const actionModel: AiModelInfo = { ...bigModel, actions: [removeBg, outline, animate] };

  it("limits() are the ones check() uses: an action's, else edit limits for a box or layer and create limits for a create (H2)", () => {
    const { rt, ed, params } = setup();
    const m: AiModelInfo = { ...bigModel, kind: "pixel", limits: { maxWidth: 64, maxHeight: 64 }, editLimits: { maxWidth: 8, maxHeight: 8 }, actions: [removeBg] };
    expect(rt.limits(params({ model: m }))).toBe(m.limits);
    paint(ed, 1, 1);
    expect(rt.limits(params({ model: m }))).toBe(m.editLimits);
    expect(rt.check(params({ model: m }))).toMatchObject({ code: "too-large", message: "Fake Pixel can change up to 8 × 8 pixels at once. Select a smaller area." });
    const limited = { ...removeBg, limits: { maxWidth: 4, maxHeight: 4 } };
    expect(rt.limits(params({ model: m, action: limited }))).toBe(limited.limits);
    expect(rt.check(params({ model: { ...m, actions: [limited] }, action: limited, prompt: "" }))?.message).toBe("Remove background can change up to 4 × 4 pixels at once. Select a smaller area.");
  });

  it("an action over art on an empty layer changes that art's layer in place, made active, as one undo (H1)", async () => {
    const { rt, ed, params, fake, events } = setup({ script: { result: (req) => solidResult(req.size.width, req.size.height) } });
    // An empty lower layer is active; the art is on the layer above it.
    const lower = ed.activeLayerId;
    ed.addLayer();
    const art = ed.activeLayerId;
    paint(ed, 4, 4, BLUE);
    ed.setActiveLayer(lower);
    ed.doc.history.clear();
    expect(rt.artLayer(removeBg)).toBe(art);
    const out = await rt.start(params({ model: actionModel, action: removeBg, prompt: "a red potion bottle with a cork" })).done;
    expect(ed.activeLayerId).toBe(art);
    expect(fake.runs[0]!.prompt).toBe("");
    expect(fake.runs[0]!.source).toBeDefined();
    expect(out.target.scope).toBe("layer");
    expect(out.commitModes[0]).toBe("replace");
    expect(out.provenance.prompt).toBe("");
    const r = rt.commit(out, 0);
    expect(r).toMatchObject({ ok: true, label: "Remove background", layerId: art });
    expect(ed.doc.layers.map((l) => l.id)).toEqual([lower, art]);
    expect(px(ed, 4, 4, art)).toBe(RED);
    expect(ed.doc.history.size).toBe(1);
    // The activity log names the real scope.
    expect(events.find((e) => e.type === "start")).toMatchObject({ scope: "layer" });
    const commit = events.find((e) => e.type === "commit") as Extract<AiActivity, { type: "commit" }>;
    expect(commit).toMatchObject({ mode: "replace" });
    expect(commit.provenance.prompt).toBe("");
    expect(JSON.stringify(events)).not.toContain("potion");
    // As a new layer, it is named like every result.
    ed.setActiveLayer(lower);
    const again = await rt.start(params({ model: actionModel, action: removeBg, prompt: "" })).done;
    const n = rt.commit(again, 0, "new-layer");
    expect(n.ok && ed.doc.layer(n.layerId)!.name).toBe("Generated: Remove background");
    // The topmost visible art is the one used; without an action there is none.
    ed.setActiveLayer(lower);
    expect(rt.artLayer(outline)).toBe(n.ok && n.layerId);
    expect(rt.artLayer(undefined)).toBeNull();
  });

  it("an action over art on an empty layer picks the layer with the most art, not a small patch above it", () => {
    const { rt, ed } = setup();
    const empty = ed.activeLayerId;
    ed.addLayer();
    const art = ed.activeLayerId;
    for (let x = 0; x < 6; x++) paint(ed, x, 2, BLUE);
    // A kept box edit leaves a small patch layer on top (live: 41 pixels over the drawing).
    ed.addLayer();
    paint(ed, 3, 3, RED);
    ed.setActiveLayer(empty);
    expect(rt.artLayer(removeBg)).toBe(art);
  });

  it("an action on one layer keeps its new layer directly above it; an optional prompt left empty names it after the action", async () => {
    const { rt, ed, params } = setup({ script: { result: (req) => ({ images: [{ image: opaqueish(req.size.width, req.size.height), fit: "exact" }] }) } });
    const lower = ed.activeLayerId;
    paint(ed, 2, 2, BLUE);
    ed.addLayer();
    const upper = ed.activeLayerId;
    paint(ed, 9, 9, BLUE);
    ed.setActiveLayer(lower);
    const out = await rt.start(params({ model: actionModel, action: outline, prompt: "  " })).done;
    const r = rt.commit(out, 0, "new-layer");
    if (!r.ok) throw new Error(r.message);
    expect(ed.doc.layers.map((l) => l.id)).toEqual([lower, r.layerId, upper]);
    expect(ed.doc.layer(r.layerId)!.name).toBe("Generated: Add outline");
    // With words, the layer is named after them.
    ed.setActiveLayer(lower);
    const named = await rt.start(params({ model: actionModel, action: outline, prompt: "thick black line" })).done;
    const r2 = rt.commit(named, 0, "new-layer");
    expect(r2.ok && ed.doc.layer(r2.layerId)!.name).toBe("Generated: thick black line");
  });

  it("frames from the whole picture are appended blank, not over a copy of the art", async () => {
    const { rt, ed, params } = setup({ script: { result: (req) => ({ images: [0, 1].map(() => ({ image: opaqueish(req.size.width, req.size.height, [0, 0, 255, 255]), fit: "exact" as const })) }) } });
    const lower = ed.activeLayerId;
    ed.addLayer();
    const art = ed.activeLayerId;
    paint(ed, 4, 4, RED);
    ed.addFrame(true);
    const [f1, f2] = ed.doc.frames.map((f) => f.id);
    ed.setActiveLayer(lower);
    ed.setActiveFrame(f1!);
    const out = await rt.start(params({ model: actionModel, action: animate, prompt: "bounce" })).done;
    const r = rt.commit(out, 0, "frames");
    if (!r.ok) throw new Error(r.message);
    expect(ed.doc.frames.map((f) => f.id)).toEqual([f1, f2, ...r.frameIds]);
    for (const id of r.frameIds) {
      expect(px(ed, 4, 4, art, id)).toBe(0);
      expect(px(ed, 4, 4, lower, id)).toBe(BLUE);
    }
  });

  it("Keep never overwrites pixels drawn during the run: Edit all frames goes on a new layer, with a warning", async () => {
    const { rt, ed, params, fake, events } = setup({
      script: { result: (req) => ({ images: req.frames!.map(() => ({ image: opaqueish(req.size.width, req.size.height), fit: "exact" as const })) }) },
    });
    paint(ed, 1, 1);
    ed.addFrame(true);
    const target = ed.activeLayerId;
    const [f1, f2] = ed.doc.frames.map((f) => f.id);
    const d = deferred(fake);
    const h = rt.start(params({ model: frameModel, action: editAll }));
    await tick();
    ed.setActiveFrame(f2!);
    paint(ed, 7, 7, GREEN);
    d.resolve({ images: [0, 1].map(() => ({ image: opaqueish(16, 16), fit: "exact" as const })) });
    const out = await h.done;
    const r = rt.commit(out, 0, "frames");
    expect(r).toMatchObject({ ok: true, warning: "The layer changed since the AI started, so the result went on a new layer." });
    if (!r.ok) return;
    expect(r.layerId).not.toBe(target);
    expect(ed.doc.layers.map((l) => l.id)).toEqual([target, r.layerId]);
    expect(r.frameIds).toEqual([f1, f2]);
    expect(px(ed, 7, 7, target, f2)).toBe(GREEN);
    expect(px(ed, 1, 1, target, f1)).toBe(BLUE);
    expect(px(ed, 5, 5, r.layerId, f1)).toBe(RED);
    expect(px(ed, 5, 5, r.layerId, f2)).toBe(RED);
    expect(events.find((e) => e.type === "commit")).toMatchObject({ mode: "new-layer" });
    ed.undo();
    expect(ed.doc.layers.length).toBe(1);
  });

  it("...refuses as stale when new layers aren't allowed", async () => {
    const { rt, ed, params, fake } = setup({ options: { allow: { commit: ["frames"] } } });
    paint(ed, 1, 1);
    ed.addFrame(true);
    const d = deferred(fake);
    const h = rt.start(params({ model: frameModel, action: editAll }));
    await tick();
    paint(ed, 7, 7, GREEN);
    d.resolve({ images: [0, 1].map(() => ({ image: opaqueish(16, 16), fit: "exact" as const })) });
    const out = await h.done;
    const before = snapshot(ed);
    expect(rt.commit(out, 0, "frames")).toEqual({ ok: false, code: "stale", message: "The layer changed since the AI started, so Pixiful didn't replace it." });
    expect(snapshot(ed)).toBe(before);
  });

  it("a layer edit and a box edit replace only when the pixels they overwrite are unchanged", async () => {
    // Layer scope: a stroke anywhere in the window changes the target.
    const a = setup();
    paint(a.ed, 1, 1);
    const da = deferred(a.fake);
    const ha = a.rt.start(a.params());
    await tick();
    paint(a.ed, 9, 9, GREEN);
    da.resolve(solidResult(16, 16));
    const ra = a.rt.commit(await ha.done, 0);
    expect(ra).toMatchObject({ ok: true, warning: expect.any(String) });
    expect(a.ed.doc.layers.length).toBe(2);
    expect(px(a.ed, 9, 9, a.ed.doc.layers[0]!.id)).toBe(GREEN);
    // Box: a stroke inside the box is a change; with replace only, Keep is refused and nothing is written.
    const b = setup({ options: { allow: { commit: ["replace"] } } });
    paint(b.ed, 7, 7, BLUE);
    b.ed.setSelection(Selection.rect(16, 16, { x: 6, y: 6, w: 2, h: 2 }));
    const db = deferred(b.fake);
    const hb = b.rt.start(b.params({ model: pixelModel }));
    await tick();
    paint(b.ed, 6, 6, GREEN);
    const req = b.fake.runs[0]!;
    db.resolve(solidResult(req.size.width, req.size.height));
    const outB = await hb.done;
    expect(b.rt.commit(outB, 0)).toMatchObject({ ok: false, code: "stale" });
    expect(px(b.ed, 6, 6)).toBe(GREEN);
    expect(px(b.ed, 7, 7)).toBe(BLUE);
  });
});

// ─────────────────────────────────────────────── action hints (round 4)

describe("action hints: insert between, current frame, commit and prompt length", () => {
  const between: AiActionInfo = { id: "fill-between", label: "Fill in between", input: "frames", prompt: "optional", output: "frames", insert: "between" };
  const copyLook: AiActionInfo = { id: "copy-look", label: "Copy look", input: "frames", prompt: "none", output: "frames" };
  const normalMap: AiActionInfo = { id: "normal-map", label: "Normal map", input: "image", prompt: "none", output: "image", commit: "new-layer" };
  const short: AiActionInfo = { id: "animate", label: "Animate", input: "image", prompt: "required", output: "frames", maxPromptLength: 5 };
  const hintModel: AiModelInfo = { ...bigModel, actions: [between, copyLook, normalMap, short] };

  it("insert between sends only the current and next frame, and inserts the results between them as one undo", async () => {
    const colors: [number, number, number, number][] = [[255, 0, 0, 255], [0, 0, 255, 255], [0, 255, 0, 255]];
    const { rt, ed, params, fake } = setup({ palette: [RED, BLUE, GREEN], script: { result: (req) => ({ images: colors.map((c) => ({ image: opaqueish(req.size.width, req.size.height, c), fit: "exact" as const })) }) } });
    const bg = ed.activeLayerId;
    paint(ed, 0, 0, GREEN);
    ed.addLayer();
    const top = ed.activeLayerId;
    paint(ed, 2, 2, BLUE);
    ed.addFrame(true);
    ed.addFrame(true);
    const [f1, f2, f3] = ed.doc.frames.map((f) => f.id);
    ed.setActiveFrame(f2!);
    ed.doc.history.clear();
    const out = await rt.start(params({ model: hintModel, action: between, prompt: "" })).done;
    expect(fake.runs[0]!.frames).toHaveLength(2);
    expect(fake.runs[0]!.current).toBeUndefined();
    expect(out.commitModes).toEqual(["frames"]);
    const r = rt.commit(out, 0, "frames");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.frameIds).toHaveLength(3);
    expect(ed.doc.frames.map((f) => f.id)).toEqual([f1, f2, ...r.frameIds, f3]);
    expect(r.frameIds.map((id) => px(ed, 5, 5, top, id))).toEqual([RED, BLUE, GREEN]);
    // Each new frame copies the current frame's other layers.
    for (const id of r.frameIds) expect(px(ed, 0, 0, bg, id)).toBe(GREEN);
    expect(ed.doc.history.size).toBe(1);
    ed.undo();
    expect(ed.doc.frames.map((f) => f.id)).toEqual([f1, f2, f3]);
  });

  it("insert between refuses the last frame before paying", async () => {
    const { rt, ed, params, fake } = setup();
    paint(ed, 1, 1);
    ed.addFrame(true);
    ed.setActiveFrame(ed.doc.frames[1]!.id);
    const f = rt.check(params({ model: hintModel, action: between, prompt: "" }));
    expect(f).toMatchObject({ code: "empty", message: "Choose a frame that has another frame after it." });
    await expect(rt.start(params({ model: hintModel, action: between, prompt: "" })).done).rejects.toMatchObject({ code: "empty" });
    expect(fake.runs).toHaveLength(0);
  });

  it("insert between ends on an attached picture: the last frame is enough, and the results go after it", async () => {
    const withEnd: AiActionInfo = { ...between, pictures: { max: 1, use: "the end frame", as: "End" } };
    const m: AiModelInfo = { ...bigModel, actions: [withEnd] };
    const { rt, ed, params, fake } = setup({ script: { result: (req) => ({ images: [{ image: opaqueish(req.size.width, req.size.height), fit: "exact" as const }] }) } });
    paint(ed, 1, 1);
    ed.addFrame(true);
    const [, last] = ed.doc.frames.map((f) => f.id);
    ed.setActiveFrame(last!);
    expect(rt.check(params({ model: m, action: withEnd, prompt: "" }))).toMatchObject({ code: "empty" });
    const end = { image: { width: 4, height: 4, data: new Uint8ClampedArray(64).fill(255) } };
    const out = await rt.start({ ...params({ model: m, action: withEnd, prompt: "" }), attachments: [end, end] }).done;
    expect(fake.runs[0]!.frames).toHaveLength(1);
    expect(fake.runs[0]!.attachments).toHaveLength(1);
    const r = rt.commit(out, 0, "frames");
    expect(r.ok).toBe(true);
    if (r.ok) expect(ed.doc.frames.map((f) => f.id)).toEqual([ed.doc.frames[0]!.id, last, ...r.frameIds]);
  });

  it("input frames says which frame the person is on", async () => {
    const { rt, ed, params, fake } = setup({ script: { result: (req) => ({ images: req.frames!.map(() => ({ image: opaqueish(req.size.width, req.size.height), fit: "exact" as const })) }) } });
    paint(ed, 1, 1);
    ed.addFrame(true);
    ed.addFrame(true);
    ed.setActiveFrame(ed.doc.frames[1]!.id);
    await rt.start(params({ model: hintModel, action: copyLook, prompt: "" })).done;
    expect(fake.runs[0]!.frames).toHaveLength(3);
    expect(fake.runs[0]!.current).toBe(1);
  });

  it("a frame the provider hands back as it was sent (Copy look's reference) is left exactly as it was", async () => {
    const odd = rgba(10, 200, 30);
    const { rt, ed, params } = setup({ script: { result: (req) => ({ images: req.frames!.map((f, i) => ({ image: i === req.current ? f : opaqueish(req.size.width, req.size.height), fit: "exact" as const })) }) } });
    paint(ed, 1, 1);
    ed.addFrame(true);
    ed.addFrame(true);
    const mid = ed.doc.frames[1]!.id;
    ed.setActiveFrame(mid);
    paint(ed, 3, 3, odd);
    const before = [...ed.doc.cel(ed.activeLayerId, mid).data];
    const out = await rt.start(params({ model: hintModel, action: copyLook, prompt: "" })).done;
    // The reference came back as sent: one frame fewer is redrawn (L8).
    expect(out.unchanged).toBe(1);
    const r = rt.commit(out, 0, "frames");
    expect(r.ok && r.frameIds).toEqual([ed.doc.frames[0]!.id, ed.doc.frames[2]!.id]);
    expect([...ed.doc.cel(ed.activeLayerId, mid).data]).toEqual(before);
    expect(px(ed, 5, 5, ed.activeLayerId, ed.doc.frames[0]!.id)).not.toBe(0);
  });

  it("commit new-layer makes Keep default to a new layer on layer scope, on top of the stack, whole (L7)", async () => {
    const { rt, ed, params } = setup({ script: { result: (req) => ({ images: [{ image: req.source!, fit: "exact" }] }) } });
    const art = ed.activeLayerId;
    paint(ed, 1, 1);
    ed.addLayer();
    const cover = ed.activeLayerId;
    paint(ed, 9, 9, RED);
    ed.setActiveLayer(art);
    const out = await rt.start(params({ model: hintModel, action: normalMap, prompt: "" })).done;
    expect(out.target.scope).toBe("layer");
    expect(out.commitModes).toEqual(["new-layer", "replace"]);
    const r = rt.commit(out, 0);
    if (!r.ok) throw new Error(r.message);
    expect(ed.doc.layers.map((l) => l.id)).toEqual([art, cover, r.layerId]);
    // The whole map, not only where it differs from the art.
    expect(px(ed, 1, 1, r.layerId)).toBe(BLUE);
  });

  it("sends the palette to an action that keeps its own colors even when Colors is Its own colors (L5)", async () => {
    const { rt, ed, params, fake } = setup();
    paint(ed, 1, 1);
    const reduce: AiActionInfo = { id: "reduce", label: "Reduce colors", input: "image", prompt: "none", output: "image", palette: "keep" };
    await rt.start(params({ model: { ...hintModel, actions: [reduce] }, action: reduce, prompt: "", palette: "keep" })).done;
    expect(fake.runs[0]!.palette?.colors).toEqual(["#ff0000", "#0000ff"]);
    // Anything else follows Colors.
    await rt.start(params({ palette: "keep" })).done;
    expect(fake.runs[1]!.palette).toBeUndefined();
  });

  it("snaps to the palette plus the colors already in the art, so the person's own colors stay (L1)", async () => {
    const OWN = rgba(46, 125, 50);
    const NEAR = [40, 120, 60, 255] as [number, number, number, number];
    const { rt, ed, params } = setup({ script: { result: (req) => solidResult(req.size.width, req.size.height, NEAR) } });
    paint(ed, 3, 3, OWN);
    const clean: AiActionInfo = { id: "clean", label: "Clean up", input: "image", prompt: "none", output: "image" };
    const out = await rt.start(params({ model: { ...hintModel, actions: [clean] }, action: clean, prompt: "" })).done;
    expect(pixels(out.candidates[0]!.raster)[0]).toBe(OWN);
    // A create has no art: the palette alone.
    const { rt: rt2, params: p2 } = setup({ script: { result: (req) => solidResult(req.size.width, req.size.height, NEAR) } });
    const made = await rt2.start(p2()).done;
    expect([RED, BLUE]).toContain(pixels(made.candidates[0]!.raster)[0]);
  });

  it("an action's maxPromptLength overrides the model's", () => {
    const { rt, ed, params } = setup();
    paint(ed, 1, 1);
    expect(rt.check(params({ model: hintModel, action: short, prompt: "a red hat" }))).toMatchObject({ code: "invalid", message: "Use at most 5 characters." });
    expect(rt.check(params({ model: hintModel, action: short, prompt: "a hat" }))).toBeNull();
  });

  it("words an area limit by its pixel count", () => {
    const area: AiActionInfo = { id: "reduce", label: "Reduce", input: "image", prompt: "none", output: "image", limits: { maxWidth: 4096, maxHeight: 4096, maxArea: 262_144 } };
    const { rt, ed, params } = setup({ width: 600, height: 600 });
    paint(ed, 1, 1);
    expect(rt.check(params({ model: { ...bigModel, actions: [area] }, action: area, prompt: "" }))).toMatchObject({
      code: "too-large", message: "Reduce can change up to 262,144 pixels, like 512 × 512, at once. Select a smaller area.",
    });
  });

  it("hides an action whose insert value this version doesn't know", async () => {
    const { known } = await import("../../src/ai/ai-runtime.js");
    const future = { ...between, insert: "around" } as unknown as AiActionInfo;
    expect(known([{ ...bigModel, actions: [future, normalMap] }])[0]!.actions!.map((a) => a.id)).toEqual(["normal-map"]);
  });
});
