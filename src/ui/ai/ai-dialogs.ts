/**
 * The two AI dialogs: "AI providers" (keys) and the first-send notice. Both
 * use the workspace's modal dialog, so focus, Escape and inert chrome behave
 * exactly like every other Pixiful dialog.
 */
import type { AiKeyPersistence, AiOptions, AiProviderDefinition } from "../../ai/types.js";
import type { AiRuntime } from "../../ai/ai-runtime.js";
import { h } from "../dom.js";
import { icon } from "../icons.js";
import type { AiHost } from "./ai-surface.js";

type Status = { state: "unset" | "checking" | "ready" | "saved" | "rejected"; text: string };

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
.ai-risk, .ai-disclaimer, .ai-notice-lines p, .ai-kept { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }
.ai-risk { margin-top: -4px !important; padding-inline-start: 24px; }
.ai-links { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; }
.ai-links a svg { width: 12px; height: 12px; vertical-align: -1px; margin-inline-start: 2px; }
.ai-where { padding: 10px 12px; border-radius: 10px; background: var(--pixiful-fill-2); font-size: 12px; line-height: 17px; color: var(--pixiful-label-2); display: grid; gap: 4px; }
.ai-where b { color: var(--pixiful-label); font-weight: 600; }
.ai-where a, .ai-notice a { color: inherit; text-underline-offset: 2px; }
.ai-notice { display: grid; gap: 10px; }
.ai-notice p { margin: 0; }
/* Turn off AI: quiet, at the far left, away from Done; the Turn off that confirms it is the strong one, at the end. */
.ai-dialog .actions button.danger:first-child { margin-inline-end: auto; background: transparent; padding: 0 4px; }
.ai-key-error { margin: -4px 0 0; min-height: 16px; font-size: 12px; line-height: 16px; color: var(--pixiful-danger); }
.ai-provider input[hidden] { display: none; }
/* A short window: the actions scroll with the text instead of covering it. */
@container pe (max-height: 400px) { .ai-dialog .actions { position: static; } }
.ai-notice b { font-weight: 600; }
.ai-notice-lines { display: grid; gap: 6px; }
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
  /** "Generate with AI" when it opens to set AI up; "AI providers" from the popover. */
  title: string;
  /** A key was saved and checked. */
  saved(def: AiProviderDefinition): void;
  /** A key was removed. */
  removed(def: AiProviderDefinition): void;
  /** Turn off AI: every key is gone. */
  off(): void;
}

const external = () => h("span", { html: icon("externalLink") });
/** A link that opens in a new tab, telling the page nothing. */
const out = (href: string, ...text: Array<string | HTMLElement>) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, ...text);

/** A store that can say a key it was given is kept only in memory (the app's, when the browser refuses to save it). */
type KeptStorage = { unsaved?(providerId: string): boolean };

/**
 * What leaves the editor, in the words of both the setup dialog and the first-send notice
 * (ai-providers §9.2), in about 40 plain words: what is sent, to whom, who bills, whose terms.
 */
