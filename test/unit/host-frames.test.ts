/**
 * Host frame commands (`insert-frame`, `delete-frame`) and the clips that frame changes carry through
 * Undo and Redo, for host commands and the user's own New, Duplicate and Delete frame.
 */
import { describe, expect, it } from "vitest";
import type { Clip, EditPolicy } from "../../src/host/types.js";
import { harness } from "./host-fixture.js";

/** The art layer of the latest session: the only writable layer of the default policy. */
const art = { id: "" };

/** Three frames a–c on layers `under` (protected) and `art`; clip "east" shows a, b and clip "west" shows c. */
function session(policy: EditPolicy = { preset: "fixed-structure", writable: ({ layerId }) => layerId === art.id || "Reference" }) {
  const h = harness();
  const ids = h.ctl.load({
    width: 4, height: 4,
    layers: [{ key: "under" }, { key: "art" }],
    frames: ["a", "b", "c"].map((key) => ({ key })),
    policy,
  });
  art.id = ids.layers.art!;
  const F = ids.frames as Record<"a" | "b" | "c", string>;
  const L = ids.layers as Record<"under" | "art", string>;
  h.ctl.setClips([
    { key: "east", name: "East", occurrences: [{ frameId: F.a }, { frameId: F.b }] },
    { key: "west", name: "West", occurrences: [{ frameId: F.c }] },
  ]);
  const clips = () => (h.ctl.getState().clips ?? []).map((c: Clip) => [c.key, c.occurrences.map((o) => o.frameId)] as const);
  const keys = () => h.ctl.getState().frames.map((f) => f.key);
  return { ...h, F, L, clips, keys };
}

const pixels = (rgba: readonly number[]) => new Uint8Array(Array.from({ length: 16 }, () => rgba).flat());

