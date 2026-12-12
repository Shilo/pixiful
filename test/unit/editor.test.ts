import { describe, expect, it, vi } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { PixelBuffer, PixelDocument, rgba, Selection } from "../../src/core/index.js";

const red = rgba(255, 0, 0);
const P = (x: number, y: number, extra: Partial<{ button: number; shift: boolean; alt: boolean }> = {}) => ({
  x: x + 0.5, y: y + 0.5, button: 0, shift: false, alt: false, ctrl: false, ...extra,
});

function setup(w = 16, h = 16) {
  const ed = new Editor(new PixelDocument({ width: w, height: h }));
  ed.setPrimary(red);
  const cel = () => ed.doc.cel(ed.activeLayerId, ed.activeFrameId);
  return { ed, cel };
}

describe("Host clip playback", () => {
  it("keeps occurrence order and takes current frame durations in a long clip", () => {
    const { ed } = setup();
    for (let i = 1; i < 64; i++) ed.doc.addFrame();
    const last = ed.doc.frames.at(-1)!;
    const duration = last.duration;
    const occurrences = Object.freeze(Array.from({ length: 33 }, (_, i) =>
      Object.freeze(i === 1 ? { frameId: last.id, duration: 40 } : { frameId: last.id })));
    const clip = { key: "loop", name: "Loop", occurrences };
    ed.setClips([clip]);
    ed.setActiveClip(clip, 0);
    ed.doc.setFrameDuration(last.id, 240);
    expect(ed.playSequence()).toEqual(occurrences.map((o, i) =>
      ({ frameId: last.id, occurrence: i, duration: o.duration ?? 240 })));
    ed.doc.history.undo();
    expect(ed.playSequence()[0]?.duration).toBe(duration);
    expect(ed.playSequence()[1]?.duration).toBe(40);
  });
});

