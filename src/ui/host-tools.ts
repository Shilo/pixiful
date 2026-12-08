/**
 * Host-provided chrome: host controls, tool options and status, host tool buttons and the host Save control.
 */
import { parseHex, red, green, blue, TRANSPARENT, type Color } from "../core/index.js";
import { h, mod, setAttr, setData, setProp, setText, setTip, tip } from "./dom.js";
import type { HostChrome } from "../host/types.js";
import { icon } from "./icons.js";
import { RESERVED_KEYS, type HostToolEntry, hostTip, hostIcon } from "./workspace-shared.js";
import * as Popovers from "./popovers.js";
import * as OptionsBar from "./tool-options.js";
import * as Layout from "./layout.js";
import type { Workspace } from "./workspace.js";

/** Replaces the host's chrome without replacing corresponding controls. */
export function setHostChrome(ws: Workspace, chrome: HostChrome | null, matchesTool: () => boolean): void {
  const previous = ws.hostChrome;
  const valuePalette = (value: HostChrome | null) => value?.paintPalette?.join(",");
  // Handler refreshes and status updates should never refit or reposition the canvas.
  const layout = (value: HostChrome | null) => JSON.stringify([
    value?.controls, value?.timelineControls, value?.fitLabel, value?.renameLayers, value?.toolOptions?.controls, value?.toolOptions?.details, value?.toolOptions?.wholeLayerOnly,
  ]);
  const layoutChanged = previous?.toolOptions?.tool !== chrome?.toolOptions?.tool || layout(previous) !== layout(chrome);
  ws.hostChrome = chrome;
  const ed = ws.editor;
  const newPalette = ws.paintPaletteSession !== ed.doc.sessionId;
  if (valuePalette(previous) !== valuePalette(chrome) || (chrome?.paintPalette?.length && newPalette)) {
    const colors = chrome?.paintPalette?.map(parseHex).filter((color): color is Color => color !== null);
    ed.paintPalette = colors ?? null;
    if (colors?.length) {
      const brightness = (color: Color) => 2126 * red(color) + 7152 * green(color) + 722 * blue(color);
      let darkest = colors[0]!;
      let lightest = darkest;
      for (const color of colors) {
        if (brightness(color) < brightness(darkest)) darkest = color;
        if (brightness(color) > brightness(lightest)) lightest = color;
      }
      if (newPalette || !colors.includes(ed.primary)) ed.setPrimary(darkest);
      if (newPalette || (!colors.includes(ed.secondary) && !(ed.secondary === TRANSPARENT && ed.toolAllowed("eraser")))) ed.setSecondary(lightest);
      ws.paintPaletteSession = ed.doc.sessionId;
    }
    ws.queueRender();
  }
  ws.matchesHostTool = matchesTool;
  ws.hostControls.update(chrome?.controls);
  setProp(ws.els.hostControls, "hidden", !chrome?.controls?.length);
  ws.timelineControls.update(chrome?.timelineControls);
  setProp(ws.els.timelineControls, "hidden", !chrome?.timelineControls?.length);
  ws.syncPanels();
  setProp(ws.els.toolbarFit, "hidden", !chrome?.fitLabel);
  if (chrome?.fitLabel) {
    setAttr(ws.els.toolbarFit, "aria-label", chrome.fitLabel);
    setTip(ws.els.toolbarFit, tip(chrome.fitLabel.replaceAll("|", "/"), "0"));
  }
  const text = chrome?.status?.text ?? "";
  setData(ws.els.hostStatus, "tone", chrome?.status?.tone ?? "info");
  setText(ws.els.hostStatus, text);
  setText(ws.els.hostStatusLive, text);
  if (text) ws.hostToast.show();
  else ws.hostToast.hide();
  if (layoutChanged) {
    ws.hostChromeChanged = true;
    ws.queueRender();
  } else if (chrome?.toolOptions?.controls) {
    OptionsBar.renderOptions(ws);
  }
}

/** True when a letter is one of the editor's own shortcuts (a host tool may not use it). */
export function reservedKey(ws: Workspace, key: string): boolean {
  return RESERVED_KEYS.includes(key.toLowerCase());
}

/**
 * Puts the host's tools in the native tool controls, after the built-in tools: the rail, the compact
 * dock (the same element) and the tools popover. An empty list removes them.
 */
