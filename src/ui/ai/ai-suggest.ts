/**
 * The list under the empty prompt field (docs/research/ai/industry-benchmark.md
 * §4, R1 and R2): three starter examples for what the field would change, or
 * the recent prompts once there are any. A press or Enter fills the field and
 * never sends. Loaded by import() the first time the field takes focus.
 */
import { h } from "../dom.js";
import { laneUnder, placeBeside } from "./ai-hints.js";

/** What the field would change, in the words the examples are chosen by. */
/** Its styles, adopted by the surface when this part loads. */
export const SUGGEST_CSS = /* css */ `
/* ---------------------------------------------------------------- examples and recent prompts, under the empty field */
.ai-suggest {
  position: absolute; z-index: 20; box-sizing: border-box; display: grid; align-content: start; gap: 2px; padding: 6px; overscroll-behavior: contain;
  max-width: calc(100% - 16px); color: var(--pixiful-label); background: var(--pixiful-surface-solid);
  border: 0.5px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel); box-shadow: var(--pixiful-shadow-pop);
}
.ai-suggest-head { font-size: 11px; line-height: 14px; color: var(--pixiful-label-2); padding: 2px 10px 4px; }
.ai-suggest [role="listbox"] { display: grid; gap: 2px; }
.ai-suggest { max-inline-size: min(calc(44ch + 32px), calc(100% - 16px)); }
.ai-suggest [role="option"] {
  display: block; line-height: 30px; min-height: 30px; padding: 0 10px; border-radius: 7px; cursor: pointer;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ai-suggest [role="option"][aria-selected="true"] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }
@media (hover: hover) { .ai-suggest [role="option"]:hover:not([aria-selected="true"]) { background: var(--pixiful-hover); } }
@media (pointer: coarse) { .ai-suggest [role="option"] { min-height: 44px; line-height: 44px; } }
@media (prefers-reduced-motion: no-preference) { .ai-suggest { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); } }
`;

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
    if (at >= 0) items()[at]?.scrollIntoView({ block: "nearest" });
    if (at >= 0) input.setAttribute("aria-activedescendant", `ai-suggest-${at}`);
    else input.removeAttribute("aria-activedescendant");
  };
  const close = () => {
    box.remove();
    highlight(-1);
    input.removeAttribute("aria-controls");
    input.setAttribute("aria-expanded", "false");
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
    box.style.maxHeight = box.style.overflowY = "";
    placeBeside(box, app, r, false);
    // Never over a message in the toast lane: under the field the list moves past it; above the
    // field (a short window) it gives up its top rows, clipped, not a scroll region: ↓ brings a
    // hidden example into view.
    const l = laneUnder(box, app);
    if (!l) return;
    const a = app.getBoundingClientRect();
    if (box.style.top) {
      if (l.bottom + 8 + box.offsetHeight <= a.bottom - 8) box.style.top = `${l.bottom - a.top + 8}px`;
      return;
    }
    box.style.maxHeight = `${Math.max(64, box.getBoundingClientRect().bottom - l.bottom - 8)}px`;
    box.style.overflowY = "hidden";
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
      input.setAttribute("aria-expanded", "true");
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
