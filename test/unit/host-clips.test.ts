/**
 * Scoped clips and native host tools (docs/architecture/host-timeline-and-tools-proposal.md): stepping,
 * playback and onion skin stay within the active clip; repeated positions edit one source frame; host
 * tools are selected through the editor's own controls.
 */
import { describe, expect, it } from "vitest";
import { EditRefusedError } from "../../src/errors.js";
import type { HostEditorEvent, ViewportInteraction } from "../../src/host/types.js";
import { harness } from "./host-fixture.js";

/** Five frames a–e. Walk repeats b (b, c, b, d); Punch is e alone; a is a Standing reference outside every clip. */
function working() {
  const h = harness();
  const ids = h.ctl.load({
    width: 4, height: 4,
    layers: [{ key: "gear" }],
    frames: ["a", "b", "c", "d", "e"].map((key) => ({ key, duration: 100 })),
    policy: { preset: "fixed-structure" },
  });
  const F = ids.frames as Record<"a" | "b" | "c" | "d" | "e", string>;
  const L = ids.layers.gear!;
  h.ctl.setClips([
    { key: "walk", name: "Walk · east", occurrences: [{ frameId: F.b }, { frameId: F.c, duration: 250 }, { frameId: F.b, label: "1 again" }, { frameId: F.d }] },
    { key: "punch", name: "Cross punch", occurrences: [{ frameId: F.e }] },
  ]);
  const at = () => ({ frame: h.ctl.getState().target.frameId, occ: h.ctl.getState().activeOccurrence });
  return { ...h, F, L, at };
}

const name = (F: Record<string, string>, id: string) => Object.keys(F).find((k) => F[k] === id);

describe("clips: stepping", () => {
  it("keeps the exact repeated position when targeting alternate artwork", () => {
    const { ctl, editor, F, L, at } = working();
    ctl.setClips([{
      key: "walk",
      name: "Walk",
      occurrences: [
        { frameId: F.b, alternateFrameId: F.a },
        { frameId: F.c },
        { frameId: F.b, alternateFrameId: F.a },
      ],
    }]);
    ctl.setActiveClip("walk", 2);
    ctl.setTarget({ frameId: F.a, layerId: L });
    expect(at()).toEqual({ frame: F.a, occ: 2 });
    ctl.setTarget({ frameId: F.b, layerId: L });
    expect(at()).toEqual({ frame: F.b, occ: 2 });
    editor.stepFrame(-1);
    expect(at()).toEqual({ frame: F.c, occ: 1 });
  });

  it("steps through the active clip's positions only, wrapping within it, and visits a repeated frame at each position", () => {
    const { ctl, editor, F, at } = working();
    ctl.setActiveClip("walk");
    expect(at()).toEqual({ frame: F.b, occ: 0 });
    const seen: string[] = [];
    for (let i = 0; i < 8; i++) {
      editor.stepFrame(1);
      seen.push(`${name(F, at().frame)}@${at().occ}`);
    }
    expect(seen).toEqual(["c@1", "b@2", "d@3", "b@0", "c@1", "b@2", "d@3", "b@0"]);
    editor.stepFrame(-1);
    expect(at()).toEqual({ frame: F.d, occ: 3 });
  });

  it("with clips set but none active, stepping and playback do nothing; setClips(null) restores the whole document", () => {
    const { ctl, editor, F, at } = working();
    ctl.setTarget({ layerId: ctl.getState().target.layerId, frameId: F.a });
    editor.stepFrame(1);
    expect(at().frame).toBe(F.a);
    ctl.play();
    expect(ctl.getState().playing).toBe(false);
    ctl.setClips(null);
    editor.stepFrame(1);
    expect(at()).toEqual({ frame: F.b, occ: null });
  });

  it("setTarget to a frame outside the active clip ends it (a clip event says so); inside, the position follows", async () => {
    const { ctl, F, L, at, events, flush } = working();
    ctl.setActiveClip("walk", 3);
    ctl.setTarget({ layerId: L, frameId: F.c });
    expect(at()).toEqual({ frame: F.c, occ: 1 });
    ctl.setTarget({ layerId: L, frameId: F.a });
    expect(ctl.getState().activeClip).toBeNull();
    expect(at()).toEqual({ frame: F.a, occ: null });
    await flush();
    const clipEvents = events.filter((e): e is Extract<HostEditorEvent, { type: "clip" }> => e.type === "clip");
    expect(clipEvents.at(-1)).toEqual({ type: "clip", key: null, occurrence: null });
    expect(clipEvents.some((e) => e.key === "walk" && e.occurrence === 1)).toBe(true);
  });
});

