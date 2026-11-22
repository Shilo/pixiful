/**
 * Regression tests for defects found in the engineering review
 * (docs/testing/review-engineering.md). IDs refer to that table.
 */
import { describe, expect, it } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import {
  PixelDocument, Selection, deserializeProject, ellipse, projectToJSON, rgba, PROJECT_FORMAT,
} from "../../src/core/index.js";

const red = rgba(255, 0, 0);
const blue = rgba(0, 0, 255);
const P = (x: number, y: number, extra: Partial<{ button: number; shift: boolean; alt: boolean }> = {}) => ({
  x: x + 0.5, y: y + 0.5, button: 0, shift: false, alt: false, ctrl: false, ...extra,
});

function setup(w = 8, h = 8) {
  const ed = new Editor(new PixelDocument({ width: w, height: h }));
  ed.setPrimary(red);
  return ed;
}

describe("engineering review regressions", () => {
  it("E02: saving marks only the captured revision as saved", () => {
    const ed = setup();
    ed.pointerDown(P(0, 0));
    ed.pointerUp();
    const rev = ed.doc.history.revision;
    ed.pointerDown(P(1, 1)); // edit made while an async save is in flight
    ed.pointerUp();
    ed.markSaved(rev);
    expect(ed.dirty).toBe(true);
    ed.undo();
    expect(ed.dirty).toBe(false);
  });

  it("E03: moved-but-unplaced pixels count as unsaved", () => {
    const ed = setup();
    ed.pointerDown(P(1, 1));
    ed.pointerUp();
    ed.markSaved();
    const flags: boolean[] = [];
    ed.events.on("dirty", (d) => flags.push(d));
    ed.setSelection(Selection.rect(8, 8, { x: 1, y: 1, w: 1, h: 1 }));
    ed.setTool("move");
    ed.nudge(1, 0);
    expect(ed.dirty).toBe(true);
    ed.cancelFloating();
    expect(ed.dirty).toBe(false);
    expect(flags).toEqual([true, false]);
  });

  it("E04: structural changes settle a floating move first, keeping undo order", () => {
    const ed = setup();
    ed.pointerDown(P(1, 1));
    ed.pointerUp();
    const top = ed.doc.layers[0]!;
    ed.doc.addLayer();
    ed.setActiveLayer(top.id);
    ed.setSelection(Selection.rect(8, 8, { x: 1, y: 1, w: 1, h: 1 }));
    ed.setTool("move");
    ed.nudge(2, 0);
    ed.doc.removeLayer(ed.doc.layers[1]!.id); // structural change while floating
    expect(ed.floating).toBeNull();
    const cel = () => ed.doc.cel(top.id, ed.activeFrameId);
    expect(cel().get(3, 1)).toBe(red);
    ed.undo(); // undo delete layer
    ed.undo(); // undo move
    expect(cel().get(1, 1)).toBe(red);
    expect(cel().get(3, 1)).toBe(0);
  });

  it("E05: a failing batch rolls back everything it applied", () => {
    const d = new PixelDocument({ width: 4, height: 4 });
    expect(() =>
      d.batch("bad", () => {
        d.addLayer();
        d.resize(0, 4);
      }),
    ).toThrow();
    expect(d.layers.length).toBe(1);
    expect(d.history.size).toBe(0);
  });

  it("E06: resizing during an open edit commits it first and undo stays intact", () => {
    const d = new PixelDocument({ width: 32, height: 32 });
    const l = d.layers[0]!.id;
    const f = d.frames[0]!.id;
    const e = d.beginEdit(l, f, "x");
    e.buffer.set(5, 28, red);
    e.touch({ x: 5, y: 28, w: 1, h: 1 });
    d.resize(32, 20, "n");
    expect(d.history.size).toBe(2);
    expect(() => d.history.undo()).not.toThrow();
    expect(() => d.history.undo()).not.toThrow();
    expect(d.cel(l, f).get(5, 28)).toBe(0);
  });

  it("E12: merge down keeps what was visible", () => {
    const d = new PixelDocument({ width: 1, height: 1 });
    const lower = d.layers[0]!;
    const upper = d.addLayer();
    const f = d.frames[0]!.id;
    d.cel(lower.id, f).set(0, 0, red);
    d.cel(upper.id, f).set(0, 0, blue);
    d.updateLayer(lower.id, { opacity: 0.5 });
    const before = d.composite(f).get(0, 0);
    d.mergeDown(upper.id);
    expect(d.composite(f).get(0, 0)).toBe(before);
    expect(d.layers[0]!.opacity).toBe(1);
    d.history.undo();
    expect(d.layers[0]!.opacity).toBe(0.5);
    expect(d.layers.length).toBe(2);
  });

  it("E13: pixel-perfect never removes a pixel the stroke painted twice", () => {
    const ed = setup();
    ed.pointerDown(P(1, 1));
    ed.pointerMove(P(2, 1));
    ed.pointerMove(P(1, 1));
    ed.pointerMove(P(1, 2));
    ed.pointerUp();
    const cel = ed.doc.cel(ed.activeLayerId, ed.activeFrameId);
    expect(cel.get(1, 1)).toBe(red);
  });

  it("E14: releasing after pressing Shift commits the constrained shape", () => {
    const ed = setup(16, 16);
    ed.setTool("shape");
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(6, 2));
    ed.updateModifiers({ shift: true, alt: false });
    ed.pointerUp(P(6, 2, { shift: true }));
    expect(ed.doc.cel(ed.activeLayerId, ed.activeFrameId).get(6, 6)).toBe(red);
  });

  it("E15: four rotations return a block to where it started", () => {
    const ed = setup(16, 16);
    const cel = () => ed.doc.cel(ed.activeLayerId, ed.activeFrameId);
    cel().set(6, 6, red);
    cel().set(6, 7, blue);
    ed.setSelection(Selection.rect(16, 16, { x: 6, y: 6, w: 1, h: 2 }));
    for (let i = 0; i < 4; i++) ed.transform("rotate");
    expect(cel().get(6, 6)).toBe(red);
    expect(cel().get(6, 7)).toBe(blue);
  });

  it("E16: 1×N and N×1 ellipses cover their whole bounds", () => {
    const pts: string[] = [];
    ellipse(0, 0, 0, 3, false, (x, y) => pts.push(`${x},${y}`));
    expect(pts.sort()).toEqual(["0,0", "0,1", "0,2", "0,3"]);
  });

  it("E17: nudging during a stroke is ignored", () => {
    const ed = setup();
    ed.setSelection(Selection.rect(8, 8, { x: 0, y: 0, w: 4, h: 4 }));
    ed.pointerDown(P(1, 1));
    ed.nudge(1, 0);
    ed.pointerUp();
    expect(ed.floating).toBeNull();
    expect(ed.doc.history.size).toBe(1);
  });

  it("E20: secondary eyedropper drags keep setting the secondary colour", () => {
    const ed = setup();
    ed.doc.cel(ed.activeLayerId, ed.activeFrameId).set(2, 2, blue);
    ed.setTool("picker");
    ed.pointerDown(P(0, 0, { button: 2 }));
    ed.pointerMove(P(2, 2, { button: 0 }));
    ed.pointerUp();
    expect(ed.secondary).toBe(blue);
    expect(ed.primary).toBe(red);
  });

  it("E21: projects with odd or duplicate IDs load without aliasing", async () => {
    const d = new PixelDocument({ width: 1, height: 1 });
    d.cel(d.layers[0]!.id, d.frames[0]!.id).set(0, 0, red);
    const file = JSON.parse(await projectToJSON(d));
    file.layers = [{ ...file.layers[0], id: "a/b" }, { ...file.layers[0], id: "a/b", name: "dup" }];
    file.frames[0].id = "c";
    file.cels[0].layer = "a/b";
    file.cels[0].frame = "c";
    const back = await deserializeProject(JSON.stringify(file));
    expect(back.layers.length).toBe(2);
    expect(new Set(back.layers.map((l) => l.id)).size).toBe(2);
    const again = await deserializeProject(await projectToJSON(back));
    expect(again.composite(again.frames[0]!.id).get(0, 0)).toBe(red);
  });

  it("E22/E07: damaged or oversized projects fail with readable errors", async () => {
    const base = { format: PROJECT_FORMAT, version: 1, width: 2, height: 2, palette: [], layers: [{ id: "l" }], frames: [{ id: "f" }] };
    await expect(deserializeProject(JSON.stringify({ ...base, cels: [{ layer: "l", frame: "f", encoding: "base64", data: "!!!" }] }))).rejects.toThrow(/invalid base64/);
    await expect(deserializeProject(JSON.stringify({ ...base, cels: [{ layer: "l", frame: "f", encoding: "zip", data: "" }] }))).rejects.toThrow(/unknown encoding/);
    await expect(deserializeProject(JSON.stringify({ ...base, version: "1" }))).rejects.toThrow(/format version/);
    await expect(deserializeProject(JSON.stringify({ ...base, width: 1e9 }))).rejects.toThrow(/size/);
    // a deflate bomb is stopped at the declared cel size
    const big = new Uint8Array(1_000_000);
    const packed = new Uint8Array(await new Response(new Blob([big]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    let s = "";
    for (const b of packed) s += String.fromCharCode(b);
    await expect(deserializeProject(JSON.stringify({ ...base, cels: [{ layer: "l", frame: "f", encoding: "deflate-raw+base64", data: btoa(s) }] }))).rejects.toThrow(/expands beyond/);
  });

  it("E25: a single change larger than the budget clears history and stays dirty", () => {
    const d = new PixelDocument({ width: 64, height: 64, history: { maxBytes: 1024 } });
    const e = d.beginEdit(d.layers[0]!.id, d.frames[0]!.id, "big");
    e.buffer.set(0, 0, red);
    e.touch({ x: 0, y: 0, w: 1, h: 1 });
    e.commit();
    expect(d.history.retainedBytes).toBeLessThanOrEqual(1024);
    expect(d.history.dirty).toBe(true);
  });

  it("E28: cancelling a paste restores the previous selection", () => {
    const ed = setup();
    const sel = Selection.rect(8, 8, { x: 0, y: 0, w: 2, h: 2 });
    ed.setSelection(sel);
    ed.copy();
    ed.paste(undefined, { x: 5, y: 5 });
    ed.undo();
    expect(ed.selection).toBe(sel);
  });
});
