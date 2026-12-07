// Deterministic documents and timing cases for the compositor benchmark
// (bench/composite/node.mjs and browser.mjs bundle this file).
import { PixelDocument, type BlendMode } from "../../src/core/document.js";
import "../../src/core/blend.js";
import { PixelBuffer, type Rect } from "../../src/core/buffer.js";
import { Compositor } from "../../src/core/compositor.js";
import { referenceComposite } from "../../test/reference/composite-reference.js";

export type Content = "noise" | "mixed" | "sparse" | "blend";

export interface Spec {
  width: number;
  height: number;
  layers: number;
  content: Content;
}

/** xorshift32: fast and the same in every engine. */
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

const MODES: BlendMode[] = ["multiply", "screen", "overlay", "soft-light", "difference", "hue", "color-dodge"];

/**
 * - noise: ADR-0003's worst case. Every layer covers the canvas with random
 *   colors, half of them translucent.
 * - mixed: a realistic HD document. An opaque "photo" on the bottom layer,
 *   then layers of opaque and translucent shapes covering about a third of
 *   the canvas each, some layers at 75% opacity, the rest empty.
 * - sparse: the photo, then layers holding one small sprite each.
 * - blend: like mixed, with the upper layers in Aseprite blend modes.
 */
export function buildDocument(spec: Spec, seed = 1): { doc: PixelDocument; frameId: string } {
  const { width: w, height: h } = spec;
  const doc = new PixelDocument({ width: w, height: h, history: { maxBytes: 0 }, maxLiveBytes: 2 ** 31 });
  for (let i = 1; i < spec.layers; i++) doc.addLayer();
  const frameId = doc.frames[0]!.id;
  const rand = rng(seed * 2654435761);
  doc.layers.forEach((layer, li) => {
    const data = doc.cel(layer.id, frameId).data;
    if (spec.content === "noise") {
      for (let i = 0; i < data.length; i++) {
        const r = rand();
        const a = r & 1 ? 255 : 1 + ((r >>> 1) % 254);
        data[i] = ((a << 24) | (rand() & 0xffffff)) >>> 0;
      }
      return;
    }
    if (li === 0) {
      // Smooth gradient plus grain: every pixel opaque, like an imported photo.
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const g = rand() & 15;
          const r = ((x * 255) / w + g) & 255, gg = ((y * 255) / h + g) & 255, b = ((x + y) & 255) ^ g;
          data[y * w + x] = ((255 << 24) | (b << 16) | (gg << 8) | r) >>> 0;
        }
      }
      return;
    }
    if (spec.content === "sparse") {
      const sw = Math.min(64, w), sh = Math.min(64, h);
      const x0 = rand() % (w - sw + 1), y0 = rand() % (h - sh + 1);
      for (let y = y0; y < y0 + sh; y++) for (let x = x0; x < x0 + sw; x++) data[y * w + x] = ((255 << 24) | (rand() & 0xffffff)) >>> 0;
      return;
    }
    // Shapes: rectangles until about a third of the canvas is covered.
    let covered = 0;
    while (covered < (w * h) / 3) {
      const rw = 8 + (rand() % Math.max(1, w >> 2)), rh = 8 + (rand() % Math.max(1, h >> 2));
      const x0 = rand() % w, y0 = rand() % h;
      const translucent = rand() & 1;
      const color = rand() & 0xffffff;
      for (let y = y0; y < Math.min(h, y0 + rh); y++) {
        for (let x = x0; x < Math.min(w, x0 + rw); x++) {
          const a = translucent ? 64 + (rand() & 127) : 255;
          data[y * w + x] = ((a << 24) | color) >>> 0;
        }
      }
      covered += rw * rh;
    }
    if (li % 2 === 0) layer.opacity = 0.75;
    if (spec.content === "blend") layer.blend = MODES[li % MODES.length]!;
  });
  return { doc, frameId };
}

export interface Timing {
  median: number;
  p95: number;
  n: number;
}

function stats(times: number[]): Timing {
  const s = [...times].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]!;
  return { median: q(0.5), p95: q(0.95), n: s.length };
}

/**
 * Times several implementations of the same work, interleaved (A B C A B C ...)
 * so a change in machine load affects them all alike. Runs rounds until
 * `budgetMs` is spent (at least `min`, at most `max` rounds) after warmups.
 */
