/**
 * The shared dialog shell and the discard confirmation. The New, Rename, Canvas size and
 * Shortcuts dialogs are in document-dialogs.ts and load on demand (lazy-dialogs.ts).
 */
import { follow, h, setText, type Text } from "./dom.js";
import type { Workspace } from "./workspace.js";
import * as Popovers from "./popovers.js";
import { dismissOnOutsidePress } from "./outside-press.js";
import { standaloneRecovery } from "./standalone-file-open.js";

export function dialog(ws: Workspace, title: Text, body: HTMLElement, actions: Array<{ label: Text; primary?: boolean; danger?: boolean; run: (event: MouseEvent) => boolean | void | Promise<boolean | void> }>,
  options?: { focus?: (dialog: HTMLDialogElement) => HTMLElement | null | undefined; busy?: () => boolean;
    submit?: boolean;
    pendingFocus?: () => HTMLElement; onEscape?: () => boolean; onClose?: () => void;
    /** A press outside the dialog closes it by default; pass false for a dialog that must be answered. */
    outside?: boolean }): HTMLDialogElement {
  Popovers.closePopover(ws);
  const titleId = `pe-dlg-${++ws.dialogCount}`;
  const d = h("dialog", { "aria-labelledby": titleId, "aria-modal": "true", tabindex: -1 });
  const form = h("form", { method: "dialog" });
  const submits = !options || options.submit;
  if (!submits) form.addEventListener("submit", (event) => event.preventDefault());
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
  // What an action reported, kept so it is said again in another language. Emptied with the text.
  let failure: unknown;
  follow(err, () => {
    if (failure !== undefined && err.textContent) setText(err, ws.say(failure));
  });
  form.append(
    h("h2", { id: titleId }, title),
    h("div", { class: "body" }, body, err),
    h(
      "div",
      { class: "actions" },
      ...actions.map((a) =>
        h("button", {
          // Recovery sets its own focus. An implicit Enter submit would bypass the action button.
          type: a.primary && submits ? "submit" : "button",
          class: a.primary ? "primary" : a.danger ? "danger" : "btn",
          autofocus: a.primary && !options ? true : undefined,
          onclick: async (ev: Event) => {
            ev.preventDefault();
            const btn = ev.currentTarget as HTMLButtonElement;
            if (btn.dataset.busy || options?.busy?.() || btn.getAttribute("aria-disabled") === "true") return;
            failure = undefined;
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
              if (d.open && !(e instanceof DOMException && e.name === "AbortError")) err.textContent = ws.say(failure = e);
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
    stopOutside?.();
    ws.transientDialogs.delete(dismiss);
    // Closing the dialog by any route (Cancel, Escape, teardown) cancels its pending work.
    ws.exportAbort?.abort();
    scrim.remove();
    for (const el of madeInert) el.inert = false;
    // Return focus to whatever opened the dialog (or the canvas).
    const back = invoker && invoker.isConnected && !invoker.closest("[inert]") ? invoker : ws.els.canvas;
    back.focus({ preventScroll: true });
    if (!ws.transientDialogs.size) standaloneRecovery.get(ws.root.host)?.dialogsClosed();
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
  const stopOutside = options?.outside === false ? null : dismissOnOutsidePress({
    surface: () => (d.open ? d : null),
    within: () => scrim,
    allow: () => !options?.busy?.(),
    dismiss: () => dismiss(false),
  });
  d.addEventListener("close", settle);
  ws.app.append(scrim);
  d.show();
  ws.transientDialogs.add(dismiss);
  (options?.focus?.(d) ?? d.querySelector<HTMLElement>("[autofocus]"))?.focus({ preventScroll: true });
  d.scrollTop = 0;
  return d;
}

export async function confirmDiscard(ws: Workspace, replacement?: () => { heading: string; body: string; accept: string }): Promise<boolean> {
  if (!ws.editor.dirty) return true;
  return new Promise((resolve) => {
    let answered = false;
    const heading = replacement ? () => replacement().heading : ws.l("dialog.discard.title");
    const body = replacement ? () => replacement().body : ws.l("dialog.discard.body", { title: ws.shownName });
    const accept = replacement ? () => replacement().accept : ws.l("dialog.discard.confirm");
    const d = dialog(ws, heading, h("p", { style: "margin:0;color:var(--pixiful-label-2)" }, body), [
      { label: ws.l("dialog.discard.keep"), run: () => { answered = true; resolve(false); } },
      { label: accept, danger: !replacement, run: () => { answered = true; resolve(true); } },
    ]);
    d.addEventListener("close", () => { if (!answered) resolve(false); });
  });
}
