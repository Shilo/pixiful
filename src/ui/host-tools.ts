/**
 * Host-provided chrome: host controls, tool options and status, host tool buttons and the host Save control.
 */
import { parseHex, red, green, blue, TRANSPARENT, type Color } from "../core/index.js";
import { h, setAttr, setData, setProp, setText, setTip, tip } from "./dom.js";
import type { HostChrome } from "../host/types.js";
import { renderSaveButton, hostSaveText } from "./save-button.js";
import { updateHostControls } from "./host-chrome.js";
import type { HostToolEntry } from "./workspace-shared.js";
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
  updateHostControls(ws.els.hostControls, chrome?.controls);
  setProp(ws.els.hostControls, "hidden", !chrome?.controls?.length);
  updateHostControls(ws.els.timelineControls, chrome?.timelineControls);
  setProp(ws.els.timelineControls, "hidden", !chrome?.timelineControls?.length);
  ws.syncPanels();
  setProp(ws.els.toolbarFit, "hidden", !chrome?.fitLabel);
  if (chrome?.fitLabel) {
    setAttr(ws.els.toolbarFit, "aria-label", chrome.fitLabel);
    setTip(ws.els.toolbarFit, tip(chrome.fitLabel.replaceAll("|", "/"), "0"));
  }
  const text = chrome?.status?.text ?? "";
  setData(ws.els.hostStatus, "tone", chrome?.status?.tone ?? "info");
  if (ws.els.hostStatus.textContent !== text) ws.hostToast.render({ message: text });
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

/**
 * Letters the editor's own shortcuts use without a modifier (tools, L, O, X, H, F, W and so on). A host
 * tool's shortcut may not take one of them.
 */
const RESERVED_KEYS = "abcdefghilmnosuvwxyz";

/** True when a letter is one of the editor's own shortcuts (a host tool may not use it). */
export function reservedKey(key: string): boolean {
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

/** A host tool's tooltip ("|" separates the tooltip's parts, so host text never contains one). The host's own words: shown as given. */
function hostTip(t: HostToolEntry): string {
  const clean = (v: string | null) => (v ?? "").replaceAll("|", "/") || undefined;
  return tip(clean(t.label)!, clean(t.key), clean(t.about));
}

/** Builds a host tool's icon from path data with createElementNS: host text never reaches innerHTML. */
function hostIcon(paths: readonly string[]): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  const attrs: Record<string, string> = { class: "icon", viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const d of paths) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

function appendToolButtons(ws: Workspace, box: HTMLElement, anchor: HTMLElement): void {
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
}

export const hostUI = { updateHostControls, appendToolButtons, hostIcon };