describe("clips: playback", () => {
  it("plays the active clip's positions in order with their durations, never leaving the clip", () => {
    const { ctl, editor, F, advance } = working();
    ctl.setActiveClip("walk");
    expect(editor.playSequence().map((s) => [name(F, s.frameId), s.duration, s.occurrence])).toEqual([["b", 100, 0], ["c", 250, 1], ["b", 100, 2], ["d", 100, 3]]);
    ctl.play();
    const shown: string[] = [];
    for (let i = 0; i < 9; i++) {
      const s = ctl.getState();
      shown.push(`${name(F, s.displayFrameId)}@${s.displayOccurrence}`);
      advance();
    }
    expect(shown).toEqual(["b@0", "c@1", "b@2", "d@3", "b@0", "c@1", "b@2", "d@3", "b@0"]);
    // The edit target did not move.
    expect(ctl.getState().target.frameId).toBe(F.b);
    ctl.pause();
    expect(ctl.getState().displayOccurrence).toBeNull();
  });

  it("starts from the edit target's position, and a one-position clip has nothing to play", () => {
    const { ctl } = working();
    ctl.setActiveClip("walk", 2);
    ctl.play();
    expect(ctl.getState().displayOccurrence).toBe(2);
    ctl.setActiveClip("punch");
    expect(ctl.getState().playing).toBe(false); // changing clip stops playback
    ctl.play();
    expect(ctl.getState().playing).toBe(false);
  });

  it("playback events carry the position shown", async () => {
    const { ctl, advance, events, flush } = working();
    ctl.setActiveClip("walk");
    ctl.play();
    advance();
    advance();
    await flush();
    const play = events.filter((e): e is Extract<HostEditorEvent, { type: "playback" }> => e.type === "playback");
    expect(play.map((e) => e.occurrence)).toEqual([0, 1, 2]);
  });
});

describe("clips: repeated positions edit one source frame", () => {
  it("both positions of b address frame b: an edit at the second position is the edit seen at the first", () => {
    const { ctl, editor, F, L } = working();
    ctl.setActiveClip("walk", 2);
    expect(ctl.getState().target).toEqual({ layerId: L, frameId: F.b });
    const data = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    const r = ctl.execute({ type: "write", cels: [{ layerId: L, frameId: F.b, x: 0, y: 0, width: 4, height: 4, data }] });
    expect(r.ok).toBe(true);
    editor.selectOccurrence(0);
    expect(ctl.getState().target.frameId).toBe(F.b);
    expect(ctl.getState().activeOccurrence).toBe(0);
    expect(ctl.readCel({ layerId: L, frameId: F.b })!.data[3]).toBe(255);
    // Frames c and d are untouched.
    expect(ctl.readCel({ layerId: L, frameId: F.c })?.data.some((v) => v) ?? false).toBe(false);
  });
});

