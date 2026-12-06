/**
 * The Recover work dialog and the Main menu's recoverable-work attention.
 */
import type { RecoveryEntry, RecoveryProvider } from "../types.js";
import { recoveryTimes } from "./recovery-time.js";
import { alt, describeTip, h } from "./dom.js";
import { icon } from "./icons.js";
import { artworkCheckerSize } from "./transparency.js";
import * as Dialogs from "./dialogs.js";
import type { Workspace } from "./workspace.js";

export function openRecovery(ws: Workspace, provider: RecoveryProvider): void {
  const labels = {
    title: "Recover work…", recover: "Recover", cancel: "Cancel", discard: "Discard…",
    discardTitle: "Discard draft?", confirmDiscard: "Discard draft", discardWarning: "This draft will be permanently deleted.",
    empty: "There is no work to recover.", changed: "This recovery copy has changed. Choose a record again.",
    preview: "Artwork preview", previewUnavailable: "Preview unavailable",
    ...provider.labels,
  };
  const dialogTitle = labels.title.replace(/(?:…|\.\.\.)$/, "");
  const description = h("p", { class: "recovery-description" },
    typeof provider.description === "function" ? provider.description() : provider.description ?? "");
  const entries = h("fieldset", { class: "recovery-list", "aria-label": dialogTitle });
  const reasonId = `pe-recovery-reason-${ws.dialogCount + 1}`;
  const reason = h("p", { class: "recovery-reason", id: reasonId, role: "status" });
  const confirmationId = `pe-recovery-confirm-${ws.dialogCount + 1}`;
  const confirmation = h("div", { class: "recovery-confirmation", id: confirmationId, hidden: true });
  const hero = h("div", { class: "recovery-preview", hidden: true });
  const body = h("div", { class: "recovery-body" }, description, hero, entries, reason, confirmation);
  const previewAbort = new AbortController();
  const previewCache = new Map<string, Promise<{ url: string; width?: number; height?: number } | undefined>>();
  const previewUrls = new Set<string>();
  const picture = (id: string, large = false) => {
    const image = h("img", { class: "artwork-checker", alt: large ? labels.preview : "", decoding: "async", hidden: true });
    const frame = h("span", { class: "recovery-artwork", "aria-hidden": large ? undefined : "true" }, image);
    const fallback = h("span", { class: "recovery-preview-unavailable", hidden: true }, labels.previewUnavailable);
    if (large) frame.append(fallback);
    let pending = previewCache.get(id);
    if (!pending && provider.preview) {
      pending = Promise.resolve().then(() => provider.preview!(id, previewAbort.signal)).then((preview) => {
        if (!preview || previewAbort.signal.aborted) return;
        const blob = preview instanceof Blob ? { png: preview } : preview;
        const url = URL.createObjectURL(blob.png);
        previewUrls.add(url);
        return { ...blob, url };
      }).catch(() => undefined);
      previewCache.set(id, pending);
    }
    const showFallback = () => { image.hidden = true; fallback.hidden = false; };
    image.addEventListener("error", showFallback);
    void pending?.then((preview) => {
      if (previewAbort.signal.aborted) return;
      if (!preview) { showFallback(); return; }
      image.addEventListener("load", () => {
        const width = preview.width ?? image.naturalWidth;
        const height = preview.height ?? image.naturalHeight;
        image.style.setProperty("--pixiful-checker-size", artworkCheckerSize(width, height));
        image.style.setProperty("--pixiful-recovery-image-ratio", String(width / height));
        image.hidden = false;
      }, { once: true });
      image.src = preview.url;
    });
    return frame;
  };
  let selected: string | undefined;
  let previewed: string | undefined;
  let times: string[] = [];
  let calendarDay = "";
  let confirming = false;
  let busy = false;
  let refresh: number;
  let rendered: RecoveryEntry[] = [];
  let recoverButton: HTMLButtonElement;
  let discardButton: HTMLButtonElement | undefined;
  let confirmButton: HTMLButtonElement | undefined;
  let cancelButton: HTMLButtonElement;
  let discardOpener: MouseEvent | undefined;

  const selectedEntry = () => provider.list().find((entry) => entry.id === selected);
  const blocked = () => provider.blocked?.()
    ?? (ws.editor.floating ? "Place or cancel the floating selection first." : undefined)
    ?? (ws.hostSaveStatus === "saving" ? "Wait for the current save to finish." : undefined);
  const update = (records = provider.list()) => {
    const index = records.findIndex(({ id }) => id === selected);
    const record = records[index];
    const previewId = provider.preview && record?.hasPreview !== false ? record?.id : undefined;
    hero.hidden = !previewId;
    if (previewed !== previewId) {
      previewed = previewId;
      hero.replaceChildren(...(previewId ? [picture(previewId, true)] : []));
    }
    const unavailable = record?.unavailable ?? blocked();
    const discardBlocked = provider.discardBlocked?.();
    const message = !record ? (records.length ? labels.changed : labels.empty)
      : (record.unavailable ? undefined : unavailable) ?? discardBlocked ?? "";
    if (reason.textContent !== message) reason.textContent = message;
    reason.hidden = confirming && !discardBlocked;
    recoverButton.hidden = confirming;
    recoverButton.setAttribute("aria-disabled", String(!record || !!unavailable));
    recoverButton.setAttribute("aria-describedby", record?.unavailable ? `${reasonId}-${index}` : reasonId);
    if (discardButton) {
      discardButton.hidden = !record || confirming;
      discardButton.setAttribute("aria-disabled", String(!!discardBlocked));
      discardButton.setAttribute("aria-describedby", reasonId);
    }
    if (confirmButton) {
      confirmButton.hidden = !confirming;
      confirmButton.setAttribute("aria-disabled", String(!!discardBlocked));
      confirmButton.setAttribute("aria-describedby", discardBlocked ? `${confirmationId} ${reasonId}` : confirmationId);
    }
  };
  const render = (records = provider.list(), preselect = true) => {
    rendered = records.map((record) => ({ ...record }));
    const now = new Date();
    calendarDay = now.toDateString();
    times = recoveryTimes(records, provider.locale?.(), now);
    const thumbnails = provider.preview && records.length > 1 && records.some(({ hasPreview }) => hasPreview !== false);
    body.classList.toggle("recovery-multiple", !!thumbnails);
    for (const [id, pending] of previewCache) {
      if (records.some((record) => record.id === id)) continue;
      previewCache.delete(id);
      void pending.then((preview) => {
        if (preview && previewUrls.delete(preview.url)) URL.revokeObjectURL(preview.url);
      });
    }
    selected = records.find((entry) => entry.id === selected)?.id
      ?? (preselect ? records.find((entry) => !entry.unavailable)?.id ?? records[0]?.id : undefined);
    entries.replaceChildren(...records.map((entry, index) => h("label", { class: "recovery-entry" },
      h("input", { type: "radio", name: "recovery-entry", value: entry.id, checked: entry.id === selected, onchange: () => {
        selected = entry.id;
        const error = body.closest("dialog")?.querySelector(".error-text");
        if (error) error.textContent = "";
        update();
      } }),
      thumbnails ? entry.hasPreview === false ? h("span", { class: "recovery-artwork", "aria-hidden": "true" }) : picture(entry.id) : null,
      h("span", { class: "recovery-entry-copy" },
        h("span", { class: "recovery-entry-title" }, entry.title || times[index] || "Untitled"),
        h("span", { class: "recovery-entry-details" }, [entry.title && times[index], entry.details].filter(Boolean).join(" · ")),
        entry.unavailable ? h("span", { class: "recovery-entry-details", id: `${reasonId}-${index}` }, entry.unavailable) : null),
    )));
  };
  const confirm = (active: boolean) => {
    confirming = active;
    heading.textContent = active ? labels.discardTitle : dialogTitle;
    confirmation.hidden = !active;
    description.hidden = active;
    entries.hidden = active;
    if (active) cancelButton.setAttribute("aria-describedby", confirmationId);
    else cancelButton.removeAttribute("aria-describedby");
    update();
    if (active) cancelButton.focus();
    else (entries.querySelector<HTMLInputElement>("input:checked") ?? cancelButton).focus();
  };
  const act = async (action: (id: string) => Promise<void>, id: string) => {
    busy = true;
    entries.disabled = true;
    try {
      try {
        await action(id);
      } finally {
        busy = false;
        entries.disabled = false;
      }
    } catch (error) {
      render(provider.list(), false);
      confirm(false);
      throw error;
    }
  };

  render();
  const d = Dialogs.dialog(ws, dialogTitle, body, [
    ...(provider.discard ? [{ label: labels.discard, danger: true, run: (event: MouseEvent) => {
      if (provider.discardBlocked?.()) return false;
      const record = selectedEntry();
      if (!record) throw new Error(labels.changed);
      discardOpener = event;
      confirmation.replaceChildren(h("strong", {}, record.title || times[rendered.findIndex(({ id }) => record.id === id)] || "Untitled"),
        ...(record.details ? [h("span", { class: "recovery-entry-details" }, record.details)] : []),
        h("p", {}, labels.discardWarning));
      confirm(true);
      return false;
    } }] : []),
    { label: labels.cancel, run: () => {
      if (!confirming) return;
      confirm(false);
      return false;
    } },
    { label: labels.recover, primary: true, run: async () => {
      const record = selectedEntry();
      if (!record) throw new Error(labels.changed);
      if (record.unavailable || blocked()) {
        update();
        return false;
      }
      await act(provider.recover, record.id);
    } },
    ...(provider.discard ? [{ label: labels.confirmDiscard, danger: true, run: async (event: MouseEvent) => {
      // A second click from the opening gesture must not commit the discard.
      if (event.detail > 1 || (event.detail > 0 && discardOpener && event.timeStamp - discardOpener.timeStamp < 500 &&
          Math.hypot(event.clientX - discardOpener.clientX, event.clientY - discardOpener.clientY) < 12)) return false;
      if (provider.discardBlocked?.()) return false;
      const record = selectedEntry();
      if (!record) {
        render(provider.list(), false);
        confirm(false);
        throw new Error(labels.changed);
      }
      await act(provider.discard!, record.id);
      render();
      confirm(false);
      return false;
    } }] : []),
  ], {
    focus: () => entries.querySelector<HTMLInputElement>("input:checked") ?? undefined,
    busy: () => busy,
    pendingFocus: () => cancelButton,
    onEscape: () => {
      if (confirming) confirm(false);
      else return false;
      return true;
    },
    onClose: () => {
      clearInterval(refresh);
      previewAbort.abort();
      for (const url of previewUrls) URL.revokeObjectURL(url);
    },
  });
  d.classList.add("recovery-dialog");
  const heading = d.querySelector("h2")!;
  const buttons = [...d.querySelectorAll<HTMLButtonElement>(".actions button")];
  if (provider.discard) confirmButton = buttons.pop();
  recoverButton = buttons.pop()!;
  cancelButton = buttons.pop()!;
  discardButton = buttons.pop();
  update();
  const acknowledge = (records: readonly RecoveryEntry[]) => {
    const seen = records.filter((entry) => entry.attention && !entry.unavailable).map((entry) => entry.id);
    if (!seen.length || !provider.acknowledge) return;
    provider.acknowledge(seen);
    refreshRecoveryAttention(ws);
  };
  acknowledge(rendered);
  // A host operation can finish even while this editor-local dialog is open.
  refresh = window.setInterval(() => {
    if (busy) return;
    if (confirming) { update(); return; }
    const records = provider.list();
    if (new Date().toDateString() !== calendarDay || records.length !== rendered.length || records.some((entry, i) => {
      const old = rendered[i];
      return entry.id !== old?.id || entry.title !== old.title || entry.details !== old.details ||
        entry.unavailable !== old.unavailable || entry.savedAt !== old.savedAt || entry.hasPreview !== old.hasPreview;
    })) {
      const focusedRow = ws.root.activeElement;
      render(records, false);
      if (focusedRow instanceof HTMLInputElement) {
        const inputs = [...entries.querySelectorAll<HTMLInputElement>("input")];
        (inputs.find(({ value }) => value === focusedRow.value) ?? inputs[0] ?? cancelButton).focus();
      }
    }
    update(records);
    acknowledge(records);
  }, 250);
}

