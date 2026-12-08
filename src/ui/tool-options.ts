/**
 * Tool options: the options bar, its controls, the Options popover and the tools popover.
 */
import { clear, h, mod, setProp, setText, setTip, shift, tip } from "./dom.js";
import { HostChromeControls } from "./host-chrome.js";
import { icon, type IconName } from "./icons.js";
import type { Box } from "./fit.js";
import { TOOLS, AI_TOOL, hostTip, hostIcon, popoverFocusables } from "./workspace-shared.js";
import * as Popovers from "./popovers.js";
import * as AiTool from "./ai-tool.js";
import type { Workspace } from "./workspace.js";

export function seg<T extends string>(ws: Workspace, label: string, value: T, items: Array<{ value: T; icon?: IconName; text?: string; title: string }>, set: (v: T) => void): HTMLElement {
  return h(
    "div",
    { class: "seg", role: "radiogroup", "aria-label": label },
    ...items.map((it) =>
      h("button", {
        type: "button",
        role: "radio",
        "aria-checked": String(it.value === value),
        // A segment with words is named by its words (label in name); the longer line is its tooltip.
        "aria-label": it.text ?? it.title.replace(/ \(.*\)$/, ""),
        "data-tip": it.text ? tip(it.text, (it.title.match(/ \((.*)\)$/) ?? [])[1], it.title.replace(/ \(.*\)$/, "")) : it.title,
        html: it.icon ? icon(it.icon) : undefined,
        onclick: () => set(it.value),
      }, it.text ?? ""),
    ),
  );
}

/** Exact stepper for integer brush sizes: − 4 px + */
export function sizeControl(ws: Workspace, value: number, set: (n: number) => void): HTMLElement[] {
  const out = h("span", { class: "value", "aria-live": "polite" }, `${value} px`);
  return [
    h("button", { type: "button", class: "icon", "aria-label": "Smaller brush", "data-tip": tip("Smaller", "["), html: icon("minus"), disabled: value <= 1, onclick: () => set(value - 1) }),
    out,
    h("button", { type: "button", class: "icon", "aria-label": "Larger brush", "data-tip": tip("Larger", "]"), html: icon("plus"), disabled: value >= 64, onclick: () => set(value + 1) }),
  ];
}

/** A pressed/unpressed option in the bar: icon plus label (icon only when space is short). */
export function toggle(ws: Workspace, label: string, on: boolean, set: (v: boolean) => void, iconName: IconName = "check"): HTMLElement {
  return h(
    "button",
    { type: "button", class: "toggle", "aria-pressed": String(on), "aria-label": label, "data-key": label, "data-tip": label, onclick: () => set(!on) },
    h("span", { html: icon(iconName) }),
    h("span", { class: "label-text" }, label),
  );
}

/** A labeled switch with one plain line of explanation (options popover). */
export function switchRow(ws: Workspace, label: string, about: string, on: boolean, set: (v: boolean) => void): HTMLElement {
  return h(
    "button",
    { type: "button", class: "op-switch", role: "switch", "aria-checked": String(on), "aria-label": label, onclick: () => set(!on) },
    h("span", { class: "op-text" }, h("span", { class: "op-label" }, label), h("span", { class: "op-about" }, about)),
    h("span", { class: "sw", "aria-hidden": "true" }),
  );
}

export function renderOptions(ws: Workspace): void {
  const ed = ws.editor;
  const s = ed.settings;
  const host = ws.activeHostOptions;
  const hostName = host && ed.hostTool ? ed.hostTool : null;
  const activeHostTool = ws.hostTools.find((tool) => tool.active());
  const activeTool = ws.aiOn ? AI_TOOL : TOOLS.find((tool) => tool.id === ed.tool);
  const key = JSON.stringify([ws.aiOn, ed.tool, hostName, activeHostTool?.label, activeHostTool?.icon, s, !!ed.selection, !!ed.floating, ed.isHolding, !!host?.details?.length]);
  const changed = key !== ws.lastOptionsKey;
  if (changed) {
    ws.lastOptionsKey = key;
    const label = activeHostTool?.label ?? activeTool?.name ?? "Hand";
    // A settings or selection change keeps the glyph: it is redrawn only when the tool's icon changes.
    const glyphKey = activeHostTool ? activeHostTool.icon : activeTool?.icon ?? "hand";
    const redraw = glyphKey !== ws.shownToolGlyph;
    ws.shownToolGlyph = glyphKey;
    for (const button of [ws.els.toolOptionsTrigger, ws.els.optionsMore, ws.els.quickOptions]) {
      const glyph = button.querySelector(".tool-glyph")!;
      if (redraw && activeHostTool) glyph.replaceChildren(hostIcon(activeHostTool.icon));
      else if (redraw) glyph.innerHTML = icon(activeTool?.icon ?? "hand");
      setTip(button, tip("Tool options", undefined, label.replaceAll("|", "/")));
    }
    fillOptions(ws, ws.els.nativeOptions, false, hostName);
  }
  if (host || ws.els.hostOptions.childElementCount) {
    ws.hostOptionControls.update(host?.controls);
    setProp(ws.els.hostOptions, "hidden", !host?.controls?.length);
  }
  ws.optionsPopRefresh?.();
}

