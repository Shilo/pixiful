/** The workspace Save button also shows feedback from a host session. */
import { mod, setAttr, setData, setProp, setTip, tip } from "./dom.js";
import { icon } from "./icons.js";
import type { Workspace } from "./workspace.js";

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
