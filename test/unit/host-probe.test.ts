/**
 * Feasibility probe (handoff section 1), run against the real Editor,
 * PixelDocument, history and HostController with a stand-in viewport. The
 * rendering half of the gate (source and display through one transform) is in
 * test/e2e/host.spec.ts.
 */
import { describe, expect, it } from "vitest";
import { SHADE, VARIANT, BODY, backData, bodyData, composeDisplay, frontData, harness, probePolicy, sessionInput, W } from "./host-fixture.js";
import { PixelBuffer, toHex, rgba } from "../../src/core/index.js";
import type { EditProposal } from "../../src/index.js";

const P = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5, button: 0, shift: false, alt: false, ctrl: false });

function setup() {
  const h = harness();
  const ids = h.ctl.load(sessionInput());
  h.ctl.setPolicy(probePolicy(ids));
  const A = (layer: string, frame: string) => ({ layerId: ids.layers[layer]!, frameId: ids.frames[frame]! });
  return { ...h, ids, A };
}

const at = (data: Uint8ClampedArray, w: number, x: number, y: number) => [...data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];

it("places a paste with transparent padding and refuses visible overhang at the same bounds", () => {
  const { ctl, editor } = harness();
  const ids = ctl.load({
    width: 4, height: 1, layers: [{ key: "art" }], frames: [{ key: "frame" }],
    cels: [{ layer: "art", frame: "frame", x: 1, y: 0, width: 2, height: 1, data: new Uint8ClampedArray(8) }],
    policy: { preset: "fixed-structure" },
  });
  const address = { layerId: ids.layers.art!, frameId: ids.frames.frame! };
  const paint = rgba(70, 40, 90, 128);
  const paste = new PixelBuffer(4, 1, Uint32Array.from([0x00123456, paint, paint, 0x00654321]));
  editor.paste(paste, { x: 0, y: 0 });
  expect(editor.floatingOverhangs).toBe(false);
  expect(editor.placeFloating()).toBe(true);
  expect(new Uint32Array(ctl.readCel(address)!.data.buffer)).toEqual(Uint32Array.from([paint, paint]));
  editor.undo();

  paste.data[0] = paint;
  editor.paste(paste, { x: 0, y: 0 });
  expect(editor.floatingOverhangs).toBe(true);
  expect(editor.placeFloating()).toBe(false);
  expect(editor.floating).not.toBeNull();
  editor.cancelFloating();
  expect(new Uint32Array(ctl.readCel(address)!.data.buffer)).toEqual(Uint32Array.from([0, 0]));
});

