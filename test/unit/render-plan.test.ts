// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { Editor, type StateChange } from "../../src/editor/editor.js";
import { PixelDocument, rgba } from "../../src/core/index.js";
import { ALL_PARTS, Part, partsForChange } from "../../src/ui/render-plan.js";

const P = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5, button: 0, shift: false, alt: false, ctrl: false });

/** The `state` payloads an action emits. */
function changesOf(ed: Editor, act: () => void): Array<StateChange | undefined> {
  const seen: Array<StateChange | undefined> = [];
  const off = ed.events.on("state", (change) => seen.push(change));
  act();
  off();
  return seen;
}

describe("state change payloads", () => {
  it("each editor setter names what it changed", () => {
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    expect(changesOf(ed, () => ed.setTool("fill"))).toEqual(["tool"]);
    expect(changesOf(ed, () => ed.updateSettings({ size: 3 }))).toEqual(["settings"]);
    expect(changesOf(ed, () => ed.setPrimary(rgba(1, 2, 3)))).toEqual(["colors"]);
    expect(changesOf(ed, () => ed.setSecondary(rgba(4, 5, 6)))).toEqual(["colors"]);
    expect(changesOf(ed, () => ed.swapColors())).toEqual(["colors"]);
    expect(changesOf(ed, () => ed.setOnionSkin(true))).toEqual(["onion"]);
    expect(changesOf(ed, () => ed.setHostTool("Pose"))).toEqual(["tool"]);
    expect(changesOf(ed, () => ed.setHostTool(null))).toEqual(["tool"]);
  });

  it("a no-op setter emits nothing", () => {
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    ed.setPrimary(rgba(1, 2, 3));
    expect(changesOf(ed, () => ed.setPrimary(rgba(1, 2, 3)))).toEqual([]);
    expect(changesOf(ed, () => ed.setTool("pencil"))).toEqual([]);
  });

  it("document changes are told apart: structure, layer properties, palette, history", () => {
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const doc = ed.doc;
    expect(changesOf(ed, () => doc.addLayer())).toEqual(expect.arrayContaining(["structure", "history"]));
    const layer = doc.layers[0]!;
    expect(changesOf(ed, () => doc.updateLayer(layer.id, { visible: false }, "Hide layer"))).toEqual(expect.arrayContaining(["layer-properties"]));
    expect(changesOf(ed, () => doc.updateLayer(layer.id, { visible: false }, "Hide layer"))).not.toContain("structure");
    expect(changesOf(ed, () => doc.setPalette([rgba(9, 9, 9)], "Palette"))).toEqual(expect.arrayContaining(["palette"]));
    const other = doc.layers.find((l) => l.id !== ed.activeLayerId)!;
    expect(changesOf(ed, () => ed.setActiveLayer(other.id))).toEqual(["layer"]);
    expect(changesOf(ed, () => ed.setDocument(new PixelDocument({ width: 4, height: 4 })))).toEqual(["document"]);
  });

  it("a stroke reports its start and end, and its edit as history", () => {
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    ed.setPrimary(rgba(255, 0, 0));
    expect(changesOf(ed, () => ed.pointerDown(P(1, 1)))).toEqual(["stroke"]);
    expect(changesOf(ed, () => ed.pointerMove(P(3, 1)))).toEqual([]);
    expect(changesOf(ed, () => ed.pointerUp())).toEqual(["history", "stroke"]);
  });

  it("selection and frames name their own change", () => {
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    ed.doc.addFrame();
    expect(changesOf(ed, () => ed.selectAll())).toEqual(["selection"]);
    expect(changesOf(ed, () => ed.setActiveFrame(ed.doc.frames[1]!.id))).toEqual(["frame"]);
  });

  it("a keyboard nudge that lifts pixels names the selection (the options bar offers Done)", () => {
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    ed.setPrimary(rgba(255, 0, 0));
    ed.pointerDown(P(1, 1));
    ed.pointerUp();
    ed.selectAll();
    expect(ed.floating).toBeNull();
    expect(changesOf(ed, () => ed.nudge(1, 0))).toContain("selection");
    expect(ed.floating).not.toBeNull();
    // Moving pixels that are already lifted changes no options: no state event.
    expect(changesOf(ed, () => ed.nudge(1, 0))).toEqual([]);
  });
});

describe("event to render mapping", () => {
  it("an event without a payload renders everything", () => {
    expect(partsForChange(undefined)).toBe(ALL_PARTS);
    expect(partsForChange("unknown-kind" as StateChange)).toBe(ALL_PARTS);
    // Names inherited from Object.prototype are not known changes either.
    for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
      expect(partsForChange(name as StateChange)).toBe(ALL_PARTS);
    }
  });

  it("whole-document changes render everything", () => {
    for (const change of ["document", "structure"] as const) expect(partsForChange(change)).toBe(ALL_PARTS);
  });

  it("each narrow change renders only the parts that show it", () => {
    expect(partsForChange("tool")).toBe(Part.tool | Part.options);
    expect(partsForChange("settings")).toBe(Part.options);
    expect(partsForChange("selection")).toBe(Part.options);
    expect(partsForChange("stroke")).toBe(Part.options);
    expect(partsForChange("colors")).toBe(Part.colors);
    expect(partsForChange("palette")).toBe(Part.colors);
    expect(partsForChange("layer")).toBe(Part.layers);
    expect(partsForChange("layer-properties")).toBe(Part.layers);
    expect(partsForChange("frame")).toBe(Part.frames);
    expect(partsForChange("clip")).toBe(Part.frames);
    // The chrome (history buttons, title, Save, panel actions) follows every render.
    expect(partsForChange("history")).toBe(0);
    expect(partsForChange("onion")).toBe(0);
  });

  it("no narrow change renders the status bar, which follows the view and the document", () => {
    const narrow: StateChange[] = ["palette", "layer-properties", "history", "tool", "settings", "colors", "layer", "frame", "clip", "onion", "stroke", "selection"];
    for (const change of narrow) expect(partsForChange(change) & Part.status).toBe(0);
  });
});

describe("render queue", () => {
  it("coalesces every part asked for in a task into one render in a microtask", async () => {
    const { Workspace } = await import("../../src/ui/workspace.js");
    const renders: number[] = [];
    const fake = { renderQueued: false, renderParts: 0, render: (parts: number) => renders.push(parts) };
    const queue = (parts?: number) => Workspace.prototype.queueRender.call(fake as never, parts);
    queue(partsForChange("colors"));
    queue(partsForChange("layer"));
    queue(partsForChange("history"));
    expect(renders).toEqual([]);
    await Promise.resolve();
    expect(renders).toEqual([Part.colors | Part.layers]);
    queue();
    await Promise.resolve();
    expect(renders).toEqual([Part.colors | Part.layers, ALL_PARTS]);
    expect(fake.renderParts).toBe(0);
  });
});