describe("clips: onion skin", () => {
  it("ghosts the clip's previous and next positions, never the target's own frame, and a frame on both sides once", () => {
    const { ctl, editor, F } = working();
    const ghosts = () => editor.onionNeighbours().map(([id, a]) => `${name(F, id)}:${a}`);
    ctl.setActiveClip("walk", 0);
    expect(ghosts()).toEqual(["c:0.12"]); // nothing before position 0; a (Standing) is never ghosted
    ctl.setActiveClip("walk", 1);
    expect(ghosts()).toEqual(["b:0.24"]); // b before and after: drawn once
    ctl.setActiveClip("walk", 2);
    expect(ghosts()).toEqual(["c:0.24", "d:0.12"]);
    ctl.setClips([{ key: "hold", name: "Hold", occurrences: [{ frameId: F.b }, { frameId: F.b }, { frameId: F.c }] }]);
    ctl.setActiveClip("hold", 1);
    expect(ghosts()).toEqual(["c:0.12"]); // the previous position is b itself: not ghosted
    ctl.setActiveClip(null);
    expect(ghosts()).toEqual([]);
    ctl.setClips(null);
    expect(ghosts()).toEqual(["a:0.24", "c:0.12"]); // whole-document neighbours, as before
  });
});

describe("clips: validation and lifetime", () => {
  it("indexes only the needed prefix when all short clips use early frames", () => {
    const { ctl, editor } = harness();
    const frames = Array.from({ length: 128 }, (_, i) => ({ key: String(i) }));
    const ids = ctl.load({ width: 4, height: 4, layers: [{ key: "art" }], frames }).frames;
    const last = editor.doc.frames.at(-1)!;
    const id = last.id;
    let reads = 0;
    Object.defineProperty(last, "id", { get() { reads++; return id; } });
    ctl.setClips(Array.from({ length: 4 }, (_, i) => ({
      key: String(i), name: "Loop",
      occurrences: Array.from({ length: 8 }, (_, j) => ({ frameId: ids[String((i + j) % 4)]! })),
    })));
    expect(reads).toBe(0);
  });

  it("bounds repeated frame searches across many short clips during installation and pruning", () => {
    const { ctl, editor } = harness();
    const frames = Array.from({ length: 128 }, (_, i) => ({ key: String(i) }));
    const ids = ctl.load({ width: 4, height: 4, layers: [{ key: "art" }], frames }).frames;
    const clips = Array.from({ length: 64 }, (_, i) => ({
      key: String(i), name: "Loop",
      occurrences: [{ frameId: ids["126"]!, alternateFrameId: ids["127"]! }, { frameId: ids["127"]! }],
    }));
    const first = editor.doc.frames[0]!;
    const id = first.id;
    let reads = 0;
    Object.defineProperty(first, "id", { get() { reads++; return id; } });
    ctl.setClips([{ key: "long", name: "Loop", occurrences: clips.flatMap((c) => c.occurrences) }]);
    expect.soft(reads).toBeLessThan(10);
    reads = 0;
    ctl.setClips(clips);
    const installation = reads;
    reads = 0;
    editor.doc.removeFrame(ids["127"]!);
    const removal = reads;
    expect(editor.clips).toHaveLength(clips.length);
    for (const clip of editor.clips!) expect(clip.occurrences).toEqual([{ frameId: ids["126"]! }]);
    expect.soft(installation).toBeLessThan(clips.length);
    expect(removal).toBeLessThan(clips.length);
  });

  it("refuses an unknown address before reading any later host fields", () => {
    const { ctl, editor } = harness();
    const occurrences = [{ frameId: "missing", get duration(): number { throw new Error("read too far"); } }];
    expect(() => ctl.setClips([{ key: "walk", name: "Walk", occurrences }])).toThrow(/position 1: frame/);
    expect(editor.clips).toBeNull();
  });

  it("reports sparse clip and position arrays as invalid input", () => {
    const { ctl, editor } = harness();
    expect(() => ctl.setClips(new Array(1))).toThrow(/Clip 1 is not an object/);
    expect(() => ctl.setClips([{ key: "walk", name: "Walk", occurrences: new Array(1) }])).toThrow(/position 1 needs a frameId/);
    expect(editor.clips).toBeNull();
  });

  it("does not install stale positions when reading a later label removes a referenced frame", () => {
    const { ctl, editor } = harness();
    const frames = Array.from({ length: 66 }, (_, i) => ({ key: String(i) }));
    const ids = ctl.load({ width: 4, height: 4, layers: [{ key: "art" }], frames }).frames;
    const removed = ids["65"]!;
    const occurrences = Array.from({ length: 32 }, (_, i) => ({
      frameId: i ? ids["0"]! : removed,
      get label() {
        if (i === 31) expect(ctl.execute({ type: "delete-frame", frameId: removed }).ok).toBe(true);
        return "";
      },
    }));
    expect(() => ctl.setClips([{ key: "walk", name: "Walk", occurrences }])).toThrow(/position 1: frame/);
    expect(editor.clips).toBeNull();
  });

  it("copies long clip replacements and validates reused input against the current frames", () => {
    const { ctl, editor } = harness();
    const frames = Array.from({ length: 65 }, (_, i) => ({ key: String(i) }));
    const ids = ctl.load({ width: 4, height: 4, layers: [{ key: "art" }], frames }).frames;
    const occurrences = Array.from({ length: 128 }, (_, i) => ({
      frameId: ids[String(i % frames.length)]!, alternateFrameId: ids["64"]!, label: "", duration: 100.6,
    }));
    const clip = { key: "loop", name: "Loop", occurrences };
    ctl.setClips([clip]);
    ctl.setActiveClip("loop", 0);
    const original = editor.activeClip!;
    expect(original.occurrences[0]).toEqual({ ...occurrences[0], duration: 101 });
    expect(Object.isFrozen(original.occurrences[0])).toBe(true);
    occurrences[0]!.label = "Start";
    ctl.setClips([{ ...clip, name: "Walk" }]);
    expect(original.occurrences[0]!.label).toBe("");
    expect(editor.activeClip?.occurrences[0]!.label).toBe("Start");
    expect(editor.activeOccurrence).toBe(0);

    // The same input now names an alternate that no longer exists in the document.
    expect(ctl.execute({ type: "delete-frame", frameId: ids["64"]! }).ok).toBe(true);
    const before = editor.clips;
    expect(() => ctl.setClips([clip])).toThrow(/position 1: alternateFrameId is not in the current document/);
    expect(editor.clips).toBe(before);
    ctl.undo();
    ctl.setClips([clip]);
    expect(editor.activeClip?.occurrences[0]?.alternateFrameId).toBe(ids["64"]);
  });

  it("refuses unknown frames, empty clips, duplicate keys and bad positions, changing nothing", () => {
    const { ctl, F } = working();
    ctl.setActiveClip("walk", 1);
    const before = ctl.getState();
    const refused = (fn: () => void) => expect(fn).toThrow(EditRefusedError);
    refused(() => ctl.setClips([{ key: "x", name: "X", occurrences: [{ frameId: "nope" }] }]));
    refused(() => ctl.setClips([{ key: "x", name: "X", occurrences: [] }]));
    refused(() => ctl.setClips([{ key: "x", name: "X", occurrences: [{ frameId: F.a }] }, { key: "x", name: "Y", occurrences: [{ frameId: F.b }] }]));
    refused(() => ctl.setClips([{ key: "x", name: "X", occurrences: [{ frameId: F.a, duration: 0 }] }]));
    refused(() => ctl.setActiveClip("nope"));
    refused(() => ctl.setActiveClip("walk", 4));
    refused(() => ctl.setActiveClip("walk", 1.5));
    expect(ctl.getState().activeClip).toBe(before.activeClip);
    expect(ctl.getState().activeOccurrence).toBe(before.activeOccurrence);
    expect(ctl.getState().target).toEqual(before.target);
  });

  it("setClips keeps the active clip when its key remains and holds the target; load clears clips", () => {
    const { ctl, F, at } = working();
    ctl.setActiveClip("walk", 2);
    ctl.setClips([{ key: "walk", name: "Walk", occurrences: [{ frameId: F.d }, { frameId: F.b }] }]);
    expect(ctl.getState().activeClip).toBe("walk");
    expect(at()).toEqual({ frame: F.b, occ: 1 });
    ctl.setClips([{ key: "walk", name: "Walk", occurrences: [{ frameId: F.d }] }]); // no longer holds b
    expect(ctl.getState().activeClip).toBeNull();
    ctl.load({ width: 4, height: 4, layers: [{ key: "l" }], frames: [{ key: "1" }, { key: "2" }] });
    expect(ctl.getState().activeClip).toBeNull();
    expect(() => ctl.setActiveClip("walk")).toThrow(EditRefusedError);
  });
});

