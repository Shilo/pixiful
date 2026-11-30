/**
 * Regressions from PixelDoll's dogfood of 00200d2 (docs/handoffs/iteration-6-branch-handoff.md §15,
 * report pixeldoll-studio-dogfood-00200d2-results.md).
 */
import { describe, expect, it } from "vitest";
import { harness } from "./host-fixture.js";

const P = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5, button: 0, shift: false, alt: false, ctrl: false });

/** PixelDoll's repro: a 10×10 document, a writable 4×4 piece at (2,3), four opaque pixels on its bottom row. */
function bounded() {
  const h = harness();
  const row = new Uint8ClampedArray(4 * 4 * 4);
  for (let x = 0; x < 4; x++) row.set([200, 40 + x * 50, 40, 255], (3 * 4 + x) * 4); // four distinct colours
  const ids = h.ctl.load({
    width: 10, height: 10,
    layers: [{ key: "gear" }], frames: [{ key: "f1" }],
    cels: [{ layer: "gear", frame: "f1", x: 2, y: 3, width: 4, height: 4, data: row }],
    policy: { preset: "fixed-structure" },
  });
  const A = { layerId: ids.layers.gear!, frameId: ids.frames.f1! };
  const opaque = () => {
    const c = h.ctl.readCel(A)!;
    let n = 0;
    for (let i = 3; i < c.data.length; i += 4) if (c.data[i]) n++;
    return n;
  };
  return { ...h, A, opaque };
}

describe("1. transforms respect the piece's write boundary", () => {
  it("rotating a row that would overhang the piece keeps all four pixels floating, uncommitted", () => {
    const { ctl, editor, opaque } = bounded();
    const seq = ctl.getState().sequence;
    editor.setTool("move");
    editor.transform("rotate");
    expect(editor.floating).not.toBeNull(); // not placed
    expect(ctl.getState().sequence).toBe(seq); // no commit, no revision change
    let kept = 0;
    for (const c of editor.floating!.buffer.data) if (c >>> 24) kept++;
    expect(kept).toBe(4); // the full artwork is kept while it floats
    expect(opaque()).toBe(4); // committed source unchanged
  });

  it("explicit placement of an overhanging block is refused and it keeps floating", () => {
    const { ctl, editor, opaque, events, flush } = bounded();
    editor.setTool("move");
    editor.transform("rotate");
    expect(editor.placeFloating()).toBe(false);
    expect(editor.floating).not.toBeNull();
    expect(opaque()).toBe(4);
    expect(editor.doc.history.size).toBe(0);
    return flush().then(() => expect(events.some((e) => e.type === "refused" && e.reason.code === "clipped")).toBe(true));
  });

  it("repositioning inside the piece then placing commits all four pixels as one step", () => {
    const { ctl, editor, opaque } = bounded();
    editor.setTool("move");
    editor.transform("rotate"); // a 1×4 column
    const f = editor.floating!;
    editor.nudge(0, 3 - f.y); // move the column to the piece's top row (y = 3)
    expect(editor.placeFloating()).toBe(true);
    expect(opaque()).toBe(4);
    expect(editor.doc.history.size).toBe(1);
    ctl.undo();
    expect(opaque()).toBe(4); // undo restores the original row exactly
  });

  it("cancelling (Escape or Undo) restores the original exactly", () => {
    const { ctl, editor, opaque } = bounded();
    const before = [...ctl.readCel({ ...editor.doc.layers[0]!, layerId: editor.doc.layers[0]!.id, frameId: editor.doc.frames[0]!.id })!.data];
    editor.setTool("move");
    editor.transform("rotate");
    editor.cancelFloating();
    expect(editor.floating).toBeNull();
    expect(opaque()).toBe(4);
    expect([...ctl.readCel({ layerId: editor.doc.layers[0]!.id, frameId: editor.doc.frames[0]!.id })!.data]).toEqual(before);
    expect(editor.doc.history.size).toBe(0);
  });

  it("an implicit settle (tool change, controller command) puts an overhanging block back instead of clipping it", () => {
    const { ctl, editor, opaque } = bounded();
    editor.setTool("move");
    editor.transform("flipH"); // flips within its own bounds: fits, commits at once
    expect(editor.floating).toBeNull();
    expect(editor.doc.history.size).toBe(1);
    editor.transform("rotate");
    expect(editor.floating).not.toBeNull();
    editor.setTool("pencil"); // implicit settle
    expect(editor.floating).toBeNull();
    expect(opaque()).toBe(4);
    expect(editor.doc.history.size).toBe(1); // only the flip
    editor.setTool("move");
    editor.transform("rotate");
    expect(ctl.execute({ type: "draft", label: "x", set: { a: 1 } }).ok).toBe(true); // settles first
    expect(opaque()).toBe(4);
    expect(editor.doc.history.undoLabel).toBe("x");
  });

  it("the checked whole-cel Move is unchanged: a move that clips is refused atomically", () => {
    const { editor, opaque } = bounded();
    editor.setTool("move");
    editor.nudge(0, 1);
    expect(opaque()).toBe(4);
    expect(editor.doc.history.size).toBe(0);
    editor.pointerDown(P(3, 6));
    editor.pointerMove(P(3, 7));
    editor.pointerUp(P(3, 7));
    expect(opaque()).toBe(4);
    expect(editor.doc.history.size).toBe(0);
  });
});

describe("review of 9da84d8: transform edge cases", () => {
  it("a paste larger than its piece says at once that it can only be cancelled", async () => {
    const { editor, events, flush } = bounded();
    const { PixelBuffer } = await import("../../src/core/index.js");
    const big = new PixelBuffer(6, 6);
    big.data.fill(0xff0000ff);
    editor.paste(big, { x: 2, y: 3 });
    await flush();
    expect(events.some((e) => e.type === "refused" && /larger than the piece/.test(e.reason.message))).toBe(true);
    expect(editor.placeFloating()).toBe(false);
    editor.cancelFloating();
    expect(editor.doc.history.size).toBe(0);
  });
});
