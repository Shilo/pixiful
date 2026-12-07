/** Host controller contract: identity, history, save tokens, policy, validation and events. */
import { describe, expect, it } from "vitest";
import { harness, probePolicy, sessionInput, frontData, backData, rgbaBlock } from "./host-fixture.js";
import { History, PixelDocument, rgba } from "../../src/core/index.js";
import { EditRefusedError } from "../../src/errors.js";

const P = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5, button: 0, shift: false, alt: false, ctrl: false });

function setup(policy = true) {
  const h = harness();
  const ids = h.ctl.load(sessionInput());
  if (policy) h.ctl.setPolicy(probePolicy(ids));
  const A = (layer: string, frame: string) => ({ layerId: ids.layers[layer]!, frameId: ids.frames[frame]! });
  const px = (x: number, y: number) => ({ ...A("front", "walk-1"), x, y, width: 1, height: 1, data: new Uint8ClampedArray([x, y, 7, 255]) });
  return { ...h, ids, A, px };
}

describe("revision identity", () => {
  it("undo to a saved point is clean; a branch at the same depth gets a new token", () => {
    const { ctl, px } = setup();
    ctl.execute({ type: "write", cels: [px(13, 3)] });
    const saved = ctl.capture();
    expect(ctl.acknowledgeSaved(saved.token)).toEqual({ status: "saved", dirty: false });
    ctl.execute({ type: "write", cels: [px(14, 3)] });
    const branchA = ctl.getState().token;
    expect(ctl.getState().dirty).toBe(true);
    ctl.undo();
    expect(ctl.getState().dirty).toBe(false);
    expect(ctl.sameState(ctl.getState().token, saved.token)).toBe(true);
    ctl.execute({ type: "write", cels: [px(15, 3)] }); // different content, same stack depth
    expect(ctl.sameState(ctl.getState().token, branchA)).toBe(false);
    expect(ctl.getState().dirty).toBe(true);
  });

  it("trimmed and cleared history never reuse an identity for different content", () => {
    const h = new History({ maxEntries: 2 });
    const cmd = () => ({ label: "x", bytes: 1, undo() {}, redo() {} });
    expect(h.revision).toBe(0);
    h.push(cmd());
    h.push(cmd());
    h.push(cmd()); // drops the oldest
    const seen = new Set([0]);
    h.undo();
    h.undo();
    expect(seen.has(h.revision)).toBe(false); // the bottom state is not "as opened" any more
    seen.add(h.revision);
    h.clear();
    expect(seen.has(h.revision)).toBe(false);
    const big = new History({ maxBytes: 10 });
    big.push({ label: "huge", bytes: 100, undo() {}, redo() {} });
    expect(big.revision).not.toBe(0);
    expect(big.canUndo).toBe(false);
  });

  it("a failing undo leaves the cursor and content where they were", () => {
    const d = new PixelDocument({ width: 4, height: 4 });
    let n = 0;
    d.history.push({ label: "ok", bytes: 1, undo: () => n--, redo: () => n++ });
    n = 1;
    d.history.push({ label: "bad", bytes: 1, undo: () => { throw new Error("boom"); }, redo: () => {} });
    const rev = d.history.revision;
    expect(() => d.history.undo()).toThrow("boom");
    expect(d.history.revision).toBe(rev);
    expect(d.history.undoLabel).toBe("bad");
    expect(n).toBe(1);
  });
});