describe("probe 1: source and display", () => {
  it("ingests host keys and reads every cel back exactly, with its offset and size", () => {
    const { ctl, ids, A } = setup();
    expect(Object.keys(ids.layers)).toEqual(["back", "body", "front"]);
    expect(Object.keys(ids.frames)).toEqual(["walk-1", "walk-2", "standing"]);
    const front = ctl.readCel(A("front", "walk-1"))!;
    expect([front.x, front.y, front.width, front.height]).toEqual([13, 3, 4, 6]);
    expect([...front.data]).toEqual([...frontData()]);
    const back = ctl.readCel(A("back", "walk-2"))!;
    expect([back.x, back.y, back.width, back.height]).toEqual([2, 5, 5, 5]);
    expect([...back.data]).toEqual([...backData()]); // translucent row intact
    expect([...ctl.readCel(A("body", "walk-1"))!.data]).toEqual([...bodyData()]);
    expect(ctl.readCel(A("back", "standing"))!.status).toBe("unallocated");
    expect(ctl.readCel(A("body", "walk-1"))!.writable).toBe(false);
    expect(ctl.readCel(A("front", "walk-1"))!.writable).toBe(true);
  });

  it("two cels with identical pixels stay distinct addresses", () => {
    const { ctl, A } = setup();
    const r = ctl.execute({ type: "write", cels: [{ ...A("back", "walk-1"), x: 2, y: 5, width: 1, height: 1, data: new Uint8ClampedArray([1, 2, 3, 255]) }] });
    expect(r.ok).toBe(true);
    expect(at(ctl.readCel(A("back", "walk-1"))!.data, 5, 0, 0)).toEqual([1, 2, 3, 255]);
    expect([...ctl.readCel(A("back", "walk-2"))!.data]).toEqual([...backData()]);
  });

  it("display shows the variant; Source artwork picks and paints the exact source shade; undo/redo recompose", () => {
    const { ctl, editor, A } = setup();
    const display = { render: (f: string) => ({ width: W, height: 14, data: composeDisplay(ctl, f) }) };
    ctl.setDisplay(display);
    const shown = composeDisplay(ctl, A("front", "walk-1").frameId);
    expect(at(shown, W, 14, 4)).toEqual([...VARIANT]); // recolored
    expect(at(shown, W, 14, 7)).toEqual([...BODY]); // occluded
    // The display is read-only: painting is refused with no history change.
    const seq = ctl.getState().sequence;
    editor.setTool("pencil");
    editor.pointerDown(P(15, 4));
    editor.pointerUp(P(15, 4));
    expect(ctl.getState().sequence).toBe(seq);
    // Switch to Source artwork, pick the source shade, paint it.
    ctl.setDisplay(null);
    editor.setTool("picker");
    editor.pointerDown(P(14, 4));
    editor.pointerUp(P(14, 4));
    expect(toHex(editor.primary)).toBe("#3366cc");
    editor.setTool("pencil");
    editor.pointerDown(P(15, 4));
    editor.pointerUp(P(15, 4));
    const saved = ctl.capture();
    const front = saved.cels.find((c) => c.address.layerId === A("front", "walk-1").layerId && c.address.frameId === A("front", "walk-1").frameId)!;
    expect(at(front.data, 4, 2, 1)).toEqual([...SHADE]); // exact source shade in the saved source
    expect(at(composeDisplay(ctl, A("front", "walk-1").frameId), W, 15, 4)).toEqual([...VARIANT]); // refreshed display shows the variant
    ctl.undo();
    expect(at(composeDisplay(ctl, A("front", "walk-1").frameId), W, 15, 4)).toEqual([0, 0, 0, 0]);
    ctl.redo();
    expect(at(composeDisplay(ctl, A("front", "walk-1").frameId), W, 15, 4)).toEqual([...VARIANT]);
  });

  it("edits reflected native cels in one canonical history across both presentations", () => {
    const { ctl, editor, ids, A } = setup();
    const address = A("front", "walk-1");
    const other = A("front", "walk-2");
    const original = ctl.readCel(address)!.data;
    const paint = [200, 40, 120, 255] as const;
    const sourcePixel = (x: number, y: number) => at(ctl.readCel(address)!.data, 4, x, y);
    const livePixel = (x: number, y: number) => at(ctl.readDisplayCel(address)!.data, 4, x, y);
    const display = {
      render: (frameId: string) => ({ width: W, height: 14, data: composeDisplay(ctl, frameId) }),
    };
    let reflected = true;
    ctl.setDisplay({
      ...display,
      editable: (target) => target.layerId === address.layerId
        ? target.frameId === address.frameId && reflected ? { reflectX: { x: 13, width: 4 } } : {}
        : null,
    });
    editor.setTool("pencil");
    editor.setPrimary(rgba(...paint));
    editor.updateSettings({ pixelPerfect: false });
    editor.pointerDown(P(12, 3)); // one column past the native rectangle
    editor.pointerMove(P(13, 3)); // displayed left edge maps to source right edge
    expect(livePixel(3, 0)).toEqual([...paint]);
    expect(sourcePixel(3, 0)).toEqual([0, 0, 0, 0]);
    ctl.readDisplayCel(address)!.data.fill(0);
    expect(livePixel(3, 0)).toEqual([...paint]);
    expect(editor.doc.peekCel(address.layerId, address.frameId)!.get(17, 3)).toBe(0);
    editor.pointerUp(P(13, 3));
    expect(sourcePixel(3, 0)).toEqual([...paint]);

    editor.setTool("picker");
    editor.setPrimary(0);
    editor.pointerDown(P(13, 3));
    editor.pointerUp();
    expect(editor.primary).toBe(rgba(...paint));

    editor.setTool("eraser");
    editor.pointerDown(P(13, 3));
    editor.pointerUp();
    expect(sourcePixel(3, 0)).toEqual([0, 0, 0, 0]);
    ctl.undo();
    expect(sourcePixel(3, 0)).toEqual([...paint]);

    ctl.setPolicy({ ...probePolicy(ids), moveGroup: undefined });
    editor.setTool("move");
    editor.pointerDown(P(13, 3));
    editor.pointerMove(P(16, 3)); // visual right, clipped to one source pixel left
    expect(livePixel(2, 0)).toEqual([...paint]);
    expect(sourcePixel(3, 0)).toEqual([...paint]);
    editor.pointerUp();
    expect(sourcePixel(2, 0)).toEqual([...paint]);
    editor.nudge(-1, 0); // visual left, one source pixel right
    expect(sourcePixel(3, 0)).toEqual([...paint]);

    editor.setTool("pencil");
    editor.pointerDown(P(14, 3));
    expect(livePixel(2, 0)).toEqual([...paint]);
    ctl.setTarget(other); // the old reflected stroke cannot finish on the next target
    editor.pointerUp();
    expect(sourcePixel(2, 0)).toEqual([0, 0, 0, 0]);
    editor.pointerDown(P(13, 3)); // identity display for this frame
    editor.pointerUp();
    expect(at(ctl.readCel(other)!.data, 4, 0, 0)).toEqual([...paint]);
    expect(at(ctl.readCel(other)!.data, 4, 3, 0)).toEqual([0, 0, 0, 0]);

    reflected = false;
    ctl.setTarget(address);
    ctl.undo(); // undo the identity-facing edit on the other frame
    ctl.undo(); // undo the keyboard move in the reflected view
    expect(sourcePixel(2, 0)).toEqual([...paint]);
    ctl.undo(); // undo the reflected drag
    expect(sourcePixel(3, 0)).toEqual([...paint]);
    ctl.undo(); // undo the reflected paint
    expect(ctl.readCel(address)!.data).toEqual(original);
    ctl.redo();
    expect(sourcePixel(3, 0)).toEqual([...paint]);
  });

  it("painting stays inside the cel's native boundary", () => {
    const { ctl, editor, A } = setup();
    editor.setPrimary(rgba(9, 9, 9));
    editor.updateSettings({ pixelPerfect: false });
    editor.setTool("pencil");
    editor.pointerDown(P(15, 1)); // above the front part's boundary (y < 3)
    editor.pointerMove(P(15, 4)); // into it
    editor.pointerUp(P(15, 4));
    const front = ctl.readCel(A("front", "walk-1"))!;
    expect(at(front.data, 4, 2, 0)).toEqual([9, 9, 9, 255]);
    expect(at(front.data, 4, 2, 1)).toEqual([9, 9, 9, 255]);
    expect(editor.doc.peekCel(A("front", "walk-1").layerId, A("front", "walk-1").frameId)!.get(15, 1)).toBe(0);
  });

  it("refuses disallowed paint on pointer down before the canvas sees a preview", async () => {
    const { ctl, editor, ids, A, events, flush } = setup();
    const address = A("front", "walk-1");
    const check = (proposal: EditProposal) => {
      const cel = proposal.readProposed(address);
      if (cel && at(cel.data, cel.width, 2, 1)[0] === 250) return "Choose an approved shade.";
    };
    ctl.setPolicy({ ...probePolicy(ids), previewPaint: check, preflight: check });
    const seen: number[] = [];
    editor.events.on("pixels", () => seen.push(editor.doc.peekCel(address.layerId, address.frameId)!.get(15, 4)));
    editor.setSecondary(rgba(250, 0, 0));
    const input = { ...P(15, 4), button: 2 };
    editor.pointerDown(input);
    expect(editor.stroking).toBe(false);
    expect(seen).toEqual([]);
    expect(editor.doc.peekCel(address.layerId, address.frameId)!.get(15, 4)).toBe(0);
    await flush();
    expect(events.filter((e) => e.type === "refused").map((e) => e.reason.message)).toEqual(["Choose an approved shade."]);
    editor.pointerUp(input);
    expect(editor.doc.history.size).toBe(0);
  });

  it("keeps the last allowed erase preview if a later update would empty the cel", async () => {
    const { ctl, editor, A, events, flush } = setup();
    const address = A("front", "walk-1");
    const data = new Uint8ClampedArray(frontData().length);
    data.set(SHADE, (1 * 4 + 1) * 4);
    data.set(SHADE, (1 * 4 + 2) * 4);
    ctl.execute({ type: "write", cels: [{ ...address, x: 13, y: 3, width: 4, height: 6, data }] });
    const check = (proposal: EditProposal) => {
      const cel = proposal.readProposed(address);
      if (cel && !cel.data.some((byte, index) => index % 4 === 3 && byte > 0)) return "Keep at least one pixel.";
    };
    ctl.setPolicy({ previewPaint: check, preflight: check });
    editor.setTool("eraser");
    editor.pointerDown(P(14, 4));
    editor.pointerMove(P(15, 4));
    const buffer = editor.doc.peekCel(address.layerId, address.frameId)!;
    expect(buffer.get(14, 4)).toBe(0);
    expect(buffer.get(15, 4)).toBe(rgba(...SHADE));
    editor.pointerUp(P(15, 4));
    expect(at(ctl.readCel(address)!.data, 4, 1, 1)).toEqual([0, 0, 0, 0]);
    expect(at(ctl.readCel(address)!.data, 4, 2, 1)).toEqual([...SHADE]);
    await flush();
    expect(events.filter((e) => e.type === "refused").map((e) => e.reason.message)).toEqual(["Keep at least one pixel."]);
    ctl.undo();
    expect(ctl.readCel(address)!.data).toEqual(data);
    editor.pointerDown(P(14, 4));
    editor.cancelStroke();
    expect(ctl.readCel(address)!.data).toEqual(data);
  });

  it("retains full mirrored preview bounds and rolls back on host refusal", () => {
    const { ctl, editor } = harness();
    ctl.load({ width: 64, height: 64, layers: [{ key: "art" }], frames: [{ key: "frame" }] });
    ctl.setPolicy({ preflight: () => "Refused" });
    const rects: unknown[] = [];
    editor.doc.subscribe(c => { if (c.type === "pixels") rects.push(c.rect); });
    editor.setTool("shape");
    editor.updateSettings({ shapeKind: "ellipse", mirrorX: true });
    editor.pointerDown(P(28, 28));
    editor.pointerMove(P(32, 32));
    expect(rects.at(-1)).toEqual({ x: 0, y: 0, w: 64, h: 64 });
    editor.pointerUp(P(32, 32));
    expect(editor.doc.history.size).toBe(0);
    expect(editor.doc.cel(editor.activeLayerId, editor.activeFrameId).isEmpty()).toBe(true);
  });

  it("lets a shape return to an allowed endpoint after a refused preview", () => {
    const { ctl, editor, A } = setup();
    const address = A("front", "walk-1");
    const paint = rgba(250, 0, 0);
    const check = (proposal: EditProposal) => {
      const cel = proposal.readProposed(address);
      if (cel && at(cel.data, cel.width, 3, 2)[0] === 250) return "This pixel is reserved.";
    };
    ctl.setPolicy({ previewPaint: check, preflight: check });
    editor.setPrimary(paint);
    editor.setTool("shape");
    editor.updateSettings({ shapeKind: "line", size: 1 });
    const live = editor.doc.peekCel(address.layerId, address.frameId)!;
    editor.pointerDown(P(13, 5));
    editor.pointerMove(P(16, 5));
    expect(live.get(16, 5)).not.toBe(paint);
    editor.pointerMove(P(15, 5));
    expect(live.get(15, 5)).toBe(paint);
    editor.pointerUp(P(15, 5));
    expect(at(ctl.readCel(address)!.data, 4, 2, 2)).toEqual([250, 0, 0, 255]);
    expect(editor.doc.history.size).toBe(1);
  });
});

