// The optimized compositor must produce exactly the bytes of the frozen
// reference (test/reference/composite-reference.ts) for every input.
import { describe, expect, it } from "vitest";
import { PixelDocument, BLEND_MODES, PixelBuffer, type BlendMode, type Rect } from "../../src/core/index.js";
import "../../src/core/blend.js";
import { compositeOnto, round } from "../../src/core/composite.js";
import { referenceComposite } from "../reference/composite-reference.js";
import { recoveryPreview } from "../../app/recovery-preview.js";
import { scaleNearest } from "../../src/core/selection.js";

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s;
  };
}

const OPACITIES = [1, 0.5, 0.75, 0.25, 0.999, 0.001, 1 / 3, 0.1 + 0.2, 0];

/** First index where two pixel arrays differ, with both values, or null. */
function firstDiff(a: Uint32Array, b: Uint32Array): string | null {
  if (a.length !== b.length) return `length ${a.length} vs ${b.length}`;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return `pixel ${i}: ${a[i]!.toString(16)} vs reference ${b[i]!.toString(16)}`;
  return null;
}

/** A random pixel biased toward the cases the fast paths split on. */
function pixel(rand: () => number): number {
  const r = rand() % 10;
  const rgb = rand() & 0xffffff;
  if (r < 3) return 0;
  if (r === 3) return rgb; // alpha 0 with color
  if (r < 6) return (0xff000000 | rgb) >>> 0;
  if (r === 6) return ((1 << 24) | rgb) >>> 0;
  if (r === 7) return ((254 << 24) | rgb) >>> 0;
  return (((rand() & 255) << 24) | rgb) >>> 0;
}

function randomDocument(seed: number): PixelDocument {
  const rand = rng(seed);
  const w = 1 + (rand() % 48), h = 1 + (rand() % 40);
  const doc = new PixelDocument({ width: w, height: h, history: { maxBytes: 0 } });
  const layers = 1 + (rand() % 7);
  for (let i = 1; i < layers; i++) doc.addLayer();
  const frameId = doc.frames[0]!.id;
  for (const layer of doc.layers) {
    const kind = rand() % 6;
    if (kind === 0) continue; // no cel at all
    const data = doc.cel(layer.id, frameId).data;
    if (kind === 1) {
      // Runs: empty, opaque and translucent stretches, as painted art has.
      let i = 0;
      while (i < data.length) {
        const run = 1 + (rand() % 20), mode = rand() % 3, c = rand() & 0xffffff;
        for (let j = 0; j < run && i < data.length; j++, i++) data[i] = mode === 0 ? 0 : mode === 1 ? (0xff000000 | c) >>> 0 : (((64 + (rand() & 127)) << 24) | c) >>> 0;
      }
    } else if (kind !== 2) for (let i = 0; i < data.length; i++) data[i] = pixel(rand);
    // kind 2: an allocated but empty cel.
    layer.visible = rand() % 5 !== 0;
    const o = rand() % (OPACITIES.length + 3);
    layer.opacity = o < OPACITIES.length ? OPACITIES[o]! : (rand() % 1000) / 999;
    const b = rand() % (BLEND_MODES.length * 2);
    if (b < BLEND_MODES.length) layer.blend = BLEND_MODES[b]!;
  }
  return doc;
}

