/**
 * The Main menu's recoverable-work attention: the badge, the notice and its announcement. The
 * Recover work dialog itself loads with the other rare dialogs (lazy-dialogs.ts).
 */
import { describeTip, h, read, setAttr, setProp, type Text } from "./dom.js";
import { icon } from "./icons.js";
import * as LazyDialogs from "./lazy-dialogs.js";
import type { Workspace } from "./workspace.js";

export function refreshRecoveryAttention(ws: Workspace): void {
  const provider = ws.opts.recovery;
  if (!provider?.acknowledge || (ws.opts.chrome ?? "full") !== "full") return;
  const { docBtn, recoveryBadge, recoveryNotice } = ws.els;
  const pending = provider.list().some((entry) => entry.attention && !entry.unavailable);
  // The host's words as given; the editor's own follow the language.
  const text: Text = provider.labels?.attention ?? ws.l("chrome.recovery.attention");
  setProp(recoveryBadge, "hidden", !pending);
  ws.recoveryAttention = pending ? text : null;
  // While work is waiting, the description says so instead of repeating the tooltip.
  if (pending) setAttr(docBtn, "aria-description", read(text));
  else describeTip(docBtn);
  if (!pending) ws.recoveryToast.hide();
  else if (!ws.recoveryNoticeShown) {
    ws.recoveryNoticeShown = true;
    recoveryNotice.replaceChildren(
      h("span", { id: "recovery-notice-message" }, text),
      h("button", { type: "button", onclick: () => {
        docBtn.focus({ preventScroll: true });
        LazyDialogs.openRecovery(ws, provider);
      } }, provider.labels?.viewDrafts ?? ws.l("chrome.recovery.view")),
      h("button", { type: "button", "aria-label": provider.labels?.dismiss ?? ws.l("chrome.recovery.dismiss"),
        "aria-describedby": "recovery-notice-message", html: icon("close"),
        onclick: () => {
          docBtn.focus({ preventScroll: true });
          ws.recoveryToast.hide();
        } }),
    );
    ws.recoveryToast.show();
    ws.announce(read(text));
  }
}
