/**
 * The New, Rename, Canvas size and Shortcuts dialogs. They load with the other rare dialogs
 * (lazy-dialogs.ts), not with the editor.
 */
import type { Anchor } from "../core/index.js";
import { alt, h, isMac, mod, shift } from "./dom.js";
import { selectBox } from "./host-chrome.js";
import { TOOLS, AI_TOOL, SIZE_PRESETS } from "./workspace-shared.js";
import * as AiTool from "./ai-tool.js";
import type { Workspace } from "./workspace.js";
import { confirmDiscard, dialog } from "./dialogs.js";
import * as MainMenu from "./main-menu.js";
import * as FileIO from "./file-io.js";

export function sizeFields(ws: Workspace, w: number, hgt: number) {
  const wi = h("input", { type: "number", min: 1, max: 4096, value: w, "aria-label": "Width in pixels", required: true });
  const hi = h("input", { type: "number", min: 1, max: 4096, value: hgt, "aria-label": "Height in pixels", required: true });
  const read = () => {
    const W = Number(wi.value);
    const H = Number(hi.value);
    if (!Number.isInteger(W) || !Number.isInteger(H) || W < 1 || H < 1 || W > 4096 || H > 4096) {
      throw new Error("Width and height must be whole numbers from 1 to 4096.");
    }
    return [W, H] as const;
  };
  return { wi, hi, read };
}

export function openNewDialog(ws: Workspace): void {
  if (!ws.allowed("replaceDocument")) return;
  const doc = ws.editor.doc;
  const f = sizeFields(ws, doc.width, doc.height);
  const presets = h("div", { class: "presets" }, ...SIZE_PRESETS.map((n) => h("button", { type: "button", "data-n": n, "aria-pressed": "false", onclick: () => { f.wi.value = String(n); f.hi.value = String(n); syncPresets(); } }, `${n} × ${n}`)));
  // The preset matching the fields reads as selected.
  const syncPresets = () => {
    for (const b of presets.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(f.wi.value === b.dataset.n && f.hi.value === b.dataset.n));
  };
  f.wi.addEventListener("input", syncPresets);
  f.hi.addEventListener("input", syncPresets);
  queueMicrotask(syncPresets);
  const bgSel = h("select", { "aria-label": "Background" }, h("option", { value: "transparent" }, "Transparent"), h("option", { value: "white" }, "White"), h("option", { value: "secondary" }, "Second color"));
  dialog(ws,
    "New drawing",
    h("div", { style: "display:grid;gap:10px" },
      h("div", { class: "row" }, h("span", {}, "Size"), f.wi, h("span", {}, "×"), f.hi, h("span", { style: "color:var(--pixiful-label-2)" }, "px")),
      presets,
      h("div", { class: "row" }, h("span", {}, "Background"), selectBox(bgSel))),
    [
      { label: "Cancel", run: () => {} },
      { label: "Create", primary: true, run: async () => {
        const [W, H] = f.read();
        if (!(await confirmDiscard(ws))) return false;
        const bg = bgSel.value === "white" ? 0xffffffff : bgSel.value === "secondary" ? ws.editor.secondary : undefined;
        FileIO.newDocument(ws, W, H, bg);
      } },
    ],
  );
}

export function openRenameDialog(ws: Workspace): void {
  const input = h("input", { type: "text", value: ws.title, "aria-label": "Name", maxlength: 80, style: "width:100%" });
  dialog(ws, "Rename drawing", h("div", {},
    input,
    h("p", { class: "muted" }, "This changes the name in Pixiful. Any existing file keeps its filename."),
  ), [
    { label: "Cancel", run: () => {} },
    { label: "Rename", primary: true, run: () => {
      const v = input.value.trim();
      if (!v) throw new Error("Give your drawing a name.");
      ws.title = v;
      ws.queueRender();
      ws.opts.onChange?.();
    } },
  ]);
  queueMicrotask(() => input.select());
}

export function openResizeDialog(ws: Workspace): void {
  if (!ws.allowed("canvasSize")) return;
  const doc = ws.editor.doc;
  const f = sizeFields(ws, doc.width, doc.height);
  let anchor: Anchor = "c";
  const anchors: Anchor[] = ["nw", "n", "ne", "w", "c", "e", "sw", "s", "se"];
  const grid = h("div", { class: "anchor-grid", role: "radiogroup", "aria-label": "Anchor" });
  const paint = () => grid.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.a === anchor)));
  const names: Record<Anchor, string> = { nw: "Top left", n: "Top", ne: "Top right", w: "Left", c: "Center", e: "Right", sw: "Bottom left", s: "Bottom", se: "Bottom right" };
  for (const a of anchors) grid.append(h("button", { type: "button", role: "radio", "data-a": a, "aria-label": names[a], "data-tip": names[a], onclick: () => { anchor = a; paint(); } }));
  paint();
  dialog(ws,
    "Canvas size",
    h("div", { style: "display:grid;gap:10px" },
      h("div", { class: "row" }, h("span", {}, "Size"), f.wi, h("span", {}, "×"), f.hi),
      h("div", { class: "row" }, h("span", {}, "Keep art at"), grid),
      h("p", { style: "margin:0;color:var(--pixiful-label-2)" }, "Adds or trims space around your drawing. Your pixels stay the same size.")),
    [
      { label: "Cancel", run: () => {} },
      { label: "Apply", primary: true, run: () => {
        const [W, H] = f.read();
        ws.editor.commitFloating();
        ws.editor.doc.resize(W, H, anchor);
        ws.viewport.fit();
      } },
    ],
  );
}