describe("compositor exactness", () => {
  it("rounds every channel pair at every source alpha over opaque pixels without lane carry", () => {
    const src = new Uint32Array(256 * 256), dst = new Uint32Array(src.length);
    const rect = { x: 0, y: 0, w: 256, h: 256 };
    for (let a = 0; a <= 255; a++) {
      for (let i = 0; i < src.length; i++) {
        const s = i & 255, d = i >>> 8;
        src[i] = (a << 24) | ((255 - s) << 16) | (d << 8) | s;
        dst[i] = 0xff000000 | ((255 - d) << 16) | (s << 8) | d;
      }
      compositeOnto(dst, 256, rect, [{ data: src, opacity: 1, blend: null }]);
      for (let i = 0; i < src.length; i++) {
        const s = i & 255, d = i >>> 8;
        const r = Math.round((s * a + d * (255 - a)) / 255);
        const g = Math.round((d * a + s * (255 - a)) / 255);
        const want = (0xff000000 | ((255 - r) << 16) | (g << 8) | r) >>> 0;
        if (dst[i] !== want) throw new Error(`Mismatch for alpha ${a}, source ${s}, backdrop ${d}`);
      }
    }
  });

  it.each([[509, 203], [193, 411], [1, 2048], [192, 120]])("matches full recovery composites at %i × %i", (width, height) => {
    const doc = new PixelDocument({ width, height });
    const rand = rng(77);
    const frame = doc.frames[0]!.id;
    for (let i = 0; i < 4; i++) {
      if (i) doc.addLayer();
      const layer = doc.layers[i]!;
      layer.visible = i !== 1;
      layer.opacity = [1, 1, 0.3, 0.5][i]!;
      if (i === 2) layer.blend = "multiply";
      const data = doc.cel(layer.id, frame).data;
      for (let j = 0; j < data.length; j++) data[j] = pixel(rand);
    }
    const scale = Math.min(1, 192 / Math.max(width, height));
    const expected = scaleNearest(doc.composite(frame), Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    const result = recoveryPreview(doc);
    expect([result.width, result.height]).toEqual([expected.width, expected.height]);
    expect(firstDiff(result.data, expected.data)).toBeNull();
  });

  it("rounds like Math.round for every non-negative value a blend produces", () => {
    const edge = [0, 0.49999999999999994, 0.5, 0.5000000000000001, 1.4999999999999998, 1.5, 254.49999999999997, 254.5, 255, 255.49999999999997, 2 ** 30 + 0.5];
    for (let n = 0; n <= 256; n++) for (const d of [-1e-12, -Number.EPSILON, 0, Number.EPSILON, 1e-12]) edge.push(Math.max(0, n + 0.5 + d * (n + 1)));
    // The doubles either side of every half-integer.
    const bits = new BigInt64Array(1), f = new Float64Array(bits.buffer);
    for (let n = 1; n <= 512; n++) {
      f[0] = n - 0.5;
      const at = bits[0]!;
      for (const step of [-2n, -1n, 1n, 2n]) {
        bits[0] = at + step;
        edge.push(n - 0.5, f[0]);
      }
    }
    const rand = rng(99);
    for (let i = 0; i < 200_000; i++) edge.push((rand() / 2 ** 32) * 256, (rand() % 512) / 2 + (rand() / 2 ** 32) * 1e-9);
    for (const x of edge) expect(round(x), String(x)).toBe(Math.round(x));
  });

  it("matches the reference on randomized documents, full and dirty-rect, with and without hidden layers", { timeout: 60_000 }, () => {
    for (let seed = 1; seed <= 600; seed++) {
      const doc = randomDocument(seed);
      const f = doc.frames[0]!.id;
      const label = `seed ${seed}: ${doc.width}x${doc.height} ${doc.layers.map((l) => `${l.blend ?? "-"}@${l.opacity}${l.visible ? "" : "(hidden)"}`).join(" ")}`;
      expect(firstDiff(doc.composite(f).data, referenceComposite(doc, f).data), label).toBeNull();
      expect(firstDiff(doc.composite(f, undefined, undefined, { includeHidden: true }).data, referenceComposite(doc, f, undefined, undefined, { includeHidden: true }).data), `${label} hidden`).toBeNull();
      // A dirty rect over a buffer holding stale content: only the rect may change.
      const rand = rng(seed ^ 0x9e3779b9);
      const rect: Rect = { x: (rand() % (doc.width + 4)) - 2, y: (rand() % (doc.height + 4)) - 2, w: rand() % (doc.width + 2), h: rand() % (doc.height + 2) };
      const stale = new Uint32Array(doc.width * doc.height).map(() => pixel(rand));
      const mine = new PixelBuffer(doc.width, doc.height, stale.slice());
      const ref = new PixelBuffer(doc.width, doc.height, stale.slice());
      expect(firstDiff(doc.composite(f, mine, rect).data, referenceComposite(doc, f, ref, rect).data), `${label} rect ${JSON.stringify(rect)}`).toBeNull();
    }
  });

  it("matches the reference for every source alpha over every backdrop alpha, in every mode and at many opacities", { timeout: 60_000 }, () => {
    // Bottom layer: backdrop alpha = y. Top layer: source alpha = x. Random colors.
    const rand = rng(7);
    const doc = new PixelDocument({ width: 256, height: 256, history: { maxBytes: 0 } });
    const top = doc.addLayer();
    const f = doc.frames[0]!.id;
    const bottom = doc.cel(doc.layers[0]!.id, f).data;
    const src = doc.cel(top.id, f).data;
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        bottom[y * 256 + x] = ((y << 24) | (rand() & 0xffffff)) >>> 0;
        src[y * 256 + x] = ((x << 24) | (rand() & 0xffffff)) >>> 0;
      }
    }
    const modes: Array<BlendMode | undefined> = [undefined, ...BLEND_MODES];
    for (const blend of modes) {
      for (const opacity of [...OPACITIES.filter((o) => o > 0), 0.6180339887, 1e-9, 0.9999999]) {
        top.blend = blend;
        top.opacity = opacity;
        expect(firstDiff(doc.composite(f).data, referenceComposite(doc, f).data), `${blend ?? "normal"} at ${opacity}`).toBeNull();
      }
    }
  });
});
