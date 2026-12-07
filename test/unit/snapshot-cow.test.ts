import { describe, expect, it } from "vitest";
import { PixelDocument, deserializeProject, serializeProject } from "../../src/core/index.js";
import { exportImage, projectBlob } from "../../src/ui/file-io.js";
import { isShared } from "../../src/core/buffer-share.js";
import { encodeAseprite } from "../../src/io/aseprite/encode.js";

const RED = 0xff0000ff;
const BLUE = 0xffff0000;

/** A document whose cels all hold distinct, deterministic pixels. */
function filled(width = 16, height = 16, frames = 1, layers = 1): PixelDocument {
  const d = new PixelDocument({ width, height });
  for (let i = 1; i < layers; i++) d.addLayer();
  for (let i = 1; i < frames; i++) d.addFrame();
  let s = 7;
  for (const l of d.layers) {
    for (const f of d.frames) {
      const data = d.cel(l.id, f.id).data;
      for (let i = 0; i < data.length; i++) {
        s = (Math.imul(s, 1103515245) + 12345) >>> 0;
        data[i] = (s | 0xff000000) >>> 0;
      }
    }
  }
  d.history.clear();
  return d;
}

const pixelsOf = (d: PixelDocument) => d.layers.flatMap((l) => d.frames.map((f) => d.peekCel(l.id, f.id)?.data.slice()));

function stroke(d: PixelDocument, color: number, x = 2, y = 3): void {
  const e = d.beginEdit(d.layers[0]!.id, d.frames[0]!.id, "Pencil");
  e.buffer.set(x, y, color);
  e.touch({ x, y, w: 1, h: 1 });
  e.commit();
}

describe("copy-on-write snapshots (the editor's save paths)", () => {
  it("share each cel's memory until a write, which copies only that cel", () => {
    const d = filled(16, 16, 2);
    const live = d.peekCel(d.layers[0]!.id, d.frames[0]!.id)!;
    const liveData = live.data;
    const snap = d._sharedSnapshot({ committed: true });
    const before = pixelsOf(snap);
    expect(snap.peekCel(d.layers[0]!.id, d.frames[0]!.id)!.data).toBe(liveData);
    expect(snap.peekCel(d.layers[0]!.id, d.frames[1]!.id)!.data).toBe(d.peekCel(d.layers[0]!.id, d.frames[1]!.id)!.data);

    stroke(d, RED);
    // The live buffer keeps its object and array; the snapshot's cel got the copy.
    expect(d.peekCel(d.layers[0]!.id, d.frames[0]!.id)).toBe(live);
    expect(live.data).toBe(liveData);
    expect(live.get(2, 3)).toBe(RED);
    expect(pixelsOf(snap)).toEqual(before);
    expect(isShared(live)).toBe(false);
    // The frame nobody wrote still shares.
    expect(snap.peekCel(d.layers[0]!.id, d.frames[1]!.id)!.data).toBe(d.peekCel(d.layers[0]!.id, d.frames[1]!.id)!.data);
  });

  it("keeps the snapshot through undo, redo, writeCels and translateCels", () => {
    const d = filled();
    stroke(d, RED);
    const l = d.layers[0]!.id, f = d.frames[0]!.id;
    for (const change of [
      () => d.history.undo(),
      () => d.history.redo(),
      () => d.writeCels([{ layerId: l, frameId: f, x: 0, y: 0, width: 1, height: 1, data: new Uint8Array([1, 2, 3, 255]) }]),
      () => d.translateCels([{ layerId: l, frameId: f }], 1, 0, { allowClipping: true }),
    ]) {
      const snap = d._sharedSnapshot({ committed: true });
      const before = pixelsOf(snap);
      const was = d.peekCel(l, f)!.data.slice();
      change();
      expect(d.peekCel(l, f)!.data).not.toEqual(was);
      expect(pixelsOf(snap)).toEqual(before);
    }
  });

  it("keeps the live document and other snapshots when a snapshot is written", () => {
    const d = filled();
    const a = d._sharedSnapshot();
    const b = d._sharedSnapshot();
    const before = pixelsOf(d);
    a.cel(d.layers[0]!.id, d.frames[0]!.id).set(0, 0, BLUE);
    expect(pixelsOf(d)).toEqual(before);
    expect(pixelsOf(b)).toEqual(before);
    // Then the live document is written: b keeps the original, a keeps its own change.
    stroke(d, RED, 0, 0);
    expect(pixelsOf(b)).toEqual(before);
    expect(a.peekCel(d.layers[0]!.id, d.frames[0]!.id)!.get(0, 0)).toBe(BLUE);
  });

  it("gives every snapshot the pixels of its own moment, and a snapshot's snapshot its moment", () => {
    const d = filled();
    const a = d._sharedSnapshot();
    const first = pixelsOf(d);
    stroke(d, RED);
    const b = d._sharedSnapshot();
    const c = b._sharedSnapshot();
    const second = pixelsOf(d);
    stroke(d, BLUE);
    // b and c shared memory; writing c must not reach b.
    c.cel(d.layers[0]!.id, d.frames[0]!.id).set(5, 5, 0);
    expect(pixelsOf(a)).toEqual(first);
    expect(pixelsOf(b)).toEqual(second);
    expect(c.peekCel(d.layers[0]!.id, d.frames[0]!.id)!.get(5, 5)).toBe(0);
  });

  it("copies the cel of an edit still in progress, so the rest of the stroke never reaches it", () => {
    const d = filled();
    const l = d.layers[0]!.id, f = d.frames[0]!.id;
    const committed = pixelsOf(d);
    const e = d.beginEdit(l, f, "Pencil");
    e.buffer.set(1, 1, RED);
    e.touch({ x: 1, y: 1, w: 1, h: 1 });
    const done = d._sharedSnapshot({ committed: true });
    const shown = d._sharedSnapshot();
    const midStroke = pixelsOf(d);
    // The stroke goes on without calling cel() again.
    e.buffer.set(2, 2, BLUE);
    e.touch({ x: 2, y: 2, w: 1, h: 1 });
    e.commit();
    expect(pixelsOf(done)).toEqual(committed);
    expect(pixelsOf(shown)).toEqual(midStroke);
  });

  it("saves an Aseprite file byte for byte as it was when the save started", async () => {
    // Over the large-cel threshold, so each cel's bytes are read later, when its deflate starts.
    const d = filled(1024, 512, 3, 2);
    const expected = await encodeAseprite(d.snapshot());
    const saving = encodeAseprite(d._sharedSnapshot({ committed: true }));
    for (const l of d.layers) {
      for (const f of d.frames) {
        const e = d.beginEdit(l.id, f.id, "Fill");
        e.buffer.data.fill(RED);
        e.touch({ x: 0, y: 0, w: d.width, h: d.height });
        e.commit();
      }
    }
    d.history.undo();
    const bytes = await saving;
    expect(Buffer.compare(Buffer.from(bytes), Buffer.from(expected))).toBe(0);
  });
});