/**
 * Builds the active tool's options into `o`, keeping keyboard focus on the same control.
 *
 * The bar (`full` false) shows the main option and any option that is
 * switched on. The popover (`full` true) shows
 * every option with a label and a line of explanation.
 */
export function fillOptions(ws: Workspace, o: HTMLElement, full: boolean, hostName: string | null): void {
  if (hostName !== null) {
    o.replaceChildren(...(full ? [h("span", { class: "tool-name" }, hostName)] : []));
    return;
  }
  if (ws.aiOn) return ws.aiTool.surface ? ws.aiTool.surface.fill(o, full) : o.replaceChildren();
  const ed = ws.editor;
  const s = ed.settings;
  const focused = ws.root.activeElement as HTMLElement | null;
  const refocus = focused && o.contains(focused) ? focused.getAttribute("aria-label") : null;
  if (refocus) {
    queueMicrotask(() => {
      const next = [...o.querySelectorAll<HTMLElement>("[aria-label]")].find((el) => el.getAttribute("aria-label") === refocus);
      (next && !(next as HTMLButtonElement).disabled ? next : o.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
    });
  }
  clear(o);
  const toolName = ed.tool === "hand" ? "Hand" : (TOOLS.find((t) => t.id === ed.tool)?.name ?? ed.tool);
  if (full) o.append(h("span", { class: "tool-name" }, toolName));
  const sep = () => h("span", { class: "sep" });
  const hint = (text: string) => h("span", { class: "hint" }, text);
  /** A labeled row in the popover; inline in the bar. */
  const row = (label: string, ...controls: HTMLElement[]) => (full ? [h("div", { class: "op-row" }, h("span", { class: "op-label" }, label), h("span", { class: "op-ctl" }, ...controls))] : [sep(), ...controls]);
  /** An action: icon in the bar, icon and words in the popover. */
  const act = (n: IconName, title: string, fn: () => void, cls = "") =>
    h("button", { type: "button", class: `${full ? "op-act" : "icon"} ${cls}`.trim(), "aria-label": title.replace(/ \(.*\)$/, ""), "data-tip": full ? undefined : title, html: icon(n), onclick: fn }, full ? h("span", {}, title.replace(/ \(.*\)$/, "")) : null);
  const tips = [
    { value: "square" as const, icon: "square" as const, title: "Square tip" },
    { value: "round" as const, icon: "round" as const, title: "Round tip" },
  ];
  const mirrors = (): HTMLElement[] => {
    const x = () => ed.updateSettings({ mirrorX: !s.mirrorX });
    const y = () => ed.updateSettings({ mirrorY: !s.mirrorY });
    if (full) {
      return [
        switchRow(ws, "Mirror left–right", "Draws the same on both sides", s.mirrorX, x),
        switchRow(ws, "Mirror top–bottom", "Draws the same above and below", s.mirrorY, y),
      ];
    }
    // In the bar a mirror shows only while it is on, so its state is never hidden.
    const out: HTMLElement[] = [];
    if (s.mirrorX) out.push(toggle(ws, "Mirror left–right", true, x, "flipV"));
    if (s.mirrorY) out.push(toggle(ws, "Mirror top–bottom", true, y, "flipH"));
    return out.length ? [sep(), ...out] : [];
  };
  switch (ed.tool) {
    case "pencil":
      o.append(...row("Size", ...sizeControl(ws, s.size, (n) => ed.updateSettings({ size: n }))));
      if (full) {
        if (s.size > 2) o.append(...row("Tip", seg(ws, "Tip", s.shape, tips, (v) => ed.updateSettings({ shape: v }))));
        o.append(switchRow(ws, "Clean lines", s.size === 1 ? "Removes the extra corner pixels as you draw (pixel-perfect)" : "Works with a 1 px pencil", s.pixelPerfect, (v) => ed.updateSettings({ pixelPerfect: v })));
      }
      o.append(...mirrors());
      break;
    case "eraser":
      o.append(...row("Size", ...sizeControl(ws, s.eraserSize, (n) => ed.updateSettings({ eraserSize: n }))));
      if (full && s.eraserSize > 2) o.append(...row("Tip", seg(ws, "Tip", s.shape, tips, (v) => ed.updateSettings({ shape: v }))));
      o.append(...mirrors());
      break;
    case "fill":
      o.append(...row("Fill", seg(ws, "Fill", s.fillGlobal ? "global" : "contiguous", [
        { value: "contiguous", text: "This area", title: "Fill the area you click" },
        { value: "global", text: "Everywhere", title: "Fill every pixel of that color" },
      ], (v) => ed.updateSettings({ fillGlobal: v === "global" }))));
      o.append(...mirrors());
      break;
    case "picker":
      if (full) o.append(hint("Pick a color from the canvas."));
      break;
    case "shape":
      o.append(...row("Shape", seg(ws, "Shape", s.shapeKind, [
        { value: "line", icon: "line", title: "Line (L)" },
        { value: "rect", icon: "rect", title: "Rectangle (U)" },
        { value: "ellipse", icon: "ellipse", title: `Oval (${shift}U)` },
      ], (v) => ed.updateSettings({ shapeKind: v }))));
      if (s.shapeKind !== "line") {
        if (full) o.append(switchRow(ws, "Filled", "Fills the shape with your color", s.shapeFilled, (v) => ed.updateSettings({ shapeFilled: v })));
        else o.append(toggle(ws, "Filled", s.shapeFilled, (v) => ed.updateSettings({ shapeFilled: v }), "filled"));
      }
      o.append(...mirrors());
      break;
    case "select":
      o.append(...row("Select", seg(ws, "Selection mode", s.selectMode, [
        { value: "rect", text: "Box", title: "Drag a box (M)" },
        { value: "wand", text: "Same color", title: "Click a color to select it (W)" },
      ], (v) => ed.updateSettings({ selectMode: v }))));
      break;
    case "move":
      if (!ed.selection && !ed.floating && full) o.append(hint("Drag to move this layer"));
      break;
    case "hand":
      o.append(hint("Drag to pan"));
      break;
  }
  // Selection actions belong to whatever tool is active: a selection also limits where you can paint.
  if (ed.selection || ed.floating || ed.tool === "move") {
    const actions = h("div", { class: full ? "op-acts" : "acts" });
    if (ed.tool === "select" || ed.tool === "move") {
      actions.append(
        act("flipH", "Flip horizontally", () => ed.transform("flipH"), "xf"),
        act("flipV", "Flip vertically", () => ed.transform("flipV"), "xf"),
        act("rotate", "Rotate 90°", () => ed.transform("rotate"), "xf"),
      );
      if (ed.selection && !ed.floating) {
        if (ed.doc.can("canvasSize")) actions.append(act("crop", "Crop to selection", () => ed.cropToSelection(), "xf"));
        actions.append(act("trash", "Erase selection (Delete)", () => ed.deleteSelection()));
      }
    }
    if (ed.selection && !ed.floating) actions.append(act("close", `Deselect (${mod}D)`, () => ed.deselect()));
    if (actions.childElementCount) o.append(...(full ? [] : [sep()]), actions);
    if (ed.floating) o.append(...(full ? [] : [sep()]), h("button", { type: "button", class: "primary", onclick: () => void ed.placeFloating() }, "Done"));
  }
}

/** Narrowest hosts: every tool in a popover above the single-tool dock. */
export function toggleToolsPopover(ws: Workspace, anchor: HTMLElement): void {
  Popovers.togglePopover(ws, anchor, () => openToolsPopover(ws, anchor));
}

export function openToolsPopover(ws: Workspace, anchor: HTMLElement): void {
  const box = h("div", { class: "tools-pop", role: "toolbar", "aria-label": "Tools" });
  for (const t of (AiTool.aiVisible(ws) ? [...TOOLS, AI_TOOL] : TOOLS).filter((x) => ws.editor.toolAllowed(x === AI_TOOL ? "select" : x.id))) {
    box.append(h("button", {
      type: "button",
      "aria-label": t.name,
      "aria-pressed": String(ws.editor.hostTool === null && AiTool.isTool(ws, t.id)),
      "data-tip": tip(t.name, t === AI_TOOL ? AiTool.aiKey(ws) : t.key, t.about),
      html: icon(t.icon),
      onclick: () => {
        AiTool.pickTool(ws, t.id);
        Popovers.closePopover(ws);
        anchor.isConnected && ws.els.rail.querySelector<HTMLElement>(`[data-tool="${t.id}"]`)?.focus();
      },
    }));
  }
  ws.hostTools.forEach((t, i) => {
    const b = h("button", {
      type: "button",
      "aria-label": t.label,
      "aria-pressed": String(t.active()),
      "data-tip": hostTip(t),
      onclick: () => {
        ws.callHost(() => t.select());
        Popovers.closePopover(ws);
        anchor.isConnected && ws.els.rail.querySelector<HTMLElement>(`[data-host-tool="${i}"]`)?.focus();
      },
    });
    b.append(hostIcon(t.icon));
    box.append(b);
  });
  Popovers.openPopover(ws, anchor, box, "above");
}

/** Every option of the active tool, labeled, in a popover (More in the bar; Options on compact hosts). */
export function openOptionsPopover(ws: Workspace, anchor: HTMLElement): void {
  const box = h("div", { class: "options-pop", role: "dialog", "aria-label": "Tool options", tabindex: -1 });
  const native = h("div", { class: "native-options" });
  const controls = new HostChromeControls(h("div", { class: "host-options-full" }));
  const details = h("div", { class: "host-option-details" });
  box.append(native, controls.container, details);
  let nativeKey = "";
  const refresh = () => {
    const focused = ws.root.activeElement;
    const previous = focused && box.contains(focused) ? popoverFocusables(box) : [];
    const index = previous.findIndex((item) => item === focused);
    const options = ws.activeHostOptions;
    if (nativeKey !== ws.lastOptionsKey) {
      nativeKey = ws.lastOptionsKey;
      fillOptions(ws, native, true, options ? ws.editor.hostTool : null);
    }
    controls.update(anchor === ws.els.toolOptionsTrigger ? [] : options?.controls);
    const lines = options?.details ?? [];
    while (details.children.length > lines.length) details.lastElementChild?.remove();
    lines.forEach((text, i) => {
      const line = details.children[i] ?? details.appendChild(h("p"));
      setText(line, text);
    });
    if (index < 0) return;
    const current = popoverFocusables(box);
    const same = current.find((item) => item === focused);
    if (same === ws.root.activeElement) return;
    // Prefer the next surviving control, then the previous one. If the host
    // replaced the whole set, keep the same position where possible.
    const next = previous.slice(index + 1).find((item) => current.includes(item));
    const prior = previous.slice(0, index).findLast((item) => current.includes(item));
    const fallback = next ?? prior ?? current[Math.min(index, current.length - 1)] ?? box;
    if (same) same.focus({ preventScroll: true });
    else fallback.focus();
  };
  refresh();
  Popovers.openPopover(ws, anchor, box, () => {
    const view = ws.app.getBoundingClientRect();
    if (ws.activeHostOptions && view.width >= 640 && view.height <= 480) return "art-side";
    return anchor.getBoundingClientRect().top - view.top > view.height / 2 ? "above" : "below";
  });
  ws.optionsPopRefresh = refresh;
  // A tool may move the options bar's own controls into the popover (the AI bar, folded into ▾):
  // closing it takes them along, so an emptied options bar is filled again.
  const cleanup = ws.popoverCleanup;
  ws.popoverCleanup = () => {
    cleanup?.();
    if (ws.els.nativeOptions.childElementCount) return;
    ws.lastOptionsKey = "";
    ws.queueRender();
  };
  if (!box.contains(ws.root.activeElement)) box.focus({ preventScroll: true });
}