describe("probe 2: Move of offset parts", () => {
  it("translates a front/back pair by one pixel and round-trips native RGBA with offsets intact", async () => {
    const { ctl, A, flush, events } = setup();
    const before = ctl.readCel(A("body", "walk-1"))!.data.slice();
    const r = ctl.execute({ type: "translate", cels: [A("front", "walk-1"), A("back", "walk-1")], dx: 0, dy: 1 });
    expect(r.ok && r.changed).toBe(true);
    const front = ctl.readCel(A("front", "walk-1"))!;
    const back = ctl.readCel(A("back", "walk-1"))!;
    expect([front.x, front.y, front.width, front.height, back.x, back.y, back.width, back.height]).toEqual([13, 3, 4, 6, 2, 5, 5, 5]);
    const f0 = frontData();
    for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) {
      expect(at(front.data, 4, x, y)).toEqual(y === 0 ? [0, 0, 0, 0] : at(f0, 4, x, y - 1));
    }
    expect([...ctl.readCel(A("body", "walk-1"))!.data]).toEqual([...before]);
    expect([...ctl.readCel(A("back", "walk-2"))!.data]).toEqual([...backData()]); // the other frame is untouched
    await flush();
    const commits = events.filter((e) => e.type === "commit");
    expect(commits).toHaveLength(1);
    expect(commits[0]!.type === "commit" && commits[0]!.changes.length).toBe(2);
  });

  it("refuses, as a whole, a move that fits the document but clips one native part", async () => {
    const { ctl, A, flush, events, editor } = setup();
    const snap = ctl.capture();
    const seq = ctl.getState().sequence;
    const r = ctl.execute({ type: "translate", cels: [A("back", "walk-1"), A("front", "walk-1")], dx: 1, dy: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason.code).toBe("clipped");
      expect(r.reason.address).toEqual(A("front", "walk-1"));
    }
    expect(ctl.getState().sequence).toBe(seq);
    expect(editor.doc.history.size).toBe(0);
    const now = ctl.capture();
    expect(now.cels.map((c) => [...c.data].join())).toEqual(snap.cels.map((c) => [...c.data].join()));
    await flush();
    expect(events.some((e) => e.type === "commit")).toBe(false);
    expect(events.some((e) => e.type === "refused")).toBe(true);
  });

  it("dragging beyond the edge and back before release loses no pixels", () => {
    const { ctl, editor, A } = setup();
    editor.setTool("move");
    editor.pointerDown(P(14, 5));
    editor.pointerMove(P(19, 5)); // the front part is already at its right edge
    editor.pointerMove(P(14, 9));
    editor.pointerMove(P(14, 6)); // back inside: one pixel down
    editor.pointerUp(P(14, 6));
    const front = ctl.readCel(A("front", "walk-1"))!;
    const f0 = frontData();
    for (let y = 1; y < 6; y++) for (let x = 0; x < 4; x++) expect(at(front.data, 4, x, y)).toEqual(at(f0, 4, x, y - 1));
    const back = ctl.readCel(A("back", "walk-1"))!;
    expect(at(back.data, 5, 0, 2)).toEqual(at(backData(), 5, 0, 1)); // the pair moved together
    expect(editor.doc.history.size).toBe(1);
  });

  it("clamps a drag at the shared edge before preview and commits the fitting axis", async () => {
    const { ctl, editor, A, events, flush } = setup();
    editor.setTool("move");
    editor.pointerDown(P(14, 5));
    editor.pointerMove(P(16, 5));
    const front = A("front", "walk-1");
    const back = A("back", "walk-1");
    expect(editor.doc.peekCel(front.layerId, front.frameId)!.get(16, 5)).toBe(rgba(255, 255, 255));
    expect(editor.doc.peekCel(back.layerId, back.frameId)!.get(2, 6)).toBe(rgba(10, 200, 30, 128));
    editor.pointerUp(P(16, 8));
    expect(at(ctl.readCel(front)!.data, 4, 3, 3)).toEqual([255, 255, 255, 255]);
    expect(at(ctl.readCel(back)!.data, 5, 0, 2)).toEqual([10, 200, 30, 128]);
    expect(editor.doc.history.size).toBe(1);
    await flush();
    expect(events.some((e) => e.type === "refused")).toBe(false);
    expect(events.filter((e) => e.type === "commit")).toHaveLength(1);
  });

  it("clamps an accelerated nudge and leaves repeated nudges at the edge quiet", async () => {
    const { ctl, editor, A, events, flush } = setup();
    editor.setTool("move");
    editor.nudge(0, 8);
    expect(at(ctl.readCel(A("front", "walk-1"))!.data, 4, 3, 3)).toEqual([255, 255, 255, 255]);
    expect(at(ctl.readCel(A("back", "walk-1"))!.data, 5, 0, 2)).toEqual([10, 200, 30, 128]);
    editor.nudge(0, 1);
    editor.nudge(1, 0);
    editor.nudge(1, 0);
    expect(editor.doc.history.size).toBe(1);
    await flush();
    expect(events.some((e) => e.type === "refused")).toBe(false);
  });
});

