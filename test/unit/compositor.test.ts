// The caching Compositor must keep a display buffer byte-identical to the
// frozen reference compositor through edits, undo, layer changes and frame
// switches, redrawing only the rectangles the document reports as changed.
import { describe, expect, it } from "vitest";
import { PixelDocument, PixelBuffer, BLEND_MODES, unionRect, type Rect, type DocChange } from "../../src/core/index.js";
import "../../src/core/blend.js";
import { Compositor, COMPOSITOR_TILE } from "../../src/core/compositor.js";
import { referenceComposite } from "../reference/composite-reference.js";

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

function firstDiff(a: Uint32Array, b: Uint32Array, w: number): string | null {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return `(${i % w}, ${Math.floor(i / w)}): ${a[i]!.toString(16)} vs reference ${b[i]!.toString(16)}`;
  return null;
}

/** Runs a random editing session, checking the display buffer against the reference after every step. */
function session(seed: number, steps: number): void {
  const rand = rng(seed);
  const T = COMPOSITOR_TILE;
  const w = T + (rand() % (3 * T)), h = T / 2 + (rand() % (2 * T));
  const doc = new PixelDocument({ width: w, height: h });
  for (let i = 0, n = 1 + (rand() % 5); i < n; i++) doc.addLayer();
  doc.addFrame();
  doc.history.clear();
  const compositor = new Compositor(doc);
  const out = new PixelBuffer(w, h);
  let frame = doc.frames[0]!.id;
  let active = doc.layers[0]!.id;
  // The viewport's bookkeeping: a dirty rect from pixel events, or everything.
  let dirty: Rect | null = null;
  let all = true;
  doc.subscribe((c: DocChange) => {
    if (c.type === "pixels") {
      if (c.frameId === frame) dirty = unionRect(dirty, c.rect);
    } else all = true;
  });
  const color = (): number => {
    const k = rand() % 4;
    const rgb = rand() & 0xffffff;
    return k === 0 ? 0 : k === 1 ? (0xff000000 | rgb) >>> 0 : k === 2 ? (((1 + (rand() % 254)) << 24) | rgb) >>> 0 : rgb;
  };
  for (let step = 0; step < steps; step++) {
    const op = rand() % 20;
    let what = "";
    if (op < 9) {
      // Paint a rectangle (often tile-sized and opaque, so tiles become fully covered).
      const layer = rand() % 3 === 0 ? doc.layers[rand() % doc.layers.length]! : doc.layer(active)!;
      const f = rand() % 4 === 0 ? doc.frames[rand() % doc.frames.length]!.id : frame;
      const big = rand() % 3 === 0;
      const r = big ? { x: (rand() % 3) * T - (rand() % 8), y: (rand() % 2) * T, w: T + (rand() % T), h: T + (rand() % 8) } : { x: rand() % w, y: rand() % h, w: 1 + (rand() % 40), h: 1 + (rand() % 40) };
      const solid = rand() % 2 === 0 ? color() : null;
      const e = doc.beginEdit(layer.id, f, "Paint");
      for (let y = Math.max(0, r.y); y < Math.min(h, r.y + r.h); y++) for (let x = Math.max(0, r.x); x < Math.min(w, r.x + r.w); x++) e.buffer.set(x, y, solid ?? color());
      e.touch(r);
      e.commit();
      what = `paint ${layer.id}@${f} ${JSON.stringify(r)}`;
    } else if (op < 11) {
      what = "undo";
      doc.history.undo();
    } else if (op === 11) {
      what = "redo";
      doc.history.redo();
    } else if (op === 12) {
      const l = doc.layers[rand() % doc.layers.length]!;
      what = `visible ${l.id}`;
      doc.updateLayer(l.id, { visible: !l.visible });
    } else if (op === 13) {
      const l = doc.layers[rand() % doc.layers.length]!;
      const opacity = [1, 0.5, 0.75, 0.2, 0][rand() % 5]!;
      what = `opacity ${l.id} ${opacity}`;
      doc.updateLayer(l.id, { opacity });
    } else if (op === 14) {
      const l = doc.layers[rand() % doc.layers.length]!;
      const blend = rand() % 2 ? BLEND_MODES[rand() % BLEND_MODES.length]! : undefined;
      what = `blend ${l.id} ${blend}`;
      doc.updateLayer(l.id, { blend });
    } else if (op === 15) {
      active = doc.layers[rand() % doc.layers.length]!.id;
      what = `active ${active}`;
    } else if (op === 16) {
      frame = doc.frames[rand() % doc.frames.length]!.id;
      all = true;
      what = `frame ${frame}`;
    } else if (op === 17) {
      const l = doc.layers[rand() % doc.layers.length]!;
      what = `move ${l.id}`;
      doc.moveLayer(l.id, rand() % doc.layers.length);
    } else if (op === 18 && doc.layers.length > 1) {
      const l = doc.layers[1 + (rand() % (doc.layers.length - 1))]!;
      what = `merge ${l.id}`;
      doc.mergeDown(l.id);
    } else {
      what = "add layer";
      doc.addLayer();
    }
    if (!doc.layer(active)) active = doc.layers.at(-1)!.id;
    if (!doc.frame(frame)) frame = doc.frames.at(-1)!.id;
    if (all) compositor.composite(frame, out, undefined, active);
    else if (dirty) compositor.composite(frame, out, dirty, active);
    all = false;
    dirty = null;
    const diff = firstDiff(out.data, referenceComposite(doc, frame).data, w);
    expect(diff, `seed ${seed} step ${step} (${what})`).toBeNull();
  }
  compositor.dispose();
}

