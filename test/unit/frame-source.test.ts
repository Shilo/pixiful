import { describe, expect, it } from "vitest";
import { PixelDocument, type Rect } from "../../src/core/index.js";
import { Editor } from "../../src/editor/editor.js";
import { browserIdle, cacheBudget, FrameSource, type FrameSourceOptions, type IdleDeadlineLike, type IdleScheduler } from "../../src/ui/render/frame-source.js";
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
  it("reveals a fresh document band by band, uploading each band once", () => {
    const { source, b, log } = setup();
    log.length = 0;
    expect(source.update(b)).toEqual({ x: 0, y: 0, w: 64, h: 128 });
    expect(source.busy).toBe(true);
    expect(source.update(b)).toBe("all");
    expect(source.busy).toBe(false);
    expect(log).toEqual(["rows 0-128", "rows 128-256"]);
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

  it("frees the backend's onion when the onion skin turns off, and rebuilds it when it turns back on", () => {
    const { editor, source, b, log } = setup(2);
    editor.setOnionSkin(true);
    while (source.update(b) !== "all");
    log.length = 0;
    editor.setOnionSkin(false);
    source.updateOnion(b);
    expect(log).toEqual(["onion 0"]);
    source.updateOnion(b);
    expect(log).toEqual(["onion 0"]);
    // While the skin is off the viewport does not drop the onion when another frame changes.
    editor.doc.cel(editor.doc.layers[0]!.id, editor.doc.frames[1]!.id).data.fill(0xff0000ff);
    log.length = 0;
    editor.setOnionSkin(true);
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
    expect(source.update(next.b)).toBe("all");
    expect(next.log.slice(2)).toEqual(["rows 128-256"]);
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

/** An idle scheduler the test drains by hand. */
function manualIdle() {
  const queue: Array<(d: IdleDeadlineLike) => void> = [];
  const schedule: IdleScheduler = (work) => {
    queue.push(work);
    return () => {
      const i = queue.indexOf(work);
      if (i >= 0) queue.splice(i, 1);
    };
  };
  const drain = () => {
    for (let n = 0; queue.length && n < 100_000; n++) queue.shift()!({ timeRemaining: () => 50 });
  };
  return { schedule, queue, drain };
}

/** A timer the test fires by hand (`FrameSourceOptions.later`). */
function manualTimer() {
  const pending = new Set<() => void>();
  const later = (fn: () => void) => {
    pending.add(fn);
    return () => void pending.delete(fn);
  };
  const fire = () => {
    const due = [...pending];
    pending.clear();
    for (const fn of due) fn();
  };
  return { later, fire, get armed() { return pending.size > 0; } };
}

/** Frames of different solid colors, on a source with a manual idle queue, first picture shown. */
function prefetchSetup(frames = 3, size: [number, number] = [64, 256], clock: () => number = (() => { let t = 0; return () => (t += 7); })(), opts: FrameSourceOptions = { later: manualTimer().later, deviceMemory: 8 }) {
  const [w, h] = size;
  const doc = new PixelDocument({ width: w, height: h, history: { maxBytes: 0 } });
  for (let i = 1; i < frames; i++) doc.addFrame();
  doc.frames.forEach((f, i) => doc.cel(doc.layers[0]!.id, f.id).data.fill(0xff000010 + i * 0x101010));
  const editor = new Editor(doc);
  const idle = manualIdle();
  const source = new FrameSource(editor, clock, idle.schedule, opts);
  const { b, log } = recorder();
  source.alloc(b);
  while (source.update(b) !== "all");
  return { doc, editor, source, b, log, idle, ids: doc.frames.map((f) => f.id) };
}

/** What the viewport does on a frame step (its `frame` event handler). */
function step(editor: Editor, source: FrameSource, delta: number) {
  editor.stepFrame(delta);
  source.dropOnion();
  source.invalidate(null);
}

const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.length === b.length && a.every((v, i) => v === b[i]);

describe("FrameSource idle prefetch", () => {
  it("composites the next and previous frames in idle time; a step to one shows it at once", () => {
    const { doc, editor, source, b, log, idle, ids } = prefetchSetup();
    expect(source.prefetching).toBe(true);
    idle.drain();
    expect(source.prefetched.sort()).toEqual([ids[1], ids[2]].sort()); // next, and previous with wrap-around
    step(editor, source, 1);
    log.length = 0;
    expect(source.update(b)).toBe("all");
    expect(source.busy).toBe(false);
    expect(log).toEqual(["setArt 64x256", "all"]);
    expect(same(source.comp.bytes(), doc.composite(ids[1]!).bytes())).toBe(true);
    // The frame left behind is kept as the previous one; only the new next frame is composited.
    expect(source.prefetched).toContain(ids[0]);
    idle.drain();
    expect(source.prefetched.sort()).toEqual([ids[0], ids[2]].sort());
    step(editor, source, -1);
    expect(source.update(b)).toBe("all");
    expect(source.busy).toBe(false);
    expect(same(source.comp.bytes(), doc.composite(ids[0]!).bytes())).toBe(true);
  });

  it("drops a prefetched frame that changes, and everything on a structure change", () => {
    const { doc, editor, source, b, idle, ids } = prefetchSetup();
    idle.drain();
    const layer = doc.layers[0]!.id;
    doc.cel(layer, ids[1]!).data[0] = 0xff0000ff;
    doc.emit({ type: "pixels", layerId: layer, frameId: ids[1]!, rect: { x: 0, y: 0, w: 1, h: 1 } });
    expect(source.prefetched).toEqual([ids[2]]);
    // The changed frame is recomposited on a step, with the change.
    step(editor, source, 1);
    expect(source.update(b)).toBeNull();
    expect(source.busy).toBe(true);
    while (source.busy) source.update(b);
    expect(same(source.comp.bytes(), doc.composite(ids[1]!).bytes())).toBe(true);
    idle.drain();
    expect(source.prefetched.length).toBe(2);
    doc.addLayer();
    expect(source.prefetched).toEqual([]);
  });

  it("never keeps a composite with a change it has not shown yet", () => {
    const { doc, editor, source, b, idle, ids } = prefetchSetup();
    idle.drain();
    // A change to the shown frame, not drawn yet, then a step: the frame left behind is not kept.
    const layer = doc.layers[0]!.id;
    doc.cel(layer, ids[0]!).data[5] = 0xff00ff00;
    doc.emit({ type: "pixels", layerId: layer, frameId: ids[0]!, rect: { x: 5, y: 0, w: 1, h: 1 } });
    source.invalidate({ x: 5, y: 0, w: 1, h: 1 });
    step(editor, source, 1);
    expect(source.update(b)).toBe("all");
    expect(source.prefetched).not.toContain(ids[0]);
  });

  it("steps with the onion skin at once when the neighbors are cached too", () => {
    const { doc, editor, source, b, log, idle, ids } = prefetchSetup(5);
    editor.setOnionSkin(true);
    source.invalidate(null);
    while (source.busy || source.pending) source.update(b);
    source.updateOnion(b);
    idle.drain();
    expect(source.prefetched.length).toBe(4);
    step(editor, source, 1);
    log.length = 0;
    expect(source.update(b)).toBe("all");
    expect(source.busy).toBe(false);
    expect(log).toEqual(["setArt 64x256", "all", "onion 2"]);
    expect(source.updateOnion(b)).toBe(false);
    expect(same(source.comp.bytes(), doc.composite(ids[1]!).bytes())).toBe(true);
  });

  it("with the onion skin and room for two frames, prefetches the next frame with its onion neighbor, so the step uses them", () => {
    // 3000 × 2000 RGBA is 24 MB: two frames fit the 64 MiB cache. A step to the next frame needs it
    // and its own next frame (its onion); the previous frame alone would be composited for nothing.
    const { editor, source, b, log, idle, ids } = prefetchSetup(4, [3000, 2000], () => performance.now());
    editor.setOnionSkin(true);
    source.invalidate(null);
    while (source.busy || source.pending) source.update(b);
    source.updateOnion(b);
    idle.drain();
    expect(source.prefetched.sort()).toEqual([ids[1], ids[2]].sort());
    step(editor, source, 1);
    log.length = 0;
    expect(source.update(b)).toBe("all");
    expect(source.busy).toBe(false);
    expect(log).toEqual(["setArt 3000x2000", "all", "onion 2"]);
  });

  it("holds no more than the playback cache's bytes", () => {
    // 3000 × 3000 RGBA is 36 MB: one frame fits the 64 MiB cache, two do not.
    const { source, idle, ids } = prefetchSetup(3, [3000, 3000], () => performance.now());
    idle.drain();
    expect(source.prefetched).toEqual([ids[1]]);
  });

  it("stops while playing or switched off, and frees its caches on release", () => {
    const { editor, source, b, idle } = prefetchSetup();
    // A second layer, active, and an edit on it: the layer below it is cached for strokes.
    editor.doc.addLayer();
    editor.setActiveLayer(editor.doc.layers[1]!.id);
    source.invalidate(null);
    while (source.busy || source.pending) source.update(b);
    edit(editor, source, b);
    idle.drain();
    expect(source.prefetched.length).toBe(2);
    expect(source.holdsBelow).toBe(true);
    source.releaseCaches();
    expect(source.prefetched).toEqual([]);
    expect(source.holdsBelow).toBe(false);
    source.setPrefetch(false);
    source.invalidate(null);
    while (source.busy || source.pending) source.update(b);
    expect(source.prefetching).toBe(false);
    source.setPrefetch(true);
    idle.drain();
    expect(source.prefetched.length).toBe(2);
    source.setPlaying(true, b);
    expect(source.prefetched).toEqual([]);
  });
});

/** What a pencil dot on the active layer does: a pixel change, then the dirty rectangle's composite. */
function edit(editor: Editor, source: FrameSource, b: RenderBackend, x = 1) {
  const doc = editor.doc;
  const layerId = editor.activeLayerId;
  const frameId = editor.displayFrameId;
  doc.cel(layerId, frameId).data[x] = 0xff0000ff;
  const rect = { x, y: 0, w: 1, h: 1 };
  doc.emit({ type: "pixels", layerId, frameId, rect });
  source.invalidate(rect);
  source.update(b);
}

/** Two layers, the top one active, on a source with a manual clock, idle queue and timer. */
function belowSetup(frames = 1, opts: FrameSourceOptions = {}) {
  let t = 0;
  const clock = { now: () => t, advance: (ms: number) => void (t += ms) };
  const timer = manualTimer();
  const doc = new PixelDocument({ width: 64, height: 256, history: { maxBytes: 0 } });
  for (let i = 1; i < frames; i++) doc.addFrame();
  doc.addLayer();
  for (const l of doc.layers) for (const f of doc.frames) doc.cel(l.id, f.id).data.fill(0x80102030);
  const editor = new Editor(doc);
  editor.setActiveLayer(doc.layers[1]!.id);
  const idle = manualIdle();
  const source = new FrameSource(editor, clock.now, idle.schedule, { later: timer.later, deviceMemory: 8, ...opts });
  const { b, log } = recorder();
  source.alloc(b);
  while (source.busy || source.pending) source.update(b);
  return { doc, editor, source, b, log, idle, timer, clock };
}

describe("FrameSource cache policy", () => {
  it("scales the cache budget with the device memory, and keeps 64 MiB where none is reported", () => {
    const MiB = 1024 * 1024;
    expect(cacheBudget(undefined)).toBe(64 * MiB);
    expect(cacheBudget(0)).toBe(64 * MiB);
    expect(cacheBudget(Number.NaN)).toBe(64 * MiB);
    expect(cacheBudget(8)).toBe(64 * MiB);
    expect(cacheBudget(16)).toBe(64 * MiB);
    expect(cacheBudget(4)).toBe(32 * MiB);
    expect(cacheBudget(2)).toBe(16 * MiB);
    expect(cacheBudget(0.5)).toBe(4 * MiB);
  });

  it("keeps the below-active cache from the opening and while edits continue, and releases it BELOW_KEEP_MS after the last", () => {
    const { editor, source, b, timer, clock } = belowSetup();
    // The opening recomposite builds it, for the first strokes.
    expect(source.holdsBelow).toBe(true);
    expect(timer.armed).toBe(true);
    clock.advance(FrameSource.BELOW_KEEP_MS);
    timer.fire();
    expect(source.holdsBelow).toBe(false);
    // With no edit, a full recomposite (a frame step, a visibility change) skips it.
    source.invalidate(null);
    while (source.busy || source.pending) source.update(b);
    expect(source.holdsBelow).toBe(false);
    edit(editor, source, b);
    expect(source.holdsBelow).toBe(true);
    expect(timer.armed).toBe(true);
    // A full recomposite soon after an edit (a layer shown above the active one) keeps it.
    clock.advance(FrameSource.BELOW_KEEP_MS / 2);
    source.invalidate(null);
    while (source.busy || source.pending) source.update(b);
    expect(source.holdsBelow).toBe(true);
    // Another edit pushes the release back: the timer finds time left and waits again.
    edit(editor, source, b, 2);
    clock.advance(FrameSource.BELOW_KEEP_MS / 2);
    timer.fire();
    expect(source.holdsBelow).toBe(true);
    expect(timer.armed).toBe(true);
    // A stroke still held down keeps it too.
    editor.stroking = true;
    clock.advance(FrameSource.BELOW_KEEP_MS);
    timer.fire();
    expect(source.holdsBelow).toBe(true);
    editor.stroking = false;
    clock.advance(FrameSource.BELOW_KEEP_MS);
    timer.fire();
    expect(source.holdsBelow).toBe(false);
    expect(timer.armed).toBe(false);
    // A full recomposite after that does not rebuild it, and the composite stays exact.
    source.invalidate(null);
    while (source.busy || source.pending) source.update(b);
    expect(source.holdsBelow).toBe(false);
    expect(same(source.comp.bytes(), editor.doc.composite(editor.displayFrameId).bytes())).toBe(true);
    // The next edit builds it again, exactly.
    edit(editor, source, b, 3);
    expect(source.holdsBelow).toBe(true);
    expect(same(source.comp.bytes(), editor.doc.composite(editor.displayFrameId).bytes())).toBe(true);
  });

  it("does not rebuild the below-active cache after a release that fires while a time-sliced recomposite is in flight", () => {
    let t = 0;
    let ticking = false;
    const timer = manualTimer();
    // 1024 rows are 16 bands; a clock that moves 7 ms per read lets only a few run per frame.
    const doc = new PixelDocument({ width: 64, height: 1024, history: { maxBytes: 0 } });
    doc.addLayer();
    for (const l of doc.layers) for (const f of doc.frames) doc.cel(l.id, f.id).data.fill(0x80102030);
    const editor = new Editor(doc);
    editor.setActiveLayer(doc.layers[1]!.id);
    const source = new FrameSource(editor, () => (ticking ? (t += 7) : t), () => () => {}, { later: timer.later, deviceMemory: 8 });
    const { b } = recorder();
    source.alloc(b);
    while (source.busy || source.pending) source.update(b);
    expect(source.holdsBelow).toBe(true);
    // A full recomposite (a frame step, a layer shown above) starts just before the keep window ends.
    t = FrameSource.BELOW_KEEP_MS - 20;
    ticking = true;
    source.invalidate(null);
    source.update(b);
    expect(source.busy).toBe(true);
    // The release fires between two of its frames.
    t = FrameSource.BELOW_KEEP_MS + 1;
    timer.fire();
    expect(source.holdsBelow).toBe(false);
    // The remaining bands do not build it again (no timer would release it), and the picture stays exact.
    while (source.busy) source.update(b);
    expect(source.holdsBelow).toBe(false);
    expect(timer.armed).toBe(false);
    expect(same(source.comp.bytes(), editor.doc.composite(editor.displayFrameId).bytes())).toBe(true);
  });

  it("releases the below-active cache of the frame a step to a prefetched frame leaves", () => {
    const { editor, source, b, idle } = belowSetup(3);
    edit(editor, source, b);
    idle.drain();
    expect(source.prefetched.length).toBe(2);
    expect(source.holdsBelow).toBe(true);
    step(editor, source, 1);
    expect(source.update(b)).toBe("all");
    expect(source.holdsBelow).toBe(false);
  });

  it("on a low-memory device, prefetches only what fits its budget and keeps no below-active cache for larger frames", () => {
    // 2 GiB: a 16 MiB budget. A 2048 × 1024 frame is 8 MiB: two fit, three do not; the below-active cache fits.
    const small = prefetchSetup(4, [2048, 1024], () => performance.now(), { later: manualTimer().later, deviceMemory: 2 });
    small.idle.drain();
    expect(small.source.budget).toBe(16 * 1024 * 1024);
    expect(small.source.prefetched.length).toBe(2);
    // 1 GiB: an 8 MiB budget holds one such frame. 0.5 GiB: none, and no below-active cache.
    expect(prefetchSetup(4, [2048, 1024], () => performance.now(), { later: manualTimer().later, deviceMemory: 1 }).source.budget).toBe(8 * 1024 * 1024);
    const tiny = prefetchSetup(3, [2048, 1024], () => performance.now(), { later: manualTimer().later, deviceMemory: 0.5 });
    tiny.idle.drain();
    expect(tiny.source.prefetched).toEqual([]);
    tiny.editor.doc.addLayer();
    tiny.editor.setActiveLayer(tiny.editor.doc.layers[1]!.id);
    tiny.source.invalidate(null);
    while (tiny.source.busy || tiny.source.pending) tiny.source.update(tiny.b);
    edit(tiny.editor, tiny.source, tiny.b);
    expect(tiny.source.holdsBelow).toBe(false);
    expect(same(tiny.source.comp.bytes(), tiny.editor.doc.composite(tiny.editor.displayFrameId).bytes())).toBe(true);
  });
});

describe("browserIdle", () => {
  it("continues in a new task of the same idle period while it has time, else waits for the next period", async () => {
    const g = globalThis as { requestIdleCallback?: unknown; cancelIdleCallback?: unknown };
    const saved = [g.requestIdleCallback, g.cancelIdleCallback];
    const asked: Array<(d: IdleDeadlineLike) => void> = [];
    g.requestIdleCallback = (cb: (d: IdleDeadlineLike) => void) => asked.push(cb);
    g.cancelIdleCallback = () => {};
    try {
      const idle = browserIdle();
      let left = 20;
      const period = { timeRemaining: () => left };
      const ran: IdleDeadlineLike[] = [];
      idle((d) => ran.push(d));
      expect(asked.length).toBe(1);
      asked[0]!(period);
      // Time left in the period: the next slice runs in a task, with the same deadline.
      // (Counts are relative: other sources' schedulers may ask for idle callbacks meanwhile.)
      let before = asked.length;
      idle((d) => ran.push(d));
      expect(asked.length).toBe(before);
      await new Promise((r) => setTimeout(r, 20)); // after the message-channel task
      expect(ran).toEqual([period, period]);
      // A cancelled continuation does not run.
      idle((d) => ran.push(d))();
      await new Promise((r) => setTimeout(r, 20)); // after the message-channel task
      expect(ran.length).toBe(2);
      // The period is spent: wait for the next one.
      left = 0;
      before = asked.length;
      idle((d) => ran.push(d));
      expect(asked.length).toBe(before + 1);
    } finally {
      [g.requestIdleCallback, g.cancelIdleCallback] = saved;
    }
  });
});
