/**
 * The New, Rename, Canvas size and Shortcuts dialogs. They load with the other rare dialogs
 * (lazy-dialogs.ts), not with the editor.
 */
import type { Anchor } from "../core/index.js";
import { alt, follow, h, isMac, mod, shift } from "./dom.js";
import { keyed } from "../index.js";
import type { Catalog } from "./i18n.js";

type Shortcuts = Catalog["document"]["shortcuts"];
import { selectBox } from "./host-chrome.js";
import { TOOLS, AI_TOOL, SIZE_PRESETS } from "./workspace-shared.js";
import * as AiTool from "./ai-tool.js";
import type { Workspace } from "./workspace.js";
import { confirmDiscard, dialog } from "./dialogs.js";
import * as MainMenu from "./main-menu.js";
import * as FileIO from "./file-io.js";

export function sizeFields(ws: Workspace, w: number, hgt: number) {
  const wi = h("input", { type: "number", min: 1, max: 4096, value: w, "aria-label": ws.l("document.size.width"), required: true });
  const hi = h("input", { type: "number", min: 1, max: 4096, value: hgt, "aria-label": ws.l("document.size.height"), required: true });
  const read = () => {
    const W = Number(wi.value);
    const H = Number(hi.value);
    if (!Number.isInteger(W) || !Number.isInteger(H) || W < 1 || H < 1 || W > 4096 || H > 4096) {
      throw keyed(new Error("Width and height must be whole numbers from 1 to 4096."), "document.size.invalid");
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
  const bgSel = h("select", { "aria-label": ws.l("document.new.background") }, h("option", { value: "transparent" }, ws.l("document.new.transparent")), h("option", { value: "white" }, ws.l("document.new.white")), h("option", { value: "secondary" }, ws.l("document.new.secondary")));
  let creating = false;
  dialog(ws,
    ws.l("document.new.title"),
    h("div", { style: "display:grid;gap:10px" },
      h("div", { class: "row" }, h("span", {}, ws.l("document.size.label")), f.wi, h("span", {}, "×"), f.hi, h("span", { style: "color:var(--pixiful-label-2)" }, "px")),
      presets,
      h("div", { class: "row" }, h("span", {}, ws.l("document.new.background")), selectBox(bgSel))),
    [
      { label: ws.l("dialog.cancel"), run: () => {} },
      { label: ws.l("document.new.create"), primary: true, run: async () => {
        const [W, H] = f.read();
        const bg = bgSel.value === "white" ? 0xffffffff : bgSel.value === "secondary" ? ws.editor.secondary : undefined;
        creating = true;
        try { return await FileIO.createDrawing(ws, W, H, bg); }
        finally { creating = false; }
      } },
    ],
    { busy: () => creating, focus: (d) => d.querySelector(".primary"), submit: true },
  );
}

export function openRenameDialog(ws: Workspace): void {
  const input = h("input", { type: "text", value: ws.title, "aria-label": ws.l("document.rename.name"), maxlength: 80, style: "width:100%" });
  dialog(ws, ws.l("document.rename.title"), h("div", {},
    input,
    h("p", { class: "muted" }, ws.l("document.rename.note")),
  ), [
    { label: ws.l("dialog.cancel"), run: () => {} },
    { label: ws.l("document.rename.confirm"), primary: true, run: () => {
      const v = input.value.trim();
      if (!v) throw keyed(new Error("Give your drawing a name."), "document.rename.empty");
      const changed = v !== ws.title;
      ws.title = v;
      if (changed && ws.standaloneFeedback) ws.editor.markUnsaved();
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
  const grid = h("div", { class: "anchor-grid", role: "radiogroup", "aria-label": ws.l("document.resize.anchor") });
  const paint = () => grid.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.a === anchor)));
    for (const a of anchors) grid.append(h("button", { type: "button", role: "radio", "data-a": a, "aria-label": ws.l(`document.resize.anchors.${a}`), "data-tip": ws.l(`document.resize.anchors.${a}`), onclick: () => { anchor = a; paint(); } }));
  paint();
  dialog(ws,
    ws.l("document.resize.title"),
    h("div", { style: "display:grid;gap:10px" },
      h("div", { class: "row" }, h("span", {}, ws.l("document.size.label")), f.wi, h("span", {}, "×"), f.hi),
      h("div", { class: "row" }, h("span", {}, ws.l("document.resize.keep")), grid),
      h("p", { style: "margin:0;color:var(--pixiful-label-2)" }, ws.l("document.resize.note"))),
    [
      { label: ws.l("dialog.cancel"), run: () => {} },
      { label: ws.l("document.resize.apply"), primary: true, run: () => {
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
  const coarse = matchMedia("(any-pointer: coarse)").matches;
  const sheet = h("div", { class: "sheet" });
  // The sheet lists what is available when it opens; its words are written again when the language changes.
  const fill = () => {
    const a = (key: keyof Shortcuts["action"]): string => ws.t(`document.shortcuts.action.${key}`);
    const k = (key: keyof Shortcuts["keys"], vars?: Record<string, unknown>): string => ws.t(`document.shortcuts.keys.${key}`, vars);
    const group = (key: keyof Shortcuts["group"]): string => ws.t(`document.shortcuts.group.${key}`);
    const row = (visible: boolean, label: string, keys: string): Array<[string, string]> => visible ? [[label, keys]] : [];
    const rows: Array<[string, Array<[string, string]>]> = [
      ...(coarse ? [[group("touch"), [[a("zoom"), k("pinch")], [a("moveView"), k("twoFingerDrag")], [a("undo"), k("twoFingerTap")], [a("redo"), k("threeFingerTap")], ...row(ws.app.dataset.chrome !== "none", a("zen"), k("fourFingerTap")), [a("cancelStroke"), k("secondFinger")], [a("pen"), k("pen")]]] as [string, Array<[string, string]>]] : []),
      [group("tools"), [
        ...TOOLS.filter(({ id }) => ed.toolAllowed(id)).map(({ nameKey, key }): [string, string] => [ws.t(nameKey), key]),
        ...row(AiTool.aiVisible(ws) && !!AiTool.aiKey(ws), a("generate"), AI_TOOL.key),
        ...ws.hostTools.flatMap(({ label, key }) => row(!!key, label, key ?? "")),
        [a("moveViewHold"), "Space"], [a("pickColorHold"), alt.replace("+", "")],
      ]],
      [group("drawing"), [[a("undo"), `${mod}Z`], [a("redo"), `${mod}${shift}Z`], [a("brushSize"), "[ ]"], [a("swapColors"), "X"], [a("secondColor"), k("rightClick")], ...row(ed.toolAllowed("shape"), a("shape"), k("drag", { key: shift.replace("+", "") })), [a("mirror"), `${shift}S`], [a("keyboard"), k("arrowsThen", { key: "Enter" })]]],
      [group("selection"), ed.toolAllowed("select") ? [[a("selectAll"), `${mod}A`], [a("deselect"), `${mod}D`], [a("selectInverse"), `${shift}I`], [a("clipboard"), `${mod}C / X / V`], [a("nudge"), k("arrowsFast", { key: "Shift" })], [a("place"), "Enter / Esc"], [a("eraseSelection"), "Delete"]] : []],
      [group("view"), [[a("zoom"), k("zoom")], [a("fit"), k("fit")], [a("actualSize"), "1"], [a("pixelGrid"), `${mod}'`], ...row(MainMenu.fullscreenItems(ws).length > 0, a("fullscreen"), isMac ? "⌃⌘F" : "F11"), ...row(ws.app.dataset.chrome !== "none", a("zen"), "F")]],
      [group("layers"), [
        ...row(doc.can("layers"), a("newLayer"), `${shift}N`),
        ...row(doc.can("frames"), a("newFrame"), `${alt}N`),
        ...row(doc.can("frames"), a("duplicateFrame"), `${shift}${alt}N`),
        ...row(ws.timelineAvailable, a("stepFrame"), ", / ."),
        ...row(ws.timelineAvailable, a("play"), "Enter"),
        ...row(ws.timelineAvailable && !ws.viewport.hasDisplay, a("onion"), "O"),
      ]],
      ...(ws.aiTool.surface && AiTool.aiVisible(ws) ? [[group("generate"), ws.aiTool.surface.shortcuts()] as [string, Array<[string, string]>]] : []),
      [group("file"), [
        ...row(doc.can("replaceDocument"), a("new"), `${mod}${alt}N`),
        ...row(doc.can("replaceDocument"), a("open"), `${mod}O`),
        [a("save"), `${mod}S`],
        ...row(ws.canOpenExport, a("export"), `${mod}${shift}E`),
      ]],
    ];
    sheet.replaceChildren(...rows.filter(([, items]) => items.length).map(([title, items]) =>
      h("section", {}, h("h3", {}, title), ...items.map(([label, keys]) => h("div", {}, h("span", {}, label), h("kbd", {}, keys))))));
  };
  let d: HTMLDialogElement | undefined;
  follow(sheet, () => {
    // Before the dialog exists, and while it is open.
    if (!d || d.open) fill();
  });
  d = dialog(ws, ws.l("document.shortcuts.title"), sheet, [{ label: ws.l("document.shortcuts.done"), primary: true, run: () => {} }]);
  d.classList.add("wide");
  d.scrollTop = 0;
}
