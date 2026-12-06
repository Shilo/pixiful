/**
 * Workspace dialogs: the shared dialog shell and the New, Resize, Rename and Shortcuts dialogs.
 */
import type { Anchor } from "../core/index.js";
import { alt, h, isMac, mod, shift, tip } from "./dom.js";
import { selectBox } from "./host-chrome.js";
import { TOOLS, SIZE_PRESETS } from "./workspace-shared.js";
import type { Workspace } from "./workspace.js";
import * as Popovers from "./popovers.js";
import * as MainMenu from "./main-menu.js";
import * as FileIO from "./file-io.js";

export function dialog(ws: Workspace, title: string, body: HTMLElement, actions: Array<{ label: string; primary?: boolean; danger?: boolean; run: (event: MouseEvent) => boolean | void | Promise<boolean | void> }>,
  options?: { focus?: (dialog: HTMLDialogElement) => HTMLElement | null | undefined; busy?: () => boolean;
    pendingFocus?: () => HTMLElement; onEscape?: () => boolean; onClose?: () => void }): HTMLDialogElement {
  Popovers.closePopover(ws);
  const titleId = `pe-dlg-${++ws.dialogCount}`;
  const d = h("dialog", { "aria-labelledby": titleId, "aria-modal": "true", tabindex: -1 });
  const form = h("form", { method: "dialog" });
  if (options) form.addEventListener("submit", (event) => event.preventDefault());
  // Host-local modal: the scrim and dialog live inside the editor, so an
  // embedded editor never covers or freezes the host page. Everything else
  // in the editor becomes inert while it is open.
  const scrim = h("div", { class: "scrim" }, d);
  // Safari does not focus buttons on click, so fall back to the last pressed control.
  const active = ws.root.activeElement as HTMLElement | null;
  const invoker = active && active !== ws.els.canvas ? active : (ws.lastPressed ?? active);
  const madeInert: HTMLElement[] = [];
  for (const el of ws.app.children) {
    if (el instanceof HTMLElement && !el.inert && el !== scrim && !el.classList.contains("sr-only")) {
      el.inert = true;
      madeInert.push(el);
    }
  }
  const err = h("div", { class: "error-text", role: "alert" });
  form.append(
    h("h2", { id: titleId }, title),
    h("div", { class: "body" }, body, err),
    h(
      "div",
      { class: "actions" },
      ...actions.map((a) =>
        h("button", {
          // Recovery sets its own focus. An implicit Enter submit would bypass the action button.
          type: a.primary && !options ? "submit" : "button",
          class: a.primary ? "primary" : a.danger ? "danger" : "btn",
          autofocus: a.primary && !options ? true : undefined,
          onclick: async (ev: Event) => {
            ev.preventDefault();
            const btn = ev.currentTarget as HTMLButtonElement;
            if (btn.dataset.busy || options?.busy?.() || btn.getAttribute("aria-disabled") === "true") return;
            err.textContent = "";
            btn.dataset.busy = "1";
            if (a.primary) {
              // No double submits while work is pending. Focus moves to Cancel first, so Escape
              // still reaches the dialog (a disabled focused button drops focus to <body>).
              if (ws.root.activeElement === btn) (options?.pendingFocus?.() ?? d.querySelector<HTMLElement>(".actions button:not(.primary)") ?? d).focus();
              btn.disabled = true;
            }
            try {
              const keep = await a.run(ev as MouseEvent);
              if (keep !== false) closeNow();
            } catch (e) {
              // A cancelled dialog has nothing left to report.
              if (d.open && !(e instanceof DOMException && e.name === "AbortError")) err.textContent = e instanceof Error ? e.message : String(e);
            } finally {
              delete btn.dataset.busy;
              btn.disabled = false;
            }
          },
        }, a.label),
      ),
    ),
  );
  d.append(form);
  d.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.key === "Tab") {
      // Keep keyboard focus inside the dialog (the host page itself stays usable).
      const items = [...d.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])")]
        .filter((item) => item.getClientRects().length)
        .filter((item) => item instanceof HTMLInputElement && item.type === "radio"
          ? item.checked || !d.querySelector('input[type="radio"]:checked')
          : true);
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const cur = ws.root.activeElement;
      if (ev.shiftKey && (cur === first || !d.contains(cur))) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && (cur === last || !d.contains(cur))) {
        ev.preventDefault();
        first.focus();
      }
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      dismiss(false);
    }
  });
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    options?.onClose?.();
    ws.transientDialogs.delete(dismiss);
    // Closing the dialog by any route (Cancel, Escape, teardown) cancels its pending work.
    ws.exportAbort?.abort();
    scrim.remove();
    for (const el of madeInert) el.inert = false;
    // Return focus to whatever opened the dialog (or the canvas).
    const back = invoker && invoker.isConnected && !invoker.closest("[inert]") ? invoker : ws.els.canvas;
    back.focus({ preventScroll: true });
  };
  // The close event arrives a task later. Settling at once means a key typed straight after
  // Escape reaches the editor instead of the dialog that just closed.
  const closeNow = () => {
    d.close();
    settle();
  };
  const dismiss = (force: boolean) => {
    if (force || (!options?.busy?.() && !options?.onEscape?.())) closeNow();
  };
  d.addEventListener("close", settle);
  ws.app.append(scrim);
  d.show();
  ws.transientDialogs.add(dismiss);
  (options?.focus?.(d) ?? d.querySelector<HTMLElement>("[autofocus]"))?.focus({ preventScroll: true });
  d.scrollTop = 0;
  return d;
}

export async function confirmDiscard(ws: Workspace): Promise<boolean> {
  if (!ws.editor.dirty) return true;
  return new Promise((resolve) => {
    let answered = false;
    const d = dialog(ws, "Discard unsaved changes?", h("p", { style: "margin:0;color:var(--pixiful-label-2)" }, `“${ws.title}” has changes that are not saved.`), [
      { label: "Keep editing", run: () => { answered = true; resolve(false); } },
      { label: "Discard", danger: true, run: () => { answered = true; resolve(true); } },
    ]);
    d.addEventListener("close", () => { if (!answered) resolve(false); });
  });
}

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
