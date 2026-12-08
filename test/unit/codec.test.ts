import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  fromBase64, fromBase64Portable, pipeBytes, StreamLimitError, STREAM_SLICE_BYTES, toBase64, toBase64Portable,
} from "../../src/core/codec.js";
import { lanes as makeLanes } from "../../src/core/codec-offload.js";
import { PixelDocument, ProjectFormatError, deserializeProject, projectToBlob, projectToJSON, serializeProject } from "../../src/core/index.js";

type Pair = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };
const deflate = () => new CompressionStream("deflate-raw") as unknown as Pair;
const inflate = () => new DecompressionStream("deflate-raw") as unknown as Pair;

/** Deterministic bytes; `ratio` of them random, the rest repeating (so deflate has work of both kinds). */
function bytes(n: number, seed = 1, ratio = 1): Uint8Array {
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    out[i] = (s >>> 24) / 256 < ratio ? s >>> 16 : i & 7;
  }
  return out;
}

/** The serializer's base64 before src/core/codec.ts (a binary string for btoa). */
function legacyBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

describe("base64", () => {
  it("matches btoa for every length around the padding boundaries", () => {
    for (let n = 0; n <= 70; n++) {
      const b = bytes(n, n + 1);
      const expected = legacyBase64(b);
      expect(toBase64Portable(b)).toBe(expected);
      expect(toBase64(b)).toBe(expected);
      expect(Array.from(fromBase64(expected))).toEqual(Array.from(b));
      expect(Array.from(fromBase64Portable(expected))).toEqual(Array.from(b));
    }
  });

  it("encodes every byte value and subarrays with an offset", () => {
    const all = new Uint8Array(256 * 3 + 2).map((_, i) => (i * 7) & 255);
    expect(toBase64Portable(all)).toBe(Buffer.from(all).toString("base64"));
    const view = all.subarray(5, 105);
    expect(toBase64Portable(view)).toBe(Buffer.from(view).toString("base64"));
    expect(toBase64(view)).toBe(Buffer.from(view).toString("base64"));
  });

  it("round-trips large buffers", () => {
    const b = bytes(3 * 1024 * 1024 + 2, 9);
    const text = toBase64Portable(b);
    expect(text).toBe(Buffer.from(b).toString("base64"));
    expect(toBase64(b)).toBe(text);
    const back = fromBase64(text);
    expect(back.length).toBe(b.length);
    expect(Buffer.compare(Buffer.from(back), Buffer.from(b))).toBe(0);
  });

  it("decodes as forgivingly as atob and rejects what atob rejects", () => {
    const b = bytes(10, 3);
    const padded = legacyBase64(b); // 16 characters, "==" at the end
    for (const text of [padded, padded.replace(/=+$/, ""), ` ${padded.slice(0, 6)}\n${padded.slice(6)}\t`]) {
      expect(Array.from(fromBase64(text))).toEqual(Array.from(b));
      expect(Array.from(fromBase64Portable(text))).toEqual(Array.from(b));
    }
    for (const bad of ["a", "abcde", "ab*d", "ab=c", "éabc"]) {
      expect(() => atob(bad)).toThrow();
      expect(() => fromBase64(bad)).toThrow();
      expect(() => fromBase64Portable(bad)).toThrow();
    }
  });
});

