// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderFrames } from "../../src/ui/frames-panel.js";
import { createI18n } from "../../src/ui/i18n.js";
import { KeyedList } from "../../src/ui/keyed.js";
import type { Workspace } from "../../src/ui/workspace.js";
import { harness } from "./host-fixture.js";

function timeline() {
  const { ctl, editor } = harness();
  const { frames } = ctl.load({
    width: 4, height: 4, layers: [{ key: "art" }], frames: [{ key: "a" }, { key: "b" }, { key: "c" }],
  });
  const occurrences = [{ frameId: frames.a! }, { frameId: frames.b! }, { frameId: frames.a!, label: "Again" }];
  const setClip = (name: string, positions = occurrences) => ctl.setClips([{ key: "loop", name, occurrences: positions }]);
  setClip("Loop");
  ctl.setActiveClip("loop", 0);
  const host = document.createElement("div");
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  const frameList = document.createElement("div");
  const frameDuration = document.createElement("input");
  root.append(frameList, frameDuration);
  const i18n = createI18n();
  const fixture = {
    editor, root, t: vi.fn(i18n.t), get locale() { return i18n.getLocale(); },
    els: {
      frameList, frameDuration, clipName: document.createElement("span"),
      timelineControls: document.createElement("div"), playBtn: document.createElement("button"),
    },
    filmstrip: null, thumbsQueued: true,
    staleFrameThumbs: { all: false, ids: new Set<string>() },
  };
  const ws = fixture as unknown as Workspace;
  editor.events.on("state", (change) => {
    if (change === "structure") ws.filmstrip?.invalidateFrames();
  });
  editor.events.on("display", (id) => ws.filmstrip?.syncPlayback(id));
  const render = () => renderFrames(ws);
  const tiles = () => Array.from(frameList.children) as HTMLButtonElement[];
  render();
  return { ctl, editor, frames, occurrences, setClip, frameList, root, render, tiles, i18n, fixture };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("filmstrip updates", () => {
  it("steps and marks playback by occurrence without translating or scanning the rows", () => {
    const { ctl, editor, frames, frameList, root, render, tiles, fixture } = timeline();
    const [first, middle, repeat] = tiles() as [HTMLButtonElement, HTMLButtonElement, HTMLButtonElement];
    const reconcile = vi.spyOn(KeyedList.prototype, "update");
    const scan = vi.spyOn(frameList, "querySelectorAll");
    fixture.t.mockClear();
    first.focus();
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(root.activeElement).toBe(middle);
    expect(tiles().map((tile) => tile.tabIndex)).toEqual([-1, 0, -1]);

    ctl.setActiveClip("loop", 2);
    render();
    expect(root.activeElement).toBe(repeat);
    expect(tiles().map((tile) => [tile.getAttribute("aria-selected"), tile.tabIndex])).toEqual([
      ["false", -1], ["false", -1], ["true", 0],
    ]);
    expect(repeat.classList.contains("frame-repeat")).toBe(true);
    editor.setPlayFrame(frames.a!, 0);
    expect(first.classList.contains("frame-playing")).toBe(true);
    editor.setPlayFrame(frames.a!, 2);
    expect(first.classList.contains("frame-playing")).toBe(false);
    expect(repeat.classList.contains("frame-playing")).toBe(true);
    editor.setPlayFrame(null);
    expect(repeat.classList.contains("frame-playing")).toBe(false);
    expect(reconcile).not.toHaveBeenCalled();
    expect(scan).not.toHaveBeenCalled();
    expect(fixture.t.mock.calls.map(([key]) => key)).toEqual(["frames.clipFrames"]);
  });

  it("retains rows and focus across timing, alternate artwork, renames and language changes", async () => {
    const { ctl, frames, occurrences, setClip, root, render, tiles, i18n, fixture } = timeline();
    const before = tiles();
    const repeat = before[2]!;
    ctl.setActiveClip("loop", 2);
    render();
    repeat.focus();
    fixture.staleFrameThumbs.ids.clear();
    const reconcile = vi.spyOn(KeyedList.prototype, "update");
    const replacements = occurrences.map((o) => ({ ...o, duration: 150, alternateFrameId: frames.c! }));
    fixture.t.mockClear();
    setClip("Loop", replacements);
    render();
    expect(fixture.t.mock.calls.map(([key]) => key)).toEqual(["frames.clipFrames"]);

    setClip("Walk", replacements);
    render();
    expect(repeat.getAttribute("aria-label")).toBe("Walk, 3 of 3 (Again): frame 1, the same frame as 1");
    await i18n.setLocale("ja");
    render();
    expect(repeat.getAttribute("aria-label")).toBe("Walk、3個中3番目（Again）：フレーム1、1番目と同じフレーム");
    expect(tiles()).toEqual(before);
    expect(root.activeElement).toBe(repeat);
    expect(fixture.staleFrameThumbs.ids.size).toBe(0);
    expect(reconcile).not.toHaveBeenCalled();
  });

  it("refreshes numbers after frame reorders and restores focus after removing the focused row", () => {
    const { editor, ctl, frames, occurrences, setClip, render, tiles, root } = timeline();
    const [first, , repeat] = tiles();
    repeat!.focus();
    editor.doc.moveFrame(frames.a!, 2);
    render();
    expect(tiles()[2]).toBe(repeat);
    expect(repeat!.getAttribute("aria-label")).toBe("Loop, 3 of 3 (Again): frame 3, the same frame as 1");
    editor.undo();
    render();
    expect(repeat!.getAttribute("aria-label")).toBe("Loop, 3 of 3 (Again): frame 1, the same frame as 1");

    setClip("Loop", occurrences.slice(0, 2));
    render();
    expect(root.activeElement).toBe(first);
    expect(tiles()).toHaveLength(2);
    setClip("Loop", [{ ...occurrences[0]!, label: "Start" }, ...occurrences.slice(1)]);
    render();
    expect(tiles()[0]).toBe(first);
    expect(first!.textContent).toBe("Start");
    expect(first!.getAttribute("aria-label")).toBe("Loop, 1 of 3 (Start): frame 1");
    ctl.setActiveClip(null);
    render();
    expect(tiles()).toEqual([]);
    ctl.setClips(null);
    render();
    expect(tiles().map((tile) => tile.getAttribute("aria-label"))).toEqual(["Frame 1", "Frame 2", "Frame 3"]);
  });
});
