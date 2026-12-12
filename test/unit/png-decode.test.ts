import { readdirSync, readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { MAX_SIZE, PixelBuffer } from "../../src/core/index.js";
import { decodeImage } from "../../src/io/browser.js";
import { decodeExactBlob, decodePngPortable, encodePngPortable } from "../../src/io/png.js";
import { decodePng } from "../live/node-codec.js";

const DIR = new URL("../fixtures/png/", import.meta.url);
const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

/** Straight RGBA with fully transparent pixels as 0,0,0,0, as the decoder returns them. */
const cleared = (rgba: Uint8Array | Uint8ClampedArray) => {
  const out = Uint8Array.from(rgba);
  for (let i = 0; i < out.length; i += 4) if (!out[i + 3]) out.fill(0, i, i + 4);
  return out;
};

/** A PNG from raw (already filtered) scanlines and extra chunks before IDAT. */
/** With empty `rows`, the chunks in `extra` carry the image data and the end. */
function png(w: number, h: number, depth: number, type: number, rows: Uint8Array, extra: [string, Uint8Array][] = [], interlace = 0): Uint8Array<ArrayBuffer> {
  const chunk = (t: string, d: Uint8Array) => {
    const out = new Uint8Array(12 + d.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, d.length);
    for (let i = 0; i < 4; i++) out[4 + i] = t.charCodeAt(i);
    out.set(d, 8);
    v.setUint32(8 + d.length, crc32(out.subarray(4, 8 + d.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, w);
  new DataView(ihdr.buffer).setUint32(4, h);
  ihdr[8] = depth;
  ihdr[9] = type;
  ihdr[12] = interlace;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), ...extra.map(([t, d]) => chunk(t, d)), ...(rows.length ? [chunk("IDAT", deflateSync(rows)), chunk("IEND", new Uint8Array(0))] : [])];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((o, p) => (out.set(p, o), o + p.length), 0);
  return out;
}

describe("decodePngPortable", () => {
  // Fixtures written by Pillow and ImageMagick; each .rgba is Pillow's own RGBA decode.
  const files = readdirSync(DIR).filter((f) => f.endsWith(".png"));
  it.each(files)("%s matches an independent decoder", async (name) => {
    const r = await decodePngPortable(readFileSync(new URL(name, DIR)), 16384);
    expect(r).not.toBeNull();
    expect([r!.width, r!.height]).toEqual([37, 23]);
    expect(Buffer.from(r!.data).equals(Buffer.from(cleared(readFileSync(new URL(`${name}.rgba`, DIR)))))).toBe(true);
  });

  it("round-trips semi-transparent colors exactly, which a canvas cannot", async () => {
    const buf = new PixelBuffer(13, 7);
    const px = buf.bytes();
    for (let i = 0; i < px.length; i++) px[i] = (i * 37 + 11) & 255;
    const r = await decodePngPortable(await bytes(await encodePngPortable(buf)), 16384);
    expect(Buffer.from(r!.data).equals(Buffer.from(cleared(px)))).toBe(true);
    expect([...r!.data.subarray(0, 4)]).not.toEqual([0, 0, 0, 0]);
  });

  it("decodes each filter type like an independent decoder", async () => {
    // 3 × 5 RGBA rows with filters None, Sub, Up, Average and Paeth over varied bytes.
    const rows = new Uint8Array(5 * 13);
    for (let y = 0; y < 5; y++) {
      rows[y * 13] = y;
      for (let i = 1; i < 13; i++) rows[y * 13 + i] = (y * 71 + i * 29 + 200) & 255;
    }
    const file = png(3, 5, 8, 6, rows);
    const r = await decodePngPortable(file, 16384);
    const ref = await decodePng(new Blob([file as Uint8Array<ArrayBuffer>]));
    expect(Buffer.from(r!.data).equals(Buffer.from(cleared(new Uint8Array(ref.data.buffer))))).toBe(true);
  });

  it("keeps hidden RGB for Sub and the following Up row, clearing only the output", async () => {
    const rows = new Uint8Array([
      1, 250, 1, 255, 0, 9, 255, 3, 1,
      2, 1, 2, 4, 7, 255, 1, 0, 255,
    ]);
    const r = await decodePngPortable(png(2, 2, 8, 6, rows), 2);
    expect([...r!.data]).toEqual([
      0, 0, 0, 0, 3, 0, 2, 1,
      251, 3, 3, 7, 0, 0, 0, 0,
    ]);
  });

  it("checks the CRC of each unaligned IDAT even when the deflate stream is intact", async () => {
    const z = deflateSync(new Uint8Array([0, 1, 2, 3, 4]));
    const file = png(1, 1, 8, 6, new Uint8Array(), [
      ["IDAT", z.subarray(0, 5)], ["IDAT", z.subarray(5)], ["IEND", new Uint8Array()],
    ]);
    const padded = new Uint8Array(file.length + 1);
    padded.set(file, 1);
    const view = padded.subarray(1);
    expect([...(await decodePngPortable(view, 1))!.data]).toEqual([1, 2, 3, 4]);
    for (const offset of [33 + 8 + 5, file.length - 12 - 4]) {
      const bad = view.slice();
      bad[offset]! ^= 1;
      expect(await decodePngPortable(bad, 1)).toBeNull();
    }
  });

  it("makes the RGB key transparent at 16 bits", async () => {
    const rows = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 7]);
    const r = await decodePngPortable(png(2, 1, 16, 2, rows, [["tRNS", new Uint8Array([1, 2, 3, 4, 5, 6])]]), 16384);
    expect([...r!.data]).toEqual([0, 0, 0, 0, 1, 3, 5, 255]);
  });

  it("leaves to the browser what it should not decode", async () => {
    const ok = png(1, 1, 8, 6, new Uint8Array([0, 1, 2, 3, 4]));
    expect(await decodePngPortable(ok, 16384)).not.toBeNull();
    expect(await decodePngPortable(new Uint8Array(64), 16384)).toBeNull(); // not a PNG
    expect(await decodePngPortable(ok.subarray(0, ok.length - 20), 16384)).toBeNull(); // truncated
    expect(await decodePngPortable(ok, 0)).toBeNull(); // over the size limit: the browser's message
    expect(await decodePngPortable(png(1, 1, 8, 6, new Uint8Array([0, 1, 2, 3, 4]), [["acTL", new Uint8Array(8)]]), 16384)).toBeNull(); // animated
    expect(await decodePngPortable(png(1, 1, 8, 6, new Uint8Array([9, 1, 2, 3, 4])), 16384)).toBeNull(); // unknown filter
    expect(await decodePngPortable(png(1, 1, 8, 6, new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7])), 16384)).toBeNull(); // more data than the image
    expect(await decodePngPortable(png(1, 1, 8, 3, new Uint8Array([0, 5]), [["PLTE", new Uint8Array(3)]]), 16384)).toBeNull(); // index past the palette
    expect(await decodePngPortable(png(1, 1, 8, 6, new Uint8Array([0, 1, 2, 3, 4]), [["eXIf", new Uint8Array(4)]]), 16384)).toBeNull(); // the browser may rotate it
    expect(await decodePngPortable(png(1, 1, 8, 6, new Uint8Array([0, 1, 2, 3, 4]), [["ABCD", new Uint8Array(4)]]), 16384)).toBeNull(); // unknown critical chunk
    expect(await decodePngPortable(png(1, 1, 8, 6, new Uint8Array([0, 1, 2, 3, 4]), [["abCD", new Uint8Array(4)]]), 16384)).not.toBeNull(); // unknown ancillary: skipped
    const badCrc = ok.slice();
    badCrc[29] = badCrc[29]! ^ 1; // the IHDR CRC (signature 8 + length and type 8 + IHDR 13)
    expect(await decodePngPortable(badCrc, 16384)).toBeNull(); // damaged critical chunk
    const badAncillary = png(1, 1, 8, 6, new Uint8Array([0, 1, 2, 3, 4]), [["tEXt", new Uint8Array(4)]]);
    badAncillary[45] = badAncillary[45]! ^ 1; // the tEXt CRC (IHDR ends at 33; 8 + 4 bytes of data)
    expect(await decodePngPortable(badAncillary, 16384)).not.toBeNull(); // an ancillary CRC is not checked, as libpng does by default
    const many = Array.from({ length: 0x10001 }, (): [string, Uint8Array] => ["abCD", new Uint8Array(0)]);
    expect(await decodePngPortable(png(1, 1, 8, 6, new Uint8Array([0, 1, 2, 3, 4]), many), 16384)).toBeNull(); // over 65,536 chunks
  });

  it("ignores a tRNS key of the wrong length, as libpng does", async () => {
    const r = await decodePngPortable(png(1, 1, 8, 0, new Uint8Array([0, 0]), [["tRNS", new Uint8Array([0])]]), 16384);
    expect([...r!.data]).toEqual([0, 0, 0, 255]);
  });
});