describe("save and acknowledgement", () => {
  it("acknowledges exactly the captured state while newer work stays dirty", () => {
    const { ctl, px } = setup();
    ctl.execute({ type: "write", cels: [px(13, 3)] });
    const s1 = ctl.capture();
    ctl.execute({ type: "write", cels: [px(14, 3)] }); // edit during the async save
    expect(ctl.acknowledgeSaved(s1.token)).toEqual({ status: "saved", dirty: true });
    ctl.undo();
    expect(ctl.getState().dirty).toBe(false);
    ctl.undo(); // undo after save makes it dirty again
    expect(ctl.getState().dirty).toBe(true);
  });

  it("an older acknowledgement arriving after a newer one is superseded", () => {
    const { ctl, px } = setup();
    ctl.execute({ type: "write", cels: [px(13, 3)] });
    const old = ctl.capture();
    ctl.execute({ type: "write", cels: [px(14, 3)] });
    const newer = ctl.capture();
    expect(ctl.acknowledgeSaved(newer.token).status).toBe("saved");
    expect(ctl.acknowledgeSaved(old.token)).toEqual({ status: "superseded", dirty: false });
    expect(ctl.getState().dirty).toBe(false);
  });

  it("failure keeps the work dirty; a retry acknowledges the new capture", () => {
    const { ctl, px } = setup();
    ctl.execute({ type: "write", cels: [px(13, 3)] });
    ctl.capture(); // host save failed: never acknowledged
    expect(ctl.getState().dirty).toBe(true);
    const retry = ctl.capture();
    expect(ctl.acknowledgeSaved(retry.token).status).toBe("saved");
    expect(ctl.getState().dirty).toBe(false);
  });

  it("a token cannot acknowledge or write to a replaced document", () => {
    const { ctl, px } = setup();
    ctl.execute({ type: "write", cels: [px(13, 3)] });
    const old = ctl.capture();
    const oldAddress = px(13, 4);
    ctl.load(sessionInput());
    expect(ctl.acknowledgeSaved(old.token).status).toBe("stale-session");
    const r = ctl.execute({ type: "write", cels: [oldAddress] });
    expect(!r.ok && r.reason.code).toBe("unknown-address");
    const r2 = ctl.execute({ type: "draft", label: "x", set: { a: 1 } }, old.token);
    expect(!r2.ok && r2.reason.code).toBe("stale");
    expect(ctl.acknowledgeSaved({} as never).status).toBe("invalid");
  });

  it("the capture is a detached copy of committed pixels and drafts at one state", () => {
    const { ctl, editor, A } = setup();
    const snap = ctl.capture();
    // A stroke in progress is not part of a capture.
    editor.setTool("pencil");
    editor.setPrimary(rgba(1, 2, 3));
    editor.pointerDown(P(15, 4));
    const mid = ctl.capture();
    editor.pointerUp(P(15, 4));
    const front = (s: typeof snap) => s.cels.find((c) => c.address.layerId === A("front", "walk-1").layerId && c.address.frameId === A("front", "walk-1").frameId)!;
    expect([...front(mid).data]).toEqual([...front(snap).data]);
    expect(() => ((snap.drafts.guides as Array<{ x: number }>)[0]!.x = 1)).toThrow();
    front(snap).data[0] = 99; // mutating the copy never reaches the document
    expect(ctl.readCel(A("front", "walk-1"))!.data[0]).toBe(0);
  });
});

describe("policy at every boundary", () => {
  it("fixed structure refuses layer, frame, timing and canvas changes with no history", () => {
    const { ctl, editor } = setup();
    const seq = ctl.getState().sequence;
    expect(() => editor.addLayer()).toThrow(EditRefusedError);
    expect(() => editor.addFrame(true)).toThrow(EditRefusedError);
    expect(() => editor.doc.removeFrame(editor.activeFrameId)).toThrow(EditRefusedError);
    expect(() => editor.doc.setFrameDuration(editor.activeFrameId, 300)).toThrow(EditRefusedError);
    expect(() => editor.doc.resize(40, 40)).toThrow(EditRefusedError);
    expect(() => editor.doc.mergeDown(editor.activeLayerId)).toThrow(EditRefusedError);
    // A refused crop keeps the selection instead of dropping it silently.
    editor.selectAll();
    const selection = editor.selection;
    expect(selection).not.toBeNull();
    expect(() => editor.cropToSelection()).toThrow(EditRefusedError);
    expect(editor.selection).toBe(selection);
    editor.deselect();
    expect(ctl.getState().sequence).toBe(seq);
    expect(editor.doc.layers.length).toBe(3);
    expect(ctl.getState().capabilities.layers).toBe(false);
    expect(ctl.getState().capabilities.palette).toBe(true);
  });

  it("protected cels refuse pointer, keyboard nudge, delete, paste and controller writes", async () => {
    const { ctl, editor, A, flush, events } = setup();
    ctl.setTarget(A("body", "walk-1"));
    editor.setTool("pencil");
    editor.pointerDown(P(8, 5));
    editor.pointerUp(P(8, 5));
    editor.setTool("move");
    editor.nudge(1, 0);
    editor.selectAll();
    editor.deleteSelection();
    editor.deselect();
    editor.paste(editor.doc.cel(A("front", "walk-1").layerId, A("front", "walk-1").frameId).clone());
    const w = ctl.execute({ type: "write", cels: [{ ...A("body", "walk-1"), x: 8, y: 5, width: 1, height: 1, data: new Uint8ClampedArray(4) }] });
    expect(!w.ok && w.reason.code).toBe("cel-protected");
    expect(editor.doc.history.size).toBe(0);
    await flush();
    expect(events.filter((e) => e.type === "refused").length).toBeGreaterThanOrEqual(4);
    expect(events.some((e) => e.type === "commit")).toBe(false);
  });

  it("disallowed tools are refused from the controller and the editor", () => {
    const { ctl, editor } = setup();
    expect(() => ctl.setTool("fill")).toThrow(EditRefusedError);
    expect(editor.setTool("fill")).toBe(false);
    expect(ctl.getState().tool).not.toBe("fill");
  });

  it("paste can be turned off, and preflight sees the addressed proposal before history", () => {
    const { ctl, editor, ids, A } = setup(false);
    const seen: string[] = [];
    ctl.setPolicy({
      capabilities: { paste: false },
      preflight: (p) => {
        seen.push(`${p.label}:${p.changes.map((c) => c.kind).join()}`);
        return p.label === "Draw" ? "Drawing is paused by the app." : true;
      },
    });
    editor.paste(editor.doc.cel(A("front", "walk-1").layerId, A("front", "walk-1").frameId).clone());
    expect(editor.floating).toBeNull();
    editor.setTool("pencil");
    editor.pointerDown(P(15, 4));
    editor.pointerUp(P(15, 4));
    expect(seen).toEqual(["Draw:pixels"]);
    expect(editor.doc.history.size).toBe(0);
    expect([...ctl.readCel(A("front", "walk-1"))!.data]).toEqual([...frontData()]);
    expect(ids.layers.front).toBeTruthy();
  });
});

