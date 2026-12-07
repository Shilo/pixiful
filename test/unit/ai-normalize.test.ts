import { describe, expect, it } from "vitest";
import {
  changesOnly, clipToMask, fitRaster, isEmpty, keyOutBackground, normalize, pixels, snapToPalette, thresholdAlpha,
} from "../../src/ai/ai-normalize.js";
import { cropRaster, scaleAndPad } from "../../src/ai/ai-codec.js";
import { rgba } from "../../src/core/index.js";
import type { AiRaster } from "../../src/ai/types.js";

const RED = rgba(255, 0, 0);
const BLUE = rgba(0, 0, 255);
const WHITE = rgba(255, 255, 255);

function make(w: number, h: number, f: (x: number, y: number) => number): AiRaster {
  const px = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = f(x, y);
  return { width: w, height: h, data: new Uint8ClampedArray(px.buffer) };
}
const at = (r: AiRaster, x: number, y: number) => pixels(r)[y * r.width + x]!;

describe("background keying", () => {
  it("keys out a plain border color and keeps the subject", () => {
    const r = make(8, 8, (x, y) => (x >= 3 && x <= 4 && y >= 3 && y <= 4 ? RED : WHITE));
    const k = keyOutBackground(r)!;
    expect(at(k, 0, 0)).toBe(0);
    expect(at(k, 3, 3)).toBe(RED);
  });

  it("refuses a busy border", () => {
    const r = make(8, 8, (x, y) => ((x + y) % 2 ? RED : BLUE) ^ ((x * 7919 + y * 104729) & 0x7f7f7f));
    expect(keyOutBackground(r)).toBeNull();
  });

  it("keeps a subject touching the border (only connected background goes)", () => {
    // A red bar across the left edge; white enclosed inside the bar is not reached.
    const r = make(10, 10, (x, y) => (x < 3 ? RED : WHITE));
    const k = keyOutBackground(r)!;
    expect(at(k, 0, 5)).toBe(RED);
    expect(at(k, 9, 9)).toBe(0);
  });

  it("normalize warns when there is no plain background to remove", () => {
    const r = make(4, 4, (x, y) => [RED, BLUE, WHITE, rgba(0, 255, 0)][(x + y * 3) % 4]!);
    const n = normalize(r, { width: 4, height: 4, fit: "exact", transparent: true, keyAlways: true, label: "P" });
    expect(n.warnings.map((w) => w.code)).toContain("background");
  });
});

describe("fit", () => {
  it("round-trips 8×-scaled art exactly by dominant color", () => {
    const art = make(4, 4, (x, y) => [RED, BLUE, WHITE, 0][(x * 3 + y) % 4]!);
    const big = scaleAndPad(art, 8);
    expect(big.width).toBe(32);
    const back = fitRaster(big, 4, 4);
    expect([...pixels(back)]).toEqual([...pixels(art)]);
  });

  it("picks the dominant color of a block, not the average", () => {
    const r = make(4, 4, (x, y) => (x === 0 && y === 0 ? BLUE : RED));
    expect(at(fitRaster(r, 1, 1), 0, 0)).toBe(RED);
  });

  it("crops to the target aspect, centered", () => {
    const r = make(6, 2, (x) => (x === 0 || x === 5 ? BLUE : RED));
    const f = fitRaster(r, 1, 1);
    expect(at(f, 0, 0)).toBe(RED);
  });

  it("upscales by nearest neighbor", () => {
    const r = make(2, 1, (x) => (x ? BLUE : RED));
    const f = fitRaster(r, 4, 2);
    expect([...pixels(f)]).toEqual([RED, RED, BLUE, BLUE, RED, RED, BLUE, BLUE]);
  });

  it("fits a create made on a padded canvas around its subject, keyed out first (never cutting it)", () => {
    const n = (r: AiRaster, w: number, h: number, transparent = true) =>
      normalize(r, { width: w, height: h, fit: "subject", transparent, keyAlways: true, label: "Fake" }).raster;
    const count = (r: AiRaster, c: number) => [...pixels(r)].filter((p) => p === c).length;
    // A 15 × 7 subject off center on a 32 × 32 white canvas: all of it, inside 17 × 9.
    const small = n(make(32, 32, (x, y) => (x >= 1 && x <= 15 && y >= 2 && y <= 8 ? RED : WHITE)), 17, 9);
    expect([small.width, small.height]).toEqual([17, 9]);
    expect(count(small, RED)).toBe(15 * 7);
    // An opaque create is placed the same way (its background stays).
    const opaque = n(make(32, 32, (x, y) => (x >= 1 && x <= 15 && y >= 2 && y <= 8 ? RED : WHITE)), 17, 9, false);
    expect(count(opaque, RED)).toBe(15 * 7);
    expect(count(opaque, WHITE)).toBe(17 * 9 - 15 * 7);
    // 30 × 10 doesn't fit 17 × 9: framed at 17:9 around it and scaled down whole, edge to edge.
    const big = n(make(32, 32, (x, y) => (x >= 1 && x <= 30 && y >= 20 && y <= 29 ? RED : WHITE)), 17, 9);
    expect([at(big, 0, 4), at(big, 16, 4)]).toEqual([RED, RED]);
    expect(at(big, 8, 0)).toBe(0);
    // No subject to find: the center, as before.
    const busy = n(make(32, 32, (x) => (x % 2 ? RED : BLUE)), 4, 4, false);
    expect([busy.width, busy.height]).toEqual([4, 4]);
  });

  it("treats an 'exact' image of the wrong size as resample, with a warning", () => {
    const n = normalize(make(8, 8, () => RED), { width: 4, height: 4, fit: "exact", transparent: false, keyAlways: false, label: "Fake" });
    expect(n.raster.width).toBe(4);
    expect(n.warnings[0]!.code).toBe("resized");
    expect(n.warnings[0]!.message).toContain("Fake returned 8×8");
  });
});