export function timeAll(fns: Array<() => void>, budgetMs: number, min = 5, max = 60): Timing[] {
  const t0 = performance.now();
  for (const fn of fns) fn();
  const first = performance.now() - t0;
  if (first < 200) for (let i = 0; i < 2; i++) for (const fn of fns) fn();
  const times = fns.map(() => [] as number[]);
  const end = performance.now() + budgetMs;
  for (let n = 0; n < max && (n < min || performance.now() < end); n++) {
    fns.forEach((fn, j) => {
      const a = performance.now();
      fn();
      times[j]!.push(performance.now() - a);
    });
  }
  return times.map(stats);
}

export interface Row {
  size: string;
  layers: number;
  content: Content;
  kind: string;
  impl: string;
  median: number;
  p95: number;
  n: number;
}

export const SIZES: Array<[number, number]> = [[256, 256], [1024, 1024], [1920, 1080], [3840, 2160]];

export interface RunOptions {
  sizes?: Array<[number, number]>;
  layers?: number[];
  contents?: Content[];
  budgetMs?: number;
  /** Also time the frozen reference (the "before" numbers). */
  reference?: boolean;
  /** Also time the display Compositor. */
  compositor?: boolean;
  log?: (row: Row) => void;
}

/**
 * Times full and dirty-rect composites. "dirty 64" and "dirty 512" composite a
 * square at the center, as a brush dab and a large fill or paste do.
 */
export function run(opts: RunOptions = {}): Row[] {
  const rows: Row[] = [];
  const budget = opts.budgetMs ?? 1500;
  for (const [w, h] of opts.sizes ?? SIZES) {
    for (const layers of opts.layers ?? [1, 4, 8]) {
      for (const content of opts.contents ?? (["noise", "mixed", "sparse", "blend"] as Content[])) {
        if (layers === 1 && content !== "mixed" && content !== "noise") continue;
        const { doc, frameId } = buildDocument({ width: w, height: h, layers, content });
        const out = new PixelBuffer(w, h);
        const impls: Array<[string, (r?: Rect) => void]> = [];
        if (opts.reference !== false) impls.push(["before", (r) => void referenceComposite(doc, frameId, out, r)]);
        impls.push(["after", (r) => void doc.composite(frameId, out, r)]);
        if (opts.compositor !== false) {
          // The display's Compositor: "cold" is a fresh one (opening a document), "tiles" has warm
          // tile summaries but no below-active cache (a frame switch or playback), and "tiles+below"
          // paints on the middle layer with both caches warm (strokes, and showing, hiding or
          // changing the opacity of a layer above the active one).
          const warm = new Compositor(doc);
          const active = doc.layers[layers >> 1]!.id;
          impls.push(["cold", (r) => void new Compositor(doc).composite(frameId, out, r)]);
          // Its own compositor: a call with no active layer frees the below-active cache of `warm`.
          const tiles = new Compositor(doc);
          impls.push(["tiles", (r) => void tiles.composite(frameId, out, r)]);
          impls.push(["tiles+below", (r) => void warm.composite(frameId, out, r, active)]);
          // "below build": warm summaries, the below-active cache freed before each call, so the call
          // allocates and fills it (a stroke's first composite after the cache was released).
          const fresh = new Compositor(doc);
          impls.push(["below build", (r) => {
            fresh.releaseBelow();
            fresh.composite(frameId, out, r, active);
          }]);
        }
        const kinds: Array<[string, Rect | undefined]> = [["full", undefined]];
        for (const d of [64, 512]) if (d < w && d < h) kinds.push([`dirty ${d}`, { x: (w - d) >> 1, y: (h - d) >> 1, w: d, h: d }]);
        for (const [kind, rect] of kinds) {
          const ts = timeAll(impls.map(([, fn]) => () => fn(rect)), (rect ? budget / 3 : budget) * impls.length);
          impls.forEach(([impl], j) => {
            const row = { size: `${w}x${h}`, layers, content, kind, impl, ...ts[j]! };
            rows.push(row);
            opts.log?.(row);
          });
        }
      }
    }
  }
  return rows;
}