describe("decodeExactBlob", () => {
  it("reports an oversized PNG or GIF before asking the browser to decode it", async () => {
    const oversizedPng = png(MAX_SIZE + 1, 1, 8, 6, new Uint8Array()).subarray(0, 24);
    const oversizedGif = new Uint8Array([71, 73, 70, 56, 57, 97, 1, 0, (MAX_SIZE + 1) & 255, (MAX_SIZE + 1) >> 8]);
    const createBitmap = vi.fn();
    vi.stubGlobal("createImageBitmap", createBitmap);
    try {
      for (const [type, header] of [["image/png", oversizedPng], ["image/gif", oversizedGif]] as const) {
        await expect(decodeImage(new Blob([header], { type }))).rejects.toMatchObject({ key: "error.image.canvasTooLarge" });
      }
      expect(createBitmap).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  const file = png(2, 1, 8, 6, new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8]));
  it("leaves a PNG to the browser after reading only its header without DecompressionStream", async () => {
    const blob = new Blob([file], { type: "image/png" });
    const whole = vi.spyOn(blob, "arrayBuffer");
    vi.stubGlobal("DecompressionStream", undefined);
    try {
      expect(await decodeExactBlob(blob, 2)).toBeNull();
      expect(whole).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("recognizes a PNG by its bytes, whatever its type", async () => {
    for (const type of ["", "application/octet-stream", "image/x-png"]) {
      const b = await decodeExactBlob(new Blob([file], { type }), 16384);
      expect([b!.width, b!.height, ...new Uint8Array(b!.data.buffer)]).toEqual([2, 1, 1, 2, 3, 4, 5, 6, 7, 8]);
    }
  });
  it("leaves the file to the browser without reading it whole when it is not a PNG or too large", async () => {
    let whole = 0;
    const watched = (bytes: Uint8Array<ArrayBuffer>) => {
      const b = new Blob([bytes]);
      b.arrayBuffer = () => (whole++, Blob.prototype.arrayBuffer.call(b));
      return b;
    };
    expect(await decodeExactBlob(watched(new Uint8Array(64)), 16384)).toBeNull();
    expect(await decodeExactBlob(watched(file), 1)).toBeNull();
    expect(whole).toBe(0);
  });
});

describe("decodePngPortable over generated PNGs", () => {
  // Random small PNGs written from the spec with expected pixels computed from the samples:
  // every color type and depth, 1–11 px sides (tiny interlaced images have empty passes), a random
  // filter per row, key and palette transparency, IDAT split at random (some empty), a chunk after IEND.
  let seed = 1;
  const rnd = (n: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) % n);
  };
  const DEPTHS: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
  const CH: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const A7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
  const pack = (s: number[], d: number) => {
    if (d === 8) return s;
    if (d === 16) return s.flatMap((v) => [v >> 8, v & 255]);
    const out: number[] = [];
    let bits = 0, n = 0;
    for (const v of s) {
      bits = (bits << d) | v;
      n += d;
      if (n === 8) (out.push(bits), (bits = n = 0));
    }
    if (n) out.push(bits << (8 - n));
    return out;
  };
  const filter = (rows: number[][], bpp: number) => {
    const out: number[] = [];
    let prev = new Array(rows[0]!.length).fill(0);
    for (const r of rows) {
      const f = rnd(5);
      out.push(f);
      r.forEach((x, i) => {
        const a = i >= bpp ? r[i - bpp]! : 0, b = prev[i]!, c = i >= bpp ? prev[i - bpp]! : 0;
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        out.push((x - [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]!) & 255);
      });
      prev = r;
    }
    return out;
  };
  const cases = Array.from({ length: 300 }, (_, k) => {
    const t = [0, 2, 3, 4, 6][rnd(5)]!, d = DEPTHS[t]![rnd(DEPTHS[t]!.length)]!, w = 1 + rnd(11), h = 1 + rnd(11), il = rnd(2), ch = CH[t]!, mx = (1 << d) - 1;
    const plen = t === 3 ? 1 + rnd(1 << Math.min(d, 8)) : 0;
    const pal = Array.from({ length: plen * 3 }, () => rnd(256));
    const pix = Array.from({ length: h }, () => Array.from({ length: w }, () => Array.from({ length: ch }, () => rnd(t === 3 ? plen : mx + 1))));
    let trns: number[] | undefined;
    if (t === 3 && rnd(10) < 7) trns = Array.from({ length: rnd(plen + 1) }, () => rnd(256));
    if ((t === 0 || t === 2) && rnd(10) < 7) trns = pix[rnd(h)]![rnd(w)]!.flatMap((v) => [v >> 8, v & 255]);
    const key = trns && t !== 3 ? Array.from({ length: ch }, (_, i) => (trns![i * 2]! << 8) | trns![i * 2 + 1]!) : undefined;
    const hb = (v: number) => (d === 16 ? v >> 8 : t === 0 && d < 8 ? Math.round((v * 255) / mx) : v);
    const exp = pix.flat().flatMap((s) => {
      let px: number[];
      if (t === 3) px = [...pal.slice(s[0]! * 3, s[0]! * 3 + 3), trns && s[0]! < trns.length ? trns[s[0]!]! : 255];
      else if (t === 0) px = [hb(s[0]!), hb(s[0]!), hb(s[0]!), key && s[0] === key[0] ? 0 : 255];
      else if (t === 4) px = [hb(s[0]!), hb(s[0]!), hb(s[0]!), hb(s[1]!)];
      else if (t === 2) px = [...s.map(hb), key && s.every((v, i) => v === key[i]) ? 0 : 255];
      else px = s.map(hb);
      return px[3] ? px : [0, 0, 0, 0];
    });
    const raw: number[] = [];
    for (const [x0, y0, dx, dy] of il ? A7 : [[0, 0, 1, 1]]) {
      const xs: number[] = [], ys: number[] = [];
      for (let x = x0!; x < w; x += dx!) xs.push(x);
      for (let y = y0!; y < h; y += dy!) ys.push(y);
      if (xs.length && ys.length) raw.push(...filter(ys.map((y) => pack(xs.flatMap((x) => pix[y]![x]!), d)), Math.max(1, (ch * d) >> 3)));
    }
    const z = deflateSync(new Uint8Array(raw));
    const parts: [string, Uint8Array][] = [];
    if (t === 3) parts.push(["PLTE", new Uint8Array(pal)]);
    if (trns) parts.push(["tRNS", new Uint8Array(trns)]);
    for (let i = 0; i < z.length; ) {
      const n = rnd(Math.max(2, z.length >> 1));
      parts.push(["IDAT", z.subarray(i, i + n)]);
      i += n;
    }
    return { name: `#${k} type ${t}, ${d}-bit, ${w}×${h}${il ? ", interlaced" : ""}`, w, h, d, t, il, parts, exp };
  });
  it.each(cases)("$name", async ({ w, h, d, t, il, parts, exp }) => {
    const file = png(w, h, d, t, new Uint8Array(0), [...parts, ["IEND", new Uint8Array(0)], ["tEXt", new Uint8Array([97, 0, 98])]], il);
    const r = await decodePngPortable(file, 16384);
    expect(r && [...r.data]).toEqual(exp);
  });
});