describe("alpha, palette, mask", () => {
  it("thresholds alpha at 128", () => {
    const r = make(2, 1, (x) => (x ? (RED & 0xffffff) | (128 << 24) : (RED & 0xffffff) | (127 << 24)));
    const t = thresholdAlpha(r);
    expect(at(t, 0, 0)).toBe(0);
    expect(at(t, 1, 0)).toBe(RED);
  });

  it("snaps opaque pixels to the nearest palette color", () => {
    const r = make(2, 1, (x) => (x ? rgba(250, 10, 5) : 0));
    const s = snapToPalette(r, [RED, BLUE]);
    expect(at(s, 1, 0)).toBe(RED);
    expect(at(s, 0, 0)).toBe(0);
  });

  it("clips to the mask and finds 'changes only'", () => {
    const r = make(2, 2, () => RED);
    const clipped = clipToMask(r, { width: 2, height: 2, data: Uint8Array.of(1, 0, 0, 1) });
    expect([...pixels(clipped)]).toEqual([RED, 0, 0, RED]);
    const src = make(2, 2, (x) => (x ? BLUE : RED));
    expect([...pixels(changesOnly(r, src))]).toEqual([0, RED, 0, RED]);
    expect(isEmpty(changesOnly(r, r))).toBe(true);
  });

  it("never makes a color the provider didn't send (key-out, downscale, upscale, alpha threshold)", () => {
    // Noisy subject on a plain background with soft, odd-colored edges, at 3 sizes.
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 16) & 255;
    const src = make(96, 96, (x, y) => {
      const d = Math.hypot(x - 48, y - 48);
      if (d > 40) return rgba(127, 126, 126);
      if (d > 38) return rgba(rnd(), rnd(), rnd(), 64 + (rnd() >> 1));
      return rgba(rnd() >> 2, rnd(), rnd() >> 1);
    });
    const sent = new Set(pixels(src).map((c) => (c | 0xff000000) >>> 0));
    for (const size of [32, 96, 200]) {
      const n = normalize(src, { width: size, height: size, fit: "resample", transparent: true, keyAlways: true, label: "P" });
      expect(n.keyed).toBe(true);
      for (const c of pixels(n.raster)) if (c >>> 24) expect(sent.has(c)).toBe(true);
    }
  });

  it("normalize clips through the mask", () => {
    const mask = { width: 2, height: 1, data: Uint8Array.of(0, 1) };
    const n = normalize(make(2, 1, () => RED), { width: 2, height: 1, fit: "exact", transparent: false, keyAlways: false, mask, label: "P" });
    expect([...pixels(n.raster)]).toEqual([0, RED]);
  });
});

describe("codec helpers", () => {
  it("pads centered and crops back", () => {
    const r = make(2, 2, () => RED);
    const p = scaleAndPad(r, 2, { width: 8, height: 6 });
    expect(at(p, 2, 1)).toBe(RED);
    expect(at(p, 1, 1)).toBe(0);
    expect([...pixels(cropRaster(p, 2, 1, 4, 4))].every((c) => c === RED)).toBe(true);
  });
});
