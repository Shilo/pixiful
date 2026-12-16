/**
 * The AI providers dialog (keys, and what leaves the editor). It uses the
 * workspace's modal dialog, so focus, Escape and inert chrome behave exactly
 * like every other Pixiful dialog.
 */
import type { AiKeyPersistence, AiOptions, AiProviderDefinition } from "../../ai/types.js";
import type { AiRuntime } from "../../ai/ai-runtime.js";
import { follow, h, icon } from "./ai-kit.js";
import type { AiHost, SetupKind } from "./ai-surface.js";
import type { Live } from "../dom.js";
import type { T } from "../i18n.js";

/** `text` is read in the language of the moment (an account's own summary is shown as received). */
type Status = { state: "unset" | "checking" | "ready" | "saved" | "rejected"; text: Live };

/** Its styles, adopted by the surface when this part loads. */
export const DIALOG_CSS = /* css */ `
/* ---------------------------------------------------------------- dialogs */
.ai-setup { display: grid; gap: 14px; }
.ai-setup p { margin: 0; }
.ai-intro { color: var(--pixiful-label-2); }
.ai-providers { display: grid; gap: 2px; margin: 0; padding: 0; border: 0; min-width: 0; }
/* What the radios mean, over them: the one checked is the provider Generate uses. */
.ai-providers legend { padding: 0 0 4px; font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }
.ai-provider {
  display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 6px 10px;
  border-radius: 10px; cursor: pointer;
}
.ai-provider:has(input:checked) { background: var(--pixiful-accent-tint); }
.ai-provider:has(input:focus-visible) { outline: 2px solid var(--pixiful-accent); outline-offset: -2px; }
.ai-provider input { flex: none; margin: 0; accent-color: var(--pixiful-accent); }
.ai-provider-text { display: grid; flex: 1 1 auto; min-width: 0; }
.ai-provider-name { font-weight: 600; }
.ai-provider-tag { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }
.ai-provider-status { flex: none; font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); text-align: end; max-inline-size: 16ch; overflow-wrap: anywhere; }
/* --ai-danger (in the AI sheet) reads at 4.5:1 on the chosen row's tint too, in both themes (M7). */
.ai-provider-status[data-state="rejected"] { color: var(--ai-danger); }
.ai-key { display: grid; gap: 8px; }
.ai-key-label { font-weight: 600; }
.ai-key .ai-key-field {
  inline-size: 100%; font: inherit; color: var(--pixiful-label); height: var(--pixiful-ctl); padding: 0 12px;
  border: 0; border-radius: var(--pixiful-r-ctl); background: var(--pixiful-fill-2); user-select: text; -webkit-user-select: text;
}
.ai-key .ai-key-field:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }
/* A text field drawn as dots: password managers then never offer to save the key. */
.ai-key .ai-key-field[type="text"] { -webkit-text-security: disc; }
.ai-saved { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--pixiful-label-2); font-variant-numeric: tabular-nums; }
.ai-links a {
  height: auto; min-width: 0; padding: 0; border-radius: 4px; background: none; color: var(--pixiful-label); font: inherit;
  text-decoration: underline; text-decoration-color: var(--pixiful-label-3); text-underline-offset: 2px;
}
.ai-links a:hover { text-decoration-color: currentColor; background: none; }
.ai-remember { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.ai-remember input { margin: 0; accent-color: var(--pixiful-accent); }
.ai-risk, .ai-disclaimer, .ai-kept { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }
.ai-risk { margin-top: -4px !important; padding-inline-start: 24px; }
.ai-links { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; }
.ai-links a svg { width: 12px; height: 12px; vertical-align: -1px; margin-inline-start: 2px; }
.ai-where { padding: 10px 12px; border-radius: 10px; background: var(--pixiful-fill-2); font-size: 12px; line-height: 17px; color: var(--pixiful-label-2); display: grid; gap: 4px; }
.ai-where b { color: var(--pixiful-label); font-weight: 600; }
.ai-where a { color: inherit; text-underline-offset: 2px; }
/* Remove all keys: quiet, at the far left, away from Done; the Remove that confirms it is the strong one, at the end. */
.ai-dialog .actions button.danger:first-child { margin-inline-end: auto; background: transparent; padding: 0 4px; }
.ai-key-error { margin: -4px 0 0; min-height: 16px; font-size: 12px; line-height: 16px; color: var(--pixiful-danger); }
.ai-provider input[hidden] { display: none; }
/* A short window: the actions scroll with the text instead of covering it. */
@container pe (max-height: 400px) { .ai-dialog .actions { position: static; } }
@media (pointer: coarse) {
  .ai-provider { min-height: 56px; }
  .ai-remember input { width: 22px; height: 22px; }
}
`;