describe("command validation", () => {
  it("rejects duplicates, bad shapes, out-of-bounds writes and over-budget changes without changing anything", () => {
    const { ctl, A, editor } = setup();
    const bad = [
      ctl.execute({ type: "translate", cels: [A("front", "walk-1"), A("front", "walk-1")], dx: 0, dy: 1 }),
      ctl.execute({ type: "translate", cels: [A("front", "walk-1")], dx: 0.5, dy: 0 }),
      ctl.execute({ type: "write", cels: [{ ...A("front", "walk-1"), x: 13, y: 3, width: 2, height: 2, data: new Uint8ClampedArray(4) }] }),
      ctl.execute({ type: "write", cels: [{ ...A("front", "walk-1"), x: 12, y: 3, width: 1, height: 1, data: new Uint8ClampedArray(4) }] }),
      ctl.execute({ type: "write", cels: [{ layerId: "nope", frameId: "nope", x: 0, y: 0, width: 1, height: 1, data: new Uint8ClampedArray(4) }] }),
      ctl.execute({ type: "draft", label: "", set: { a: 1 } }),
      ctl.execute({ type: "draft", label: "x", set: { a: () => 1 } }),
      ctl.execute({ type: "nope" } as never),
    ];
    expect(bad.map((r) => (r.ok ? "ok" : r.reason.code))).toEqual([
      "duplicate-address", "invalid-input", "invalid-input", "out-of-bounds", "unknown-address", "invalid-input", "invalid-input", "invalid-input",
    ]);
    expect(editor.doc.history.size).toBe(0);
    const small = harness();
    small.ctl.load({ width: 8, height: 8, layers: [{ key: "a" }], frames: [{ key: "1" }] });
    (small.editor.doc as unknown as { history: History }).history = new History({ maxBytes: 64 });
    const r = small.ctl.execute({ type: "draft", label: "big", set: { blob: "x".repeat(1000) } });
    expect(!r.ok && r.reason.code).toBe("budget");
  });

  it("a no-op changes nothing and records nothing", async () => {
    const { ctl, A, flush, events } = setup();
    const r = ctl.execute({ type: "translate", cels: [A("front", "walk-1")], dx: 0, dy: 0 });
    expect(r.ok && r.changed).toBe(false);
    const g = ctl.getDraft("guides");
    expect(ctl.execute({ type: "draft", label: "same", set: { guides: g } }).ok).toBe(true);
    await flush();
    expect(events.some((e) => e.type === "commit")).toBe(false);
  });

  it("translates hidden RGB and keeps native preflight copies detached from each other and history", () => {
    const { ctl } = harness();
    const hidden = [19, 37, 52, 0];
    const opaque = [25, 50, 75, 255];
    const nativeData = (x: number, y: number, clippedHidden: boolean) => rgbaBlock(6, 4, (px, py) => {
      if (px === x && py === y) return hidden;
      if (px === x + 1 && py === y) return opaque;
      if (clippedHidden && px === 5 && py === 3) return hidden;
      return null;
    });
    const before = [nativeData(0, 0, true), nativeData(1, 1, false)];
    const after = [nativeData(1, 0, false), nativeData(2, 1, false)];
    const ids = ctl.load({
      width: 12,
      height: 9,
      layers: [{ key: "gear" }],
      frames: [{ key: "a" }, { key: "b" }, { key: "empty" }],
      cels: before.map((data, index) => ({ layer: "gear", frame: index ? "b" : "a", x: 3, y: 2, width: 6, height: 4, data })),
    });
    const targets = ["a", "b", "empty"].map((key) => ({ layerId: ids.layers.gear!, frameId: ids.frames[key]! }));
    const retained: Uint8ClampedArray[] = [];
    ctl.setPolicy({
      preflight(proposal) {
        expect(proposal.changes).toHaveLength(2);
        expect(proposal.readProposed(targets[2]!)).toBeUndefined();
        for (const [index, address] of targets.slice(0, 2).entries()) {
          const first = proposal.readProposed(address)!;
          expect(first).toEqual({ x: 3, y: 2, width: 6, height: 4, data: after[index] });
          first.data.fill(255);
          const second = proposal.readProposed(address)!;
          expect(second.data).toEqual(after[index]);
          retained.push(second.data);
        }
      },
    });

    const read = () => targets.slice(0, 2).map((address) => ctl.readCel(address)!.data);
    expect(ctl.execute({ type: "translate", cels: targets, dx: 1, dy: 0 })).toMatchObject({ ok: true, changed: true });
    expect(read()).toEqual(after);
    expect(ctl.readCel(targets[2]!)!.status).toBe("unallocated");
    ctl.undo();
    expect(read()).toEqual(before);
    expect(retained).toEqual(after);
    retained.forEach((data) => data.fill(255));
    ctl.redo();
    expect(read()).toEqual(after);
  });

  it("a transaction is one undo step, all or nothing", () => {
    const { ctl, A, editor } = setup();
    const ok = ctl.execute({
      type: "transaction",
      label: "Move part and guide",
      commands: [
        { type: "translate", cels: [A("front", "walk-1")], dx: 0, dy: 1 },
        { type: "draft", label: "guide", set: { note: "moved" } },
      ],
    });
    expect(ok.ok).toBe(true);
    expect(editor.doc.history.size).toBe(1);
    expect(editor.doc.history.undoLabel).toBe("Move part and guide");
    const before = ctl.capture();
    const fail = ctl.execute({
      type: "transaction",
      label: "Half",
      commands: [
        { type: "draft", label: "x", set: { note: "again" } },
        { type: "translate", cels: [A("front", "walk-1")], dx: 5, dy: 0 }, // clips
      ],
    });
    expect(!fail.ok && fail.reason.code).toBe("clipped");
    expect(ctl.getDraft("note")).toBe("moved");
    expect(editor.doc.history.size).toBe(1);
    expect(ctl.capture().cels.map((c) => [...c.data].join())).toEqual(before.cels.map((c) => [...c.data].join()));
    ctl.undo();
    expect(ctl.getDraft("note")).toBeUndefined();
    expect([...ctl.readCel(A("front", "walk-1"))!.data]).toEqual([...frontData()]);
  });

  it("history eviction drops the oldest steps and invalidates redo on a branch", () => {
    const h = harness();
    h.ctl.load({ width: 8, height: 8, layers: [{ key: "a" }], frames: [{ key: "1" }] });
    const d = h.editor.doc;
    const addr = { layerId: d.layers[0]!.id, frameId: d.frames[0]!.id };
    for (let i = 0; i < 5; i++) h.ctl.execute({ type: "draft", label: `n${i}`, set: { n: i } });
    expect(d.history.size).toBe(5);
    h.ctl.undo();
    h.ctl.execute({ type: "write", cels: [{ ...addr, x: 0, y: 0, width: 1, height: 1, data: new Uint8ClampedArray([1, 1, 1, 255]) }] });
    expect(h.ctl.getState().canRedo).toBe(false);
  });
});

