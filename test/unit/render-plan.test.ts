// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { Editor, type StateChange } from "../../src/editor/editor.js";
import { PixelDocument, rgba } from "../../src/core/index.js";
import { ALL_PARTS, Part, partsForChange } from "../../src/ui/render-plan.js";
import { h } from "../../src/ui/dom.js";
import { createI18n } from "../../src/ui/i18n.js";
import type { Workspace } from "../../src/ui/workspace.js";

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
  it("a shortcut or rail pick keeps the editor's narrow render, even when leaving Generate for Select", async () => {
    const { Workspace } = await import("../../src/ui/workspace.js");
    const { AiToolState, pickTool } = await import("../../src/ui/ai-tool.js");
    const editor = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const renders: number[] = [];
    const ws: Workspace = Object.assign(Object.create(Workspace.prototype), {
      editor, aiTool: new AiToolState(), renderParts: 0, render: (parts: number) => renders.push(parts),
    });
    editor.events.on("state", (change) => ws.queueRender(partsForChange(change)));
    pickTool(ws, "fill");
    expect(ws.state().tool).toBe("fill");
    expect(renders).toEqual([]);
    await Promise.resolve();
    expect(renders).toEqual([Part.tool | Part.options]);

    // A separate change in the same task still gets its part of the render.
    editor.swapColors();
    pickTool(ws, "select");
    await Promise.resolve();
    expect(renders.at(-1)).toBe(Part.colors | Part.tool | Part.options);

    // Generate also uses Select internally, so setTool alone emits nothing.
    ws.aiTool.on = true;
    pickTool(ws, "select");
    expect(ws.aiOn).toBe(false);
    await Promise.resolve();
    expect(renders).toHaveLength(3);
    expect(renders.at(-1)).toBe(Part.tool | Part.options);
  });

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

it("lays out newly visible history controls but leaves the chrome in place for the unsaved dot", async () => {
  const { layoutKey } = await import("../../src/ui/layout.js");
  const editor = new Editor(new PixelDocument({ width: 8, height: 8 }));
  const app = document.createElement("div");
  const ws = {
    app, editor, els: new Proxy({}, { get: () => app }), panels: new Map(), hostTools: [],
    panelActions: {}, paintColors: [], hasHistory: false,
  } as unknown as Workspace;
  const empty = layoutKey(ws);
  editor.pointerDown(P(1, 1));
  editor.pointerUp();
  ws.hasHistory = true;
  const edited = layoutKey(ws);
  expect(edited).not.toBe(empty);
  expect(editor.dirty).toBe(true);
  editor.undo();
  expect(editor.dirty).toBe(false);
  expect(layoutKey(ws)).toBe(edited);
});

it("reuses a tool's settled layout only while the measured chrome and layout inputs match", async () => {
  const { Workspace } = await import("../../src/ui/workspace.js");
  const layout = await import("../../src/ui/layout.js");
  const editor = new Editor(new PixelDocument({ width: 8, height: 8 }));
  const app = document.createElement("div");
  const bar = document.createElement("div");
  bar.className = "float";
  app.append(bar);
  const viewport = { gestureActive: false };
  const ws = {
    app, editor, els: new Proxy({}, { get: () => bar }), panels: new Map(), hostTools: [], panelActions: {},
    viewport, toolLayouts: new Map(), paintColors: [], layoutChrome: Workspace.prototype.layoutChrome,
  } as unknown as Workspace;
  // happy-dom doesn't measure boxes. Use the real signature and stand in for docking the bars.
  const measure = vi.spyOn(layout, "layoutChrome").mockImplementation((w) => {
    w.lastLayoutKey = layout.layoutKey(w);
    w.layoutSignature = layout.layoutSignature(w);
  });
  const pick = async (tool: "fill" | "pencil", always = false) => {
    editor.setTool(tool);
    layout.requestLayout(ws, { always, toolOnly: true });
    await Promise.resolve();
    expect(ws.lastLayoutKey).toBe(layout.layoutKey(ws));
    expect(ws.layoutSignature).toBe(layout.layoutSignature(ws));
  };
  try {
    await pick("fill");
    await pick("pencil");
    await pick("fill");
    expect(measure).toHaveBeenCalledTimes(2);
    Object.defineProperty(bar, "offsetWidth", { value: 95 });
    await pick("pencil");
    expect(measure).toHaveBeenCalledTimes(3);
    await pick("fill");
    expect(measure).toHaveBeenCalledTimes(4);
    ws.title = "A new name";
    await pick("pencil");
    expect(measure).toHaveBeenCalledTimes(5);
    await pick("fill");
    viewport.gestureActive = true;
    await pick("pencil");
    expect(measure).toHaveBeenCalledTimes(7);
    viewport.gestureActive = false;
    await pick("fill");
    await pick("pencil");
    await pick("fill", true);
    expect(measure).toHaveBeenCalledTimes(10);
    await pick("pencil");
    await pick("fill");
    // A panel chip can keep its full measured width even when docking changes its visibility.
    bar.toggleAttribute("data-docked", true);
    await pick("pencil");
    expect(measure).toHaveBeenCalledTimes(13);
    bar.toggleAttribute("data-launcher", true);
    await pick("fill");
    expect(measure).toHaveBeenCalledTimes(14);
  } finally {
    measure.mockRestore();
  }
});

it("keeps translated tool descriptions, separate brush sizes and keyboard focus when switching tools", async () => {
  const { renderOptions, fillOptions } = await import("../../src/ui/tool-options.js");
  const i18n = createI18n();
  await i18n.setLocale("es");
  const editor = new Editor(new PixelDocument({ width: 8, height: 8 }));
  editor.updateSettings({ size: 2, eraserSize: 4 });
  const trigger = () => h("button", {}, h("span", { class: "tool-glyph" }));
  const els = { toolOptionsTrigger: trigger(), optionsMore: trigger(), quickOptions: trigger(), nativeOptions: h("div"), hostOptions: h("div") };
  const host = document.body.appendChild(h("div"));
  const root = host.attachShadow({ mode: "open" });
  root.append(...Object.values(els));
  const ws = { root, editor, els, hostTools: [], t: i18n.t } as unknown as Workspace;
  try {
    renderOptions(ws);
    const larger = () => els.nativeOptions.querySelectorAll("button")[1]!;
    larger().focus();
    editor.setTool("eraser");
    renderOptions(ws);
    await Promise.resolve();
    expect(root.activeElement).toBe(larger());
    expect(larger().getAttribute("aria-label")).toBe(i18n.t("options.size.larger"));
    for (const button of [els.toolOptionsTrigger, els.optionsMore, els.quickOptions]) {
      expect(button.getAttribute("aria-description")).toBe(i18n.t("tools.eraser.name"));
      expect(button.querySelectorAll(".tool-glyph svg")).toHaveLength(1);
    }
    larger().click();
    expect(editor.settings).toMatchObject({ size: 2, eraserSize: 5 });
    const full = h("div");
    fillOptions(ws, full, true, null);
    expect(full.querySelectorAll('[role="radio"]')).toHaveLength(2);
    expect(full.textContent).not.toContain(i18n.t("options.cleanLines.label"));
    editor.setTool("pencil");
    renderOptions(ws);
    larger().click();
    expect(editor.settings).toMatchObject({ size: 3, eraserSize: 5 });
    fillOptions(ws, full, true, null);
    expect(full.textContent).toContain(i18n.t("options.cleanLines.label"));
  } finally {
    host.remove();
  }
});