function noticeText(def: AiProviderDefinition, options: AiOptions): HTMLElement {
  if (typeof options.notice === "string") return h("p", {}, options.notice);
  const what = "Your words, your colors and the part of the picture being changed go";
  const origin = h("b", {}, def.origin);
  const terms = def.links?.terms;
  return def.auth !== "key" ? h("p", {}, `${what} to `, origin, ".")
    : h("p", {}, `${what} straight from this browser to `, origin, `, never to Pixiful. ${def.label} bills your account, and `,
      terms ? out(terms, "its terms") : "its terms",
      ` apply. Pixiful isn't affiliated with ${def.label}.`);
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
  const defs = runtime.definitions().filter((d) => d.auth === "key");
  if (!defs.length) return;
  const has = new Map<string, boolean>();
  await Promise.all(defs.map(async (d) => has.set(d.id, await runtime.hasKey(d).catch(() => false))));
  const persistence: readonly AiKeyPersistence[] = options.storage?.persistence ?? (options.storage ? ["session"] : []);
  let current = defs.find((d) => d === ctx.initial) ?? defs.find((d) => has.get(d.id)) ?? defs[0]!;
  const statuses = new Map<string, Status>();
  // A checked key shows what the account has left ("$27.39 credits"), which says it's ready.
  const status = (d: AiProviderDefinition): Status => statuses.get(d.id)
    ?? (has.get(d.id) ? { state: ctx.accounts.has(d.id) ? "ready" : "saved", text: ctx.accounts.get(d.id) || "Ready" } : { state: "unset", text: "Not set" });

  const list = h("fieldset", { class: "ai-providers" }, h("legend", { class: defs.length > 1 ? "" : "sr-only" }, "Provider to use"));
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
      h("span", { class: "ai-provider-text" }, h("span", { class: "ai-provider-name" }, d.label), d.tagline ? h("span", { class: "ai-provider-tag" }, d.tagline) : null),
      st));
  }
  const syncStatuses = () => {
    for (const d of defs) {
      const s = status(d);
      const el = rowStatus.get(d.id)!;
      el.textContent = s.text;
      // The row ellipsizes a long account summary; the full line stays one hover away.
      el.title = s.text;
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
    ? [h("label", { class: "ai-remember" }, remember, "Remember on this device"),
      h("p", { class: "ai-risk" }, "Anyone using this browser profile can use the key and see your recent prompts. Remove it here at any time.")]
    : [h("p", { class: "ai-risk", style: "padding:0;margin:0" }, `${persistence[0] === "device" ? "The key is kept on this device until you remove it."
      : persistence[0] === "session" ? "The key is kept until you close this tab." : "The key is kept until you close this page."} Your recent prompts are kept too.`)];
  const where = h("div", { class: "ai-where", id: "ai-key-where" });
  /** Why the key wasn't saved, right under the field; the line is kept, so the dialog never jumps. */
  const keyError = h("p", { class: "ai-key-error", id: "ai-key-error", role: "alert" });
  const problem = (text: string): false => {
    keyError.textContent = text;
    input.setAttribute("aria-invalid", "true");
    return false;
  };
  const links = h("p", { class: "ai-links" });
  const saved = h("div", { class: "ai-saved" });
  const kept = h("p", { class: "ai-kept", role: "status", hidden: true }, "Couldn't save on this device; kept for this tab.");
  let removing = false;
  let dialog: HTMLDialogElement | null = null;
  /** With a key saved and nothing new typed, the main button is the one way to close (Done); else Cancel and Check and save. */
  const syncPrimary = () => {
    const button = dialog?.querySelector<HTMLButtonElement>(".actions .primary");
    const done = has.get(current.id) && !input.value.trim();
    if (button && !checking) button.textContent = done ? "Done" : "Check and save";
    const cancel = button?.previousElementSibling as HTMLElement | null | undefined;
    if (cancel && !cancel.classList.contains("danger")) cancel.hidden = !!done;
  };
  input.addEventListener("input", () => {
    syncPrimary();
    // "Paste an API key first." no longer applies once something is typed.
    keyError.textContent = "";
    input.removeAttribute("aria-invalid");
  });

  const renderKey = async () => {
    const d = current;
    syncStatuses();
    keyLabel.textContent = d.key?.label ?? `${d.label} API key`;
    keyLabel.htmlFor = "ai-key-input";
    input.id = "ai-key-input";
    input.value = "";
    input.placeholder = has.get(d.id) ? "Paste a new API key to replace it" : "Paste your API key";
    kept.hidden = true;
    syncPrimary();
    // The full first-send notice: saving a key here accepts it, so it is never asked again.
    where.replaceChildren(noticeText(d, options), ...(d.notice ?? []).map((line) => h("p", {}, line)));
    links.replaceChildren(...[
      d.key?.getUrl && out(d.key.getUrl, "Get a key", external()),
      d.links?.terms && out(d.links.terms, "Terms", external()),
      d.links?.privacy && out(d.links.privacy, "Privacy", external()),
    ].filter((x): x is HTMLAnchorElement => !!x));
    saved.hidden = !has.get(d.id);
    if (has.get(d.id)) {
      const suffix = await savedSuffix(options, d);
      if (d !== current) return;
      saved.replaceChildren(
        h("span", {}, suffix ? `Saved · ends in …${suffix}` : "Saved for this session"),
        h("button", { type: "button", class: "secondary", onclick: async () => {
          if (removing) return;
          removing = true;
          try {
            await runtime.removeKey(d);
            has.set(d.id, false);
            statuses.delete(d.id);
            ctx.accounts.delete(d.id);
            host.announce(`${d.label} key removed`);
            ctx.removed(d);
            await renderKey();
            input.focus();
          } finally {
            removing = false;
          }
        } }, "Remove"),
      );
    }
  };
  keyArea.append(keyLabel, input, keyError, saved, kept, ...rememberRow, links);

  const anyKey = () => defs.some((d) => has.get(d.id));
  /** Every key, the ready flag, the model and color choices, recent prompts and the accepted notices: AI as if never set up. */
  const turnOff = async () => {
    for (const d of defs) if (has.get(d.id)) await runtime.removeKey(d).catch(() => {});
    const prefs = ["ready", "model", "palette", "prompts", ...runtime.definitions().map((d) => `notice:${d.id}`)];
    await Promise.all(prefs.map((name) => runtime.setPreference(name, null).catch(() => {})));
    ctx.accounts.clear();
    ctx.off();
  };
  // The intro is for setting AI up; AI providers (from the popover) goes straight to the services.
  const body = h("div", { class: "ai-setup" },
    ctx.title === "AI providers" ? null : h("p", { class: "ai-intro" }, "Describe something and AI draws it. Undo brings back what was there."),
    list, keyArea, where);
  let checking = false;
  await renderKey();

  // Turn off AI asks once more in place, like Recover work's discard: the dialog says what goes, with Cancel and Turn off.
  const confirmText = h("p", { class: "ai-confirm", id: "ai-confirm", hidden: true },
    "This removes every saved key, your recent prompts and your AI choices from this browser. Results you kept stay in your drawing.");
  body.append(confirmText);
  let confirming = false;
  const confirm = (on: boolean) => {
    confirming = on;
    const heading = dialog!.querySelector("h2");
    if (heading) heading.textContent = on ? "Turn off AI?" : ctx.title;
    for (const el of body.children) if (el !== confirmText) (el as HTMLElement).hidden = on;
    confirmText.hidden = !on;
    // Asking: an alert dialog that is described by what goes.
    dialog!.role = on ? "alertdialog" : "dialog";
    dialog![on ? "setAttribute" : "removeAttribute"]("aria-describedby", "ai-confirm");
    // Only reachable from Turn off AI, so all four are there.
    const [offButton, cancel, primary, yes] = [...dialog!.querySelectorAll<HTMLButtonElement>(".actions button")] as HTMLButtonElement[];
    offButton!.hidden = on;
    primary!.hidden = on;
    yes!.hidden = !on;
    if (on) cancel!.hidden = false;
    else syncPrimary();
    (on ? cancel : offButton)!.focus();
  };
  const anyOff = anyKey();
  const off = { label: "Turn off AI", danger: true, run: (): false => (confirm(true), false) };
  const button = () => dialog!.querySelector<HTMLButtonElement>(".actions .primary");
  dialog = host.dialog(ctx.title, body, [
    ...(anyOff ? [off] : []),
    { label: "Cancel", run: () => (confirming ? (confirm(false), false) : undefined) },
    { label: "Check and save", primary: true, run: async () => {
      const d = current;
      const key = input.value.trim();
      if (!key) {
        if (has.get(d.id)) return; // Done: nothing new to check
        input.focus();
        return problem("Paste an API key first.");
      }
      // Spaces inside, line breaks or curly quotes from a rich-text copy: no service issues keys like that.
      if (!/^[!-~]+$/.test(key)) {
        input.select();
        return problem("That key has characters that can't be right. Paste it again.");
      }
      if (d.key?.format && !d.key.format.test(key)) {
        input.focus();
        return problem(`That doesn't look like a ${d.label} API key.`);
      }
      const b = button();
      checking = true;
      // "Checking…" once, on the button, which keeps its width.
      if (b) {
        b.style.minWidth = `${b.offsetWidth}px`;
        b.textContent = "Checking…";
      }
      try {
        const choice: AiKeyPersistence = rememberRow.length > 1 ? (remember.checked ? "device" : "session") : (persistence[0] ?? "session");
        const account = await runtime.saveKey(d, key, choice);
        input.value = "";
        has.set(d.id, true);
        if (account?.summary) ctx.accounts.set(d.id, account.summary);
        statuses.delete(d.id);
        syncStatuses();
        // The dialog showed the notice in full: a checked key accepts it (a failed write only means asking again).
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
        statuses.set(d.id, { state: "rejected", text: replacing ? "New key rejected" : "Rejected" });
        syncStatuses();
        input.select();
        const code = (e as { code?: string } | null)?.code;
        const kept = replacing ? " The saved key is kept." : "";
        return problem(code === "auth" || code === "forbidden" ? `That ${replacing ? "new " : ""}API key didn't work with ${d.label}.${kept}`
          : ((e as { message?: string } | null)?.message || `Couldn't check the API key with ${d.label}.`) + kept);
      } finally {
        checking = false;
        if (b) b.style.minWidth = "";
        syncPrimary();
      }
    } },
    { label: "Turn off", danger: true, run: async () => {
      await turnOff();
    } },
  ], {
    // A touch screen opens no keyboard over the choices before a field is pressed (M7); with a key
    // saved, nothing needs typing, so Done takes focus rather than "Paste a new API key".
    focus: (d) => (has.get(current.id) ? d.querySelector<HTMLElement>(".actions .primary") : matchMedia("(pointer: coarse)").matches ? null : input), busy: () => checking, pendingFocus: () => input,
    onEscape: () => (confirming ? (confirm(false), true) : false),
  });
  // The confirming Turn off waits until Turn off AI is pressed.
  const actions = [...dialog.querySelectorAll<HTMLButtonElement>(".actions button")];
  actions[actions.length - 1]!.hidden = true;
  dialog.classList.add("ai-dialog");
  syncPrimary();
  // Enter in the key field checks it (the dialog's own form never submits).
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    dialog!.querySelector<HTMLButtonElement>(".actions .primary")?.click();
  });
}