describe("session load and identity", () => {
  it("validates keys before replacing anything", () => {
    const { ctl, ids } = setup();
    const keep = ctl.getState().sessionId;
    const tries = [
      { ...sessionInput(), layers: [{ key: "a" }, { key: "a" }] },
      { ...sessionInput(), frames: [] },
      { ...sessionInput(), cels: [{ layer: "ghost", frame: "walk-1", width: 1, height: 1 }] },
      { ...sessionInput(), cels: [{ layer: "back", frame: "walk-1", x: 19, y: 0, width: 4, height: 1 }] },
      { ...sessionInput(), cels: [{ layer: "back", frame: "walk-1", width: 2, height: 2, data: new Uint8Array(3) }] },
      { ...sessionInput(), cels: [{ layer: "back", frame: "walk-1", width: 1, height: 1 }, { layer: "back", frame: "walk-1", width: 1, height: 1 }] },
    ];
    const codes = tries.map((t) => {
      try {
        ctl.load(t as never);
        return "loaded";
      } catch (e) {
        return (e as EditRefusedError).reason.code;
      }
    });
    expect(codes).toEqual(["duplicate-address", "invalid-input", "unknown-address", "out-of-bounds", "invalid-input", "duplicate-address"]);
    expect(ctl.getState().sessionId).toBe(keep);
    expect(ctl.mapping()).toEqual(ids);
  });

  it("runtime ids survive reorder; edits address the right cel when contents coincide", () => {
    const { ctl, A, editor, ids } = setup(false);
    editor.doc.moveLayer(ids.layers.front!, 0);
    expect(ctl.mapping()).toEqual(ids);
    const r = ctl.execute({ type: "write", cels: [{ ...A("back", "walk-2"), x: 2, y: 5, width: 1, height: 1, data: new Uint8ClampedArray([5, 5, 5, 255]) }] });
    expect(r.ok).toBe(true);
    expect([...ctl.readCel(A("back", "walk-1"))!.data]).toEqual([...backData()]);
  });

  it("listeners get one commit per operation, in order, after the state settled; a failing listener does not stop others", async () => {
    const { ctl, A, flush } = setup();
    const seen: string[] = [];
    const origReport = globalThis.reportError;
    const reported: unknown[] = [];
    globalThis.reportError = (e: unknown) => void reported.push(e);
    ctl.subscribe(() => {
      throw new Error("listener bug");
    });
    const off = ctl.subscribe((e) => {
      if (e.type === "commit") seen.push(`${e.origin}:${e.label}:${ctl.getState().sequence >= e.sequence}`);
    });
    ctl.execute({ type: "translate", cels: [A("front", "walk-1")], dx: 0, dy: 1 });
    ctl.undo();
    ctl.redo();
    await flush();
    expect(seen).toEqual(["host:Move:true", "undo:Move:true", "redo:Move:true"]);
    expect(reported.length).toBeGreaterThan(0);
    off();
    off(); // idempotent
    ctl.execute({ type: "translate", cels: [A("front", "walk-1")], dx: 0, dy: -1 });
    await flush();
    expect(seen).toHaveLength(3);
    globalThis.reportError = origReport;
  });

  it("disposal ends subscriptions and makes the controller inert", async () => {
    const { ctl } = setup();
    const got: string[] = [];
    ctl.subscribe((e) => got.push(e.type));
    ctl.dispose();
    ctl.dispose();
    expect(got).toContain("disposed");
    expect(ctl.active).toBe(false);
    expect(() => ctl.getState()).toThrow(/removed/);
  });
});