describe("probe 3: one timeline across tools", () => {
  it("undoes and redoes a cel move, a stroke and a guide move in chronological order", () => {
    const { ctl, editor, A, ids } = setup();
    const ref = ctl.readCel(A("body", "standing"))!.data.slice();
    // 1. Move one cel (keyboard nudge with the Move tool moves the group).
    editor.setTool("move");
    editor.nudge(0, 1);
    const afterMove = ctl.readCel(A("front", "walk-1"))!.data.slice();
    // 2. Paint another cel.
    ctl.setTarget(A("back", "walk-2"));
    editor.setTool("pencil");
    editor.setPrimary(rgba(250, 0, 0));
    editor.pointerDown(P(6, 9));
    editor.pointerUp(P(6, 9));
    const afterPaint = ctl.readCel(A("back", "walk-2"))!.data.slice();
    // 3. Move a marker on the protected reference.
    const view = ctl.saveView();
    ctl.setTarget(A("body", "standing"));
    const guides = ctl.getDraft("guides") as Array<{ id: string; x: number; y: number }>;
    const moved = guides.map((g) => (g.id === "hip" ? { ...g, x: g.x + 0.25 } : g));
    expect(ctl.execute({ type: "draft", label: "Move guide Hip", set: { guides: moved } }).ok).toBe(true);
    ctl.restoreView(view);
    expect(ctl.getState().target).toEqual(A("back", "walk-2"));
    expect(editor.doc.history.undoLabel).toBe("Move guide Hip");

    ctl.undo();
    expect((ctl.getDraft("guides") as typeof guides)[0]!.x).toBe(9.5);
    expect([...ctl.readCel(A("back", "walk-2"))!.data]).toEqual([...afterPaint]);
    ctl.undo();
    expect([...ctl.readCel(A("back", "walk-2"))!.data]).toEqual([...backData()]);
    expect([...ctl.readCel(A("front", "walk-1"))!.data]).toEqual([...afterMove]);
    ctl.undo();
    expect([...ctl.readCel(A("front", "walk-1"))!.data]).toEqual([...frontData()]);
    ctl.redo();
    ctl.redo();
    ctl.redo();
    expect((ctl.getDraft("guides") as typeof guides)[0]!.x).toBe(9.75);
    expect([...ctl.readCel(A("back", "walk-2"))!.data]).toEqual([...afterPaint]);
    expect([...ctl.readCel(A("front", "walk-1"))!.data]).toEqual([...afterMove]);
    expect([...ctl.readCel(A("body", "standing"))!.data]).toEqual([...ref]);
    expect(ids.sessionId).toBe(ctl.getState().sessionId);
  });

  it("playback and reference visits restore the edit target, view and mapping", () => {
    const { ctl, editor, viewport, A, ids } = setup();
    ctl.setTarget(A("front", "walk-2"));
    viewport.zoom = 16;
    viewport.panX = -40;
    ctl.play();
    editor.setPlayFrame(A("front", "standing").frameId);
    expect(ctl.getState().displayFrameId).toBe(ids.frames.standing);
    expect(ctl.getState().target).toEqual(A("front", "walk-2")); // the edit cursor did not move
    ctl.pause();
    expect(ctl.getState().displayFrameId).toBe(ids.frames["walk-2"]);
    const view = ctl.saveView();
    ctl.setTarget(A("body", "standing"));
    viewport.zoom = 4;
    ctl.restoreView(view);
    expect(ctl.getState().target).toEqual(A("front", "walk-2"));
    expect([viewport.zoom, viewport.panX]).toEqual([16, -40]);
    expect(ctl.mapping()).toEqual(ids);
  });
});