// ------------------------------------------------------------------ host tools

const joints: ViewportInteraction = { label: "Joints", begin: () => undefined };
const JOINT_ICON = ["M12 3v6", "M12 15v6", "M3 12h6", "M15 12h6", "M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0"];

describe("host tools in the native tool controls", () => {
  it("a host tool's button selects its interaction, shows as active, and a built-in tool deactivates it", () => {
    const { ctl, editor, hostTools } = working();
    ctl.setHostTools([{ button: { label: "Joints", icon: JOINT_ICON, key: "j", about: "Place and move joints" }, interaction: joints }]);
    const [entry] = hostTools.entries;
    expect(entry).toMatchObject({ label: "Joints", key: "J", about: "Place and move joints" });
    expect(entry!.active()).toBe(false);
    entry!.select();
    expect(entry!.active()).toBe(true);
    expect(ctl.getState().hostTool).toBe("Joints");
    editor.setTool("pencil");
    expect(entry!.active()).toBe(false);
    expect(ctl.getState().hostTool).toBeNull();
    // setInteraction from the host is the same selection.
    ctl.setInteraction(joints);
    expect(entry!.active()).toBe(true);
    ctl.setInteraction(null);
    expect(entry!.active()).toBe(false);
  });

  it("refuses a shortcut the editor uses, duplicate shortcuts and malformed buttons; nothing changes", () => {
    const { ctl, hostTools } = working();
    ctl.setHostTools([{ button: { label: "Joints", icon: JOINT_ICON }, interaction: joints }]);
    const kept = hostTools.entries;
    expect(() => ctl.setHostTools([{ button: { label: "Joints", icon: JOINT_ICON, key: "B" }, interaction: joints }])).toThrow(EditRefusedError);
    expect(() => ctl.setHostTools([
      { button: { label: "Joints", icon: JOINT_ICON, key: "J" }, interaction: joints },
      { button: { label: "Pins", icon: JOINT_ICON, key: "j" }, interaction: { label: "Pins", begin: () => undefined } },
    ])).toThrow(EditRefusedError);
    expect(() => ctl.setHostTools([{ button: { label: "Bad", icon: ['M0 0"/><script>'] }, interaction: joints }])).toThrow(TypeError);
    expect(() => ctl.setHostTools([{ button: { label: "", icon: JOINT_ICON }, interaction: joints }])).toThrow(TypeError);
    expect(() => ctl.setHostTools([{ button: { label: "No begin", icon: JOINT_ICON }, interaction: { label: "x" } as unknown as ViewportInteraction }])).toThrow(TypeError);
    expect(hostTools.entries).toBe(kept);
  });

  it("an empty list removes the buttons, and disposal removes them too", () => {
    const { ctl, hostTools } = working();
    ctl.setHostTools([{ button: { label: "Joints", icon: JOINT_ICON }, interaction: joints }]);
    ctl.setHostTools([]);
    expect(hostTools.entries).toEqual([]);
    ctl.setHostTools([{ button: { label: "Joints", icon: JOINT_ICON }, interaction: joints }]);
    ctl.dispose();
    expect(hostTools.entries).toEqual([]);
  });
});
