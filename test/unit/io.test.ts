import { describe, expect, it } from "vitest";
import {
  PixelDocument, deserializeProject, encodeGif, projectToJSON, rgba, Selection, PixelBuffer,
  flipHorizontal, rotateClockwise, floodFill, spritesheet, parsePaletteText, toHex, parseHex, medianCut,
} from "../../src/core/index.js";
import { decodeGif } from "./gif-decoder.js";

const red = rgba(255, 0, 0);
const green = rgba(0, 255, 0);

describe("project format", () => {
  it("round-trips layers, frames, palette and pixels", async () => {
    const d = new PixelDocument({ width: 5, height: 3 });
    const top = d.addLayer("Ink");
    d.updateLayer(top.id, { opacity: 0.5, locked: true });
    const f1 = d.addFrame();
    d.setFrameDuration(f1.id, 300);
    const e = d.beginEdit(top.id, f1.id, "x");
    e.buffer.set(4, 2, red);
    e.touch({ x: 4, y: 2, w: 1, h: 1 });
    e.commit();
    const back = await deserializeProject(await projectToJSON(d));
    expect(back.width).toBe(5);
    expect(back.layers.map((l) => l.name)).toEqual(["Layer 1", "Ink"]);
    expect(back.layers[1]!.opacity).toBe(0.5);
    expect(back.layers[1]!.locked).toBe(true);
    expect(back.frames[1]!.duration).toBe(300);
    expect(back.cel(back.layers[1]!.id, back.frames[1]!.id).get(4, 2)).toBe(red);
    expect(back.palette).toEqual(d.palette);
    expect(back.history.size).toBe(0);
  });
  it("rejects foreign or newer files with readable errors", async () => {
    await expect(deserializeProject("not json")).rejects.toThrow(/not a valid project/);
    await expect(deserializeProject(JSON.stringify({ format: "x" }))).rejects.toThrow(/not a project/);
    await expect(deserializeProject(JSON.stringify({ format: "pixel-editor-project", version: 99 }))).rejects.toThrow(/newer version/);
  });
});

describe("GIF encoder", () => {
  it("encodes frames that decode back to the same pixels", () => {
    const w = 7;
    const h = 5;
    const f1 = new Uint32Array(w * h);
    const f2 = new Uint32Array(w * h);
    f1[0] = red;
    f1[34] = green;
    f2.fill(green);
    f2[3] = 0;
    const g = decodeGif(encodeGif(w, h, [{ data: f1, duration: 100 }, { data: f2, duration: 250 }]));
    expect(g.sig).toBe("GIF89a");
    expect([g.w, g.h]).toEqual([w, h]);
    expect(g.frames.length).toBe(2);
    expect(g.frames[1]!.delay).toBe(25);
    for (let i = 0; i < w * h; i++) {
      expect(g.color(0, i)).toBe(f1[i]);
      expect(g.color(1, i)).toBe(f2[i]);
    }
  });
  it("handles large images with dictionary resets", () => {
    const w = 300;
    const h = 200;
    const d = new Uint32Array(w * h);
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (s * 1103515245 + 12345) >>> 0;
      d[i] = rgba((s >>> 8) & 3 ? 200 : 10, (s >>> 12) & 7 ? 50 : 255, (s >>> 16) & 15);
    }
    const g = decodeGif(encodeGif(w, h, [{ data: d, duration: 100 }]));
    for (let i = 0; i < d.length; i++) expect(g.color(0, i)).toBe(d[i]);
  });
  it("quantises more than 256 colors", () => {
    const d = new Uint32Array(1024);
    for (let i = 0; i < d.length; i++) d[i] = rgba(i & 255, (i >> 2) & 255, 100);
    const g = decodeGif(encodeGif(32, 32, [{ data: d, duration: 100 }]));
    expect(g.gct.length).toBeLessThanOrEqual(256);
    expect(medianCut([1, 2, 3, 4], 2).length).toBe(2);
  });
  it("upscales with nearest neighbour", () => {
    const g = decodeGif(encodeGif(1, 1, [{ data: new Uint32Array([red]), duration: 100 }], { scale: 3 }));
    expect([g.w, g.h]).toEqual([3, 3]);
    for (let i = 0; i < 9; i++) expect(g.color(0, i)).toBe(red);
  });
});

