/**
 * The Main menu's recoverable-work attention: the badge, the notice and its announcement. The
 * Recover work dialog itself loads with the other rare dialogs (lazy-dialogs.ts).
 */
import { describeTip, read, setAttr, setProp, type Text } from "./dom.js";
import * as LazyDialogs from "./lazy-dialogs.js";
import type { Workspace } from "./workspace.js";

/** Editors waiting to show their notice until the page is visible. */
const deferred = new WeakSet<Workspace>();

export function refreshRecoveryAttention(ws: Workspace): void {
  const provider = ws.opts.recovery;
  if (!provider?.acknowledge || (ws.opts.chrome ?? "full") !== "full") return;
  const { docBtn, recoveryBadge } = ws.els;
  const entries = provider.list().filter((entry) => entry.attention && !entry.unavailable);
  const pending = entries.length > 0;
  // The host's words as given; the editor's own follow the language.
  const text: Text = provider.labels?.attention ?? ws.l("chrome.recovery.attention");
  setProp(recoveryBadge, "hidden", !pending);
  ws.recoveryAttention = pending ? text : null;
  // While work is waiting, the description says so instead of repeating the tooltip.
  if (pending) setAttr(docBtn, "aria-description", read(text));
  else describeTip(docBtn);
  if (!pending) ws.recoveryToast.hide();
  // Revisions the host already announced (quiet) keep only the badge.
  else if (!ws.recoveryNoticeShown && entries.some((entry) => !entry.quiet)) {
    // A notice in a hidden tab may never be read. Show it, and report it announced, once the page is visible.
    if (document.visibilityState !== "visible") {
      if (deferred.has(ws)) return;
      deferred.add(ws);
      const shown = () => {
        if (document.visibilityState !== "visible") return;
        document.removeEventListener("visibilitychange", shown);
        deferred.delete(ws);
        if (!ws.destroyed) refreshRecoveryAttention(ws);
      };
      document.addEventListener("visibilitychange", shown);
      return;
    }
    ws.recoveryNoticeShown = true;
    ws.recoveryToast.render({
      message: text,
      actions: [{ label: provider.labels?.viewDrafts ?? ws.l("chrome.recovery.view"), run: () => {
        docBtn.focus({ preventScroll: true });
        LazyDialogs.openRecovery(ws, provider);
      } }],
      close: { label: provider.labels?.dismiss ?? ws.l("chrome.recovery.dismiss"), run: () => {
        docBtn.focus({ preventScroll: true });
        ws.recoveryToast.hide();
      } },
    });
    ws.recoveryToast.show();
    ws.announce(read(text));
    provider.announced?.(entries.map((entry) => entry.id));
  }
}
