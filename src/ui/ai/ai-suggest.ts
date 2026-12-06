/**
 * The list under the empty prompt field (docs/research/ai/industry-benchmark.md
 * §4, R1 and R2): three starter examples for what the field would change, or
 * the recent prompts once there are any. A press or Enter fills the field and
 * never sends. Loaded by import() the first time the field takes focus.
 */
import { h } from "../dom.js";
import { placeBeside } from "./ai-hints.js";

/** What the field would change, in the words the examples are chosen by. */
export type ExampleScope = "create" | "box" | "picture";

const EXAMPLES: Record<ExampleScope, readonly string[]> = {
  create: ["a red potion bottle", "a knight with a sword, side view", "a treasure chest, top-down"],
  box: ["a red wizard hat", "a glowing sword in hand", "a small green slime"],
  picture: ["make it night", "add snow on the ground", "give it an autumn look"],
};

export interface Suggest {
  /** Shows recent prompts, or the examples for a scope. */
  show(what: { recent: readonly string[] } | { scope: ExampleScope }): void;
  close(): void;
  /** ↓ walks into the list, ↑ back out, Enter fills the field, Esc closes: true when handled. */
  key(ev: KeyboardEvent): boolean;
  place(): void;
}

export function createSuggest(app: HTMLElement, input: HTMLInputElement, pick: (text: string) => void): Suggest {
  const box = h("div", { class: "ai-suggest" });
  let at = -1;
  const items = () => box.isConnected ? [...box.querySelectorAll<HTMLElement>("[role=option]")] : [];
  const highlight = (i: number) => {
    at = i;
    items().forEach((el, n) => el.setAttribute("aria-selected", String(n === at)));
    if (at >= 0) input.setAttribute("aria-activedescendant", `ai-suggest-${at}`);
    else input.removeAttribute("aria-activedescendant");
  };
  const close = () => {
    box.remove();
    highlight(-1);
    input.removeAttribute("aria-controls");
  };
  const use = (text: string) => {
    close();
    pick(text);
  };
  // The field keeps focus (and an on-screen keyboard stays up): a press only picks.
  box.addEventListener("pointerdown", (ev) => ev.preventDefault());
  box.addEventListener("click", (ev) => {
    const text = (ev.target as HTMLElement).closest("[role=option]")?.textContent;
    if (text) use(text);
  });
  const place = () => {
    if (!box.isConnected) return;
    const r = input.getBoundingClientRect();
    box.style.minWidth = `${r.width}px`;
    placeBeside(box, app, r, false);
  };
  return {
    show(what) {
      const title = "recent" in what ? "Recent" : "Try one";
      const list = "recent" in what ? what.recent : EXAMPLES[what.scope];
      const key = [title, ...list].join("\n");
      if (box.dataset.key !== key) {
        box.dataset.key = key;
        highlight(-1);
        box.replaceChildren(h("div", { class: "ai-suggest-head", "aria-hidden": "true" }, title),
          h("div", { role: "listbox", id: "ai-suggest-list", "aria-label": title },
            ...list.map((text, i) => h("div", { role: "option", id: `ai-suggest-${i}`, "aria-selected": "false", title: text }, text))));
      }
      if (!box.isConnected) app.append(box);
      input.setAttribute("aria-controls", "ai-suggest-list");
      place();
    },
    close,
    key(ev) {
      const all = items();
      if (!all.length || ev.isComposing) return false;
      if (ev.key === "Escape") return close(), true;
      if (ev.key === "Enter" && at >= 0) return use(all[at]!.textContent ?? ""), true;
      const step = ev.key === "ArrowDown" ? 1 : ev.key === "ArrowUp" && at >= 0 ? -1 : 0;
      if (step) highlight(Math.min(all.length - 1, at + step));
      return !!step;
    },
    place,
  };
}