export interface SetupContext {
  host: AiHost;
  runtime: AiRuntime;
  options: AiOptions;
  /** Account summaries from this session's key checks, by provider id. */
  accounts: Map<string, string>;
  /** The provider to show first (Fix key). */
  initial?: AiProviderDefinition;
  /** "Generate with AI" when Generate opens it; "AI providers" from the menu or the popover. */
  kind: SetupKind;
  /** Generate opened it: saving the key also starts that run ("Save and generate"). */
  generate?: boolean;
  /** The provider's first-run price for that button, when it states one. */
  fee(def: AiProviderDefinition): string | null;
  /** A key was saved and checked. */
  saved(def: AiProviderDefinition): void;
  /** The dialog closed, however. */
  closed(): void;
  /** A key was removed. */
  removed(def: AiProviderDefinition): void;
  /** Remove all keys: every key and AI choice is gone (Generate stays; it asks for a key again). */
  cleared(): void;
}

const external = () => h("span", { html: icon("externalLink") });
/** A link that opens in a new tab, telling the page nothing. */
const out = (href: string, ...text: Array<string | HTMLElement>) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, ...text);

/** A store that can say a key it was given is kept only in memory (the app's, when the browser refuses to save it). */
type KeptStorage = { unsaved?(providerId: string): boolean };

/**
 * What leaves the editor, said in the setup dialog (ai-providers §9.2) in about 25 calm words:
 * what is sent, to whom, who bills, whose terms. Saving a key there accepts it.
 */
function noticeText(def: AiProviderDefinition, options: AiOptions, t: T): HTMLElement {
  if (typeof options.notice === "string") return h("p", {}, options.notice);
  const terms = def.links?.terms;
  // One message, so each language orders it its own way: <b>…</b> is the address, <a>…</a> the words that link to the terms.
  const parts = t("aiSetup.notice", { origin: def.origin, provider: def.label }).split(/(<b>.*?<\/b>|<a>.*?<\/a>)/);
  return h("p", {}, ...parts.map((part) => {
    const inner = part.slice(3, -4);
    return part.startsWith("<b>") ? h("b", {}, inner) : part.startsWith("<a>") ? (terms ? out(terms, inner) : inner) : part;
  }));
}

/** Masked display of a saved key: "ends in …a9F2" (never more than four characters). */
async function savedSuffix(options: AiOptions, def: AiProviderDefinition): Promise<string | null> {
  try {
    const key = await options.storage?.getKey(def.id);
    return key ? key.slice(-4) : null;
  } catch {
    return null;
  }
}