describe("selection and transforms", () => {
  it("extracts dense masks with live holes, nonbinary bytes and a partial final word", () => {
    const w = 67, h = 65;
    const pixels = Uint32Array.from({ length: w * h }, (_, i) => i + 1);
    const buf = new PixelBuffer(w, h, pixels);
    for (const offset of [0, 1, 4]) {
      const mask = new Uint8Array(pixels.length + offset).subarray(offset).fill(1);
      const sel = new Selection(w, h, mask, { x: 0, y: 0, w, h });
      const solid = sel.extract(buf);
      mask.fill(0, 127, 203);
      mask.set([0, 255, 2, 0], mask.length - 4);
      const result = sel.extract(buf);
      expect(result.data).toEqual(pixels.map((value, i) => mask[i] ? value : 0));
      result.data.fill(0);
      expect(solid.data).toEqual(pixels);
      expect(buf.data[0]).toBe(1);
    }
  });

  it("rect selection, invert and extract", () => {
    const s = Selection.rect(4, 4, { x: 1, y: 1, w: 2, h: 2 })!;
    expect(s.contains(1, 1)).toBe(true);
    expect(s.contains(0, 0)).toBe(false);
    const inv = s.invert()!;
    expect(inv.contains(0, 0)).toBe(true);
    expect(inv.contains(1, 1)).toBe(false);
    const b = new PixelBuffer(4, 4);
    b.set(2, 2, red);
    const ex = s.extract(b);
    expect([ex.width, ex.height]).toEqual([2, 2]);
    expect(ex.get(1, 1)).toBe(red);
    expect(s.edges().length).toBe(8);
  });
  it("keeps unit outline segments ordered across document edges and mutable mask values", () => {
    const bounds = { x: 1, y: 1, w: 2, h: 2 };
    const mask = new Uint8Array([
      0, 1, 0,
      1, 1, 2,
      0, 0, 1,
    ]);
    const selection = new Selection(3, 3, mask, bounds);
    expect(selection.edges()).toEqual([
      [2, 1, 2, 2], [1, 2, 2, 2], [2, 2, 3, 2],
      [2, 2, 2, 3], [3, 2, 3, 3], [2, 3, 3, 3],
    ]);
    mask[5] = 1;
    expect(selection.edges()).toEqual([
      [2, 1, 3, 1], [3, 1, 3, 2], [1, 2, 2, 2],
      [2, 2, 2, 3], [3, 2, 3, 3], [2, 3, 3, 3],
    ]);
  });
  it("ignores mask bytes beyond the declared document at its lower edge", () => {
    const mask = new Uint8Array([0, 1]);
    Object.defineProperty(mask, "length", { value: 1 });
    const selection = new Selection(1, 1, mask, { x: 0, y: 0, w: 1, h: 1 });
    expect(selection.edges()).toEqual([]);
  });
  it("reads a proxied mask only at in-document coordinates", () => {
    const mask = new Proxy(new Uint8Array([1]), {
      get: (target, key) => key === "-1" ? 1 : Reflect.get(target, key),
    });
    const selection = new Selection(1, 1, mask, { x: 0, y: 0, w: 1, h: 1 });
    expect(selection.edges()).toEqual([[0, 0, 1, 0], [0, 0, 0, 1], [1, 0, 1, 1], [0, 1, 1, 1]]);
  });
  it("uses the mask’s actual bytes for packed outline scans", () => {
    const mask = new Uint8Array(8).fill(1);
    const selection = new Selection(4, 2, mask, { x: 0, y: 0, w: 4, h: 2 });
    const expected = selection.edges();
    expect(expected).toHaveLength(12);
    Object.defineProperties(mask, { buffer: { value: new ArrayBuffer(8) }, byteOffset: { value: 4 } });
    expect(selection.edges()).toEqual(expected);
  });
  it.each(["runs", "checkerboard"])("keeps ordered outlines exact for %s", (pattern) => {
    const width = 20;
    const height = 8;
    const bounds = { x: 0, y: 0, w: width, h: height };
    const mask = new Uint8Array(width * height).fill(1);
    mask.fill(0, 3 * width + 4, 5 * width + 16);
    mask.set([0, 1, 3, 1, 0, 0, 1, 0], width + 4);
    if (pattern === "checkerboard") {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) mask[y * width + x] = (x + y) % 2;
      }
    }
    const selection = new Selection(width, height, mask, bounds);
    const inside = (x: number, y: number) =>
      x >= 0 && x < width && y >= 0 && y < height && mask[y * width + x] === 1;
    const reference: number[][] = [];
    for (let y = 0; y <= height; y++) {
      for (let x = 0; x <= width; x++) {
        if (inside(x, y) !== inside(x, y - 1)) reference.push([x, y, x + 1, y]);
        if (inside(x, y) !== inside(x - 1, y)) reference.push([x, y, x, y + 1]);
      }
    }
    expect(selection.edges()).toEqual(reference);
  });
  it("matches a four-neighbor search for disconnected, branching and solid wand regions", () => {
    let seed = 31;
    for (let n = 0; n < 80; n++) {
      const w = 1 + n % 19, h = 1 + n % 13;
      const data = Uint32Array.from({ length: w * h }, () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed >>> 28 < n % 17 ? 1 : 0xff123456;
      });
      const original = data.slice();
      const start = seed % data.length;
      const b = new PixelBuffer(w, h, data);
      for (const global of [false, true]) {
        const expected = new Uint8Array(w * h);
        const queue = global ? Array.from(data.keys()) : [start];
        for (const i of queue) {
          if (expected[i] || data[i] !== original[start]) continue;
          expected[i] = 1;
          if (global) continue;
          if (i % w) queue.push(i - 1);
          if (i % w < w - 1) queue.push(i + 1);
          if (i >= w) queue.push(i - w);
          if (i + w < data.length) queue.push(i + w);
        }
        const sel = Selection.wand(b, start % w, Math.floor(start / w), global)!;
        expect(sel.mask).toEqual(expected);
        expect(sel.bounds).toEqual(floodFill(b.clone(), start % w, Math.floor(start / w), 2, { global }));
        expect(data).toEqual(original);
      }
    }
  });
  it("preserves flood-fill bounds when both sides of a ring queue the same span", () => {
    const b = new PixelBuffer(3, 3);
    b.data[4] = 1;
    const sel = Selection.wand(b, 0, 0)!;
    expect([...sel.mask]).toEqual([1, 1, 1, 1, 0, 1, 1, 1, 1]);
    expect(sel.bounds).toEqual({ x: -1, y: 0, w: 4, h: 3 });
  });
  it("keeps mask-derived bounds for fractional selection dimensions", () => {
    const sel = Selection.rect(3.5, 2, { x: 1, y: 0, w: 1, h: 1 })!;
    expect(sel.invert()!.bounds).toEqual({ x: 0, y: 0, w: 4, h: 1 });
  });
  it("keeps exact inverse bounds for every edge strip, corner and interior rectangle", () => {
    for (let x = 0; x < 5; x++) for (let y = 0; y < 4; y++) {
      for (let w = 1; w <= 5 - x; w++) for (let h = 1; h <= 4 - y; h++) {
        const sel = Selection.rect(5, 4, { x, y, w, h })!;
        const inv = sel.invert();
        const bits = sel.mask.map(bit => 1 - bit);
        const expected = Selection.fromMask(5, 4, bits);
        expect(inv?.bounds).toEqual(expected?.bounds);
        expect(inv?.mask).toEqual(expected?.mask);
      }
    }
  });
  it("rotates odd-sized strips including hidden RGB and offset input views", () => {
    const data = new Uint32Array(521 * 515 + 1).subarray(1);
    for (let i = 0; i < data.length; i++) data[i] = i;
    const b = new PixelBuffer(521, 515, data);
    const r = rotateClockwise(b);
    expect(r.data.every((word, i) => word === (514 - i % 515) * 521 + Math.floor(i / 515))).toBe(true);
    expect(rotateClockwise(rotateClockwise(rotateClockwise(r))).data.every((word, i) => word === i)).toBe(true);
  });
  it("magic wand selects contiguous color", () => {
    const b = new PixelBuffer(3, 1);
    b.set(2, 0, red);
    const s = Selection.wand(b, 0, 0)!;
    expect(s.contains(1, 0)).toBe(true);
    expect(s.contains(2, 0)).toBe(false);
  });
  it("magic wand finds separated same-color pixels in global mode without selecting sentinel pixels", () => {
    const b = new PixelBuffer(3, 4, Uint32Array.from([
      1, 7, 1,
      2, 1, 3,
      3, 2, 1,
      1, 7, 1,
    ]));
    const contiguous = Selection.wand(b, 1, 0)!;
    const global = Selection.wand(b, 1, 0, true)!;
    expect(contiguous.bounds).toEqual({ x: 1, y: 0, w: 1, h: 1 });
    expect([...contiguous.mask]).toEqual([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(global.bounds).toEqual({ x: 1, y: 0, w: 1, h: 4 });
    expect([...global.mask]).toEqual([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]);
  });
  it("magic wand scans the full mask when a buffer slice can replace pixels", () => {
    class ReplacingSlice extends Uint32Array<ArrayBuffer> {
      override slice() { return Uint32Array.from([7, 0, 1]); }
    }
    const data = new ReplacingSlice(new ArrayBuffer(12));
    data.set([7, 0, 7]);
    const b = new PixelBuffer(1, 3, data);
    expect([...Selection.wand(b, 0, 0)!.mask]).toEqual([1, 0, 1]);
  });
  it("magic wand leaves a caller's slice getter to the clone operation", () => {
    const data = Uint32Array.from([7, 0, 7]);
    let reads = 0;
    Object.defineProperty(data, "slice", {
      get: () => ++reads === 1 ? () => Uint32Array.from([7, 0, 1]) : Uint32Array.prototype.slice,
    });
    expect([...Selection.wand(new PixelBuffer(1, 3, data), 0, 0)!.mask]).toEqual([1, 0, 1]);
    expect(reads).toBe(1);
  });
  it("magic wand keeps overridden clone bytes even when the slice getter removes itself", () => {
    const data = Uint32Array.from([7, 0, 7]);
    Object.defineProperty(data, "slice", {
      configurable: true,
      get() {
        Reflect.deleteProperty(data, "slice");
        return () => Uint32Array.from([7, 0, 1]);
      },
    });
    expect([...Selection.wand(new PixelBuffer(1, 3, data), 0, 0)!.mask]).toEqual([1, 0, 1]);
  });
  it("flips and rotates", () => {
    const b = new PixelBuffer(2, 1, new Uint32Array([red, green]));
    expect([...flipHorizontal(b).data]).toEqual([green, red]);
    const r = rotateClockwise(b);
    expect([r.width, r.height]).toEqual([1, 2]);
    expect([...r.data]).toEqual([red, green]);
  });
});

describe("export and palettes", () => {
  it("builds a spritesheet in a row", () => {
    const d = new PixelDocument({ width: 2, height: 2 });
    d.addFrame();
    d.addFrame();
    const { image, layout } = spritesheet(d, { scale: 2 });
    expect([image.width, image.height]).toEqual([12, 4]);
    expect(layout.columns).toBe(3);
  });
  it("parses hex and GPL palette text", () => {
    expect(parsePaletteText("ff0000\n00ff00\n").map(toHex)).toEqual(["#ff0000", "#00ff00"]);
    expect(parsePaletteText("GIMP Palette\nName: x\n#\n255 0 0 red\n").map(toHex)).toEqual(["#ff0000"]);
    expect(parseHex("#f00")).toBe(red);
    expect(parseHex("nope")).toBeNull();
  });
});