describe("pipeBytes", () => {
  it("round-trips through deflate-raw in slices, into an exact output buffer", async () => {
    const raw = bytes(STREAM_SLICE_BYTES * 5 + 123, 4, 0.3);
    const packed = await pipeBytes(raw, deflate());
    expect(packed.length).toBeLessThan(raw.length);
    const back = await pipeBytes(packed, inflate(), { expected: raw.length });
    expect(back.length).toBe(raw.length);
    expect(back.byteOffset).toBe(0);
    expect(back.buffer.byteLength).toBe(raw.length);
    expect(Buffer.compare(Buffer.from(back), Buffer.from(raw))).toBe(0);
  });

  it("handles empty input and output shorter than expected", async () => {
    const empty = await pipeBytes(new Uint8Array(0), deflate());
    expect((await pipeBytes(empty, inflate(), { expected: 0 })).length).toBe(0);
    const packed = await pipeBytes(bytes(1000, 5), deflate());
    const short = await pipeBytes(packed, inflate(), { expected: 4000 });
    expect(short.length).toBe(1000);
  });

  it("stops at the limit and reports it", async () => {
    const packed = await pipeBytes(new Uint8Array(1_000_000), deflate());
    await expect(pipeBytes(packed, inflate(), { expected: 1000 })).rejects.toBeInstanceOf(StreamLimitError);
    await expect(pipeBytes(packed, inflate(), { limit: 999_999 })).rejects.toBeInstanceOf(StreamLimitError);
  });

  it("rejects corrupt input without unhandled rejections", async () => {
    await expect(pipeBytes(new Uint8Array([0xff, 0xff, 0xff, 0xff, 1, 2, 3]), inflate(), { expected: 64 })).rejects.toBeTruthy();
  });

});