export function refreshRecoveryAttention(ws: Workspace): void {
  const provider = ws.opts.recovery;
  if (!provider?.acknowledge || (ws.opts.chrome ?? "full") !== "full") return;
  const { docBtn, recoveryBadge, recoveryNotice } = ws.els;
  const pending = provider.list().some((entry) => entry.attention && !entry.unavailable);
  const text = provider.labels?.attention ?? "Recoverable work is available.";
  recoveryBadge.hidden = !pending;
  ws.recoveryAttention = pending ? text : null;
  // While work is waiting, the description says so instead of repeating the tooltip.
  if (pending) docBtn.setAttribute("aria-description", text);
  else describeTip(docBtn);
  if (!pending) ws.recoveryToast.hide();
  else if (!ws.recoveryNoticeShown) {
    ws.recoveryNoticeShown = true;
    recoveryNotice.replaceChildren(
      h("span", { id: "recovery-notice-message" }, text),
      h("button", { type: "button", onclick: () => {
        docBtn.focus({ preventScroll: true });
        openRecovery(ws, provider);
      } }, provider.labels?.viewDrafts ?? "View recovery copies"),
      h("button", { type: "button", "aria-label": provider.labels?.dismiss ?? "Dismiss recovery notice",
        "aria-describedby": "recovery-notice-message", html: icon("close"),
        onclick: () => {
          docBtn.focus({ preventScroll: true });
          ws.recoveryToast.hide();
        } }),
    );
    ws.recoveryToast.show();
    ws.announce(text);
  }
}
