import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { encodeGif } from "../../src/core/gif.js";
import { decodeGifPortable } from "../../src/io/gif-decode.js";
import { decodeExactBlob } from "../../src/io/png.js";

const DIR = new URL("../fixtures/gif/", import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith(".gif"));
const read = (f: string) => new Uint8Array(readFileSync(new URL(f, DIR)));

describe("decodeGifPortable", () => {
  // Hand-made GIFs; each .rgba is Chromium's own first-frame decode (createImageBitmap, then a canvas).
  // Odd sizes, transparency, a local palette, interlacing, an offset frame, no graphic control,
  // a code size above the palette, an index past the palette, Pixiful's own export, Pillow files.
  const exact = files.filter((f) => readdirSync(DIR).includes(`${f}.rgba`));
  it.each(exact)("%s matches Chromium's first frame exactly", async (name) => {
    const r = await decodeGifPortable(read(name), 16384);
    expect(r).not.toBeNull();
    expect(Buffer.from(r!.data).equals(readFileSync(new URL(`${name}.rgba`, DIR)))).toBe(true);
  });

  // Browsers disagree on these (or the file is damaged), so they stay with the browser.
  it.each(["06-overflow.gif", "12-nopal.gif", "16-truncated.gif", "17-zero-screen.gif"])("%s is left to the browser", async (name) => {
    expect(await decodeGifPortable(read(name), 16384)).toBeNull();
  });

  it("is refused past the size limit, and for anything that is not a GIF", async () => {
    expect(await decodeGifPortable(read("01-basic-odd.gif"), 4)).toBeNull();
    expect(await decodeGifPortable(new Uint8Array(64), 16384)).toBeNull();
  });

  // Round trips through Pixiful's own encoder (a separate LZW implementation): random sizes up to
  // 300 px, 2 to 255 colors with or without transparency, runs that fill the code table.
  let seed = 7;
  const rnd = (n: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
  const cases = Array.from({ length: 80 }, (_, k) => {
    const w = 1 + rnd(k < 70 ? 40 : 300), h = 1 + rnd(k < 70 ? 40 : 300), count = 2 + rnd(254), transparent = rnd(2) === 1, run = 1 + rnd(k % 2 ? 1 : 40);
    const colors = Array.from({ length: count }, () => (0xff000000 | rnd(0x1000000)) >>> 0);
    if (transparent) colors[0] = 0;
    const data = new Uint32Array(w * h);
    for (let i = 0; i < data.length; ) {
      const c = colors[rnd(count)]!;
      for (let r = 0; r < run && i < data.length; r++) data[i++] = c;
    }
    return { name: `#${k} ${w}×${h}, ${count} colors${transparent ? ", transparent" : ""}`, w, h, data };
  });
  it.each(cases)("$name round-trips through Pixiful's GIF encoder", async ({ w, h, data }) => {
    const second = { data: new Uint32Array(w * h).fill(0xff0000ff), duration: 100 }; // only the first frame opens
    const r = await decodeGifPortable(encodeGif(w, h, [{ data, duration: 100 }, second]), 16384);
    expect(r && new Uint32Array(r.data.buffer)).toEqual(data);
  });
});

describe("decodeExactBlob with a GIF", () => {
  it("recognizes a GIF by its bytes, whatever its type", async () => {
    for (const type of ["", "image/gif", "application/octet-stream"]) {
      const b = await decodeExactBlob(new Blob([read("02-trans.gif")], { type }), 16384);
      expect(Buffer.from(b!.data.buffer).equals(readFileSync(new URL("02-trans.gif.rgba", DIR)))).toBe(true);
    }
  });
});

describe("decodeGifPortable on hand-built GIFs", () => {
  /** LZW that never clears: once the table is full (4096 codes) it keeps using it (deferred clear). */
  function lzw(idx: number[], min: number): number[] {
    const clear = 1 << min;
    const out: number[] = [];
    let acc = 0, nb = 0, size = min + 1, next = clear + 2;
    const emit = (c: number) => {
      acc |= c << nb;
      nb += size;
      while (nb >= 8) (out.push(acc & 255), (acc >>>= 8), (nb -= 8));
    };
    const dict = new Map<number, number>();
    emit(clear);
    let prefix = idx[0]!;
    for (let i = 1; i < idx.length; i++) {
      const key = prefix * 256 + idx[i]!;
      const hit = dict.get(key);
      if (hit !== undefined) {
        prefix = hit;
        continue;
      }
      emit(prefix);
      if (next < 4096) {
        dict.set(key, next++);
        if (next === (1 << size) + 1 && size < 12) size++; // the decoder adds each entry one code later
      }
      prefix = idx[i]!;
    }
    emit(prefix);
    emit(clear + 1);
    if (nb) out.push(acc & 255);
    return out;
  }
  const blocks = (data: number[]) => {
    const out: number[] = [];
    for (let i = 0; i < data.length; i += 255) out.push(Math.min(255, data.length - i), ...data.slice(i, i + 255));
    return [...out, 0];
  };
  const le = (v: number) => [v & 255, v >> 8];
  function gif(o: { w: number; h: number; colors: number; idx: number[]; trans?: number; gceLength?: number; before?: number[] }): Uint8Array<ArrayBuffer> {
    const bits = Math.max(1, Math.ceil(Math.log2(o.colors)));
    const pal = Array.from({ length: (1 << bits) * 3 }, (_, i) => (i * 37 + 11) & 255);
    const min = Math.max(2, bits);
    const gce = o.trans === undefined ? [] : [0x21, 0xf9, o.gceLength ?? 4, 1, 0, 0, o.trans, ...new Array(Math.max(0, (o.gceLength ?? 4) - 4)).fill(0), 0];
    return new Uint8Array([...[71, 73, 70, 56, 57, 97], ...le(o.w), ...le(o.h), 0x80 | (bits - 1), 0, 0, ...pal, ...(o.before ?? []), ...gce, 0x2c, 0, 0, 0, 0, ...le(o.w), ...le(o.h), 0, min, ...blocks(lzw(o.idx, min)), 0x3b]);
  }
  const expected = (o: { colors: number; idx: number[]; trans?: number }) => {
    const bits = Math.max(1, Math.ceil(Math.log2(o.colors)));
    return o.idx.flatMap((i) => (i === o.trans ? [0, 0, 0, 0] : i < 1 << bits ? [((i * 3) * 37 + 11) & 255, ((i * 3 + 1) * 37 + 11) & 255, ((i * 3 + 2) * 37 + 11) & 255, 255] : [0, 0, 0, 255]));
  };

  it("keeps decoding once the code table is full and the encoder never clears it", async () => {
    let s = 3;
    const idx = Array.from({ length: 200 * 200 }, () => ((s = (s * 1103515245 + 12345) >>> 0) >>> 16) % 6);
    const o = { w: 200, h: 200, colors: 6, idx };
    const r = await decodeGifPortable(gif(o), 16384);
    expect(r && [...r.data]).toEqual(expected(o));
  });

  it("skips comment and application extensions, and a transparent index past the palette makes nothing transparent", async () => {
    const comment = [0x21, 0xfe, 3, 104, 105, 33, 0];
    const netscape = [0x21, 0xff, 11, ...[..."NETSCAPE2.0"].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0];
    const o = { w: 5, h: 3, colors: 4, idx: Array.from({ length: 15 }, (_, i) => i % 4), trans: 9, before: [...comment, ...netscape] };
    const r = await decodeGifPortable(gif(o), 16384);
    expect(r && [...r.data]).toEqual(expected(o));
    const t = { ...o, trans: 2 };
    expect([...(await decodeGifPortable(gif(t), 16384))!.data]).toEqual(expected(t));
  });

  it("leaves a graphic control block of the wrong length to the browser, as Chromium refuses it", async () => {
    const o = { w: 3, h: 1, colors: 2, idx: [0, 1, 0], trans: 1 };
    expect(await decodeGifPortable(gif(o), 16384)).not.toBeNull();
    expect(await decodeGifPortable(gif({ ...o, gceLength: 5 }), 16384)).toBeNull();
  });

  it("checks an oversized GIF from its header, without reading the file whole", async () => {
    let whole = 0;
    const b = new Blob([gif({ w: 3, h: 1, colors: 2, idx: [0, 1, 0] })]);
    b.arrayBuffer = () => (whole++, Blob.prototype.arrayBuffer.call(b));
    expect(await decodeExactBlob(b, 2)).toBeNull();
    expect(whole).toBe(0);
  });
});