describe("host frame commands", () => {
  it("insert and delete in one transaction are one Undo step, even with fixed structure, and carry their clips", () => {
    const { ctl, F, L, clips, keys } = session();
    ctl.setActiveClip("east", 1);
    const r = ctl.execute({
      type: "transaction",
      label: "Frames",
      commands: [
        { type: "insert-frame", index: 2, key: "a2", cels: [{ layerId: L.under, width: 4, height: 4, data: pixels([9, 9, 9, 255]) }], clipPositions: [{ clip: "east", occurrence: 2 }] },
        { type: "delete-frame", frameId: F.c },
      ],
    });
    expect(r.ok).toBe(true);
    const a2 = ctl.mapping().frames.a2!;
    expect(keys()).toEqual(["a", "b", "a2"]);
    expect(clips()).toEqual([["east", [F.a, F.b, a2]]]); // "west" was left empty, so it went
    // Initial content is not an edit: the protected layer accepted it.
    expect(Array.from(ctl.readCel({ layerId: L.under, frameId: a2 })!.data.slice(0, 4))).toEqual([9, 9, 9, 255]);
    expect(ctl.getState().undoLabel).toBe("Frames");

    ctl.undo();
    expect(keys()).toEqual(["a", "b", "c"]);
    expect(clips()).toEqual([["east", [F.a, F.b]], ["west", [F.c]]]);
    expect(ctl.mapping().frames.a2).toBeUndefined();
    expect(ctl.getState().activeClip).toBe("east");
    expect(ctl.getState().activeOccurrence).toBe(1);

    ctl.redo();
    expect(keys()).toEqual(["a", "b", "a2"]);
    expect(clips()).toEqual([["east", [F.a, F.b, a2]]]);
  });

  it("a keyless frame can be inserted mid-clip and deleted by id; the target keeps its place", () => {
    const { ctl, F, clips } = session();
    ctl.setActiveClip("east", 1); // b
    expect(ctl.execute({ type: "insert-frame", index: 1, clipPositions: [{ clip: "east", occurrence: 1 }] }).ok).toBe(true);
    const added = ctl.getState().frames[1]!;
    expect(added.key).toBeNull();
    expect(clips()[0]).toEqual(["east", [F.a, added.id, F.b]]);
    expect(ctl.getState().activeOccurrence).toBe(2); // still b
    ctl.setActiveClip("east", 1);
    expect(ctl.execute({ type: "delete-frame", frameId: added.id }).ok).toBe(true);
    expect(clips()[0]).toEqual(["east", [F.a, F.b]]);
    expect(ctl.getState().target.frameId).toBe(F.b);
    expect(ctl.getState().activeOccurrence).toBe(1);
  });

  it("refuses bad input, a live key and the last frame, changing nothing, inside a transaction too", () => {
    const { ctl, F, L, clips, keys } = session();
    const before = ctl.getState().token;
    const refused = (command: Parameters<typeof ctl.execute>[0]) => {
      const r = ctl.execute({ type: "transaction", label: "T", commands: [{ type: "insert-frame", index: 0 }, command as never] });
      expect(r.ok).toBe(false);
      return r.ok ? null : r.reason.code;
    };
    expect(refused({ type: "insert-frame", index: 9 })).toBe("invalid-input");
    expect(refused({ type: "insert-frame", index: 0, key: "b" })).toBe("duplicate-address");
    expect(refused({ type: "insert-frame", index: 0, cels: [{ layerId: "nope", width: 4, height: 4 }] })).toBe("unknown-address");
    expect(refused({ type: "insert-frame", index: 0, cels: [{ layerId: L.art, width: 5, height: 4 }] })).toBe("out-of-bounds");
    expect(refused({ type: "insert-frame", index: 0, clipPositions: [{ clip: "east", occurrence: 3 }] })).toBe("invalid-input");
    expect(refused({ type: "insert-frame", index: 0, clipPositions: [{ clip: "north", occurrence: 0 }] })).toBe("invalid-input");
    expect(refused({ type: "delete-frame", frameId: "nope" })).toBe("unknown-address");
    expect(ctl.sameState(ctl.getState().token, before)).toBe(true);
    expect(keys()).toEqual(["a", "b", "c"]);
    expect(clips()).toEqual([["east", [F.a, F.b]], ["west", [F.c]]]);

    for (const id of [F.a, F.b]) expect(ctl.execute({ type: "delete-frame", frameId: id }).ok).toBe(true);
    const last = ctl.execute({ type: "delete-frame", frameId: F.c });
    expect(last.ok ? null : last.reason.code).toBe("invalid-input");
  });

  it("runs the host's preflight with origin host", () => {
    const seen: string[] = [];
    const { ctl, keys } = session({ preset: "fixed-structure", preflight: (p) => (seen.push(p.origin), "No new frames") });
    const r = ctl.execute({ type: "insert-frame", index: 3, key: "d" });
    expect(r.ok ? null : r.reason.code).toBe("preflight");
    expect(seen).toEqual(["host"]);
    expect(keys()).toEqual(["a", "b", "c"]);
  });
});

describe("user frame changes carry clips", () => {
  it("deleting a frame drops its clip positions, and Undo restores them (regression)", () => {
    const { ctl, editor, F, clips } = session({});
    ctl.setActiveClip("east", 1);
    editor.doc.removeFrame(F.b); // the Delete frame action
    expect(clips()).toEqual([["east", [F.a]], ["west", [F.c]]]);
    expect(ctl.getState().target.frameId).toBe(F.a);
    ctl.undo();
    expect(clips()).toEqual([["east", [F.a, F.b]], ["west", [F.c]]]);
    expect(ctl.getState().activeClip).toBe("east");
    expect(ctl.getState().activeOccurrence).toBe(1);
    expect(ctl.getState().target.frameId).toBe(F.b);
  });

  it("New frame in an active clip goes right after the target's position and stays in the clip", () => {
    const { ctl, editor, F, clips } = session({});
    ctl.setActiveClip("east", 0);
    editor.addFrame(false);
    const added = ctl.getState().target.frameId;
    expect(clips()[0]).toEqual(["east", [F.a, added, F.b]]);
    expect(ctl.getState().activeClip).toBe("east");
    expect(ctl.getState().activeOccurrence).toBe(1);
    ctl.undo();
    expect(clips()[0]).toEqual(["east", [F.a, F.b]]);
    expect(ctl.getState().target.frameId).toBe(F.a);
  });
});
