import { describe, expect, it } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { PixelBuffer, PixelDocument, rgba } from "../../src/core/index.js";
import { commitFrames, commitNewLayer, commitReplace, generatedName, undoLabel } from "../../src/ai/ai-commit.js";
import type { EditPolicy } from "../../src/core/session.js";
import { solid } from "./fixtures/ai/fake-provider.js";

const RED = rgba(255, 0, 0);
const BLUE = rgba(0, 0, 255);

function setup(policy?: EditPolicy) {
  const doc = new PixelDocument({ width: 8, height: 8 });
  if (policy) doc.host = { layerKeys: new Map(), frameKeys: new Map(), bounds: new Map(), policy, ackSequence: 0 };
  const ed = new Editor(doc);
  return { ed, doc };
}
const target = (ed: Editor, x = 0, y = 0) => ({ layerId: ed.activeLayerId, frameId: ed.activeFrameId, x, y, label: "Generated: hat" });

describe("commitNewLayer", () => {
  it("adds one layer with the pixels as one undo step, with exact undo and redo", () => {
    const { ed, doc } = setup();
    const base = ed.activeLayerId;
    const r = commitNewLayer(ed, target(ed, 2, 3), solid(2, 2, [255, 0, 0, 255]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(doc.layers.length).toBe(2);
    expect(doc.layerIndex(r.layerId)).toBe(doc.layerIndex(base) + 1);
    expect(ed.activeLayerId).toBe(r.layerId);
    expect(doc.layer(r.layerId)!.name).toBe("Generated: hat");
    expect(doc.cel(r.layerId, ed.activeFrameId).get(2, 3)).toBe(RED);
    expect(doc.history.size).toBe(1);
    ed.undo();
    expect(doc.layers.length).toBe(1);
    expect(ed.activeLayerId).toBe(base);
    ed.redo();
    expect(doc.layers.length).toBe(2);
    expect(doc.peekCel(r.layerId, ed.activeFrameId)!.get(3, 4)).toBe(RED);
  });

  it("reports origin user in the commit feed", () => {
    const { ed, doc } = setup();
    const origins: (string | undefined)[] = [];
    doc.history.onTransition = (t) => void origins.push(t.command?.origin);
    commitNewLayer(ed, target(ed), solid(1, 1, [255, 0, 0, 255]));
    expect(origins).toEqual(["user"]);
  });

  it("makes layer names unique", () => {
    const { ed, doc } = setup();
    commitNewLayer(ed, target(ed), solid(1, 1, [255, 0, 0, 255]));
    commitNewLayer(ed, target(ed), solid(1, 1, [255, 0, 0, 255]));
    expect(doc.layers.map((l) => l.name)).toEqual(["Layer 1", "Generated: hat", "Generated: hat 2"]);
  });

  it("commits a pending floating block as its own earlier step", () => {
    const { ed, doc } = setup();
    ed.setTool("move");
    ed.paste(new PixelBuffer(2, 2, new Uint32Array(4).fill(BLUE)), { x: 0, y: 0 });
    expect(ed.floating).not.toBeNull();
    commitNewLayer(ed, target(ed, 4, 4), solid(1, 1, [255, 0, 0, 255]));
    expect(ed.floating).toBeNull();
    expect(doc.history.size).toBe(2);
    ed.undo();
    expect(doc.layers.length).toBe(1);
    expect(doc.cel(doc.layers[0]!.id, ed.activeFrameId).get(0, 0)).toBe(BLUE);
  });

  it("writes nothing for an all-transparent result", () => {
    const { ed, doc } = setup();
    const r = commitNewLayer(ed, target(ed), solid(4, 4, [0, 0, 0, 0]));
    expect(r).toMatchObject({ ok: false, code: "empty" });
    expect(doc.layers.length).toBe(1);
    expect(doc.history.size).toBe(0);
  });

  it("refuses a new layer under fixed-structure, while replace works", () => {
    const { ed, doc } = setup({ preset: "fixed-structure" });
    expect(commitNewLayer(ed, target(ed), solid(1, 1, [255, 0, 0, 255]))).toMatchObject({ ok: false, code: "policy" });
    expect(doc.layers.length).toBe(1);
    const r = commitReplace(ed, target(ed), solid(2, 2, [255, 0, 0, 255]));
    expect(r.ok).toBe(true);
    expect(doc.cel(ed.activeLayerId, ed.activeFrameId).get(1, 1)).toBe(RED);
    expect(doc.history.size).toBe(1);
  });

  it("returns a preflight refusal and keeps nothing", () => {
    const { ed, doc } = setup({ preflight: () => "No AI here." });
    const r = commitNewLayer(ed, target(ed), solid(1, 1, [255, 0, 0, 255]));
    expect(r).toMatchObject({ ok: false, code: "policy" });
    expect(doc.layers.length).toBe(1);
    expect(doc.history.size).toBe(0);
  });
});

describe("commitReplace", () => {
  it("writes through the mask onto the current pixels, one undo step", () => {
    const { ed, doc } = setup();
    const cel = () => doc.cel(ed.activeLayerId, ed.activeFrameId);
    cel().data.fill(BLUE);
    const mask = { width: 2, height: 1, data: Uint8Array.of(1, 0) };
    const r = commitReplace(ed, target(ed, 3, 3), solid(2, 1, [255, 0, 0, 255]), mask);
    expect(r.ok).toBe(true);
    expect(cel().get(3, 3)).toBe(RED);
    expect(cel().get(4, 3)).toBe(BLUE);
    expect(doc.history.size).toBe(1);
    ed.undo();
    expect(cel().get(3, 3)).toBe(BLUE);
    ed.redo();
    expect(cel().get(3, 3)).toBe(RED);
  });

  it("refuses a locked layer with its reason", () => {
    const { ed, doc } = setup();
    doc.layers[0]!.locked = true;
    const r = commitReplace(ed, target(ed), solid(1, 1, [255, 0, 0, 255]));
    expect(r).toMatchObject({ ok: false, code: "policy" });
    if (!r.ok) expect(r.message).toContain("locked");
  });

  it("refuses a protected cel (writable) without changing anything", () => {
    const { ed, doc } = setup({ writable: () => "Protected." });
    const r = commitReplace(ed, target(ed), solid(1, 1, [255, 0, 0, 255]));
    expect(r).toEqual({ ok: false, code: "policy", message: "Protected." });
    expect(doc.history.size).toBe(0);
  });

  it("reports a deleted layer as stale", () => {
    const { ed } = setup();
    const r = commitReplace(ed, { ...target(ed), layerId: "gone" }, solid(1, 1, [255, 0, 0, 255]));
    expect(r).toMatchObject({ ok: false, code: "stale" });
  });
});

describe("commitFrames", () => {
  it("appends frames after the last frame in one undo step", () => {
    const { ed, doc } = setup();
    const first = ed.activeFrameId;
    const r = commitFrames(ed, target(ed), [solid(8, 8, [255, 0, 0, 255]), solid(8, 8, [0, 0, 255, 255])]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(doc.frames.map((f) => f.id)).toEqual([first, ...r.frameIds]);
    expect(doc.cel(ed.activeLayerId, r.frameIds[0]!).get(0, 0)).toBe(RED);
    expect(doc.cel(ed.activeLayerId, r.frameIds[1]!).get(0, 0)).toBe(BLUE);
    expect(ed.activeFrameId).toBe(r.frameIds[0]);
    expect(doc.history.size).toBe(1);
    ed.undo();
    expect(doc.frames.length).toBe(1);
  });

  it("writes into existing frames for input 'frames'", () => {
    const { ed, doc } = setup();
    doc.addFrame();
    doc.history.clear();
    const ids = doc.frames.map((f) => f.id);
    const before = doc.history.size;
    const r = commitFrames(ed, target(ed), [solid(8, 8, [255, 0, 0, 255]), solid(8, 8, [0, 0, 255, 255])], { into: ids });
    expect(r.ok).toBe(true);
    expect(doc.frames.length).toBe(2);
    expect(doc.cel(ed.activeLayerId, ids[1]!).get(7, 7)).toBe(BLUE);
    expect(doc.history.size).toBe(before + 1);
  });

  it("refuses a locked or hidden layer like a brush, writing nothing", () => {
    for (const patch of [{ locked: true }, { visible: false }]) {
      const { ed, doc } = setup();
      doc.updateLayer(ed.activeLayerId, patch);
      doc.history.clear();
      const into = commitFrames(ed, target(ed), [solid(8, 8, [255, 0, 0, 255])], { into: [ed.activeFrameId] });
      const added = commitFrames(ed, target(ed), [solid(8, 8, [255, 0, 0, 255])]);
      expect(into).toMatchObject({ ok: false, code: "policy" });
      expect(added).toMatchObject({ ok: false, code: "policy" });
      expect(doc.frames.length).toBe(1);
      expect(doc.peekCel(ed.activeLayerId, ed.activeFrameId)?.get(0, 0) ?? 0).toBe(0);
      expect(doc.history.size).toBe(0);
    }
  });

  it("refuses new frames under fixed-structure", () => {
    const { ed } = setup({ preset: "fixed-structure" });
    expect(commitFrames(ed, target(ed), [solid(8, 8, [255, 0, 0, 255])])).toMatchObject({ ok: false, code: "policy" });
  });
});

describe("generatedName", () => {
  it("uses the first four words, at most 24 characters", () => {
    expect(generatedName("a red wizard hat with stars")).toBe("Generated: a red wizard hat");
    expect(generatedName("supercalifragilisticexpialidocious")).toMatch(/^Generated: .{23}…$/);
    expect(generatedName("  ")).toBe("Generated: image");
    // Long words are cut between words, not inside one (L8).
    expect(generatedName("a magnificent dragon's lair")).toBe("Generated: a magnificent dragon's…");
  });

  it("cuts an undo label's words at a word boundary with an ellipsis, and names a wordless action like the rest (L8)", () => {
    expect(undoLabel("a red wizard hat with stars")).toBe("Generate “a red wizard hat…”");
    expect(undoLabel("a red hat")).toBe("Generate “a red hat”");
    expect(undoLabel("", "Remove background")).toBe("Remove background");
    expect(generatedName("Remove background")).toBe("Generated: Remove background");
  });
});