describe("review fixes", () => {
  it("capture, readCel and acknowledgeSaved wait while a transaction is being checked; preflight reads proposed pixels", () => {
    const { ctl, A, editor, ids } = setup(false);
    const seen: string[] = [];
    let acked: string | undefined;
    const before = ctl.capture();
    ctl.setPolicy({
      preflight: (p) => {
        try {
          ctl.capture();
          seen.push("captured");
        } catch (e) {
          seen.push((e as EditRefusedError).reason.code);
        }
        acked = ctl.acknowledgeSaved(before.token).status;
        // Validate proposed RGBA: refuse any pixel that is pure red.
        for (const c of p.changes) {
          if (c.kind !== "pixels") continue;
          const prop = p.readProposed(c)!;
          for (let i = 0; i < prop.data.length; i += 4) if (prop.data[i] === 255 && prop.data[i + 1] === 0 && prop.data[i + 3] === 255) return "Red is not an approved shade.";
        }
        return true;
      },
    });
    const red = (x: number) => ({ ...A("front", "walk-1"), x, y: 3, width: 1, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255]) });
    const ok = { ...A("front", "walk-1"), x: 13, y: 3, width: 1, height: 1, data: new Uint8ClampedArray([1, 2, 3, 255]) };
    const r = ctl.execute({ type: "transaction", label: "Two", commands: [{ type: "write", cels: [ok] }, { type: "write", cels: [red(14)] }] });
    expect(!r.ok && r.reason.code).toBe("preflight");
    expect(seen).toEqual(["busy", "busy"]);
    expect(acked).toBe("busy");
    expect(editor.doc.history.size).toBe(0);
    expect(ctl.capture().cels.map((c) => [...c.data].join())).toEqual(before.cels.map((c) => [...c.data].join()));
    expect(ctl.acknowledgeSaved(before.token)).toEqual({ status: "saved", dirty: false });
    expect(ids).toBeTruthy();
  });

  it("a transaction larger than the history budget is refused instead of discarding Undo", () => {
    const h = harness();
    h.ctl.load({ width: 64, height: 64, layers: [{ key: "a" }], frames: [{ key: "1" }] });
    const d = h.editor.doc;
    (d as unknown as { history: History }).history = new History({ maxBytes: 25_000 }); // each write ≈ 16 KB, together ≈ 33 KB
    d.history.onTransition = null;
    const addr = { layerId: d.layers[0]!.id, frameId: d.frames[0]!.id };
    const fill = (v: number) => ({ ...addr, x: 0, y: 0, width: 64, height: 32, data: new Uint8ClampedArray(64 * 32 * 4).fill(v) });
    expect(h.ctl.execute({ type: "draft", label: "keep me", set: { a: 1 } }).ok).toBe(true);
    const r = h.ctl.execute({ type: "transaction", label: "Big", commands: [{ type: "write", cels: [fill(9)] }, { type: "write", cels: [{ ...fill(7), y: 32 }] }] });
    expect(!r.ok && r.reason.code).toBe("budget");
    expect(d.history.size).toBe(1);
    expect(d.history.undoLabel).toBe("keep me");
    expect(d.peekCel(addr.layerId, addr.frameId)).toBeUndefined();
  });

  it("a refused or undone write leaves a never-drawn cel unallocated", () => {
    const { ctl, A } = setup(false);
    const cel = A("back", "standing");
    expect(ctl.readCel(cel)!.status).toBe("unallocated");
    const px = { ...cel, x: 0, y: 0, width: 1, height: 1, data: new Uint8ClampedArray([1, 1, 1, 255]) };
    const r = ctl.execute({ type: "transaction", label: "T", commands: [{ type: "write", cels: [px] }, { type: "translate", cels: [A("front", "walk-1")], dx: 9, dy: 0 }] });
    expect(r.ok).toBe(false);
    expect(ctl.readCel(cel)!.status).toBe("unallocated");
    expect(ctl.execute({ type: "write", cels: [px] }).ok).toBe(true);
    expect(ctl.readCel(cel)!.status).toBe("content");
    ctl.undo();
    expect(ctl.readCel(cel)!.status).toBe("unallocated");
  });

  it("copies an offset host piece in display order and pastes it within the destination piece", () => {
    const { ctl, editor, A } = setup(false);
    const size = ctl.getState();
    ctl.setDisplay({
      editable: () => ({ reflectX: { x: 13, width: 4 } }),
      render: () => ({ width: size.width, height: size.height, data: new Uint8ClampedArray(size.width * size.height * 4) }),
    });
    const copied = editor.copy()!;
    expect([copied.width, copied.height]).toEqual([4, 6]);
    expect(copied.get(0, 2)).toBe(rgba(255, 255, 255));
    ctl.setTarget(A("front", "walk-2"));
    editor.paste();
    expect(editor.commitFloating()).toBe(true);
    expect(ctl.readCel(A("front", "walk-2"))!.data).toEqual(frontData());

    ctl.setDisplay(null);
    editor.paste();
    expect(editor.commitFloating()).toBe(true);
    const { layerId, frameId } = A("front", "walk-2");
    expect(editor.doc.cel(layerId, frameId).get(13, 5)).toBe(rgba(255, 255, 255));
  });

  it("the expected token is checked after a pending paste is settled", () => {
    const { ctl, editor, A } = setup();
    editor.setTool("move");
    editor.paste(editor.doc.cel(A("front", "walk-1").layerId, A("front", "walk-1").frameId).clone(), { x: 0, y: 1 });
    const token = ctl.getState().token;
    const r = ctl.execute({ type: "draft", label: "x", set: { a: 1 } }, token);
    expect(!r.ok && r.reason.code).toBe("stale");
    expect(editor.doc.history.undoLabel).toBe("Paste"); // the paste committed; the stale command did not
  });

  it("the commit feed records a transition before observers run, even if one throws", () => {
    const h = new History();
    const seen: string[] = [];
    h.onTransition = (t) => seen.push(`${t.kind}:${t.command.label}`);
    h.onChange = () => {
      throw new Error("observer bug");
    };
    expect(() => h.push({ label: "A", bytes: 1, undo() {}, redo() {} })).toThrow("observer bug");
    expect(seen).toEqual(["push:A"]);
  });

  it("keys such as __proto__ are own properties in the mapping and in captured drafts", () => {
    const { ctl } = harness();
    const ids = ctl.load({ width: 4, height: 4, layers: [{ key: "__proto__" }], frames: [{ key: "constructor" }], drafts: JSON.parse('{"__proto__": {"x": 1}}') });
    expect(Object.keys(ids.layers)).toEqual(["__proto__"]);
    expect(Object.keys(ctl.mapping().frames)).toEqual(["constructor"]);
    expect(Object.prototype.hasOwnProperty.call(ctl.capture().drafts, "__proto__")).toBe(true);
  });

  it("a fresh load enforces the tool allowlist; an empty list leaves navigation only", () => {
    const { ctl, editor } = harness();
    editor.setTool("pencil");
    const ids = ctl.load({ ...sessionInput(), policy: { tools: ["move"] } });
    expect(ctl.getState().tool).toBe("move");
    ctl.setPolicy({ tools: [] });
    expect(ctl.getState().tool).toBe("hand");
    const seq = ctl.getState().sequence;
    editor.pointerDown(P(15, 4));
    editor.pointerUp(P(15, 4));
    expect(ctl.getState().sequence).toBe(seq);
    expect(ids.layers.front).toBeTruthy();
  });

  it("reports the selected tool separately from a held shortcut", () => {
    const { ctl, editor } = setup();
    editor.setTool("move");
    editor.holdTool("hand");
    expect(ctl.getState()).toMatchObject({ tool: "hand", selectedTool: "move" });
    editor.releaseTool();
    expect(ctl.getState()).toMatchObject({ tool: "move", selectedTool: "move" });
    editor.holdTool("hand");
    expect(editor.holdTool("eraser")).toBe(false);
    editor.setTool("hand");
    editor.releaseTool();
    expect(ctl.getState()).toMatchObject({ tool: "hand", selectedTool: "hand" });
  });

  it("built-in input is inert while a host tool is active, during playback, and for a disallowed pen eraser", () => {
    const { ctl, editor } = setup();
    editor.setTool("pencil");
    ctl.setInteraction({ label: "Guides", begin: () => undefined });
    editor.pointerDown(P(15, 4)); // e.g. the keyboard crosshair's Enter
    editor.pointerUp(P(15, 4));
    ctl.setInteraction(null);
    ctl.play();
    editor.pointerDown(P(15, 4));
    editor.pointerUp(P(15, 4));
    ctl.pause();
    ctl.setPolicy({ tools: ["pencil"] });
    editor.holdTool("eraser"); // pen eraser end
    expect(editor.tool).toBe("pencil");
    expect(editor.doc.history.size).toBe(0);
  });
});