/** A key press must start inside the notice, and not at once, to answer it. */
const NOTICE_GUARD_MS = 500;

/**
 * The first-send notice (ai-providers §9.2), once per provider. Resolves true
 * when the person chose Send. Shown once, so the wording holds for every run.
 */
export function confirmNotice(host: AiHost, options: AiOptions, def: AiProviderDefinition): Promise<boolean> {
  return new Promise((resolve) => {
    let send = false;
    const paragraph = noticeText(def, options);
    const lines = (def.notice ?? []).map((line) => h("p", {}, line));
    const body = h("div", { class: "ai-notice" }, paragraph, lines.length ? h("div", { class: "ai-notice-lines" }, ...lines) : null);
    const dialog = host.dialog(`Send to ${def.label}?`, body, [
      { label: "Cancel", run: () => {} },
      { label: "Send", primary: true, run: () => { send = true; } },
    ], { focus: (d) => d.querySelector<HTMLElement>(".actions .primary"), onClose: () => resolve(send) });
    // The Enter that asked to generate (held down, or pressed twice) must not also answer it unread.
    const opened = performance.now();
    const down = new Set<string>();
    dialog.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      if (ev.repeat || performance.now() - opened < NOTICE_GUARD_MS) return void ev.preventDefault();
      down.add(ev.key);
    }, true);
    // A button takes Space on key up: only a press that began here counts.
    dialog.addEventListener("keyup", (ev) => {
      if (ev.key === " " && !down.delete(ev.key)) ev.preventDefault();
    }, true);
  });
}