export function setHostTools(ws: Workspace, tools: HostToolEntry[]): void {
  if (ws.destroyed) return;
  if (ws.popover?.querySelector(".tools-pop")) Popovers.dismissTransient(ws);
  ws.hostTools = tools;
  const rail = ws.els.rail;
  for (const el of rail.querySelectorAll("[data-host-tool], .host-rule")) el.remove();
  // Short hosts move the color well into the rail, at its end: host tools stay before it.
  const before = ws.els.well.parentElement === rail ? ws.els.well : null;
  if (tools.length) rail.insertBefore(h("span", { class: "rule host-rule", role: "separator" }), before);
  tools.forEach((t, i) => {
    const b = h("button", {
      type: "button",
      "data-host-tool": String(i),
      "aria-label": t.label,
      "aria-pressed": "false",
      "data-tip": hostTip(t),
      onclick: (ev: Event) => {
        // As with the built-in tools: in a collapsed dock, pressing the current tool opens the full set.
        if (ws.app.classList.contains("tools-collapsed") && t.active()) return OptionsBar.toggleToolsPopover(ws, ev.currentTarget as HTMLElement);
        ws.callHost(() => t.select());
      },
    });
    b.append(hostIcon(t.icon));
    rail.insertBefore(b, before);
  });
  ws.render();
  Layout.requestLayout(ws);
}

export function renderSaveButton(ws: Workspace): void {
  const btn = ws.els.saveBtn;
  if (!btn) return;
  setProp(btn, "hidden", !ws.saveShown);
  // Inline feedback (a host's feedback: "button") shows the outcome on Save; otherwise it is a notice.
  // A pending save is aria-disabled, never disabled, so a keyboard user keeps focus on Save;
  // FileIO.save refuses a second request meanwhile.
  const inline = !ws.saving && ws.hostSaveControl?.feedback === "button";
  const pending = ws.saving || ws.hostSaveStatus === "saving";
  setAttr(btn, "aria-disabled", pending ? "true" : null);
  setAttr(btn, "aria-busy", String(pending));
  const label = ws.saveLabel;
  const text = pending && !inline ? ws.t("chrome.save.saving") : label;
  const detail = [inline && hostSaveText(ws), ws.hostSaveControl?.detail].filter(Boolean).join(" ");
  const shortcut = `${mod}S`;
  const indicator = ws.els.saveIndicator;
  const state = inline ? ws.hostSaveStatus : pending ? "saving" : "idle";
  setProp(indicator, "hidden", state === "idle");
  if (setData(indicator, "state", state)) {
    indicator.innerHTML = state === "saved" ? icon("check") : state === "error" ? icon("close") : "";
  }
  setAttr(btn, "aria-label", text);
  setTip(btn, tip(label.replaceAll("|", "/"), shortcut, detail.replaceAll("|", "/")));
  setAttr(btn, "aria-description", [shortcut, detail].filter(Boolean).join(". "));
}

/** What the host said about its save, else the editor's words for the state, in the language of the moment. */
export function hostSaveText(ws: Workspace): string {
  const status = ws.hostSaveStatus;
  return ws.hostSaveMessage || (status === "saved" ? ws.t("chrome.save.saved") : status === "error" ? ws.t("chrome.save.failed") : status === "saving" ? ws.t("chrome.save.saving") : "");
}

/** Shows or hides the native Save button and sets its label (host controller). */
export function setHostSaveControl(ws: Workspace, control: { visible: boolean; label: string | null; compactLabel: string | null; feedback?: "button"; detail?: string } | null): void {
  ws.hostSaveControl = control;
  ws.queueRender();
}

/** Reflects the host's save in the native Save button: pending, saved or failed (host controller). */
export function setHostSaveState(ws: Workspace, status: "idle" | "saving" | "saved" | "error", message?: string): void {
  ws.hostSaveStatus = status;
  // The host's own words, or none: the editor's words for the state are read where they show (hostSaveText).
  ws.hostSaveMessage = message ?? "";
  const text = hostSaveText(ws);
  if (ws.hostSaveControl?.feedback === "button") {
    if (text) ws.announce(text);
  } else if (status === "saved" || status === "error") {
    ws.notify(text, status === "error" ? "error" : "info");
  }
  renderSaveButton(ws);
  for (const listener of [...ws.hostSaveListeners]) listener(status);
}
