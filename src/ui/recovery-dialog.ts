/**
 * The Recover work dialog. It loads with the other rare dialogs (lazy-dialogs.ts); the Main
 * menu's recoverable-work attention is in recovery-attention.ts.
 */
import type { RecoveryEntry, RecoveryProvider } from "../types.js";
import { recoveryTimes } from "./recovery-time.js";
import { follow, h, type Live } from "./dom.js";
import { keyed } from "../index.js";
import { artworkCheckerSize } from "./transparency.js";
import { dialog } from "./dialogs.js";
import { refreshRecoveryAttention } from "./recovery-attention.js";
import { standaloneRecoveryChooser } from "./standalone-recovery-chooser.js";
import type { Workspace } from "./workspace.js";

export function openRecovery(ws: Workspace, provider: RecoveryProvider): void {
  const standalone = standaloneRecoveryChooser.get(provider);
  // The host's labels are shown as given; the editor's own follow its language.
  type Label = "recover" | "cancel" | "discard" | "discardTitle" | "confirmDiscard" | "discardWarning" | "empty" | "changed" | "preview" | "previewUnavailable";
  const text = (name: Label): string => provider.labels?.[name] ?? ws.t(`recovery.${name}`);
  const live = (name: Label): Live => () => text(name);
  const changed = (): Error => provider.labels?.changed === undefined
    ? keyed(new Error(ws.t("recovery.changed")), "recovery.changed") : new Error(provider.labels.changed);
  const dialogTitle = (): string => provider.labels?.title?.replace(/(?:…|\.\.\.)$/, "") ?? ws.t("recovery.title");
  const description = h("p", { class: "recovery-description" },
    () => typeof provider.description === "function" ? provider.description() : provider.description ?? "");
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
  let selectedPreview: AbortController | undefined;
  let nextPreview = Promise.resolve();
  const forgetPreview = (id: string) => {
    const pending = previewCache.get(id);
    previewCache.delete(id);
    void pending?.then((preview) => {
      if (preview && previewUrls.delete(preview.url)) URL.revokeObjectURL(preview.url);
    });
  };
  const picture = (id: string, large = false) => {
    const image = h("img", { class: "artwork-checker", alt: large ? live("preview") : "", decoding: "async", hidden: true });
    const frame = h("span", { class: "recovery-artwork", "aria-hidden": large ? undefined : "true" }, image);
    const fallback = h("span", { class: "recovery-preview-unavailable", hidden: true }, live("previewUnavailable"));
    if (large) frame.append(fallback);
    let pending = previewCache.get(id);
    if (!pending && provider.preview) {
      const signal = selectedPreview?.signal ?? previewAbort.signal;
      pending = (standalone ? nextPreview : Promise.resolve()).then(() => {
        if (!signal.aborted) return provider.preview!(id, signal);
      }).then((preview) => {
        if (!preview || signal.aborted || previewAbort.signal.aborted) return;
        const blob = preview instanceof Blob ? { png: preview } : preview;
        const url = URL.createObjectURL(blob.png);
        previewUrls.add(url);
        return { ...blob, url };
      }).catch(() => undefined);
      previewCache.set(id, pending);
      if (standalone) nextPreview = pending.then(() => {});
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
    ?? (!standalone && ws.editor.floating ? ws.t("recovery.blocked.floating") : undefined)
    ?? (ws.hostSaveStatus === "saving" ? ws.t("recovery.blocked.saving") : undefined);
  const discardUnavailable = (entry?: RecoveryEntry) => provider.discardBlocked?.()
    ?? (entry ? standalone?.discardBlocked(entry.id) : undefined);
  const update = (records = provider.list()) => {
    const index = records.findIndex(({ id }) => id === selected);
    const record = records[index];
    const previewId = provider.preview && record?.hasPreview !== false ? record?.id : undefined;
    hero.hidden = !previewId;
    if (previewed !== previewId) {
      if (standalone) {
        selectedPreview?.abort();
        selectedPreview = new AbortController();
        if (previewed) forgetPreview(previewed);
      }
      previewed = previewId;
      hero.replaceChildren(...(previewId ? [picture(previewId, true)] : []));
    }
    const unavailable = record?.unavailable ?? blocked();
    const discardBlocked = discardUnavailable(record);
    const message = !record ? text(records.length ? "changed" : "empty")
      : (record.unavailable ? undefined : unavailable) ?? discardBlocked ?? "";
    if (reason.textContent !== message) reason.textContent = message;
    reason.hidden = confirming && !discardBlocked;
    recoverButton.hidden = confirming;
    if (standalone) {
      const label = (record && standalone.copyLabel(record.id)) || text("recover");
      if (recoverButton.textContent !== label) recoverButton.textContent = label;
    }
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
    times = recoveryTimes(records, provider.locale?.() || ws.locale, now);
    const thumbnails = !standalone && provider.preview && records.length > 1 && records.some(({ hasPreview }) => hasPreview !== false);
    body.classList.toggle("recovery-multiple", !!thumbnails);
    for (const id of previewCache.keys()) {
      if (records.some((record) => record.id === id)) continue;
      forgetPreview(id);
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
        h("span", { class: "recovery-entry-title" }, entry.title || times[index] || ws.t("recovery.untitled")),
        h("span", { class: "recovery-entry-details" }, [entry.title && times[index], entry.details].filter(Boolean).join(" · ")),
        entry.unavailable ? h("span", { class: "recovery-entry-details", id: `${reasonId}-${index}` }, entry.unavailable) : null),
    )));
  };
  const confirm = (active: boolean) => {
    confirming = active;
    heading.textContent = title();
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

  // A list that changed is drawn again without moving the keyboard focus off its row.
  const redraw = (records = provider.list()) => {
    const focusedRow = ws.root.activeElement;
    render(records, false);
    if (focusedRow instanceof HTMLInputElement) {
      const inputs = [...entries.querySelectorAll<HTMLInputElement>("input")];
      (inputs.find(({ value }) => value === focusedRow.value) ?? inputs[0] ?? cancelButton).focus();
    }
  };
  const title = (): string => confirming ? text("discardTitle") : dialogTitle();
  let open = false;
  // Another language: the times, the fallback titles and the reason are written again. It runs before
  // the confirmation's own text is read again, which shows a time from this list.
  follow(body, () => {
    if (!open) return;
    heading.textContent = title();
    redraw();
    update();
  });
  render();
  const d = dialog(ws, dialogTitle, body, [
    ...(provider.discard ? [{ label: live("discard"), danger: true, run: (event: MouseEvent) => {
      const record = selectedEntry();
      if (!record) throw changed();
      if (discardUnavailable(record)) return false;
      discardOpener = event;
      confirmation.replaceChildren(h("strong", {}, () => record.title || times[rendered.findIndex(({ id }) => record.id === id)] || ws.t("recovery.untitled")),
        ...(record.details ? [h("span", { class: "recovery-entry-details" }, record.details)] : []),
        h("p", {}, live("discardWarning")));
      confirm(true);
      return false;
    } }] : []),
    { label: live("cancel"), run: () => {
      if (!confirming) return;
      confirm(false);
      return false;
    } },
    { label: live("recover"), primary: true, run: async () => {
      const record = selectedEntry();
      if (!record) throw changed();
      if (record.unavailable || blocked()) {
        update();
        return false;
      }
      await act(provider.recover, record.id);
    } },
    ...(provider.discard ? [{ label: live("confirmDiscard"), danger: true, run: async (event: MouseEvent) => {
      // A second click from the opening gesture must not commit the discard.
      if (event.detail > 1 || (event.detail > 0 && discardOpener && event.timeStamp - discardOpener.timeStamp < 500 &&
          Math.hypot(event.clientX - discardOpener.clientX, event.clientY - discardOpener.clientY) < 12)) return false;
      const record = selectedEntry();
      if (!record) {
        render(provider.list(), false);
        confirm(false);
        throw changed();
      }
      if (discardUnavailable(record)) return false;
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
      open = false;
      clearInterval(refresh);
      selectedPreview?.abort();
      previewAbort.abort();
      for (const url of previewUrls) URL.revokeObjectURL(url);
    },
  });
  d.classList.add("recovery-dialog");
  const heading = d.querySelector("h2")!;
  open = true;
  const buttons = [...d.querySelectorAll<HTMLButtonElement>(".actions button")];
  if (provider.discard) confirmButton = buttons.pop();
  recoverButton = buttons.pop()!;
  cancelButton = buttons.pop()!;
  discardButton = buttons.pop();
  update();
  const acknowledge = (records: readonly RecoveryEntry[]) => {
    // Rows refreshed in a hidden tab are not seen yet: the next visible tick acknowledges them.
    if (document.visibilityState !== "visible") return;
    const seen = records.filter((entry) => entry.attention && !entry.unavailable).map((entry) => entry.id);
    if (!seen.length || !provider.acknowledge) return;
    provider.acknowledge(seen);
    refreshRecoveryAttention(ws);
  };
  acknowledge(rendered);
  standalone?.refresh(true);
  let lastRefresh = performance.now();
  // A host operation can finish even while this editor-local dialog is open.
  refresh = window.setInterval(() => {
    if (busy) return;
    if (standalone && performance.now() - lastRefresh >= 1000) {
      lastRefresh = performance.now();
      standalone.refresh();
    }
    if (confirming) { update(); return; }
    const records = provider.list();
    if (new Date().toDateString() !== calendarDay || records.length !== rendered.length || records.some((entry, i) => {
      const old = rendered[i];
      return entry.id !== old?.id || entry.title !== old.title || entry.details !== old.details ||
        entry.unavailable !== old.unavailable || entry.savedAt !== old.savedAt || entry.hasPreview !== old.hasPreview;
    })) {
      redraw(records);
    }
    update(records);
    acknowledge(records);
  }, 250);
}