export function openShortcuts(ws: Workspace): void {
  const ed = ws.editor;
  const doc = ed.doc;
  const row = (visible: boolean, label: string, keys: string): Array<[string, string]> => visible ? [[label, keys]] : [];
  const rows: Array<[string, Array<[string, string]>]> = [
    ["Touch", [["Zoom", "Pinch"], ["Move the view", "Two-finger drag"], ["Undo", "Two-finger tap"], ["Redo", "Three-finger tap"], ...row(ws.app.dataset.chrome !== "none", "Zen mode", "Four-finger tap"), ["Cancel a stroke", "Add a second finger"], ["Pen", "Draws; your palm is ignored"]]],
    ["Tools", [
      ...TOOLS.filter(({ id }) => ed.toolAllowed(id)).map(({ name, key }): [string, string] => [name, key]),
      ...row(AiTool.aiVisible(ws) && !!AiTool.aiKey(ws), "Generate with AI", AI_TOOL.key),
      ...ws.hostTools.flatMap(({ label, key }) => row(!!key, label, key ?? "")),
      ["Move the view (hold)", "Space"], ["Pick a color (hold)", alt.replace("+", "")],
    ]],
    ["Drawing", [["Undo", `${mod}Z`], ["Redo", `${mod}${shift}Z`], ["Brush size", "[ ]"], ["Swap the two colors", "X"], ["Draw with the second color", "Right-click"], ...row(ed.toolAllowed("shape"), "Straight or square shape", `${shift.replace("+", "")} drag`), ["Mirror left–right", `${shift}S`], ["Draw with the keyboard", "Arrows, then Enter"]]],
    ["Selection", ed.toolAllowed("select") ? [["Select all", `${mod}A`], ["Deselect", `${mod}D`], ["Select everything else", `${shift}I`], ["Copy / cut / paste", `${mod}C / X / V`], ["Nudge", "Arrows (Shift ×8)"], ["Place / cancel", "Enter / Esc"], ["Erase selection", "Delete"]] : []],
    ["View", [["Zoom", "+ / − / wheel / pinch"], ["Fit to window", "0 / double middle-click"], ["Actual size", "1"], ["Pixel grid", `${mod}'`], ...row(MainMenu.fullscreenItems(ws).length > 0, "Full screen", isMac ? "⌃⌘F" : "F11"), ...row(ws.app.dataset.chrome !== "none", "Zen mode", "F")]],
    ["Layers and frames", [
      ...row(doc.can("layers"), "New layer", `${shift}N`),
      ...row(doc.can("frames"), "New frame", `${alt}N`),
      ...row(doc.can("frames"), "Duplicate frame", `${shift}${alt}N`),
      ...row(ws.timelineAvailable, "Previous / next frame", ", / ."),
      ...row(ws.timelineAvailable, "Play / pause", "Enter"),
      ...row(ws.timelineAvailable && !ws.viewport.hasDisplay, "Onion skin", "O"),
    ]],
    ...(ws.aiTool.surface && AiTool.aiVisible(ws) ? [["Generate", ws.aiTool.surface.shortcuts()] as [string, Array<[string, string]>]] : []),
    ["File", [
      ...row(doc.can("replaceDocument"), "New", `${mod}${alt}N`),
      ...row(doc.can("replaceDocument"), "Open", `${mod}O`),
      ["Save", `${mod}S`],
      ...row(ws.canOpenExport, "Export", `${mod}${shift}E`),
    ]],
  ];
  const coarse = matchMedia("(any-pointer: coarse)").matches;
  const sheet = h("div", { class: "sheet" });
  for (const [group, items] of rows) {
    if (!items.length || (group === "Touch" && !coarse)) continue;
    sheet.append(h("section", {}, h("h3", {}, group), ...items.map(([a, b]) => h("div", {}, h("span", {}, a), h("kbd", {}, b)))));
  }
  const d = dialog(ws, "Shortcuts and gestures", sheet, [{ label: "Done", primary: true, run: () => {} }]);
  d.classList.add("wide");
  d.scrollTop = 0;
}