describe("review round 2", () => {
  it("a stroke whose cel becomes protected before release is rolled back", () => {
    const { ctl, editor, A, ids } = setup();
    editor.setTool("pencil");
    editor.pointerDown(P(15, 4));
    ctl.setPolicy({ ...probePolicy(ids), writable: () => "Locked by the app." });
    editor.pointerUp(P(15, 4));
    expect(editor.doc.history.size).toBe(0);
    expect([...ctl.readCel(A("front", "walk-1"))!.data]).toEqual([...frontData()]);
  });

  it("load() from inside preflight is refused; the command reports the refusal and the session is unchanged", () => {
    const { ctl, A } = setup(false);
    const session = ctl.getState().sessionId;
    ctl.setPolicy({ preflight: () => void ctl.load(sessionInput()) });
    const r = ctl.execute({ type: "write", cels: [{ ...A("front", "walk-1"), x: 13, y: 3, width: 1, height: 1, data: new Uint8ClampedArray([1, 2, 3, 255]) }] });
    expect(!r.ok && r.reason.code).toBe("busy");
    expect(ctl.getState().sessionId).toBe(session);
    expect(ctl.getState().canUndo).toBe(false);
  });

  it("a capture during an open stroke reports the committed allocation state", () => {
    const { ctl, editor, A } = setup(false);
    const cel = A("back", "standing");
    ctl.setTarget(cel);
    editor.setTool("pencil");
    const before = ctl.capture();
    editor.pointerDown(P(3, 6));
    const during = ctl.capture();
    const readDuring = ctl.readCel(cel)!.status;
    editor.cancelStroke();
    const after = ctl.capture();
    // An undeclared, never-committed cel is absent from every capture (it was "transparent" mid-stroke before the fix).
    const status = (s: typeof before) => s.cels.find((c) => c.address.layerId === cel.layerId && c.address.frameId === cel.frameId)?.status;
    expect([status(before), status(during), status(after)]).toEqual([undefined, undefined, undefined]);
    expect(readDuring).toBe("unallocated");
    expect(ctl.readCel(cel)!.status).toBe("unallocated");
  });
});

