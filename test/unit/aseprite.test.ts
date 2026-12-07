import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PixelDocument, rgba } from "../../src/core/index.js";
import { parseAseprite } from "../../src/io/aseprite/reader.js";
import { decodeAseprite } from "../../src/io/aseprite/decode.js";
import { encodeAseprite } from "../../src/io/aseprite/encode.js";
import { isAsepriteBlob } from "../../src/io/formats.js";

const dir = join(import.meta.dirname, "..", "fixtures", "aseprite");
const fixtures = readdirSync(dir).filter((f) => f.endsWith(".aseprite")).map((f) => f.replace(/\.aseprite$/, ""));
const read = (name: string) => new Uint8Array(readFileSync(join(dir, `${name}.aseprite`)));
const reference = (name: string) => JSON.parse(readFileSync(join(dir, "reference", `${name}.json`), "utf8")) as {
  width: number; height: number; frames: number; durations: number[]; layers: Array<{ name: string; kind: string; visible: boolean }>;
};
const referenceFrame = (name: string, f: number) => new Uint32Array(new Uint8Array(readFileSync(join(dir, "reference", `${name}.f${f}.rgba`))).buffer);

/** Largest per-channel difference between two frames (transparent pixels compare equal whatever their color). */
function maxDiff(a: Uint32Array, b: Uint32Array): { diff: number; at: number } {
  let diff = 0, at = -1;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!, y = b[i]!;
    if (!(x >>> 24) && !(y >>> 24)) continue;
    for (let s = 0; s < 32; s += 8) {
      const d = Math.abs(((x >>> s) & 255) - ((y >>> s) & 255));
      if (d > diff) [diff, at] = [d, i];
    }
  }
  return { diff, at };
}

export function expectMatchesReference(doc: PixelDocument, name: string, tolerance = 1): void {
  const ref = reference(name);
  expect([doc.width, doc.height, doc.frames.length]).toEqual([ref.width, ref.height, ref.frames]);
  for (let f = 0; f < ref.frames; f++) {
    const { diff, at } = maxDiff(doc.composite(doc.frames[f]!.id).data, referenceFrame(name, f));
    expect(diff, `${name} frame ${f} pixel ${at % ref.width},${Math.floor(at / ref.width)}`).toBeLessThanOrEqual(tolerance);
  }
}

describe("Aseprite import", () => {
  for (const name of fixtures) {
    it(`draws ${name} like Aseprite`, async () => {
      const doc = await decodeAseprite(read(name));
      expectMatchesReference(doc, name);
      const ref = reference(name);
      expect(doc.frames.map((f) => f.duration)).toEqual(ref.durations.map((d) => Math.min(10000, Math.max(10, d))));
    });
  }

  it("keeps layer names, visibility and order", async () => {
    const doc = await decodeAseprite(read("groups"));
    expect(doc.layers.map((l) => [l.name, l.visible])).toEqual([
      ["ground", true], ["body", true], ["eye", true], ["hidden child", false], ["under hidden group", false],
    ]);
    const blend = await decodeAseprite(read("blend-modes"));
    expect(blend.layers[2]!.blend).toBe("multiply");
    expect(blend.layers[3]!.opacity).toBeCloseTo(160 / 255);
  });

  it("splits cels shown at another z-index into their own layer", async () => {
    const doc = await decodeAseprite(read("z-index"));
    expect(doc.layers.map((l) => l.name)).toEqual(["back", "front", "back (z+1)"]);
  });
});

describe("Aseprite file recognition", () => {
  it("recognizes Aseprite files by content, but not images whose bytes 4-5 happen to match", async () => {
    expect(await isAsepriteBlob(new Blob([read("groups")]))).toBe(true);
    // A JPEG whose first segment (EXIF) is 0xE0A5 bytes long has Aseprite's magic number at byte 4.
    const jpeg = new Uint8Array(4096);
    jpeg.set([0xff, 0xd8, 0xff, 0xe1, 0xe0, 0xa5, 0x45, 0x78, 0x69, 0x66]);
    expect(await isAsepriteBlob(new Blob([jpeg]))).toBe(false);
  });
});

describe("Aseprite round trip", () => {
  for (const name of fixtures) {
    it(`saves ${name} unchanged`, async () => {
      const bytes = read(name);
      const doc = await decodeAseprite(bytes);
      const saved = await encodeAseprite(doc);
      expectMatchesReference(await decodeAseprite(saved), name);
      expect(firstDifference(saved, bytes), `${name} first differing byte`).toBe(-1);
    });
  }
});