describe("project codec compatibility", () => {
  it("opens a project written by the serializer before the codec change", async () => {
    const text = readFileSync(join(import.meta.dirname, "..", "fixtures", "project", "v1-before-codec.pxproj"), "utf8");
    const doc = await deserializeProject(text);
    expect([doc.width, doc.height, doc.layers.length, doc.frames.length]).toEqual([13, 7, 2, 2]);
    expect(doc.layers[1]!.name).toBe("Top");
    expect(doc.layers[1]!.opacity).toBe(0.5);
    // The same pattern the fixture generator wrote (one of the four cels uses plain "base64").
    const px = (r: number, g: number, b: number, a: number) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
    doc.layers.forEach((l, li) => doc.frames.forEach((f, fi) => {
      const c = doc.cel(l.id, f.id).data;
      for (let i = 0; i < c.length; i++) {
        const want = (i + li * 3 + fi * 5) % 4 === 0 ? 0 : px((i * 17 + li * 40) & 255, (i * 29 + fi * 80) & 255, (i * 7) & 255, i % 3 ? 255 : 128);
        expect(c[i]).toBe(want);
      }
    }));
    // Saving it again writes cels the old reader decodes (standard padded base64, deflate-raw).
    const again = await serializeProject(doc);
    for (const cel of again.cels) expect(cel.data).toBe(legacyBase64(Uint8Array.from(atob(cel.data), (c) => c.charCodeAt(0))));
  });

  it("writes byte-identical cels to the old base64 for the same compressed bytes", async () => {
    const d = new PixelDocument({ width: 3, height: 1 });
    d.cel(d.layers[0]!.id, d.frames[0]!.id).data.set([0xff0000ff, 0x80112233, 0]);
    const file = await serializeProject(d);
    const decoded = Uint8Array.from(atob(file.cels[0]!.data), (c) => c.charCodeAt(0));
    expect(file.cels[0]!.data).toBe(legacyBase64(decoded));
  });

  it("round-trips edge sizes and a large multi-layer document", async () => {
    for (const [w, h] of [[1, 1], [1, 2], [2, 1], [3, 1], [1, 5]] as const) {
      const d = new PixelDocument({ width: w, height: h });
      const c = d.cel(d.layers[0]!.id, d.frames[0]!.id).data;
      for (let i = 0; i < c.length; i++) c[i] = (0xff000000 | (i * 0x010203)) >>> 0;
      const back = await deserializeProject(await projectToJSON(d));
      expect(Array.from(back.cel(back.layers[0]!.id, back.frames[0]!.id).data)).toEqual(Array.from(c));
    }
    const big = new PixelDocument({ width: 1024, height: 768 });
    big.addLayer();
    big.layers.forEach((l, li) => {
      const c = big.cel(l.id, big.frames[0]!.id).data;
      const src = bytes(c.length * 4, 11 + li, 0.25);
      c.set(new Uint32Array(src.buffer));
    });
    const back = await deserializeProject(await projectToJSON(big));
    big.layers.forEach((l, i) => {
      const a = big.cel(l.id, big.frames[0]!.id).data;
      const b = back.cel(back.layers[i]!.id, back.frames[0]!.id).data;
      expect(Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer))).toBe(0);
    });
  });

  it("still rejects damaged cels with the same errors", async () => {
    const d = new PixelDocument({ width: 4, height: 4 });
    d.cel(d.layers[0]!.id, d.frames[0]!.id).data.fill(0xff00ff00);
    const file = await serializeProject(d);
    const broken = (data: string, encoding = file.cels[0]!.encoding) => JSON.stringify({ ...file, cels: [{ ...file.cels[0]!, encoding, data }] });
    await expect(deserializeProject(broken("@@@@"))).rejects.toThrow(/invalid base64/);
    await expect(deserializeProject(broken("AAAA"))).rejects.toThrow(ProjectFormatError);
    await expect(deserializeProject(broken(Buffer.alloc(63).toString("base64"), "base64"))).rejects.toThrow(/unexpected size/);
    const bomb = Buffer.from(await pipeBytes(new Uint8Array(4 * 4 * 4 * 50), deflate())).toString("base64");
    await expect(deserializeProject(broken(bomb))).rejects.toThrow(/expands beyond its size/);
  });

  // Review of the round-1 load work (13-load-paths.md, "Round 2").
  async function twoCels() {
    const d = new PixelDocument({ width: 4, height: 4 });
    d.addLayer();
    for (const l of d.layers) d.cel(l.id, d.frames[0]!.id).data.fill(0xff00ff00);
    return serializeProject(d);
  }
  const damaged = Buffer.from([0xff, 0xff, 0xff, 0xff, 1, 2, 3]).toString("base64");

  it("a damaged cel followed by an invalid one rejects once, with no unhandled rejection", async () => {
    const file = await twoCels();
    const unhandled: unknown[] = [];
    const note = (e: unknown) => unhandled.push(e);
    process.on("unhandledRejection", note);
    try {
      for (const second of [{ encoding: "zzz" }, { data: "@@@@" }, { data: undefined }, { layer: file.cels[0]!.layer }]) {
        const cels = [{ ...file.cels[0]!, data: damaged }, { ...file.cels[1]!, ...second }];
        await expect(deserializeProject(JSON.stringify({ ...file, cels }))).rejects.toThrow(ProjectFormatError);
      }
      await new Promise((r) => setTimeout(r, 50));
    } finally {
      process.off("unhandledRejection", note);
    }
    expect(unhandled).toEqual([]);
  });

  it("reports the first damaged cel in file order, as when cels were read one at a time", async () => {
    const file = await twoCels();
    const open = (cels: unknown[]) => deserializeProject(JSON.stringify({ ...file, cels }));
    await expect(open([{ ...file.cels[0]!, data: damaged }, { ...file.cels[1]!, encoding: "zzz" }])).rejects.toThrow(/could not decompress/);
    await expect(open([{ ...file.cels[0]!, encoding: "zzz" }, { ...file.cels[1]!, data: damaged }])).rejects.toThrow(/unknown encoding/);
    await expect(open([{ ...file.cels[0]!, data: damaged }, { ...file.cels[1]!, data: "@@@@" }])).rejects.toThrow(/could not decompress/);
  });

  it("rejects a cel that is not an object with ProjectFormatError, not a TypeError", async () => {
    // Layers and frames without ids map to the key "undefined", which a null cel's missing layer and frame also give.
    for (const cel of [null, "cel", 7]) {
      const text = JSON.stringify({ format: "pixel-editor-project", version: 1, width: 2, height: 2, palette: [], layers: [{}], frames: [{}], cels: [cel] });
      await expect(deserializeProject(text)).rejects.toThrow(ProjectFormatError);
    }
  });

  it("decodes a cel's base64 only when its inflate starts, so at most four decoded cels wait at once", async () => {
    const d = new PixelDocument({ width: 16, height: 16 });
    for (let i = 1; i < 40; i++) d.addFrame();
    d.frames.forEach((f, i) => d.cel(d.layers[0]!.id, f.id).data.fill(0xff000000 + i));
    const text = await projectToJSON(d);
    vi.resetModules(); // codec.ts takes the native decoder when it loads
    const U = Uint8Array as unknown as { fromBase64: (s: string) => Uint8Array };
    const nativeFrom = U.fromBase64 as ((s: string) => Uint8Array) | undefined;
    // Node 24 (CI) has no Uint8Array.fromBase64: count through a stand-in so codec.ts still takes it.
    const decode = nativeFrom ? (s: string) => nativeFrom.call(Uint8Array, s) : (s: string) => new Uint8Array(Buffer.from(s, "base64"));
    const NativeD = globalThis.DecompressionStream;
    // Decoded cels whose inflate has not started yet: each holds its decoded bytes meanwhile.
    let decoded = 0, inflating = 0, waiting = 0;
    U.fromBase64 = (s: string) => {
      waiting = Math.max(waiting, ++decoded - inflating);
      return decode(s);
    };
    globalThis.DecompressionStream = function (f: CompressionFormat) {
      inflating++;
      return new NativeD(f);
    } as unknown as typeof DecompressionStream;
    try {
      const fresh = await import("../../src/core/project.js");
      const back = await fresh.deserializeProject(text);
      expect(back.cel(back.layers[0]!.id, back.frames[39]!.id).data[0]).toBe(0xff000000 + 39);
    } finally {
      if (nativeFrom) U.fromBase64 = nativeFrom;
      else delete (U as { fromBase64?: unknown }).fromBase64;
      globalThis.DecompressionStream = NativeD;
    }
    expect(decoded).toBe(40);
    expect(inflating).toBe(40);
    expect(waiting).toBeGreaterThan(0);
    expect(waiting).toBeLessThanOrEqual(4);
  });

  it("runs at most four compression streams at once, however many cels", async () => {
    const d = new PixelDocument({ width: 16, height: 16 });
    for (let i = 1; i < 40; i++) d.addFrame();
    for (const f of d.frames) d.cel(d.layers[0]!.id, f.id).data.fill(0xff102030);
    const Native = { c: globalThis.CompressionStream, d: globalThis.DecompressionStream };
    let live = 0, peak = 0;
    const counted = <T extends Pair>(stream: T): Pair => {
      peak = Math.max(peak, ++live);
      return { writable: stream.writable, readable: stream.readable.pipeThrough(new TransformStream({ flush: () => void live-- })) };
    };
    globalThis.CompressionStream = function (f: CompressionFormat) { return counted(new Native.c(f) as unknown as Pair); } as unknown as typeof CompressionStream;
    globalThis.DecompressionStream = function (f: CompressionFormat) { return counted(new Native.d(f) as unknown as Pair); } as unknown as typeof DecompressionStream;
    try {
      const text = await projectToJSON(d);
      expect(peak).toBeLessThanOrEqual(4);
      peak = 0;
      const back = await deserializeProject(text);
      expect(peak).toBeLessThanOrEqual(4);
      expect(back.frames.length).toBe(40);
      expect(back.cel(back.layers[0]!.id, back.frames[39]!.id).data[5]).toBe(0xff102030);
    } finally {
      globalThis.CompressionStream = Native.c;
      globalThis.DecompressionStream = Native.d;
    }
  });

  it("saves a document as it was when the save started, even if it is edited meanwhile", async () => {
    // Large enough for several stream slices, and over the pool threshold.
    const d = new PixelDocument({ width: 1024, height: 512 });
    for (let i = 1; i < 6; i++) d.addFrame();
    for (const f of d.frames) d.cel(d.layers[0]!.id, f.id).data.set(new Uint32Array(bytes(1024 * 512 * 4, 5, 0.5).buffer));
    const before = d.frames.map((f) => d.cel(d.layers[0]!.id, f.id).data.slice());
    const saving = projectToJSON(d);
    for (const f of d.frames) d.cel(d.layers[0]!.id, f.id).data.fill(0xff0000ff);
    const back = await deserializeProject(await saving);
    back.frames.forEach((f, i) => expect(Buffer.compare(Buffer.from(back.cel(back.layers[0]!.id, f.id).data.buffer), Buffer.from(before[i]!.buffer))).toBe(0));
  });
});