/** "AI providers": choose a service, paste a key, check it, save it. */
export async function openSetup(ctx: SetupContext): Promise<void> {
  const { host, runtime, options } = ctx;
  // The dialog is built once and stays open: `l` in h() follows the language; what is written by hand below is written again by `relabel`.
  const { t, l } = host;
  const title = () => t(ctx.kind === "providers" ? "aiSetup.title.providers" : "aiSetup.title.generate");
  const defs = runtime.definitions().filter((d) => d.auth === "key");
  if (!defs.length) return;
  const has = new Map<string, boolean>();
  await Promise.all(defs.map(async (d) => has.set(d.id, await runtime.hasKey(d).catch(() => false))));
  const persistence: readonly AiKeyPersistence[] = options.storage?.persistence ?? (options.storage ? ["session"] : []);
  let current = defs.find((d) => d === ctx.initial) ?? defs.find((d) => has.get(d.id)) ?? defs[0]!;
  const statuses = new Map<string, Status>();
  // A checked key shows what the account has left ("$27.39 credits"), which says it's ready.
  const status = (d: AiProviderDefinition): Status => {
    const summary = ctx.accounts.get(d.id);
    return statuses.get(d.id)
      ?? (has.get(d.id) ? { state: ctx.accounts.has(d.id) ? "ready" : "saved", text: summary ? () => summary : l("aiSetup.status.ready") } : { state: "unset", text: l("aiSetup.status.unset") });
  };

  const list = h("fieldset", { class: "ai-providers" }, h("legend", { class: defs.length > 1 ? "" : "sr-only" }, l("aiSetup.providerLegend")));
  const rowStatus = new Map<string, HTMLElement>();
  for (const d of defs) {
    const st = h("span", { class: "ai-provider-status" });
    rowStatus.set(d.id, st);
    const radio = h("input", { type: "radio", name: "ai-provider", value: d.id, checked: d === current, hidden: defs.length === 1 });
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      current = d;
      void renderKey();
    });
    list.append(h("label", { class: "ai-provider" }, radio,
      h("span", { class: "ai-provider-text" }, h("span", { class: "ai-provider-name" }, d.label), d.tagline ? h("span", { class: "ai-provider-tag" }, () => host.field(d, "tagline")) : null),
      st));
  }
  const syncStatuses = () => {
    for (const d of defs) {
      const s = status(d);
      const el = rowStatus.get(d.id)!;
      const text = s.text();
      el.textContent = text;
      // The row ellipsizes a long account summary; the full line stays one hover away.
      el.title = text;
      el.dataset.state = s.state;
    }
  };

  // A text field drawn as dots where the browser can (a password field invites "Save password?"),
  // and every password manager's opt-out.
  const input = h("input", {
    type: CSS.supports?.("-webkit-text-security", "disc") ? "text" : "password", class: "ai-key-field",
    autocomplete: "off", spellcheck: "false", autocapitalize: "off", autocorrect: "off", "aria-describedby": "ai-key-where",
    "data-1p-ignore": "", "data-lpignore": "true", "data-bwignore": "", "data-form-type": "other",
  });
  input.setAttribute("aria-errormessage", "ai-key-error");
  const keyLabel = h("label", { class: "ai-key-label" });
  const keyArea = h("div", { class: "ai-key" });
  const remember = h("input", { type: "checkbox", checked: persistence[0] === "device" });
  const rememberRow = persistence.includes("device") && persistence.includes("session")
    ? [h("label", { class: "ai-remember" }, remember, l("aiSetup.remember")),
      h("p", { class: "ai-risk" }, l("aiSetup.risk"))]
    : [h("p", { class: "ai-risk", style: "padding:0;margin:0" }, l(persistence[0] === "device" ? "aiSetup.kept.device"
      : persistence[0] === "session" ? "aiSetup.kept.session" : "aiSetup.kept.page"))];
  const where = h("div", { class: "ai-where", id: "ai-key-where" });
  /** Why the key wasn't saved, right under the field; the line is kept, so the dialog never jumps. */
  const keyError = h("p", { class: "ai-key-error", id: "ai-key-error", role: "alert" });
  /** What the line under the field says, kept as a message so it is said again in another language. */
  let failed: Live | null = null;
  const problem = (text: Live): false => {
    failed = text;
    keyError.textContent = text();
    input.setAttribute("aria-invalid", "true");
    return false;
  };
  const links = h("p", { class: "ai-links" });
  const kept = h("p", { class: "ai-kept", role: "status", hidden: true }, l("aiSetup.notSaved"));
  let removing = false;
  /** The saved key's last characters for the provider shown: undefined until read, null when there are none to show. */
  let suffix: string | null | undefined;
  const savedText = h("span", {});
  const saved = h("div", { class: "ai-saved" }, savedText, h("button", { type: "button", class: "secondary", onclick: async () => {
    if (removing) return;
    removing = true;
    const d = current;
    try {
      await runtime.removeKey(d);
      has.set(d.id, false);
      statuses.delete(d.id);
      ctx.accounts.delete(d.id);
      host.announce(t("aiSetup.keyRemoved", { provider: d.label }));
      ctx.removed(d);
      await renderKey();
      input.focus();
    } finally {
      removing = false;
    }
  } }, l("aiSetup.saved.remove")));
  let dialog: HTMLDialogElement | null = null;
  /** With a key saved and nothing new typed, the main button is the one way to close (Done); else Cancel and Check and save. */
  const syncPrimary = () => {
    const button = dialog?.querySelector<HTMLButtonElement>(".actions .primary");
    const done = has.get(current.id) && !input.value.trim();
    // Saving here also starts a paid run: its price is on the button that starts it (ruling 11).
    const fee = ctx.generate && ctx.fee(current);
    if (button && !checking) {
      if (done || !ctx.generate) button.textContent = t(done ? "aiSetup.action.done" : "aiSetup.action.check");
      else button.replaceChildren(t("aiSetup.action.saveAndGenerate"), ...(fee ? [" ", h("span", { class: "btn-price" }, fee)] : []));
    }
    const cancel = button?.previousElementSibling as HTMLElement | null | undefined;
    if (cancel && !cancel.classList.contains("danger")) cancel.hidden = !!done;
  };
  input.addEventListener("input", () => {
    syncPrimary();
    // "Paste an API key first." no longer applies once something is typed.
    failed = null;
    keyError.textContent = "";
    input.removeAttribute("aria-invalid");
  });

  /** The key area's words for the provider shown, in the language of the moment. */
  const paintKey = () => {
    const d = current;
    keyLabel.textContent = d.key?.label === undefined ? t("aiSetup.keyLabel", { provider: d.label }) : host.field(d.key, "label");
    input.placeholder = t(has.get(d.id) ? "aiSetup.placeholder.replace" : "aiSetup.placeholder.new");
    // What leaves the editor: saving a key here accepts it, so the first run says nothing more.
    // (A provider's own extra lines follow, in the language of the moment when the catalog has them.)
    where.replaceChildren(noticeText(d, options, t), ...(d.notice ?? []).map((line, i) => h("p", {}, host.field({ line, keys: { line: d.noticeKeys?.[i] ?? "" } }, "line"))));
    links.replaceChildren(...[
      d.key?.getUrl && out(d.key.getUrl, t("aiSetup.links.getKey"), external()),
      d.links?.terms && out(d.links.terms, t("aiSetup.links.terms"), external()),
      d.links?.privacy && out(d.links.privacy, t("aiSetup.links.privacy"), external()),
    ].filter((x): x is HTMLAnchorElement => !!x));
    if (suffix !== undefined) savedText.textContent = suffix ? t("aiSetup.saved.endsIn", { suffix }) : t("aiSetup.saved.session");
  };
  const renderKey = async () => {
    const d = current;
    syncStatuses();
    keyLabel.htmlFor = "ai-key-input";
    input.id = "ai-key-input";
    input.value = "";
    kept.hidden = true;
    suffix = undefined;
    paintKey();
    syncPrimary();
    saved.hidden = !has.get(d.id);
    if (has.get(d.id)) {
      const found = await savedSuffix(options, d);
      if (d !== current) return;
      suffix = found;
      paintKey();
    }
  };
  keyArea.append(keyLabel, input, keyError, saved, kept, ...rememberRow, links);

  const anyKey = () => defs.some((d) => has.get(d.id));
  /** Every key, the model and color choices, recent prompts and the accepted notices: AI as if never set up ("ready" is an older build's flag). */
  const removeAll = async () => {
    for (const d of defs) if (has.get(d.id)) await runtime.removeKey(d).catch(() => {});
    const prefs = ["ready", "model", "palette", "prompts", ...runtime.definitions().map((d) => `notice:${d.id}`)];
    await Promise.all(prefs.map((name) => runtime.setPreference(name, null).catch(() => {})));
    ctx.accounts.clear();
    ctx.cleared();
  };
  // The intro is for setting AI up; AI providers (from the popover) goes straight to the services.
  const body = h("div", { class: "ai-setup" },
    ctx.kind === "providers" ? null : h("p", { class: "ai-intro" }, l("aiSetup.intro")),
    list, keyArea, where);
  let checking = false;
  await renderKey();

  // Remove all keys asks once more in place, like Recover work's discard: the dialog says what goes, with Cancel and Remove.
  const confirmText = h("p", { class: "ai-confirm", id: "ai-confirm", hidden: true }, l("aiSetup.confirm"));
  body.append(confirmText);
  let confirming = false;
  /** The dialog's title: its own, or the question while Remove all keys asks. */
  const retitle = () => {
    const heading = dialog?.querySelector("h2");
    if (heading) heading.textContent = confirming ? t("aiSetup.title.removeAll") : title();
  };
  const confirm = (on: boolean) => {
    confirming = on;
    retitle();
    for (const el of body.children) if (el !== confirmText) (el as HTMLElement).hidden = on;
    confirmText.hidden = !on;
    // Asking: an alert dialog that is described by what goes.
    dialog!.role = on ? "alertdialog" : "dialog";
    dialog![on ? "setAttribute" : "removeAttribute"]("aria-describedby", "ai-confirm");
    // Only reachable from Remove all keys, so all four are there.
    const [offButton, cancel, primary, yes] = [...dialog!.querySelectorAll<HTMLButtonElement>(".actions button")] as HTMLButtonElement[];
    offButton!.hidden = on;
    primary!.hidden = on;
    yes!.hidden = !on;
    if (on) cancel!.hidden = false;
    else syncPrimary();
    (on ? cancel : offButton)!.focus();
  };
  const anyOff = anyKey();
  const off = { label: l("aiSetup.action.removeAll"), danger: true, run: (): false => (confirm(true), false) };
  const button = () => dialog!.querySelector<HTMLButtonElement>(".actions .primary");
  // The title and the main button are written by hand (retitle, syncPrimary), so they are given as they read now.
  dialog = host.dialog(title(), body, [
    ...(anyOff ? [off] : []),
    { label: l("aiSetup.action.cancel"), run: () => (confirming ? (confirm(false), false) : undefined) },
    { label: t("aiSetup.action.check"), primary: true, run: async () => {
      const d = current;
      const key = input.value.trim();
      if (!key) {
        if (has.get(d.id)) return; // Done: nothing new to check
        input.focus();
        return problem(l("aiSetup.error.empty"));
      }
      // Spaces inside, line breaks or curly quotes from a rich-text copy: no service issues keys like that.
      if (!/^[!-~]+$/.test(key)) {
        input.select();
        return problem(l("aiSetup.error.characters"));
      }
      if (d.key?.format && !d.key.format.test(key)) {
        input.focus();
        return problem(l("aiSetup.error.format", { provider: d.label }));
      }
      const b = button();
      checking = true;
      // "Checking…" once, on the button, which keeps its width.
      if (b) {
        b.style.minWidth = `${b.offsetWidth}px`;
        b.textContent = t("aiSetup.action.checking");
      }
      try {
        const choice: AiKeyPersistence = rememberRow.length > 1 ? (remember.checked ? "device" : "session") : (persistence[0] ?? "session");
        const account = await runtime.saveKey(d, key, choice);
        input.value = "";
        has.set(d.id, true);
        if (account?.summary) ctx.accounts.set(d.id, account.summary);
        statuses.delete(d.id);
        syncStatuses();
        // The dialog showed the notice in full: a checked key accepts it (a failed write only means saying it again).
        await runtime.acceptNotice(d).catch(() => {});
        ctx.saved(d);
        // The browser refused to store it: say so here, where the choice was made.
        if ((options.storage as KeptStorage | undefined)?.unsaved?.(d.id)) {
          kept.hidden = false;
          return false;
        }
      } catch (e) {
        // With a key saved, only the typed one failed: the saved key stays and goes on working.
        const replacing = !!has.get(d.id);
        statuses.set(d.id, { state: "rejected", text: l(replacing ? "aiSetup.status.newRejected" : "aiSetup.status.rejected") });
        syncStatuses();
        input.select();
        const code = (e as { code?: string } | null)?.code;
        if (code === "auth" || code === "forbidden") return problem(l(replacing ? "aiSetup.error.rejectedNew" : "aiSetup.error.rejected", { provider: d.label }));
        // What the runtime or the provider said (its catalog message when it names one), else that the check failed.
        const f = e as { message?: string; key?: string; vars?: Readonly<Record<string, unknown>> } | null;
        const said = () => host.say({ key: f?.key, vars: f?.vars, message: f?.message || t("aiSetup.error.check", { provider: d.label }) });
        return problem(replacing ? () => t("aiSetup.error.savedKept", { message: said() }) : said);
      } finally {
        checking = false;
        if (b) b.style.minWidth = "";
        syncPrimary();
      }
    } },
    { label: l("aiSetup.action.remove"), danger: true, run: async () => {
      await removeAll();
    } },
  ], {
    // A touch screen opens no keyboard over the choices before a field is pressed (M7); with a key
    // saved, nothing needs typing, so Done takes focus rather than "Paste a new API key".
    focus: (d) => (has.get(current.id) ? d.querySelector<HTMLElement>(".actions .primary") : matchMedia("(pointer: coarse)").matches ? null : input), busy: () => checking, pendingFocus: () => input,
    onEscape: () => (confirming ? (confirm(false), true) : false), onClose: () => ctx.closed(),
  });
  // The confirming Remove waits until Remove all keys is pressed.
  const actions = [...dialog.querySelectorAll<HTMLButtonElement>(".actions button")];
  actions[actions.length - 1]!.hidden = true;
  dialog.classList.add("ai-dialog");
  syncPrimary();
  // A change of language while it is open: everything written by hand is written again (not while Checking… holds the button).
  follow(body, () => {
    retitle();
    syncStatuses();
    paintKey();
    syncPrimary();
    if (failed) keyError.textContent = failed();
  });
  // Enter in the key field checks it (the dialog's own form never submits).
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    dialog!.querySelector<HTMLButtonElement>(".actions .primary")?.click();
  });
}