describe("Compositor", () => {
  it("keeps the display identical to the reference through random editing sessions", { timeout: 120_000 }, () => {
    for (let seed = 1; seed <= 60; seed++) session(seed, 80);
  });

  it("matches doc.composite for arbitrary rects with no active layer", () => {
    const rand = rng(5);
    const doc = new PixelDocument({ width: 150, height: 130, history: { maxBytes: 0 } });
    doc.addLayer();
    doc.addLayer();
    const f = doc.frames[0]!.id;
    for (const l of doc.layers) {
      const d = doc.cel(l.id, f).data;
      for (let i = 0; i < d.length; i++) d[i] = rand() % 3 ? 0 : (((rand() % 2 ? 255 : rand() & 255) << 24) | (rand() & 0xffffff)) >>> 0;
    }
    const c = new Compositor(doc);
    for (let i = 0; i < 50; i++) {
      const r = { x: (rand() % 170) - 10, y: (rand() % 150) - 10, w: rand() % 160, h: rand() % 140 };
      const mine = new PixelBuffer(150, 130), ref = new PixelBuffer(150, 130);
      expect(firstDiff(c.composite(f, mine, r).data, referenceComposite(doc, f, ref, r).data, 150), JSON.stringify(r)).toBeNull();
    }
  });

  it("matches the reference for a mostly opaque bottom layer, alone or under another layer", () => {
    const rand = rng(9);
    const T = COMPOSITOR_TILE;
    const w = 2 * T + 17, h = T + 9;
    for (const [opacity, blend, hideTop] of [[1, undefined, false], [0.5, undefined, false], [1, BLEND_MODES[1], false], [1, undefined, true], [0.5, undefined, true]] as const) {
      const doc = new PixelDocument({ width: w, height: h, history: { maxBytes: 0 } });
      doc.addLayer();
      const f = doc.frames[0]!.id;
      const [base, top] = doc.layers;
      // The bottom layer: opaque everywhere but one pixel of the last tile column.
      const b = doc.cel(base!.id, f).data;
      for (let i = 0; i < b.length; i++) b[i] = (0xff000000 | (rand() & 0xffffff)) >>> 0;
      b[w - 1] = 0x80123456;
      doc.updateLayer(base!.id, { opacity, blend });
      // A sparse translucent layer above.
      const t = doc.cel(top!.id, f).data;
      for (let i = 0; i < t.length; i += 7) t[i] = (((1 + (rand() % 254)) << 24) | (rand() & 0xffffff)) >>> 0;
      // Alone: transparent pixels with color bits must still composite to 0.
      if (hideTop) {
        doc.updateLayer(top!.id, { visible: false });
        b[3] = 0x00abcdef;
      }
      for (const active of [null, top!.id]) {
        const c = new Compositor(doc);
        for (const r of [undefined, { x: 5, y: 3, w: T, h: T }, { x: T + 1, y: 0, w: T + 16, h: 2 }]) {
          const mine = new PixelBuffer(w, h), ref = new PixelBuffer(w, h);
          const what = `opacity ${opacity} blend ${blend} alone ${hideTop} active ${active} ${JSON.stringify(r)}`;
          expect(firstDiff(c.composite(f, mine, r, active).data, referenceComposite(doc, f, ref, r).data, w), what).toBeNull();
        }
        c.dispose();
      }
    }
  });

  it("skips a layer with a NaN opacity like a hidden one and refuses to set one", () => {
    const doc = new PixelDocument({ width: 70, height: 40, history: { maxBytes: 0 } });
    doc.addLayer();
    const f = doc.frames[0]!.id;
    const [bottom, top] = doc.layers;
    doc.cel(bottom!.id, f).data.fill(0xff336699);
    // Alpha 0 with color bits: the kernel and the reference must agree on what a skipped layer leaves.
    doc.cel(top!.id, f).data.fill(0x00abcdef);
    doc.cel(top!.id, f).data.fill(0x80ff0000, 0, 500);
    (top as { opacity: number }).opacity = NaN;
    const mine = new Compositor(doc).composite(f, new PixelBuffer(70, 40), undefined, top!.id);
    expect(firstDiff(mine.data, doc.composite(f).data, 70)).toBeNull();
    top!.visible = false;
    expect(firstDiff(mine.data, referenceComposite(doc, f).data, 70)).toBeNull();
    expect(firstDiff(mine.data, new Uint32Array(70 * 40).fill(0xff336699), 70)).toBeNull();
    expect(() => doc.updateLayer(top!.id, { opacity: Number.POSITIVE_INFINITY })).toThrow(RangeError);
  });

  it("frees the below-active cache when nothing is below the split", () => {
    const doc = new PixelDocument({ width: 64, height: 64, history: { maxBytes: 0 } });
    doc.addLayer();
    const f = doc.frames[0]!.id;
    for (const l of doc.layers) doc.cel(l.id, f).data.fill(0x80112233);
    const c = new Compositor(doc);
    const out = new PixelBuffer(64, 64);
    const held = () => (c as unknown as { below: unknown }).below !== null;
    c.composite(f, out, undefined, doc.layers[1]!.id);
    expect(held()).toBe(true);
    c.composite(f, out, undefined, null);
    expect(held()).toBe(false);
    c.composite(f, out, undefined, doc.layers[1]!.id);
    c.composite(f, out, undefined, doc.layers[0]!.id);
    expect(held()).toBe(false);
  });

  it("composites parts of a tile that is not cached directly, and fills it once those parts add up to the tile", () => {
    const T = COMPOSITOR_TILE;
    const doc = new PixelDocument({ width: 2 * T, height: T, history: { maxBytes: 0 } });
    doc.addLayer();
    doc.addLayer();
    const f = doc.frames[0]!.id;
    const rand = rng(7);
    for (const l of doc.layers) {
      const d = doc.cel(l.id, f).data;
      for (let i = 0; i < d.length; i++) d[i] = (((rand() & 1 ? 0xff : 0x60) << 24) | (rand() & 0xffffff)) >>> 0;
    }
    const active = doc.layers[2]!.id;
    const c = new Compositor(doc);
    const out = new PixelBuffer(2 * T, T);
    const valid = () => (c as unknown as { below: { valid: Uint8Array } | null }).below?.valid;
    // A dab of 8 × 8 on the first tile: 64 such parts are a tile.
    const dab = (i: number) => {
      const r = { x: (i % 8) * 8, y: Math.floor(i / 8) * 8, w: 8, h: 8 };
      const d = doc.cel(active, f).data;
      d[r.y * 2 * T + r.x] = 0xff0000ff;
      doc.emit({ type: "pixels", layerId: active, frameId: f, rect: r });
      c.composite(f, out, r, active);
      expect(firstDiff(out.data, referenceComposite(doc, f).data, 2 * T)).toBeNull();
    };
    // The picture as a released cache leaves it: whole, with no below-active cache.
    c.composite(f, out);
    for (let i = 0; i < 63; i++) dab(i);
    expect([...valid()!]).toEqual([0, 0]);
    // The parts composited so far plus this one reach a whole tile: it is filled.
    dab(63);
    expect([...valid()!]).toEqual([1, 0]);
    // A call over a whole tile fills it at once.
    c.composite(f, out, undefined, active);
    expect([...valid()!]).toEqual([1, 1]);
    expect(firstDiff(out.data, referenceComposite(doc, f).data, 2 * T)).toBeNull();
  });
});