function firstDifference(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return i;
  return -1;
}

const paint = (doc: PixelDocument, layer: number, frame: number, x: number, y: number, color: number) => {
  const e = doc.beginEdit(doc.layers[layer]!.id, doc.frames[frame]!.id, "paint");
  e.buffer.set(x, y, color);
  e.touch({ x, y, w: 1, h: 1 });
  e.commit();
};
const reopen = async (doc: PixelDocument) => decodeAseprite(await encodeAseprite(doc));
const composites = (doc: PixelDocument) => doc.frames.map((f) => [...doc.composite(f.id).data]);

describe("Aseprite save after edits", () => {
  it("keeps an edited pixel and everything else", async () => {
    const doc = await decodeAseprite(read("rgba-layers-frames"));
    paint(doc, 2, 1, 0, 0, rgba(1, 2, 3));
    const back = await reopen(doc);
    expect(composites(back)).toEqual(composites(doc));
    expect(back.layers.map((l) => [l.name, l.visible, l.opacity])).toEqual(doc.layers.map((l) => [l.name, l.visible, l.opacity]));
  });

  it("remaps tags and slices when frames are deleted, duplicated and moved", async () => {
    const doc = await decodeAseprite(read("linked-tags-slices"));
    doc.removeFrame(doc.frames[0]!.id);
    doc.addFrame(0, doc.frames[0]!.id);
    doc.moveFrame(doc.frames[3]!.id, 0);
    const saved = await encodeAseprite(doc);
    const file = parseAseprite(saved);
    expect(file.frames.length).toBe(4);
    expect(file.tags.map((t) => [t.from, t.to])).toEqual([[1, 3], [0, 0]]);
    expect(file.slices.length).toBe(1);
    expect(composites(await decodeAseprite(saved))).toEqual(composites(doc));
  });

  it("keeps groups, blend modes and z-order when layers are added, removed and reordered", async () => {
    for (const name of ["groups", "blend-modes", "z-index", "composed-group", "tilemap"]) {
      const doc = await decodeAseprite(read(name));
      doc.addLayer("new", 1);
      paint(doc, 1, 0, 0, 0, rgba(9, 9, 9));
      doc.moveLayer(doc.layers[doc.layers.length - 1]!.id, 0);
      if (doc.layers.length > 3) doc.removeLayer(doc.layers[2]!.id);
      const back = await reopen(doc);
      expect(composites(back), name).toEqual(composites(doc));
    }
  });

  it("keeps a cel shown at another z-index in place when layers are added or removed around it", async () => {
    for (const edit of [(d: PixelDocument) => d.addLayer("new", 2), (d: PixelDocument) => d.removeLayer(d.layers[1]!.id), (d: PixelDocument) => d.addLayer("new", 0)]) {
      const doc = await decodeAseprite(read("z-index"));
      edit(doc);
      if (doc.layers.length > 3) paint(doc, doc.layers.findIndex((l) => l.name === "new"), 1, 1, 1, rgba(9, 9, 9));
      const saved = await encodeAseprite(doc);
      expect(composites(await decodeAseprite(saved)), doc.layers.map((l) => l.name).join()).toEqual(composites(doc));
    }
  });

  it("moves z-indexes with a Background that loses its flag", async () => {
    // A translucent Background is written as a normal layer, so Aseprite no longer draws it first.
    const doc = await decodeAseprite(read("z-over-background"));
    expect(doc.layers.map((l) => l.name)).toEqual(["Background", "A", "B", "C", "A (z+2)", "B (z+2)"]);
    doc.updateLayer(doc.layers[0]!.id, { opacity: 0.5 });
    const saved = await encodeAseprite(doc);
    expect(parseAseprite(saved).layers[0]!.flags & 8).toBe(0);
    expect(composites(await decodeAseprite(saved))).toEqual(composites(doc));
  });

  it("keeps a layer drawn only at another z-index, and a Background with z-indexes in one piece", async () => {
    const doc = await decodeAseprite(read("edge-layers"));
    expect(doc.layers.map((l) => l.name)).toEqual(["Background", "moved", "moved (z+1)", "top"]);
    // Aseprite draws a Background's pixels as they are, so erasing or resizing keeps it a Background.
    paint(doc, 0, 0, 0, 0, 0);
    doc.resize(doc.width + 2, doc.height + 1, "se");
    const saved = await encodeAseprite(doc);
    const file = parseAseprite(saved);
    expect(file.layers.map((l) => [l.name, l.flags & 8])).toEqual([["Background", 8], ["moved", 0], ["outer", 0], ["inner", 0], ["top", 0]]);
    expect(composites(await decodeAseprite(saved))).toEqual(composites(doc));
  });

  it("keeps blend values Aseprite uses internally on layers that stay Normal", async () => {
    const bytes = read("z-index");
    const file = parseAseprite(bytes);
    new DataView(bytes.buffer, bytes.byteOffset).setUint16(file.layers[1]!.group.main.start + 16, 0xfffe, true);
    const doc = await decodeAseprite(bytes);
    expect(firstDifference(await encodeAseprite(doc), bytes)).toBe(-1);
    doc.updateLayer(doc.layers[1]!.id, { blend: "screen" });
    expect(parseAseprite(await encodeAseprite(doc)).layers[1]!.blend).toBe(2);
  });

  it("moves slice keys with their frames", async () => {
    const keys = (bytes: Uint8Array) => {
      const v = new DataView(bytes.buffer, bytes.byteOffset);
      return parseAseprite(bytes).slices[0]!.keys.map((k) => [k.frame, v.getInt32(k.at + 4, true), v.getUint32(k.at + 12, true)]);
    };
    // Source: x=1 in frames 0-1, x=5 from frame 2.
    const doc = await decodeAseprite(read("slice-keys"));
    [...doc.frames].forEach((f) => doc.moveFrame(f.id, 0));
    expect(keys(await encodeAseprite(doc))).toEqual([[0, 5, 2], [2, 1, 2]]);
    // Frames that show the same key write it once; a new frame shows the key of the frame before it.
    const late = await decodeAseprite(read("slice-keys"));
    late.removeFrame(late.frames[0]!.id);
    late.removeFrame(late.frames[0]!.id);
    late.moveFrame(late.frames[0]!.id, 1);
    late.addFrame(1);
    expect(keys(await encodeAseprite(late))).toEqual([[0, 5, 2]]);
  });

  it("writes per-frame palettes of different sizes as new palette chunks", async () => {
    const doc = await decodeAseprite(read("per-frame-palettes"));
    doc.removeFrame(doc.frames[0]!.id);
    const saved = await encodeAseprite(doc);
    const view = new DataView(saved.buffer, saved.byteOffset);
    const types: number[] = [];
    for (let p = 128, f = 0; f < view.getUint16(6, true); f++) {
      for (let q = p + 16, n = 0; n < view.getUint32(p + 12, true); n++) {
        types.push(view.getUint16(q + 4, true));
        q += view.getUint32(q, true);
      }
      p += view.getUint32(p, true);
    }
    // Aseprite reads an old palette chunk into a palette of the header's size: a larger one would overflow it.
    expect(types).not.toContain(0x0004);
    expect(composites(await decodeAseprite(saved))).toEqual(composites(doc));
  });

  it("writes an edited tilemap layer as an image layer and keeps untouched tilemaps", async () => {
    const doc = await decodeAseprite(read("tilemap"));
    expect(parseAseprite(await encodeAseprite(doc)).layers[1]!.type).toBe(2);
    paint(doc, 1, 0, 7, 0, rgba(0, 0, 255));
    const saved = await encodeAseprite(doc);
    expect(parseAseprite(saved).layers[1]!.type).toBe(0);
    expect(composites(await decodeAseprite(saved))).toEqual(composites(doc));
  });

  it("unhides a group when a layer in it is shown, without showing its other layers", async () => {
    const doc = await decodeAseprite(read("groups"));
    const under = doc.layers.find((l) => l.name === "under hidden group")!;
    doc.updateLayer(under.id, { visible: true });
    const back = await reopen(doc);
    expect(back.layers.map((l) => [l.name, l.visible])).toEqual(doc.layers.map((l) => [l.name, l.visible]));
    expect(composites(back)).toEqual(composites(doc));
  });

  it("keeps indexed files indexed, and promotes them to RGBA when a color is not in the palette", async () => {
    const doc = await decodeAseprite(read("indexed-background"));
    paint(doc, 1, 0, 5, 5, doc.palette[1]!);
    let saved = await encodeAseprite(doc);
    expect(parseAseprite(saved).header.depth).toBe(8);
    expect(composites(await decodeAseprite(saved))).toEqual(composites(doc));
    paint(doc, 1, 1, 5, 5, rgba(1, 2, 3, 200));
    saved = await encodeAseprite(doc);
    expect(parseAseprite(saved).header.depth).toBe(32);
    expect(composites(await decodeAseprite(saved))).toEqual(composites(doc));
  });

  it("moves slices and keeps stored cels after a canvas resize and crop", async () => {
    const doc = await decodeAseprite(read("linked-tags-slices"));
    doc.resize(12, 10, "se");
    doc.crop({ x: 1, y: 0, w: 11, h: 10 });
    const saved = await encodeAseprite(doc);
    const back = await decodeAseprite(saved);
    expect(composites(back)).toEqual(composites(doc));
    const file = parseAseprite(saved);
    const view = new DataView(saved.buffer);
    expect([view.getInt32(file.slices[0]!.keys[0]!.at + 4, true), view.getInt32(file.slices[0]!.keys[0]!.at + 8, true)]).toEqual([1 + 4 - 1, 1 + 2]);
  });

  it("writes large cels compressed concurrently in their own order, also without workers", async () => {
    // 2 MiB per cel: over the worker pool's threshold, so these go through deflateLarge (here on this thread).
    const doc = new PixelDocument({ width: 1024, height: 512 });
    doc.addLayer("top");
    doc.addFrame();
    let seed = 3;
    for (const layer of doc.layers) {
      for (const frame of doc.frames) {
        const e = doc.beginEdit(layer.id, frame.id, "fill");
        const data = e.buffer.data;
        for (let i = 0; i < data.length; i++) {
          seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
          data[i] = i % 5 === 0 ? 0 : ((seed & 1 ? 255 : 80) << 24 | (seed >>> 8)) >>> 0;
        }
        e.touch({ x: 0, y: 0, w: 1024, h: 512 });
        e.commit();
      }
    }
    // A small cel between the large ones is written on this thread in the same loop.
    const small = doc.beginEdit(doc.layers[1]!.id, doc.frames[1]!.id, "paint");
    small.buffer.data.fill(0);
    small.buffer.set(3, 4, rgba(9, 8, 7));
    small.touch({ x: 0, y: 0, w: 1024, h: 512 });
    small.commit();
    const back = await reopen(doc);
    for (const layer of doc.layers) {
      for (const frame of doc.frames) {
        const i = doc.layers.indexOf(layer), f = doc.frames.indexOf(frame);
        expect([...back.cel(back.layers[i]!.id, back.frames[f]!.id).data].every((v, p) => v === doc.cel(layer.id, frame.id).data[p]), `layer ${i} frame ${f}`).toBe(true);
      }
    }
  });

  it("starts at most four large cels at once, and none after the save fails", async () => {
    // Eight 2 MiB cels; the first zlib stream fails.
    const doc = new PixelDocument({ width: 1024, height: 512 });
    for (let i = 1; i < 8; i++) doc.addFrame();
    for (const f of doc.frames) doc.cel(doc.layers[0]!.id, f.id).data.fill(0xff336699);
    const Native = globalThis.CompressionStream;
    let started = 0;
    globalThis.CompressionStream = function (format: CompressionFormat) {
      if (format === "deflate" && started++ === 0) throw new Error("test: no stream");
      return new Native(format);
    } as unknown as typeof CompressionStream;
    try {
      await expect(encodeAseprite(doc)).rejects.toThrow("test: no stream");
      await new Promise((r) => setTimeout(r, 100));
    } finally {
      globalThis.CompressionStream = Native;
    }
    expect(started).toBeLessThanOrEqual(4);
  });

  it("writes a new Pixiful drawing as an RGBA sprite", async () => {
    const doc = new PixelDocument({ width: 7, height: 5 });
    doc.addLayer("ink");
    doc.updateLayer(doc.layers[1]!.id, { opacity: 0.5 });
    doc.updateLayer(doc.layers[0]!.id, { visible: false });
    doc.addFrame();
    doc.setFrameDuration(doc.frames[1]!.id, 250);
    paint(doc, 0, 0, 1, 1, rgba(255, 0, 0));
    paint(doc, 1, 1, 6, 4, rgba(0, 255, 0, 128));
    const saved = await encodeAseprite(doc);
    expect(parseAseprite(saved).header.depth).toBe(32);
    const back = await decodeAseprite(saved);
    // Aseprite stores opacity in 8 bits: 50% becomes 128/255.
    expect(back.layers.map((l) => [l.name, l.visible, Math.round(l.opacity * 255)])).toEqual([["Layer 1", false, 255], ["ink", true, 128]]);
    expect(back.frames.map((f) => f.duration)).toEqual([100, 250]);
    expect(composites(back)).toEqual(composites(doc));
    expect([...back.cel(back.layers[0]!.id, back.frames[0]!.id).data]).toEqual([...doc.cel(doc.layers[0]!.id, doc.frames[0]!.id).data]);
  });
});