describe("saving a document that changes before the save settles", () => {
  function noisy() {
    const d = new PixelDocument({ width: 64, height: 64 });
    d.addLayer();
    d.layers.forEach((l, i) => d.cel(l.id, d.frames[0]!.id).data.set(new Uint32Array(bytes(64 * 64 * 4, 9 + i, 0.5).buffer)));
    return d;
  }
  for (const [name, write] of [
    ["projectToJSON", projectToJSON],
    ["serializeProject", async (d: PixelDocument) => JSON.stringify(await serializeProject(d))],
    ["projectToBlob", async (d: PixelDocument) => (await projectToBlob(d)).text()],
  ] as const) {
    it(`${name} writes the size, layers and names of the moment it was called`, async () => {
      const d = noisy();
      const names = d.layers.map((l) => l.name);
      const pixels = d.layers.map((l) => d.cel(l.id, d.frames[0]!.id).data.slice());
      const saving = write(d);
      d.resize(32, 32, "nw");
      d.updateLayer(d.layers[0]!.id, { name: "Renamed while saving" });
      d.addLayer("Added while saving");
      const back = await deserializeProject(await saving);
      expect([back.width, back.height]).toEqual([64, 64]);
      expect(back.layers.map((l) => l.name)).toEqual(names);
      back.layers.forEach((l, i) => expect([...back.cel(l.id, back.frames[0]!.id).data]).toEqual([...pixels[i]!]));
    });
  }
});

