import { describe, expect, it } from "vitest";
import { PixelDocument, type Rect } from "../../src/core/index.js";
import { Editor } from "../../src/editor/editor.js";
import { FrameSource } from "../../src/ui/render/frame-source.js";
import type { OnionLayer, RenderBackend } from "../../src/ui/render/backend.js";

/** A backend that records uploads and onion swaps instead of drawing. */
function recorder() {
  const log: string[] = [];
  const kept = new Set<string>();
  const b: RenderBackend = {
    kind: "canvas2d",
    sharesTopCanvas: true,
    onLost: null,
    onRestored: null,
    resize() {},
    setArt: (_bytes, w, h) => void log.push(`setArt ${w}x${h}`),
    uploadArt: (r: Rect | null) => void log.push(r ? `rows ${r.y}-${r.y + r.h}` : "all"),
    setOnion: (layers: readonly OnionLayer[] | null) => void log.push(`onion ${layers?.length ?? 0}`),
    keepFrame: (id) => (kept.add(id), true),
    showFrame: (id) => kept.has(id),
    dropFrames: () => kept.clear(),
    drawPixels() {},
    vectorContext: () => null as unknown as CanvasRenderingContext2D,
    destroy() {},
  };
  return { b, log };
}

/** A 64×256 document is four 64-row bands; the fake clock lets two bands run per frame. */
function setup(frames = 1) {
  const doc = new PixelDocument({ width: 64, height: 256, history: { maxBytes: 0 } });
  for (let i = 1; i < frames; i++) doc.addFrame();
  for (const f of doc.frames) doc.cel(doc.layers[0]!.id, f.id).data.fill(0xff102030);
  const editor = new Editor(doc);
  let t = 0;
  const source = new FrameSource(editor, () => (t += 7));
  const { b, log } = recorder();
  source.alloc(b);
  return { editor, source, b, log };
}

const picture = { render: () => ({ width: 64, height: 256, data: new Uint8ClampedArray(64 * 256 * 4) }) };

describe("FrameSource", () => {
  it("reveals a fresh document band by band, then uploads the complete picture", () => {
    const { source, b, log } = setup();
    log.length = 0;
    expect(source.update(b)).toEqual({ x: 0, y: 0, w: 64, h: 128 });
    expect(source.busy).toBe(true);
    expect(source.update(b)).toBe("all");
    expect(source.busy).toBe(false);
    expect(log).toEqual(["rows 0-128", "all"]);
  });

  it("keeps a complete host picture until a recomposite completes (no torn frames)", () => {
    const { source, b, log } = setup();
    source.update(b); // the first recomposite has not finished
    source.setDisplay(picture, b);
    expect(source.update(b)).toBe("all");
    source.setDisplay(null, b);
    log.length = 0;
    expect(source.update(b)).toBeNull();
    expect(source.update(b)).toBe("all");
    expect(log).toEqual(["all"]);
  });

  it("keeps a complete playback frame until a recomposite completes", () => {
    const { source, b, log } = setup();
    source.update(b);
    source.setPlaying(true, b);
    expect(source.update(b)).toBe("all");
    source.setPlaying(false, b);
    log.length = 0;
    source.update(b);
    source.update(b);
    expect(log).toEqual(["all"]);
  });

  it("finishes a recomposite at once when a new one interrupts one that already ran", () => {
    const { source, b } = setup();
    source.update(b);
    source.update(b);
    source.invalidate(null);
    expect(source.update(b)).toBeNull();
    source.invalidate(null);
    expect(source.update(b)).toBe("all");
    expect(source.busy).toBe(false);
  });

  it("swaps the artwork and its onion together after a frame change", () => {
    const { editor, source, b, log } = setup(3);
    editor.setOnionSkin(true);
    editor.setActiveFrame(editor.doc.frames[1]!.id);
    source.update(b);
    source.update(b);
    source.updateOnion(b);
    log.length = 0;
    source.invalidate(null);
    for (let i = 0; i < 10 && (i === 0 || source.busy); i++) {
      source.update(b);
      expect(source.updateOnion(b)).toBe(false);
    }
    expect(log).toEqual(["all", "onion 2"]);
  });

  it("rebuilds only the onion when another frame changes", () => {
    const { editor, source, b, log } = setup(2);
    editor.setOnionSkin(true);
    while (source.update(b) !== "all");
    expect(source.updateOnion(b)).toBe(false); // built with the artwork
    log.length = 0;
    source.dropOnion();
    expect(source.update(b)).toBeNull();
    expect(source.busy).toBe(false);
    expect(source.updateOnion(b)).toBe(true);
    expect(log).toEqual(["onion 1"]);
  });

  it("finishes a recomposite in progress before a new backend adopts the composite (no torn frame)", () => {
    const { source, b } = setup();
    while (source.update(b) !== "all");
    source.invalidate(null);
    expect(source.update(b)).toBeNull(); // half-way: the old picture stays on screen
    expect(source.busy).toBe(true);
    const next = recorder();
    source.adopt(next.b);
    expect(source.busy).toBe(false);
    expect(next.log).toEqual(["setArt 64x256", "all"]);
  });

  it("lets a fresh document's band-by-band reveal continue on an adopting backend", () => {
    const { source, b } = setup();
    source.update(b);
    const next = recorder();
    source.adopt(next.b);
    expect(source.busy).toBe(true);
    expect(next.log).toEqual(["setArt 64x256", "all"]);
  });

  it("rejects a host picture of the wrong size and reports it", () => {
    const { source, b } = setup();
    const errors: unknown[] = [];
    source.onHostError = (e) => errors.push(e);
    source.setDisplay({ render: () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) }) }, b);
    source.update(b);
    expect(errors[0]).toBeInstanceOf(RangeError);
  });
});