describe("iteration 6 merge", () => {
  it("onion skin is off by default; a host session keeps its own choice across a re-insert", () => {
    const { ctl, editor } = harness();
    expect(editor.onionSkin).toBe(false); // off by default everywhere
    editor.setOnionSkin(true); // a standalone user's choice does not leak into a host session
    ctl.load(sessionInput());
    expect(ctl.getState().onionSkin).toBe(false);
    ctl.setOnionSkin(true);
    expect(ctl.getState().onionSkin).toBe(true);
    // Re-insert: a new editor adopts the same document and keeps the session's choice.
    const fresh = harness();
    fresh.editor.setDocument(editor.doc);
    expect(fresh.editor.onionSkin).toBe(true);
    expect(() => ctl.setOnionSkin("yes" as never)).toThrow(TypeError);
  });
});

describe("peer review of the iteration 6 merge", () => {
  const refusePaste = { preflight: (p: { label: string }) => (p.label === "Paste" ? "No pasting here." : true) };

  it("duplicateLayer never copies a pending paste that its settle refuses", () => {
    const { ctl, editor, A, ids } = setup(false);
    ctl.setPolicy(refusePaste);
    editor.setTool("move");
    editor.paste(editor.doc.cel(A("front", "walk-1").layerId, A("front", "walk-1").frameId).clone(), { x: 0, y: 1 });
    const copy = editor.doc.duplicateLayer(ids.layers.front!)!;
    const orig = editor.doc.peekCel(ids.layers.front!, ids.frames["walk-1"]!)!.data;
    const dup = editor.doc.peekCel(copy.id, ids.frames["walk-1"]!)!.data;
    expect([...dup]).toEqual([...orig]);
    expect(editor.doc.history.undoLabel).toBe("Duplicate layer");
  });

  it("removeLayer then Undo leaves a cel a refused paste had created unallocated", () => {
    const { ctl, editor, A, ids } = setup(false);
    ctl.setPolicy(refusePaste);
    ctl.setTarget(A("front", "standing"));
    editor.setTool("move");
    editor.paste(editor.doc.cel(A("front", "walk-1").layerId, A("front", "walk-1").frameId).clone(), { x: 0, y: 1 });
    expect(editor.doc.removeLayer(ids.layers.front!)).toBe(true);
    ctl.undo();
    expect(editor.doc.hasCel(ids.layers.front!, ids.frames.standing!)).toBe(false);
    expect(ctl.readCel(A("front", "standing"))!.status).toBe("unallocated");
  });

  it("a user's onion-skin toggle reaches the host as an event", async () => {
    const { ctl, editor, events, flush } = setup();
    editor.setOnionSkin(true); // the O key, the timeline button or the View menu
    await flush();
    expect(events.filter((e) => e.type === "onion-skin")).toEqual([{ type: "onion-skin", on: true }]);
    expect(ctl.getState().onionSkin).toBe(true);
  });
});

describe("peer review, last call", () => {
  it("a refused duplicate leaves the floating selection untouched", () => {
    const { ctl, editor, A, ids } = setup(false);
    ctl.setPolicy({ preflight: (p) => (p.label === "Duplicate layer" ? "Not now." : true) });
    editor.setTool("move");
    editor.paste(editor.doc.cel(A("front", "walk-1").layerId, A("front", "walk-1").frameId).clone(), { x: 0, y: 1 });
    expect(() => editor.doc.duplicateLayer(ids.layers.front!)).toThrow(EditRefusedError);
    expect(editor.floating).not.toBeNull();
    expect(editor.doc.history.size).toBe(0);
    expect(editor.doc.layers.length).toBe(3);
  });

  it("a new ordinary document keeps the user's onion-skin toggle", () => {
    const { editor } = harness();
    editor.setOnionSkin(true);
    editor.setDocument(new PixelDocument({ width: 8, height: 8 }));
    expect(editor.onionSkin).toBe(true);
  });
});
