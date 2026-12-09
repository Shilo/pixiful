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

/**
 * One choice of several. A choice with words (`text`) is named by them and `title` is its tooltip line;
 * a choice with an icon is named by `title`. `key` is its shortcut, and `tip` the tooltip of an icon
 * choice when it differs from its name ("Line (L)").
 */
export function seg<T extends string>(ws: Workspace, label: string, value: T, items: Array<{ value: T; icon?: IconName; text?: string; title: string; key?: string; tip?: string }>, set: (v: T) => void): HTMLElement {
  return h(
    "div",
    { class: "seg", role: "radiogroup", "aria-label": label },
    ...items.map((it) =>
      h("button", {
        type: "button",
        role: "radio",
        "aria-checked": String(it.value === value),
        // A segment with words is named by its words (label in name); the longer line is its tooltip.
        "aria-label": it.text ?? it.title,
        "data-tip": it.text ? tip(it.text, it.key, it.title) : it.tip ?? it.title,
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
    h("button", { type: "button", class: "icon", "aria-label": ws.t("options.size.smaller"), "data-tip": tip(ws.t("options.size.smallerTip"), "["), html: icon("minus"), disabled: value <= 1, onclick: () => set(value - 1) }),
    out,
    h("button", { type: "button", class: "icon", "aria-label": ws.t("options.size.larger"), "data-tip": tip(ws.t("options.size.largerTip"), "]"), html: icon("plus"), disabled: value >= 64, onclick: () => set(value + 1) }),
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
    const label = activeHostTool?.label ?? (activeTool ? ws.t(activeTool.nameKey) : ws.t("options.hand"));
    // A settings or selection change keeps the glyph: it is redrawn only when the tool's icon changes.
    const glyphKey = activeHostTool ? activeHostTool.icon : activeTool?.icon ?? "hand";
    const redraw = glyphKey !== ws.shownToolGlyph;
    ws.shownToolGlyph = glyphKey;
    for (const button of [ws.els.toolOptionsTrigger, ws.els.optionsMore, ws.els.quickOptions]) {
      const glyph = button.querySelector(".tool-glyph")!;
      if (redraw && activeHostTool) glyph.replaceChildren(hostIcon(activeHostTool.icon));
      else if (redraw) glyph.innerHTML = icon(activeTool?.icon ?? "hand");
      setTip(button, tip(ws.t("options.title"), undefined, label.replaceAll("|", "/")));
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
  // By name, or by place when the names changed with the language.
  const place = refocus ? [...o.querySelectorAll<HTMLElement>("[aria-label]")].indexOf(focused!) : -1;
  if (refocus) {
    queueMicrotask(() => {
      const named = [...o.querySelectorAll<HTMLElement>("[aria-label]")];
      const next = named.find((el) => el.getAttribute("aria-label") === refocus) ?? named[place];
      (next && !(next as HTMLButtonElement).disabled ? next : o.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
    });
  }
  clear(o);
  const tool = TOOLS.find((t) => t.id === ed.tool);
  const toolName = ed.tool === "hand" ? ws.t("options.hand") : tool ? ws.t(tool.nameKey) : ed.tool;
  if (full) o.append(h("span", { class: "tool-name" }, toolName));
  const sep = () => h("span", { class: "sep" });
  const hint = (text: string) => h("span", { class: "hint" }, text);
  /** A labeled row in the popover; inline in the bar. */
  const row = (label: string, ...controls: HTMLElement[]) => (full ? [h("div", { class: "op-row" }, h("span", { class: "op-label" }, label), h("span", { class: "op-ctl" }, ...controls))] : [sep(), ...controls]);
  /** An action: icon in the bar, icon and words in the popover. */
  const act = (n: IconName, title: string, fn: () => void, cls = "", barTip = title) =>
    h("button", { type: "button", class: `${full ? "op-act" : "icon"} ${cls}`.trim(), "aria-label": title, "data-tip": full ? undefined : barTip, html: icon(n), onclick: fn }, full ? h("span", {}, title) : null);
  const tips = [
    { value: "square" as const, icon: "square" as const, title: ws.t("options.tip.square") },
    { value: "round" as const, icon: "round" as const, title: ws.t("options.tip.round") },
  ];
  const mirrors = (): HTMLElement[] => {
    const x = () => ed.updateSettings({ mirrorX: !s.mirrorX });
    const y = () => ed.updateSettings({ mirrorY: !s.mirrorY });
    if (full) {
      return [
        switchRow(ws, ws.t("options.mirror.x"), ws.t("options.mirror.xAbout"), s.mirrorX, x),
        switchRow(ws, ws.t("options.mirror.y"), ws.t("options.mirror.yAbout"), s.mirrorY, y),
      ];
    }
    // In the bar a mirror shows only while it is on, so its state is never hidden.
    const out: HTMLElement[] = [];
    if (s.mirrorX) out.push(toggle(ws, ws.t("options.mirror.x"), true, x, "flipV"));
    if (s.mirrorY) out.push(toggle(ws, ws.t("options.mirror.y"), true, y, "flipH"));
    return out.length ? [sep(), ...out] : [];
  };
  switch (ed.tool) {
    case "pencil":
      o.append(...row(ws.t("options.size.label"), ...sizeControl(ws, s.size, (n) => ed.updateSettings({ size: n }))));
      if (full) {
        if (s.size > 2) o.append(...row(ws.t("options.tip.label"), seg(ws, ws.t("options.tip.label"), s.shape, tips, (v) => ed.updateSettings({ shape: v }))));
        o.append(switchRow(ws, ws.t("options.cleanLines.label"), ws.t(s.size === 1 ? "options.cleanLines.about" : "options.cleanLines.aboutLargeBrush"), s.pixelPerfect, (v) => ed.updateSettings({ pixelPerfect: v })));
      }
      o.append(...mirrors());
      break;
    case "eraser":
      o.append(...row(ws.t("options.size.label"), ...sizeControl(ws, s.eraserSize, (n) => ed.updateSettings({ eraserSize: n }))));
      if (full && s.eraserSize > 2) o.append(...row(ws.t("options.tip.label"), seg(ws, ws.t("options.tip.label"), s.shape, tips, (v) => ed.updateSettings({ shape: v }))));
      o.append(...mirrors());
      break;
    case "fill":
      o.append(...row(ws.t("options.fill.label"), seg(ws, ws.t("options.fill.label"), s.fillGlobal ? "global" : "contiguous", [
        { value: "contiguous", text: ws.t("options.fill.area"), title: ws.t("options.fill.areaAbout") },
        { value: "global", text: ws.t("options.fill.everywhere"), title: ws.t("options.fill.everywhereAbout") },
      ], (v) => ed.updateSettings({ fillGlobal: v === "global" }))));
      o.append(...mirrors());
      break;
    case "picker":
      if (full) o.append(hint(ws.t("options.picker.hint")));
      break;
    case "shape":
      o.append(...row(ws.t("options.shape.label"), seg(ws, ws.t("options.shape.label"), s.shapeKind, [
        { value: "line", icon: "line", title: ws.t("options.shape.line"), tip: ws.t("options.shape.lineTip", { key: "L" }) },
        { value: "rect", icon: "rect", title: ws.t("options.shape.rect"), tip: ws.t("options.shape.rectTip", { key: "U" }) },
        { value: "ellipse", icon: "ellipse", title: ws.t("options.shape.ellipse"), tip: ws.t("options.shape.ellipseTip", { key: `${shift}U` }) },
      ], (v) => ed.updateSettings({ shapeKind: v }))));
      if (s.shapeKind !== "line") {
        if (full) o.append(switchRow(ws, ws.t("options.shape.filled"), ws.t("options.shape.filledAbout"), s.shapeFilled, (v) => ed.updateSettings({ shapeFilled: v })));
        else o.append(toggle(ws, ws.t("options.shape.filled"), s.shapeFilled, (v) => ed.updateSettings({ shapeFilled: v }), "filled"));
      }
      o.append(...mirrors());
      break;
    case "select":
      o.append(...row(ws.t("options.select.label"), seg(ws, ws.t("options.select.mode"), s.selectMode, [
        { value: "rect", text: ws.t("options.select.box"), title: ws.t("options.select.boxAbout"), key: "M" },
        { value: "wand", text: ws.t("options.select.wand"), title: ws.t("options.select.wandAbout"), key: "W" },
      ], (v) => ed.updateSettings({ selectMode: v }))));
      break;
    case "move":
      if (!ed.selection && !ed.floating && full) o.append(hint(ws.t("options.move.hint")));
      break;
    case "hand":
      o.append(hint(ws.t("options.handHint")));
      break;
  }
  // Selection actions belong to whatever tool is active: a selection also limits where you can paint.
  if (ed.selection || ed.floating || ed.tool === "move") {
    const actions = h("div", { class: full ? "op-acts" : "acts" });
    if (ed.tool === "select" || ed.tool === "move") {
      actions.append(
        act("flipH", ws.t("options.selection.flipH"), () => ed.transform("flipH"), "xf"),
        act("flipV", ws.t("options.selection.flipV"), () => ed.transform("flipV"), "xf"),
        act("rotate", ws.t("options.selection.rotate"), () => ed.transform("rotate"), "xf"),
      );
      if (ed.selection && !ed.floating) {
        if (ed.doc.can("canvasSize")) actions.append(act("crop", ws.t("options.selection.crop"), () => ed.cropToSelection(), "xf"));
        actions.append(act("trash", ws.t("options.selection.erase"), () => ed.deleteSelection(), "", ws.t("options.selection.eraseTip", { key: "Delete" })));
      }
    }
    if (ed.selection && !ed.floating) actions.append(act("close", ws.t("options.selection.deselect"), () => ed.deselect(), "", ws.t("options.selection.deselectTip", { key: `${mod}D` })));
    if (actions.childElementCount) o.append(...(full ? [] : [sep()]), actions);
    if (ed.floating) o.append(...(full ? [] : [sep()]), h("button", { type: "button", class: "primary", onclick: () => void ed.placeFloating() }, ws.t("options.done")));
  }
}

/** Narrowest hosts: every tool in a popover above the single-tool dock. */
export function toggleToolsPopover(ws: Workspace, anchor: HTMLElement): void {
  Popovers.togglePopover(ws, anchor, () => openToolsPopover(ws, anchor));
}

export function openToolsPopover(ws: Workspace, anchor: HTMLElement): void {
  const box = h("div", { class: "tools-pop", role: "toolbar", "aria-label": ws.l("options.tools") });
  for (const t of (AiTool.aiVisible(ws) ? [...TOOLS, AI_TOOL] : TOOLS).filter((x) => ws.editor.toolAllowed(x === AI_TOOL ? "select" : x.id))) {
    box.append(h("button", {
      type: "button",
      "aria-label": ws.l(t.nameKey),
      "aria-pressed": String(ws.editor.hostTool === null && AiTool.isTool(ws, t.id)),
      "data-tip": () => tip(ws.t(t.nameKey), t === AI_TOOL ? AiTool.aiKey(ws) : t.key, ws.t(t.aboutKey)),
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
  const box = h("div", { class: "options-pop", role: "dialog", "aria-label": ws.l("options.title"), tabindex: -1 });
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
  // The popover's own memo: after a change of language its options are written again.
  const relocalize = (): void => void (nativeKey = "");
  ws.relocalizers.add(relocalize);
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
    ws.relocalizers.delete(relocalize);
    if (ws.els.nativeOptions.childElementCount) return;
    ws.lastOptionsKey = "";
    ws.queueRender();
  };
  if (!box.contains(ws.root.activeElement)) box.focus({ preventScroll: true });
}