describe("Editor tools", () => {
  it("keeps the last pencil corner when Clean lines is enabled mid-stroke", () => {
    const { ed, cel } = setup();
    ed.updateSettings({ size: 1, pixelPerfect: false });
    ed.pointerDown(P(1, 1));
    ed.pointerMove(P(12, 1));
    ed.updateSettings({ pixelPerfect: true });
    ed.pointerMove(P(12, 2));
    ed.pointerUp(P(12, 2));
    expect(cel().get(11, 1)).toBe(red);
    expect(cel().get(12, 1)).toBe(0);
    expect(cel().get(12, 2)).toBe(red);
  });

  it("pencil draws a continuous stroke as one undo step, keeping corners by default", () => {
    const { ed, cel } = setup();
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(5, 0));
    ed.pointerMove(P(5, 3));
    ed.pointerUp();
    for (let x = 0; x <= 5; x++) expect(cel().get(x, 0)).toBe(red);
    for (let y = 0; y <= 3; y++) expect(cel().get(5, y)).toBe(red);
    expect(ed.doc.history.size).toBe(1);
    ed.undo();
    expect(cel().isEmpty()).toBe(true);
  });

  it("Clean lines opt-in removes L-corners from 1px strokes", () => {
    const { ed, cel } = setup();
    ed.updateSettings({ pixelPerfect: true });
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(1, 0));
    ed.pointerMove(P(1, 1));
    ed.pointerUp();
    expect(cel().get(1, 0)).toBe(0);
    expect(cel().get(0, 0)).toBe(red);
    expect(cel().get(1, 1)).toBe(red);
  });

  it.each(["pencil", "eraser"] as const)("matches per-pixel %s strokes and dirty bounds at clipped edges", tool => {
    const draw = (masked: boolean) => {
      const { ed, cel } = setup(67, 35);
      ed.setTool(tool);
      ed.setPrimary(rgba(70, 83, 222, 97));
      cel().data.fill(rgba(11, 25, 44, 0));
      const original = cel().data.slice();
      // A full selection takes the mask-aware per-pixel route.
      if (masked) ed.setSelection(Selection.rect(67, 35, { x: 0, y: 0, w: 67, h: 35 }));
      const rects: unknown[] = [];
      ed.doc.subscribe(c => { if (c.type === "pixels") rects.push(c.rect); });
      ed.updateSettings({ shape: "round", size: 12, eraserSize: 12 });
      ed.pointerDown(P(-2, 0));
      ed.pointerMove(P(1, 1));
      ed.updateSettings({ shape: "square" });
      ed.pointerMove(P(64, 12));
      ed.updateSettings({ shape: "round", size: 7, eraserSize: 7 });
      ed.pointerMove(P(67, 34));
      ed.pointerMove(P(76, 48));
      ed.pointerUp();
      const painted = cel().data.slice();
      expect(painted).not.toEqual(original);
      ed.doc.history.undo();
      expect(cel().data).toEqual(original);
      ed.doc.history.redo();
      expect(cel().data).toEqual(painted);
      return { painted, rects };
    };
    expect(draw(false)).toEqual(draw(true));
  });

  it.each(["square", "round"] as const)("writes each covered row once per wide %s sample", shape => {
    const { ed, cel } = setup(257, 97);
    ed.updateSettings({ size: 32, shape });
    ed.pointerDown(P(4, 60));
    const data = cel().data;
    const fill = vi.spyOn(data, "fill");
    try {
      ed.pointerMove(P(250, 36));
      const rows = fill.mock.calls.map(([, start]) => Math.floor(start! / 257));
      expect(rows.length).toBeGreaterThan(32);
      expect(rows.length).toBe(new Set(rows).size);
    } finally {
      fill.mockRestore();
    }
    ed.pointerUp();
    expect(cel().get(125, 48)).toBe(red);
    ed.undo();
    expect(cel().isEmpty()).toBe(true);
  });

  it("keeps the final pixels on a revisited undo tile and drops a canceled wide stroke", () => {
    const { ed, cel } = setup(96, 32);
    ed.updateSettings({ size: 12 });
    const stroke = () => {
      ed.pointerDown(P(7, 9));
      ed.pointerMove(P(81, 9));
      ed.pointerMove(P(9, 23));
    };
    stroke();
    ed.cancelStroke();
    expect(ed.doc.hasCel(ed.activeLayerId, ed.activeFrameId)).toBe(false);
    stroke();
    ed.pointerUp();
    const result = cel().data.slice();
    expect(cel().get(9, 23)).toBe(red);
    stroke();
    ed.pointerUp();
    expect(ed.doc.history.size).toBe(1);
    ed.undo();
    expect(ed.doc.hasCel(ed.activeLayerId, ed.activeFrameId)).toBe(false);
    ed.redo();
    expect(cel().data).toEqual(result);
  });

  it("takes brush size changes at the next freehand input sample", () => {
    const { ed, cel } = setup();
    ed.pointerDown(P(2, 6));
    ed.pointerMove(P(5, 6));
    ed.updateSettings({ size: 3, shape: "square" });
    ed.pointerMove(P(10, 6));
    ed.pointerUp();
    expect(cel().get(3, 7)).toBe(0);
    expect(cel().get(5, 7)).toBe(red);
    expect(cel().get(10, 7)).toBe(red);
  });

  it("right button paints with the secondary color; eraser clears", () => {
    const { ed, cel } = setup();
    const blue = rgba(0, 0, 255);
    ed.setSecondary(blue);
    ed.pointerDown(P(2, 2, { button: 2 }));
    ed.pointerUp();
    expect(cel().get(2, 2)).toBe(blue);
    ed.setTool("eraser");
    ed.pointerDown(P(2, 2));
    ed.pointerUp();
    expect(cel().get(2, 2)).toBe(0);
  });

  it("a transparent second color makes right-click erase exactly as the eraser does", () => {
    const { ed, cel } = setup();
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(5, 0));
    ed.pointerUp();
    // Alpha 0 with leftover RGB (as the opacity slider can leave it) must not write hidden color data.
    ed.setSecondary(rgba(255, 0, 0, 0));
    ed.pointerDown(P(1, 0, { button: 2 }));
    ed.pointerMove(P(2, 0, { button: 2 }));
    ed.pointerUp();
    expect(cel().get(1, 0)).toBe(0);
    expect(cel().get(2, 0)).toBe(0);
    expect(cel().get(3, 0)).toBe(red);
    expect(ed.doc.history.undoLabel).toBe("Erase");
    // Left-click still draws the main color.
    ed.pointerDown(P(1, 0));
    ed.pointerUp();
    expect(cel().get(1, 0)).toBe(red);
    // Shapes and fill clear too.
    ed.setSecondary(0);
    ed.setTool("shape");
    ed.updateSettings({ shapeKind: "line" });
    ed.pointerDown(P(0, 0, { button: 2 }));
    ed.pointerMove(P(1, 0, { button: 2 }));
    ed.pointerUp(P(1, 0, { button: 2 }));
    expect(cel().get(0, 0)).toBe(0);
    expect(cel().get(1, 0)).toBe(0);
    ed.setTool("fill");
    ed.pointerDown(P(4, 0, { button: 2 }));
    ed.pointerUp();
    expect(cel().get(3, 0)).toBe(0);
    expect(cel().get(5, 0)).toBe(0);
    expect(ed.doc.history.undoLabel).toBe("Erase");
    expect(cel().data.every((c) => c === 0)).toBe(true);
  });

  it("shape tool previews then commits a single rectangle", () => {
    const { ed, cel } = setup();
    ed.setTool("shape");
    ed.updateSettings({ shapeKind: "rect", shapeFilled: false });
    ed.pointerDown(P(1, 1));
    ed.pointerMove(P(10, 10));
    ed.pointerMove(P(4, 3));
    ed.pointerUp();
    expect(cel().get(10, 10)).toBe(0); // earlier preview was erased
    expect(cel().get(4, 3)).toBe(red);
    expect(cel().get(2, 2)).toBe(0); // outline only
    expect(ed.doc.history.size).toBe(1);
  });

  it("shift constrains rectangle to a square", () => {
    const { ed, cel } = setup();
    ed.setTool("shape");
    ed.pointerDown(P(0, 0, { shift: true }));
    ed.pointerMove(P(5, 2, { shift: true }));
    ed.pointerUp();
    expect(cel().get(5, 5)).toBe(red);
  });

  it("fill respects the selection", () => {
    const { ed, cel } = setup(4, 4);
    ed.setSelection(Selection.rect(4, 4, { x: 0, y: 0, w: 2, h: 4 }));
    ed.setTool("fill");
    ed.pointerDown(P(0, 0));
    ed.pointerUp();
    expect(cel().get(1, 3)).toBe(red);
    expect(cel().get(2, 0)).toBe(0);
  });

  it("exposes the complete rectangular mask when copied through the public core API", () => {
    const sel = Selection.rect(4, 3, { x: -2, y: 1, w: 4, h: 3 })!;
    expect(sel.rectangular).toBe(true);
    expect(sel.contains(1, 2)).toBe(true);
    expect(sel.rectangular).toBe(true);
    Object.freeze(sel);
    const copy = structuredClone(sel);
    expect(copy.mask).toEqual(new Uint8Array([0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0]));
    expect(copy.bounds).toEqual({ x: 0, y: 1, w: 2, h: 2 });
  });

  it.each([false, true])("keeps selection pixels independent of writable bounds (mask read first: %s)", (readFirst) => {
    const buf = new PixelBuffer(4, 1, new Uint32Array([1, 2, 3, 4]));
    const sel = Selection.rect(4, 1, { x: 0, y: 0, w: 2, h: 1 })!;
    if (readFirst) Array.from(sel.mask);
    sel.bounds.x = 1;
    expect(sel.contains(0, 0)).toBe(true);
    expect(sel.contains(2, 0)).toBe(false);
    expect(sel.extract(buf).data).toEqual(new Uint32Array([2, 0]));
    sel.bounds.x = 3;
    expect(sel.extract(buf).data).toEqual(new Uint32Array(2));
    expect(sel.mask).toEqual(new Uint8Array([1, 1, 0, 0]));
  });

  it("eyedropper samples the composite", () => {
    const { ed } = setup();
    ed.pointerDown(P(3, 3));
    ed.pointerUp();
    ed.setPrimary(0);
    ed.setTool("picker");
    ed.pointerDown(P(3, 3));
    ed.pointerUp();
    expect(ed.primary).toBe(red);
  });

  it("refuses to draw on locked layers and tells the user", () => {
    const { ed, cel } = setup();
    const notices: string[] = [];
    ed.events.on("notice", (n) => notices.push(n.message));
    ed.doc.updateLayer(ed.activeLayerId, { locked: true });
    ed.pointerDown(P(1, 1));
    ed.pointerUp();
    expect(cel().isEmpty()).toBe(true);
    expect(notices[0]).toMatch(/locked/);
  });

  it("move tool lifts the selection and commits as one step", () => {
    const { ed, cel } = setup(8, 8);
    ed.pointerDown(P(1, 1));
    ed.pointerUp();
    ed.setSelection(Selection.rect(8, 8, { x: 1, y: 1, w: 1, h: 1 }));
    ed.setTool("move");
    ed.pointerDown(P(1, 1));
    ed.pointerMove(P(4, 2));
    ed.pointerUp();
    expect(cel().get(1, 1)).toBe(0);
    expect(cel().get(4, 2)).toBe(red);
    ed.commitFloating();
    expect(ed.doc.history.size).toBe(2);
    ed.undo();
    expect(cel().get(1, 1)).toBe(red);
    expect(cel().get(4, 2)).toBe(0);
  });

  it("moves a clipped dense layer back into view and commits exact pixels once", () => {
    const { ed, cel } = setup(97, 49);
    for (let i = 0; i < cel().data.length; i++) cel().data[i] = rgba(i & 255, (i >> 8) & 255, 5, i % 2 ? 255 : 128);
    const original = cel().data.slice();
    ed.setTool("move");
    ed.pointerDown(P(40, 20));
    ed.pointerMove(P(-58, 20));
    expect(ed.selection).toBeNull();
    expect(cel().isEmpty()).toBe(true);
    ed.pointerMove(P(43, 22));
    ed.pointerUp();
    expect(ed.selection?.bounds).toEqual({ x: 3, y: 2, w: 94, h: 47 });
    expect(ed.selection?.contains(3, 2)).toBe(true);
    expect(ed.selection?.contains(2, 2)).toBe(false);
    const moved = new Uint32Array(original.length);
    for (let y = 0; y < 47; y++) moved.set(original.subarray(y * 97, y * 97 + 94), (y + 2) * 97 + 3);
    expect(cel().data).toEqual(moved);
    expect(ed.placeFloating()).toBe(true);
    expect(ed.doc.history.size).toBe(1);
    ed.undo();
    expect(cel().data).toEqual(original);
    ed.redo();
    expect(cel().data).toEqual(moved);
  });

  it.each([false, true])("rebuilds a transparent full-layer Move and restores the original (hidden RGB: %s)", (hidden) => {
    const { ed, cel } = setup(4, 2);
    const half = rgba(0, 0, 255, 128);
    const original = new Uint32Array([red, hidden ? rgba(1, 2, 3, 0) : 0, half, 0, 0, half, 0, red]);
    cel().data.set(original);
    ed.setTool("move");
    ed.pointerDown(P(0, 0));
    expect(cel().data[1]).toBe(0);
    ed.pointerMove(P(4, 0));
    expect(cel().isEmpty()).toBe(true);
    ed.pointerMove(P(1, 0));
    const moved = new Uint32Array([0, red, 0, half, 0, 0, half, 0]);
    expect(cel().data).toEqual(moved);
    ed.pointerUp();
    ed.cancelFloating();
    expect(cel().data).toEqual(original);
    expect(ed.doc.history.size).toBe(0);

    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(1, 0));
    ed.pointerUp();
    expect(ed.placeFloating()).toBe(true);
    expect(cel().data).toEqual(moved);
    ed.undo();
    expect(cel().data).toEqual(original);
    ed.redo();
    expect(cel().data).toEqual(moved);
  });

  it("keeps Move geometry independent of reported damage after reentering the canvas", () => {
    const { ed, cel } = setup(4, 1);
    cel().data.fill(red);
    ed.setTool("move");
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(4, 0));
    const off = ed.doc.subscribe((change) => { if (change.type === "pixels" && change.rect) change.rect.x = 0; });
    ed.pointerMove(P(1, 0));
    off();
    ed.pointerMove(P(4, 0));
    expect(cel().isEmpty()).toBe(true);
    ed.pointerUp();
    expect(ed.placeFloating()).toBe(true);
    ed.undo();
    expect(cel().data).toEqual(new Uint32Array([red, red, red, red]));
  });

  it("keeps an unchecked fractional selection from clearing a neighboring pixel on lift", () => {
    const { ed, cel } = setup(4, 1);
    cel().data[2] = red;
    const mask = new Uint8Array([0, 0, 1, 0]);
    ed.setSelection(new Selection(4, 1, mask, { x: Number.EPSILON * 17 / 16, y: 0, w: 2, h: 1 }));
    ed.setTool("move");
    ed.pointerDown(P(0, 0));
    expect(cel().data).toEqual(new Uint32Array([0, 0, red, 0]));
    ed.pointerUp();
    ed.cancelFloating();
  });

  it("does not clear a lifted source after its bounds are mutated to a negative width", () => {
    const { ed, cel } = setup(4, 1);
    const blue = rgba(0, 0, 255);
    cel().data.set([red, 0, blue, 0]);
    const source = Selection.fromMask(4, 1, new Uint8Array([1, 0, 1, 0]))!;
    ed.setSelection(source);
    ed.setTool("move");
    ed.pointerDown(P(0, 0));
    source.bounds.x = 2 ** 53;
    source.bounds.w = 4 - source.bounds.x;
    ed.pointerMove(P(1, 0));
    expect(cel().data).toEqual(new Uint32Array([red, red, blue, blue]));
    ed.pointerUp();
    ed.cancelFloating();
    expect(cel().data).toEqual(new Uint32Array([red, 0, blue, 0]));
  });

  it("restores the retained preview when the lift source becomes masked", () => {
    const { ed, cel } = setup(6, 2);
    const original = new Uint32Array([red, red, red, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    cel().data.set(original);
    const selection = Selection.rect(6, 2, { x: 0, y: 0, w: 3, h: 1 })!;
    ed.setSelection(selection);
    ed.setTool("move");
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(3, 0));
    expect(cel().data.slice(0, 6)).toEqual(new Uint32Array([0, 0, 0, red, red, red]));
    selection.mask[1] = 0;
    ed.pointerMove(P(3, 1));
    expect(cel().data).toEqual(new Uint32Array([0, red, 0, 0, 0, 0, 0, 0, 0, red, red, red]));
    ed.pointerUp();
    ed.cancelFloating();
    expect(cel().data).toEqual(original);
  });

  it("keeps the cleared source out of subsequent rectangular Move damage", () => {
    const { ed, cel } = setup(130, 73);
    const data = cel().data;
    for (let i = 0; i < data.length; i++) if (i % 5) data[i] = rgba(i & 255, 13, 82, i % 2 ? 128 : 255);
    const original = data.slice();
    const source = { x: 24, y: 12, w: 20, h: 20 };
    ed.setSelection(Selection.rect(130, 73, source));
    ed.setTool("move");
    const damage: Array<{ x: number; y: number; w: number; h: number } | null> = [];
    ed.events.on("pixels", ({ rect }) => damage.push(rect));
    ed.pointerDown(P(source.x, source.y));
    for (const [x, y] of [[25, 12], [33, 12], [84, 38], [88, 40], [140, 81], [86, 36], [4, 3]] as const) {
      const previous = data.slice();
      const expected = original.slice();
      for (let row = source.y; row < source.y + source.h; row++) expected.fill(0, row * 130 + source.x, row * 130 + source.x + source.w);
      for (let j = 0; j < source.h; j++) for (let i = 0; i < source.w; i++) {
        const color = original[(source.y + j) * 130 + source.x + i]!;
        if (color >>> 24 && x + i < 130 && y + j < 73) expected[(y + j) * 130 + x + i] = color;
      }
      damage.length = 0;
      ed.pointerMove(P(x, y));
      expect(data).toEqual(expected);
      expect(damage).toHaveLength(1);
      const dirty = damage[0]!;
      for (let i = 0; i < data.length; i++) if (data[i] !== previous[i]) {
        const px = i % 130, py = Math.floor(i / 130);
        expect(px >= dirty.x && px < dirty.x + dirty.w && py >= dirty.y && py < dirty.y + dirty.h).toBe(true);
      }
      if (x === 88) expect(dirty).toEqual({ x: 84, y: 38, w: 24, h: 22 });
    }
    ed.pointerUp();
    const moved = data.slice();
    expect(ed.placeFloating()).toBe(true);
    ed.undo();
    expect(data).toEqual(original);
    ed.redo();
    expect(data).toEqual(moved);
  });

  it("leaves holes in a translated mask and preserves pixels beneath transparent paste", () => {
    const { ed, cel } = setup(6, 2);
    const blue = rgba(0, 0, 255);
    cel().data.set([red, blue, red, blue, blue, blue]);
    const original = cel().data.slice();
    const mask = new Uint8Array(12);
    mask.set([1, 0, 1]);
    ed.setSelection(Selection.fromMask(6, 2, mask));
    ed.setTool("move");
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(3, 0));
    ed.pointerUp();
    expect(ed.selection?.bounds).toEqual({ x: 3, y: 0, w: 3, h: 1 });
    expect(ed.selection?.mask.slice(0, 6)).toEqual(new Uint8Array([0, 0, 0, 1, 0, 1]));
    expect(cel().data.slice(0, 6)).toEqual(new Uint32Array([0, blue, 0, red, blue, red]));
    ed.cancelFloating();
    expect(cel().data).toEqual(original);

    ed.paste(new PixelBuffer(3, 1, new Uint32Array([red, rgba(1, 2, 3, 0), red])), { x: 4, y: 0 });
    expect(ed.selection?.bounds).toEqual({ x: 4, y: 0, w: 2, h: 1 });
    expect(cel().get(4, 0)).toBe(red);
    expect(cel().get(5, 0)).toBe(blue);
    ed.nudge(-1, 0);
    expect(cel().data.slice(0, 6)).toEqual(new Uint32Array([red, blue, red, red, blue, red]));
  });

  it("clears aligned runs from the current mask after an in-place mask edit", () => {
    const { ed, cel } = setup(16, 1);
    cel().data.fill(red);
    const bits = new Uint8Array(16).fill(1, 0, 12);
    bits[8] = 0;
    const source = Selection.fromMask(16, 1, bits)!;
    ed.setSelection(source);
    ed.setTool("move");
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(16, 0));
    expect(cel().data).toEqual(new Uint32Array([0, 0, 0, 0, 0, 0, 0, 0, red, 0, 0, 0, red, red, red, red]));
    bits[5] = 0;
    ed.pointerMove(P(17, 0));
    expect(cel().data).toEqual(new Uint32Array([0, 0, 0, 0, 0, red, 0, 0, red, 0, 0, 0, red, red, red, red]));
    ed.pointerUp();
    ed.cancelFloating();
    expect(cel().data.every((color) => color === red)).toBe(true);
  });

  it("reads aliased mask bytes as the live cel clears them", () => {
    const { ed, cel } = setup(4, 1);
    const blue = rgba(0, 0, 255);
    const original = new Uint32Array([0x01010101, red, blue, red]);
    cel().data.set(original);
    const mask = new Uint8Array(cel().data.buffer, 0, 4);
    ed.setSelection(Selection.fromMask(4, 1, mask));
    ed.setTool("move");
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(4, 0));
    expect(cel().data).toEqual(new Uint32Array([0, red, blue, red]));
    ed.pointerUp();
    ed.cancelFloating();
    expect(cel().data).toEqual(original);
  });

  it("finds the exact bounds of an irregular selection when the mask crosses a canvas edge", () => {
    const { ed, cel } = setup(8, 5);
    cel().data.fill(red);
    const mask = new Uint8Array(40);
    const points = [[1, 1], [4, 1], [2, 3], [4, 3]] as const;
    for (const [x, y] of points) mask[y * 8 + x] = 1;
    ed.setSelection(Selection.fromMask(8, 5, mask));
    ed.setTool("move");
    ed.pointerDown(P(1, 1));
    for (const [dx, dy] of [[-3, -2], [5, 3], [-6, 0], [2, 0]] as const) {
      ed.pointerMove(P(1 + dx, 1 + dy));
      const translated = new Uint8Array(40);
      for (const [x, y] of points) {
        const tx = x + dx, ty = y + dy;
        if (tx >= 0 && tx < 8 && ty >= 0 && ty < 5) translated[ty * 8 + tx] = 1;
      }
      const expected = Selection.fromMask(8, 5, translated);
      expect(ed.selection?.bounds).toEqual(expected?.bounds);
      expect(ed.selection?.mask).toEqual(expected?.mask);
    }
    ed.cancelFloating();
    expect(cel().data.every((pixel) => pixel === red)).toBe(true);
  });

  it("copy and paste create a floating block that commits on deselect", () => {
    const { ed, cel } = setup(8, 8);
    ed.pointerDown(P(0, 0));
    ed.pointerUp();
    ed.setSelection(Selection.rect(8, 8, { x: 0, y: 0, w: 1, h: 1 }));
    ed.copy();
    ed.paste(undefined, { x: 5, y: 5 });
    expect(ed.floating).not.toBeNull();
    ed.deselect();
    expect(ed.floating).toBeNull();
    expect(cel().get(5, 5)).toBe(red);
    expect(cel().get(0, 0)).toBe(red);
  });

  it.each([false, true])("moves a materialized selection to the release point (masked: %s)", (masked) => {
    const { ed, cel } = setup(8, 2);
    const blue = rgba(0, 0, 255);
    cel().data.set([red, blue]);
    const selection = Selection.rect(8, 2, { x: 0, y: 0, w: 2, h: 1 })!;
    const mask = selection.mask;
    if (masked) mask[1] = 0;
    ed.setSelection(selection);
    ed.setTool("move");
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(2, 0));
    ed.pointerUp(P(5, 0));
    expect(ed.floating?.x).toBe(5);
    expect(ed.floating?.mask === null).toBe(!masked);
    expect(ed.placeFloating()).toBe(true);
    expect(cel().data.slice(0, 7)).toEqual(new Uint32Array([0, masked ? blue : 0, 0, 0, 0, red, masked ? 0 : blue]));
    ed.undo();
    expect(cel().data.slice(0, 7)).toEqual(new Uint32Array([red, blue, 0, 0, 0, 0, 0]));
  });

  it("keeps translated mask holes and nonzero bytes through flips, rotation, clipping and undo", () => {
    const { ed, cel } = setup(8, 6);
    const mask = new Uint8Array(48);
    mask[9] = 1;
    mask[11] = 255;
    mask[17] = 2;
    const original = cel().data;
    original.fill(red);
    ed.setSelection(Selection.fromMask(8, 6, mask));
    ed.nudge(1, 1);
    const first = ed.selection!.mask;
    ed.transform("flipH");
    ed.transform("rotate");
    ed.nudge(-3, 0);
    expect([...first.keys()].filter(i => first[i])).toEqual([18, 20, 26]);
    expect(ed.selection!.mask.every(b => b === 0 || b === 1)).toBe(true);
    expect([...ed.selection!.mask.keys()].filter(i => ed.selection!.mask[i])).toEqual([16, 32]);
    ed.placeFloating();
    ed.undo();
    expect(original.every(word => word === red)).toBe(true);
  });

  it.each([[true, false], [false, true], [true, true], [false, false]])(
    "clips filled rectangles before mirroring X=%s Y=%s and redraws at release", (mirrorX, mirrorY) => {
      const { ed, cel } = setup(13, 9);
      ed.setTool("shape");
      ed.updateSettings({ shapeKind: "rect", shapeFilled: true, mirrorX, mirrorY });
      ed.pointerDown(P(3, 2));
      ed.pointerMove(P(12, 8));
      ed.pointerUp(P(-2, -1, { alt: true }));
      const expected = new Uint32Array(117);
      for (let y = 0; y <= 5; y++) for (let x = 0; x <= 8; x++) {
        for (const [px, py] of ed.mirrored(x, y)) expected[py * 13 + px] = red;
      }
      expect(cel().data).toEqual(expected);
      ed.undo();
      expect(cel().isEmpty()).toBe(true);
      ed.redo();
      expect(cel().data).toEqual(expected);
    },
  );

  it.each(["line", "rect", "ellipse"] as const)("limits local mirrored %s previews to the reflected bounds", shapeKind => {
    const { ed, cel } = setup(192, 128);
    ed.setTool("shape");
    ed.updateSettings({ shapeKind, shapeFilled: false, mirrorX: true, mirrorY: true });
    const rects: unknown[] = [];
    ed.doc.subscribe(c => { if (c.type === "pixels") rects.push(c.rect); });
    ed.pointerDown(P(83, 52));
    ed.pointerMove(P(95, 63));
    expect(rects.at(-1)).toEqual({ x: 83, y: 52, w: 26, h: 24 });
    ed.pointerMove(P(-4, 5, { shift: true, alt: true }));
    ed.cancelStroke();
    expect(cel().isEmpty()).toBe(true);
    ed.pointerDown(P(83, 52));
    ed.pointerMove(P(-4, 5));
    ed.pointerUp(P(95, 63));
    const pixels = cel().data.slice();
    expect(pixels.some(Boolean)).toBe(true);
    for (let i = 0; i < pixels.length; i++) if (pixels[i]) {
      const x = i % 192, y = Math.floor(i / 192);
      expect(x >= 83 && x <= 108 && y >= 52 && y <= 75).toBe(true);
      expect(pixels[y * 192 + 191 - x]).toBe(red);
      expect(pixels[(127 - y) * 192 + x]).toBe(red);
    }
    ed.undo();
    expect(cel().isEmpty()).toBe(true);
    ed.redo();
    expect(cel().data).toEqual(pixels);
  });

  it("restores only the four marked corner tiles while sending one mirrored preview", () => {
    const { ed, cel } = setup(256, 256);
    ed.setTool("shape");
    ed.updateSettings({ shapeKind: "line", mirrorX: true, mirrorY: true });
    ed.pointerDown(P(2, 2));
    ed.pointerMove(P(10, 2));
    const copy = vi.spyOn(cel().data, "set");
    const rects: unknown[] = [];
    ed.doc.subscribe(c => { if (c.type === "pixels") rects.push(c.rect); });
    ed.pointerMove(P(2, 10));
    const restored = copy.mock.calls.reduce((n, [words]) => n + words.length, 0);
    copy.mockRestore();
    expect(restored).toBeLessThanOrEqual(4 * 32 * 32);
    expect(rects).toEqual([{ x: 2, y: 2, w: 252, h: 252 }]);
    for (const x of [10, 245]) for (const y of [2, 253]) expect(cel().get(x, y)).toBe(0);
    ed.cancelStroke();
    expect(cel().isEmpty()).toBe(true);
  });

  it("moves a floating paste to the Select release position", () => {
    const { ed, cel } = setup(8, 2);
    ed.paste(new PixelBuffer(1, 1, new Uint32Array([red])), { x: 0, y: 0 });
    ed.setTool("select");
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(2, 0));
    ed.pointerUp(P(5, 0));
    expect(ed.floating?.x).toBe(5);
    expect(ed.placeFloating()).toBe(true);
    expect(cel().get(5, 0)).toBe(red);
  });

  it("fills, deletes and inverts a rectangle without materializing its original mask", () => {
    const { ed, cel } = setup(4, 4);
    const outside = rgba(0, 0, 255);
    cel().set(0, 0, outside);
    const selection = Selection.rect(4, 4, { x: 1, y: 1, w: 2, h: 2 })!;
    ed.setSelection(selection);
    ed.setTool("fill");
    ed.pointerDown(P(1, 1));
    ed.pointerUp();
    expect(cel().get(2, 2)).toBe(red);
    expect(cel().get(2, 3)).toBe(0);
    ed.deleteSelection();
    expect(cel().get(0, 0)).toBe(outside);
    expect(cel().data.subarray(1).every((color) => color === 0)).toBe(true);
    ed.undo();
    expect(cel().get(2, 2)).toBe(red);
    expect(selection.invert()?.contains(1, 1)).toBe(false);
    expect(selection.invert()?.contains(0, 0)).toBe(true);
    expect(selection.rectangular).toBe(true);
  });

  it("copies and pastes pixels in display order across a reflected view", () => {
    const { ed, cel } = setup(8, 8);
    const blue = rgba(0, 0, 255);
    const source = new PixelBuffer(2, 1);
    source.set(0, 0, red);
    source.set(1, 0, blue);
    ed.displayReflection = { x: 1, width: 6 };
    ed.paste(source, { x: 2, y: 3 });
    expect(ed.commitFloating()).toBe(true);
    expect(cel().get(4, 3)).toBe(blue);
    expect(cel().get(5, 3)).toBe(red);
    ed.setSelection(Selection.rect(8, 8, { x: 4, y: 3, w: 2, h: 1 }));
    expect([...(ed.copy()?.data ?? [])]).toEqual([red, blue]);
    ed.displayReflection = null;
    ed.paste(undefined, { x: 0, y: 0 });
    expect(ed.commitFloating()).toBe(true);
    expect(cel().get(0, 0)).toBe(red);
    expect(cel().get(1, 0)).toBe(blue);
  });

  it("a cancelled marquee (a two-finger tap's first finger) leaves the selection as it was, never 1 × 1", () => {
    const { ed } = setup();
    ed.setTool("select");
    ed.pointerDown(P(3, 3));
    ed.cancelStroke();
    expect(ed.selection).toBeNull();
    const box = Selection.rect(16, 16, { x: 2, y: 2, w: 6, h: 5 });
    ed.setSelection(box);
    ed.pointerDown(P(10, 10));
    ed.pointerMove(P(12, 12));
    ed.cancelStroke();
    expect(ed.selection).toBe(box);
    // A finished drag still selects.
    ed.pointerDown(P(1, 1));
    ed.pointerMove(P(4, 4));
    ed.pointerUp();
    expect(ed.selection?.bounds).toEqual({ x: 1, y: 1, w: 4, h: 4 });
  });

  it("flip transforms the selection in place", () => {
    const { ed, cel } = setup(4, 1);
    ed.pointerDown(P(0, 0));
    ed.pointerUp();
    ed.setSelection(Selection.rect(4, 1, { x: 0, y: 0, w: 4, h: 1 }));
    ed.transform("flipH");
    expect(cel().get(3, 0)).toBe(red);
    expect(cel().get(0, 0)).toBe(0);
  });

  it("emits dirty changes for host integrations", () => {
    const { ed } = setup();
    const flags: boolean[] = [];
    ed.events.on("dirty", (d) => flags.push(d));
    ed.pointerDown(P(0, 0));
    ed.pointerUp();
    ed.markSaved();
    expect(flags).toEqual([true, false]);
  });
});

