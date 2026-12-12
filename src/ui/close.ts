/**
 * Closing the editor (the host's `onClose`). With unsaved work it first asks: Save, Don't save,
 * or Keep editing. Save runs the editor's own save flow and closes only once it succeeds; in a
 * host session that is when the host acknowledges the save (the document turns clean), and a
 * save the host reports as failed keeps the editor open with the host's message.
 */
import { h } from "./dom.js";
import * as Dialogs from "./dialogs.js";
import * as FileIO from "./file-io.js";
import { keyed } from "../index.js";
import { hostSaveText } from "./save-button.js";
import type { Workspace } from "./workspace.js";

/** True while there is work a close would lose: unsaved edits or a floating paste. */
export function hasUnsavedWork(ws: Workspace): boolean {
  return ws.editor.dirty || !!ws.editor.floating;
}

/**
 * Asks before closing when there is unsaved work, then calls `onClose`. Resolves true when the
 * editor closed, false when the user kept editing (or there is no `onClose`).
 */
export function requestClose(ws: Workspace): Promise<boolean> {
  const close = ws.opts.onClose;
  if (!close || ws.destroyed) return Promise.resolve(false);
  if (ws.closePrompt) return ws.closePrompt;
  // Closing mid-save could drop the save (a host tears the editor down): finish it first.
  if (ws.saving || ws.hostSaveStatus === "saving") {
    ws.notify(ws.t("chrome.close.saving"));
    return Promise.resolve(false);
  }
  if (!hasUnsavedWork(ws)) {
    close();
    return Promise.resolve(true);
  }
  const abort = new AbortController();
  const prompt = new Promise<boolean>((resolve) => {
    let answered = false;
    let saving = false;
    const answer = (closed: boolean) => {
      if (answered) return;
      answered = true;
      abort.abort();
      resolve(closed);
      // After the dialog has closed and returned focus.
      if (closed) queueMicrotask(close);
    };
    const actions: Parameters<typeof Dialogs.dialog>[3] = [
      // Not while the prompt's own save runs: closing then could drop it.
      { label: ws.l("chrome.close.dontSave"), danger: true, run: () => (saving ? false : answer(true)) },
      { label: ws.l("chrome.close.keepEditing"), run: () => answer(false) },
    ];
    // Offered whenever saving is possible, even with the Save button hidden.
    if (ws.canSave) {
      actions.push({
        label: () => ws.saveLabel.replaceAll("|", "/"),
        primary: true,
        run: async () => {
          const buttons = [...d.querySelectorAll<HTMLButtonElement>(".actions button")];
          const dontSave = buttons[0]!;
          saving = true;
          dontSave.setAttribute("aria-disabled", "true");
          // Focus rests on the safe action while the save runs (Enter must not hit Don't save).
          buttons[1]!.focus();
          try {
            await saveForClose(ws, abort.signal);
          } finally {
            saving = false;
            dontSave.removeAttribute("aria-disabled");
          }
          answer(true);
        },
      });
    }
    const d = Dialogs.dialog(ws, ws.l("chrome.close.title"),
      h("p", { style: "margin:0;color:var(--pixiful-label-2)" }, ws.l("chrome.close.unsaved", { title: ws.shownName })), actions);
    // Escape or Keep editing while a save is under way: the save goes on, the editor stays open.
    d.addEventListener("close", () => {
      if (answered) return;
      abort.abort();
      resolve(false);
    });
  });
  ws.closePrompt = prompt;
  void prompt.finally(() => {
    if (ws.closePrompt === prompt) ws.closePrompt = null;
  });
  return prompt;
}

/**
 * Saves for a close; throws (the dialog shows the message) when the save fails. Outside a host
 * session this is the editor's own save flow. In a host session it requests the host's save and
 * waits for the outcome: the document turning clean (acknowledgeSaved) or a failure reported
 * with setSaveState({ status: "error" }).
 */
async function saveForClose(ws: Workspace, signal: AbortSignal): Promise<void> {
  // Named in the catalogs, so the dialog says it again in another language (ws.say).
  const saveFailed = () => keyed(new Error(ws.t("chrome.close.saveFailed")), "chrome.close.saveFailed");
  if (!ws.editor.doc.host) {
    if (!(await FileIO.save(ws))) throw saveFailed();
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const settle = (error?: Error) => {
      offDirty();
      offRequest();
      ws.hostSaveListeners.delete(onState);
      signal.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolve();
    };
    const onAbort = () => settle(new DOMException("Closing cancelled", "AbortError"));
    const offDirty = ws.editor.events.on("dirty", (dirty) => {
      if (!dirty && !ws.editor.floating) settle();
    });
    const onState = (status: string) => {
      if (status === "error") settle(ws.hostSaveMessage ? new Error(ws.hostSaveMessage) : keyed(new Error(hostSaveText(ws)), "chrome.save.failed"));
    };
    let requested = false;
    const offRequest = ws.editor.events.on("saverequest", () => (requested = true));
    ws.hostSaveListeners.add(onState);
    signal.addEventListener("abort", onAbort);
    void FileIO.save(ws).then(() => {
      // Refused before it reached the host (a clipped floating paste, or a save already
      // running): the notice says why, and the dialog stays open.
      if (!requested && ws.hostSaveStatus !== "saving") settle(saveFailed());
    });
  });
}
