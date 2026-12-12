import { describe, expect, it } from "vitest";
import { PixelBuffer, PixelDocument, rgba, PATCH_TILE } from "../../src/core/index.js";

const red = rgba(255, 0, 0);
const half = rgba(0, 0, 255, 128);

function drawPixel(doc: PixelDocument, x: number, y: number, c: number, layer = doc.layers[0]!.id, frame = doc.frames[0]!.id) {
  const e = doc.beginEdit(layer, frame, "Pencil");
  e.buffer.set(x, y, c);
  e.touch({ x, y, w: 1, h: 1 });
  return e.commit();
}

describe("PixelDocument", () => {
  it("starts with one layer and one frame and validates size", () => {
    const d = new PixelDocument({ width: 16, height: 8 });
    expect(d.layers.length).toBe(1);
    expect(d.frames.length).toBe(1);
    expect(() => new PixelDocument({ width: 0, height: 8 })).toThrow();
    expect(() => new PixelDocument({ width: 5000, height: 8 })).toThrow();
  });

  it("undoes and redoes pixel edits exactly", () => {
    const d = new PixelDocument({ width: 8, height: 8 });
    const l = d.layers[0]!.id;
    const f = d.frames[0]!.id;
    expect(drawPixel(d, 3, 4, red)).toBe(true);
    expect(d.cel(l, f).get(3, 4)).toBe(red);
    d.history.undo();
    expect(d.cel(l, f).get(3, 4)).toBe(0);
    d.history.redo();
    expect(d.cel(l, f).get(3, 4)).toBe(red);
  });

  it("does not record no-op edits", () => {
    const d = new PixelDocument({ width: 8, height: 8 });
    drawPixel(d, 0, 0, red);
    expect(drawPixel(d, 0, 0, red)).toBe(false);
    expect(d.history.size).toBe(1);
  });

  it("records sparse strokes as tiles, not a full bounding box", () => {
    const d = new PixelDocument({ width: 1024, height: 1024 });
    const l = d.layers[0]!.id;
    const f = d.frames[0]!.id;
    const e = d.beginEdit(l, f, "Pencil");
    for (let i = 0; i < 1024; i++) {
      e.buffer.set(i, i, red);
      e.touch({ x: i, y: i, w: 1, h: 1 });
    }
    e.commit();
    const tiles = 1024 / PATCH_TILE;
    expect(d.history.retainedBytes).toBeLessThan(tiles * PATCH_TILE * PATCH_TILE * 8 + 10_000);
    d.history.undo();
    expect(d.cel(l, f).isEmpty()).toBe(true);
  });

  it("flushes the last sample in a tile and keeps history independent of later previews", () => {
    const d = new PixelDocument({ width: 64, height: 8 });
    const l = d.layers[0]!.id, f = d.frames[0]!.id;
    const e = d.beginEdit(l, f, "Draw");
    e._prepareStroke();
    const mark = (x: number) => e.previewPaint(() => {
      e.buffer.set(x, 0, red);
      e.touch({ x, y: 0, w: 1, h: 1 });
    });
    mark(0);
    mark(1);
    expect(e.commit()).toBe(true);
    mark(2);
    mark(33); // A new tile would flush any still-attached redo data.
    d.history.undo();
    d.history.redo();
    expect([...d.cel(l, f).data.slice(0, 3)]).toEqual([red, red, 0]);
  });

  it("drops a restored tile and includes a previously identical tile changed before release", () => {
    const d = new PixelDocument({ width: 64, height: 8 });
    const l = d.layers[0]!.id, f = d.frames[0]!.id;
    const data = d.cel(l, f).data;
    const edit = d.beginEdit(l, f, "Draw");
    edit._prepareStroke();
    const sample = (first: number, second: number) => edit.previewPaint(() => {
      data[5] = first;
      data[37] = second;
      edit.touch({ x: 5, y: 0, w: 33, h: 1 });
    });
    sample(red, 0);
    sample(0, half);
    expect(edit.commit()).toBe(true);
    expect(d.history.retainedBytes).toBeLessThan(2 * 32 * 8 * 8);
    d.history.undo();
    expect(data.every(pixel => pixel === 0)).toBe(true);
    d.history.redo();
    expect([data[5], data[37]]).toEqual([0, half]);
  });

  it("falls back to the current pixels for direct writes and strokes larger than the preparation limit", () => {
    const d = new PixelDocument({ width: 513, height: 513 });
    const l = d.layers[0]!.id, f = d.frames[0]!.id;
    const data = d.cel(l, f).data;
    for (const direct of [false, true]) {
      const e = d.beginEdit(l, f, "Draw");
      e._prepareStroke();
      const paint = (color: number, size: number) => {
        data[0] = color;
        e.touch({ x: 0, y: 0, w: size, h: size });
      };
      e.previewPaint(() => paint(red, 1));
      if (direct) paint(half, 1);
      else e.previewPaint(() => paint(half, 513));
      expect(e.commit()).toBe(true);
      d.history.undo();
      expect(data[0]).toBe(0);
      d.history.redo();
      expect(data[0]).toBe(half);
      d.history.undo();
    }
  });

  it("keeps interior and corner changes on clipped undo tiles and skips identical strokes", () => {
    const d = new PixelDocument({ width: 45, height: 43 });
    const layer = d.layers[0]!.id, frame = d.frames[0]!.id;
    const data = d.cel(layer, frame).data;
    data.fill(half);
    for (const [x, y] of [[38, 36], [44, 42], [44, 32], [32, 42], [32, 32]] as const) {
      const paint = () => {
        const edit = d.beginEdit(layer, frame, "Pencil");
        edit.buffer.set(x, y, red);
        edit.touch({ x: 0, y: 0, w: 45, h: 43 });
        return edit.commit();
      };
      expect(paint()).toBe(true);
      expect(paint()).toBe(false);
      d.history.undo();
      expect(data.every(c => c === half)).toBe(true);
      d.history.redo();
      expect(data[y * 45 + x]).toBe(red);
      d.history.undo();
    }
  });

  it("restore() reverts a preview so shape tools can redraw", () => {
    const d = new PixelDocument({ width: 8, height: 8 });
    const e = d.beginEdit(d.layers[0]!.id, d.frames[0]!.id, "Line");
    e.buffer.set(1, 1, red);
    e.touch({ x: 1, y: 1, w: 1, h: 1 });
    e.restore();
    expect(e.buffer.get(1, 1)).toBe(0);
    e.buffer.set(2, 2, red);
    e.touch({ x: 2, y: 2, w: 1, h: 1 });
    e.commit();
    d.history.undo();
    expect(d.peekCel(d.layers[0]!.id, d.frames[0]!.id)?.get(2, 2) ?? 0).toBe(0); // undo of the first stroke leaves the cel unallocated again
  });

  it("composites visible layers with opacity, bottom to top", () => {
    const d = new PixelDocument({ width: 2, height: 1 });
    const top = d.addLayer("Top");
    drawPixel(d, 0, 0, red);
    drawPixel(d, 0, 0, half, top.id);
    const c = d.composite(d.frames[0]!.id).data[0]!;
    expect(c >>> 24).toBe(255);
    expect(c & 255).toBeGreaterThan(100);
    expect((c >>> 16) & 255).toBeGreaterThan(100);
    d.updateLayer(top.id, { visible: false });
    expect(d.composite(d.frames[0]!.id).data[0]).toBe(red);
  });

  it("supports layer add/remove/move/duplicate/merge with undo", () => {
    const d = new PixelDocument({ width: 4, height: 4 });
    const base = d.layers[0]!;
    drawPixel(d, 1, 1, red);
    const dup = d.duplicateLayer(base.id)!;
    expect(d.layers.map((l) => l.id)).toEqual([base.id, dup.id]);
    expect(d.cel(dup.id, d.frames[0]!.id).get(1, 1)).toBe(red);
    d.moveLayer(dup.id, 0);
    expect(d.layers[0]!.id).toBe(dup.id);
    d.history.undo();
    expect(d.layers[0]!.id).toBe(base.id);
    expect(d.removeLayer(dup.id)).toBe(true);
    expect(d.layers.length).toBe(1);
    expect(d.removeLayer(base.id)).toBe(false);
    d.history.undo();
    expect(d.layers.length).toBe(2);
    const top = d.layers[1]!;
    drawPixel(d, 2, 2, half, top.id);
    expect(d.mergeDown(top.id)).toBe(true);
    expect(d.layers.length).toBe(1);
    expect(d.cel(base.id, d.frames[0]!.id).get(2, 2)).toBe(half);
    d.history.undo();
    expect(d.layers.length).toBe(2);
    expect(d.cel(base.id, d.frames[0]!.id).get(2, 2)).toBe(0);
  });

  it("adds, duplicates and removes frames with undo", () => {
    const d = new PixelDocument({ width: 4, height: 4 });
    drawPixel(d, 0, 0, red);
    const f0 = d.frames[0]!;
    const f1 = d.addFrame(0, f0.id);
    expect(d.cel(d.layers[0]!.id, f1.id).get(0, 0)).toBe(red);
    d.setFrameDuration(f1.id, 250);
    expect(d.frame(f1.id)!.duration).toBe(250);
    d.removeFrame(f1.id);
    expect(d.frames.length).toBe(1);
    d.history.undo();
    expect(d.frames.length).toBe(2);
    expect(d.frame(f1.id)!.duration).toBe(250);
  });

  it("resizes with anchor, crops, and undoes", () => {
    const d = new PixelDocument({ width: 2, height: 2 });
    drawPixel(d, 0, 0, red);
    d.resize(4, 4, "se");
    expect(d.width).toBe(4);
    expect(d.cel(d.layers[0]!.id, d.frames[0]!.id).get(2, 2)).toBe(red);
    d.history.undo();
    expect(d.width).toBe(2);
    expect(d.cel(d.layers[0]!.id, d.frames[0]!.id).get(0, 0)).toBe(red);
    d.history.redo();
    d.crop({ x: 2, y: 2, w: 1, h: 1 });
    expect(d.width).toBe(1);
    expect(d.cel(d.layers[0]!.id, d.frames[0]!.id).get(0, 0)).toBe(red);
  });

  it("resizes packed pixels across opposite crop and padding edges", () => {
    const d = new PixelDocument({ width: 4, height: 2 });
    const layer = d.layers[0]!.id;
    const frame = d.frames[0]!.id;
    const original = new Uint32Array([1, 2, half, red, 4, 5, red, half]);
    d.cel(layer, frame).data.set(original);
    d.resize(2, 3, "se");
    const resized = new Uint32Array([0, 0, half, red, red, half]);
    expect(d.cel(layer, frame).data).toEqual(resized);
    d.history.undo();
    expect(d.cel(layer, frame).data).toEqual(original);
    d.history.redo();
    expect(d.cel(layer, frame).data).toEqual(resized);
  });

  it("reads detached packed committed pixels from a clipped open edit", () => {
    const d = new PixelDocument({ width: 4, height: 2 });
    const layer = d.layers[0]!.id;
    const frame = d.frames[0]!.id;
    const original = d.cel(layer, frame);
    original.data.set([half, red, 1, 2, red, half, 3, 4]);
    const edit = d.beginEdit(layer, frame, "Pencil");
    edit.buffer.data.fill(0);
    edit.touch({ x: 0, y: 0, w: 4, h: 2 });
    const rect = { x: -1, y: 0, w: 3, h: 2 };
    const committed = d.readRect(layer, frame, rect, { committed: true });
    const expected = new Uint32Array([half, red, red, half, 0, 0]);
    expect(new Uint32Array(committed.buffer)).toEqual(expected);
    expect(d.readRect(layer, frame, rect).every((byte) => byte === 0)).toBe(true);
    committed.fill(0);
    expect(new Uint32Array(d.readRect(layer, frame, rect, { committed: true }).buffer)).toEqual(expected);
    edit.cancel();
    expect(original.data).toEqual(new Uint32Array([half, red, 1, 2, red, half, 3, 4]));
  });

  it("copies full-width rows without exposing or normalizing packed storage", () => {
    const d = new PixelDocument({ width: 2, height: 3 });
    const layer = d.layers[0]!.id;
    const frame = d.frames[0]!.id;
    const data = d.cel(layer, frame).data;
    data.set([0, red, 0x00abcdef, half, red, 0x0000ffff]);
    const rows = { x: 0, y: 1, w: 2, h: 2 };
    const result = d.readRect(layer, frame, rows);
    expect(new Uint32Array(result.buffer)).toEqual(new Uint32Array([0x00abcdef, half, red, 0x0000ffff]));
    result.fill(0);
    expect(data).toEqual(new Uint32Array([0, red, 0x00abcdef, half, red, 0x0000ffff]));
  });

  it("pads reads that clip to fewer words than the requested byte count", () => {
    const d = new PixelDocument({ width: 2, height: 1 });
    const layer = d.layers[0]!.id, frame = d.frames[0]!.id;
    d.cel(layer, frame).data.set([red, half]);
    let width = 2;
    const rect = { x: 0, y: 0, get w() { const w = width; width = 1; return w; }, h: 1 };
    expect(new Uint32Array(d.readRect(layer, frame, rect).buffer)).toEqual(new Uint32Array([red, 0]));
  });

  it("copies the result of a replaced read method without exposing cel storage", () => {
    const d = new PixelDocument({ width: 2, height: 1 });
    const layer = d.layers[0]!.id, frame = d.frames[0]!.id;
    const data = d.cel(layer, frame).data;
    data.set([red, half]);
    const read = PixelBuffer.prototype.read;
    try {
      PixelBuffer.prototype.read = function () { return this.data.subarray(1); };
      const result = d.readRect(layer, frame, { x: 1, y: 0, w: 1, h: 1 });
      expect(new Uint32Array(result.buffer)).toEqual(new Uint32Array([half]));
      result.fill(0);
      expect(data).toEqual(new Uint32Array([red, half]));
    } finally {
      PixelBuffer.prototype.read = read;
    }
  });

  it("reads the cel copy method once before reusing native output", () => {
    const d = new PixelDocument({ width: 2, height: 1 });
    const layer = d.layers[0]!.id, frame = d.frames[0]!.id;
    const cel = d.cel(layer, frame);
    cel.data.set([red, half]);
    let reads = 0;
    Object.defineProperty(cel, "read", {
      get: () => ++reads === 1 ? PixelBuffer.prototype.read : () => cel.data.subarray(1),
    });
    const result = d.readRect(layer, frame, { x: 1, y: 0, w: 1, h: 1 });
    expect(reads).toBe(1);
    expect(new Uint32Array(result.buffer)).toEqual(new Uint32Array([half]));
    result.fill(0);
    expect(cel.data).toEqual(new Uint32Array([red, half]));
  });

  it("captures existing bytes when an overridden allocation check reports a fresh cel", () => {
    const d = new PixelDocument({ width: 2, height: 1 });
    const layer = d.layers[0]!.id, frame = d.frames[0]!.id;
    d.cel(layer, frame).data.set([red, half]);
    d.hasCel = () => false;
    const edit = d.beginEdit(layer, frame, "Pencil");
    edit.touch({ x: 0, y: 0, w: 1, h: 1 });
    expect(edit.original[0]).toBe(red);
    expect(edit.commit()).toBe(false);
  });

  it("batches multiple commands into one undo step", () => {
    const d = new PixelDocument({ width: 4, height: 4 });
    d.batch("Two things", () => {
      d.addLayer();
      d.addFrame();
    });
    expect(d.history.size).toBe(1);
    d.history.undo();
    expect(d.layers.length).toBe(1);
    expect(d.frames.length).toBe(1);
  });

  it("tracks dirty state against the saved point", () => {
    const d = new PixelDocument({ width: 4, height: 4 });
    expect(d.history.dirty).toBe(false);
    drawPixel(d, 0, 0, red);
    expect(d.history.dirty).toBe(true);
    d.history.markSaved();
    expect(d.history.dirty).toBe(false);
    d.history.undo();
    expect(d.history.dirty).toBe(true);
    d.history.redo();
    expect(d.history.dirty).toBe(false);
  });

  it("enforces the history memory budget", () => {
    const d = new PixelDocument({ width: 64, height: 64, history: { maxBytes: 20_000 } });
    for (let i = 0; i < 50; i++) drawPixel(d, i, 0, rgba(i, 0, 0));
    expect(d.history.retainedBytes).toBeLessThanOrEqual(20_000);
    expect(d.history.size).toBeLessThan(50);
  });
});