describe("lanes", () => {
  it("runs jobs in order with a fixed width, and cancels the ones not started", async () => {
    const lanes = makeLanes(2);
    let live = 0, peak = 0;
    const started: number[] = [];
    const gates: Array<() => void> = [];
    const job = (i: number) => lanes.run(async () => {
      started.push(i);
      peak = Math.max(peak, ++live);
      await new Promise<void>((r) => gates.push(r));
      live--;
      return i;
    });
    const all = [0, 1, 2, 3, 4].map(job);
    all.forEach((p) => p.catch(() => {}));
    await new Promise((r) => setTimeout(r));
    expect(started).toEqual([0, 1]);
    gates.shift()!();
    await all[0];
    await new Promise((r) => setTimeout(r));
    expect(started).toEqual([0, 1, 2]);
    lanes.cancel();
    gates.splice(0).forEach((g) => g());
    expect(await all[1]).toBe(1);
    expect(await all[2]).toBe(2);
    await expect(all[3]).rejects.toThrow("Cancelled");
    await expect(all[4]).rejects.toThrow("Cancelled");
    expect(started).toEqual([0, 1, 2]);
    expect(peak).toBe(2);
  });
});

describe("projectToBlob", () => {
  it("writes exactly the bytes of projectToJSON", async () => {
    const fixture = readFileSync(join(import.meta.dirname, "..", "fixtures", "project", "v1-before-codec.pxproj"), "utf8");
    const small = await deserializeProject(fixture);
    // Names that look like JSON, a blend mode and an imported-file origin (version 2 fields after "cels").
    small.layers[0]!.name = '"cels":[] \\ "x"';
    small.layers[1]!.blend = "multiply";
    small.origin = { format: "aseprite", bytes: new Uint8Array([1, 2, 3, 4, 5]), dx: 1, dy: -2 };
    // Over 1 MB of compressed bytes per cel: several base64 slices per cel.
    const big = new PixelDocument({ width: 640, height: 512 });
    big.addLayer();
    big.layers.forEach((l, li) => big.cel(l.id, big.frames[0]!.id).data.set(new Uint32Array(bytes(640 * 512 * 4, 21 + li, 0.9).buffer)));
    const empty = new PixelDocument({ width: 4, height: 4 });
    for (const doc of [small, big, empty]) {
      const blob = await projectToBlob(doc);
      const text = await blob.text();
      expect(blob.type).toBe("application/json");
      expect(text).toBe(await projectToJSON(doc));
      const back = await deserializeProject(text);
      expect(back.layers.map((l) => l.name)).toEqual(doc.layers.map((l) => l.name));
    }
  });
});