describe("Editor state events", () => {
  const counter = (ed: Editor) => {
    const n = { state: 0, overlay: 0, pixels: 0 };
    ed.events.on("state", () => n.state++);
    ed.events.on("overlay", () => n.overlay++);
    ed.events.on("pixels", () => n.pixels++);
    return n;
  };

  it("a pointer move sends one pixel change for all of its stamps", () => {
    // Each document change runs every listener (compositor, frame source, thumbnails, viewport,
    // host): a fast move must not send one per stamp. Pixel-perfect elbows are in the union too.
    const { ed, cel } = setup(64, 64);
    ed.updateSettings({ size: 2, mirrorX: true });
    const rects: Array<{ x: number; y: number; w: number; h: number } | null> = [];
    ed.doc.subscribe((c) => { if (c.type === "pixels") rects.push(c.rect); });
    ed.pointerDown(P(2, 2));
    rects.length = 0;
    ed.pointerMove(P(20, 12));
    expect(rects).toEqual([{ x: 3, y: 3, w: 58, h: 11 }]); // the stamps after (2, 2) and their mirror images
    for (const [x, y] of [[10, 7], [20, 12], [43, 12]] as const) expect(cel().get(x, y)).toBe(red);
    ed.pointerUp();

    ed.updateSettings({ size: 1, mirrorX: false, pixelPerfect: true });
    ed.pointerDown(P(30, 30));
    ed.pointerMove(P(31, 30));
    rects.length = 0;
    ed.pointerMove(P(31, 31)); // an L-step: the elbow (31, 30) goes back
    expect(rects).toEqual([{ x: 31, y: 30, w: 1, h: 2 }]);
    expect(cel().get(31, 30)).toBe(0);
    ed.pointerUp();
  });

  it("setters that change nothing emit nothing", () => {
    const { ed } = setup();
    ed.setSecondary(rgba(0, 0, 255));
    ed.updateSettings({ size: 3, mirrorX: true });
    ed.setOnionSkin(true);
    const n = counter(ed);
    ed.setPrimary(red);
    ed.setSecondary(rgba(0, 0, 255));
    ed.updateSettings({ size: 3, mirrorX: true });
    ed.updateSettings({});
    ed.updateSettings({ size: 3.4 }); // clamps to the current size
    ed.setOnionSkin(true);
    ed.setTool(ed.tool);
    ed.setActiveLayer(ed.activeLayerId);
    ed.setActiveFrame(ed.activeFrameId);
    expect(n).toEqual({ state: 0, overlay: 0, pixels: 0 });
  });

  it("swapping two equal colors emits nothing", () => {
    const { ed } = setup();
    ed.setSecondary(red);
    const n = counter(ed);
    ed.swapColors();
    expect(n.state).toBe(0);
  });

  it("real changes still emit state once", () => {
    const { ed } = setup();
    const n = counter(ed);
    ed.setPrimary(rgba(0, 255, 0));
    expect(n.state).toBe(1);
    ed.setSecondary(rgba(0, 255, 0, 128));
    expect(n.state).toBe(2);
    ed.swapColors();
    expect(n.state).toBe(3);
    ed.updateSettings({ size: 4 });
    expect([n.state, n.overlay]).toEqual([4, 1]);
    ed.setOnionSkin(true);
    expect([n.state, n.pixels]).toEqual([5, 1]);
  });

  it("a rectangle-select click that clears the selection emits state once", () => {
    const { ed } = setup();
    ed.setTool("select");
    ed.setSelection(Selection.rect(16, 16, { x: 1, y: 1, w: 4, h: 4 }));
    const n = counter(ed);
    ed.pointerDown(P(8, 8));
    const atDown = n.state;
    ed.pointerUp();
    expect(ed.selection).toBeNull();
    expect(n.state - atDown).toBe(1);
  });
});