describe("the public snapshot and serializers stay independent copies", () => {
  it("a buffer kept from cel() and written after snapshot() never reaches the snapshot", () => {
    const d = filled(16, 16, 2);
    const kept = d.layers.flatMap((l) => d.frames.map((f) => d.cel(l.id, f.id)));
    const snap = d.snapshot();
    const before = pixelsOf(snap);
    for (const b of kept) b.data.fill(RED);
    expect(pixelsOf(snap)).toEqual(before);
    for (const b of kept) expect(isShared(b)).toBe(false);
  });

  it("an array captured from a snapshot's cel keeps its pixels when the document is written", () => {
    const d = filled();
    const l = d.layers[0]!.id, f = d.frames[0]!.id;
    const captured = d.snapshot().peekCel(l, f)!.data;
    const before = captured.slice();
    stroke(d, RED);
    expect(captured).not.toBe(d.peekCel(l, f)!.data);
    expect(captured).toEqual(before);
  });

  it("serializeProject of a live document ignores writes through buffers kept from cel()", async () => {
    // Over the pool threshold and several cels, so the writes land while cels are still being compressed.
    const d = filled(1024, 512, 5, 2);
    const kept = d.layers.flatMap((l) => d.frames.map((f) => d.cel(l.id, f.id)));
    const before = pixelsOf(d);
    const saving = serializeProject(d);
    for (const b of kept) b.data.fill(RED);
    const back = await deserializeProject(await saving);
    // Counted, not diffed: a diff of 1 MiB arrays takes minutes.
    const changed = pixelsOf(back).filter((p, i) => Buffer.compare(Buffer.from(p!.buffer), Buffer.from(before[i]!.buffer)) !== 0);
    expect(changed.length).toBe(0);
  });
});

describe("releasing a copy-on-write snapshot", () => {
  it("stops counting it as a sharer at once, without waiting for garbage collection", () => {
    const d = filled(16, 16, 2);
    const live = d.peekCel(d.layers[0]!.id, d.frames[0]!.id)!;
    const one = d._sharedSnapshot();
    const two = d._sharedSnapshot();
    expect(isShared(live)).toBe(true);
    one._releaseShared();
    expect(isShared(live)).toBe(true); // `two` still shares
    two._releaseShared();
    expect(isShared(live)).toBe(false);
    // A write after the release copies nothing for them.
    const data = live.data;
    const twoCel = two.peekCel(d.layers[0]!.id, d.frames[0]!.id)!;
    stroke(d, RED);
    expect(live.data).toBe(data);
    expect(twoCel.data).toBe(data); // released: it was not given a copy (and must not be read)
  });

  it("is what the editor's getProject and Aseprite export do once they are done", async () => {
    const d = filled(64, 64, 2);
    const ws = { editor: { doc: d } } as unknown as Parameters<typeof projectBlob>[0];
    const live = d.layers.flatMap((l) => d.frames.map((f) => d.peekCel(l.id, f.id)!));
    const project = projectBlob(ws);
    expect(live.every((b) => isShared(b))).toBe(true);
    const back = await deserializeProject(await (await project).text());
    expect(pixelsOf(back)).toEqual(pixelsOf(d));
    expect(live.some((b) => isShared(b))).toBe(false);
    await exportImage(ws, { format: "aseprite" });
    expect(live.some((b) => isShared(b))).toBe(false);
  });

  it("a stroke refused by the host policy never shows its pixels to a snapshot the policy takes", () => {
    const d = filled();
    const committed = pixelsOf(d);
    let seen: PixelDocument | null = null;
    (d as unknown as { host: unknown }).host = {
      policy: { preflight: () => { seen = d._sharedSnapshot({ committed: true }); return "No"; } },
      bounds: new Map(),
    };
    const e = d.beginEdit(d.layers[0]!.id, d.frames[0]!.id, "Pencil");
    e.buffer.set(4, 4, RED);
    e.touch({ x: 4, y: 4, w: 1, h: 1 });
    expect(e.commit()).toBe(false);
    expect(pixelsOf(seen!)).toEqual(committed);
    expect(pixelsOf(d)).toEqual(committed);
  });
});
