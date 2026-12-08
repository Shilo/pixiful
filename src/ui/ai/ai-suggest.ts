/**
 * The list under the empty prompt field (docs/research/ai/industry-benchmark.md
 * §4, R1 and R2): starter examples for what the field would change, or the
 * recent prompts once there are any, then up to three Quick actions picked for
 * the art (ruling 4). A press or Enter on words fills the field and never
 * sends; a Quick action runs (or, with an ellipsis, asks for its words).
 * Loaded by import() the first time the field takes focus.
 */
import { h } from "./ai-kit.js";
import { laneUnder, placeBeside } from "./ai-hints.js";
import type { T } from "../i18n.js";

/** Its styles, adopted by the surface when this part loads. */
export const SUGGEST_CSS = /* css */ `
/* ---------------------------------------------------------------- examples, recent prompts and quick actions, under the empty field */
.ai-suggest {
  position: absolute; z-index: 20; box-sizing: border-box; display: grid; align-content: start; gap: 2px; padding: 6px; overscroll-behavior: contain;
  max-width: calc(100% - 16px); color: var(--pixiful-label); background: var(--pixiful-surface-solid);
  border: 0.5px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel); box-shadow: var(--pixiful-shadow-pop);
}
.ai-suggest-head { font-size: 11px; line-height: 14px; color: var(--pixiful-label-2); padding: 2px 10px 4px; }
.ai-suggest [role="group"] + [role="group"] .ai-suggest-head { padding-top: 8px; }
.ai-suggest [role="listbox"], .ai-suggest [role="group"] { display: grid; gap: 2px; }
.ai-suggest { max-inline-size: min(calc(44ch + 32px), calc(100% - 16px)); }
.ai-suggest [role="option"] {
  display: flex; gap: 12px; justify-content: space-between; line-height: 30px; min-height: 30px; padding: 0 10px; border-radius: 7px; cursor: pointer;
  white-space: nowrap;
}
.ai-suggest [role="option"] > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ai-suggest-price { flex: none; font-size: 12px; color: var(--pixiful-label-2); font-variant-numeric: tabular-nums; }
.ai-suggest [role="option"][aria-selected="true"] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }
.ai-suggest [role="option"][aria-selected="true"] .ai-suggest-price { color: inherit; }
.ai-suggest-tip { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); margin: 0; padding: 6px 10px 2px; white-space: normal; }
@media (hover: hover) { .ai-suggest [role="option"]:hover:not([aria-selected="true"]) { background: var(--pixiful-hover); } }
@media (pointer: coarse) { .ai-suggest [role="option"] { min-height: 44px; line-height: 44px; } }
@media (prefers-reduced-motion: no-preference) { .ai-suggest { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); } }
`;

export type ExampleScope = "create" | "box" | "picture";

/**
 * With art, the examples are changes to it ("add a hat"), never drawings from nothing. They stay English in
 * every language: a pressed one becomes the prompt as written, and the models it is sent to are trained on
 * English first (the list's own words, around them, are catalog messages).
 */
const EXAMPLES: Record<ExampleScope, readonly string[]> = {
  create: ["a red potion bottle", "a knight with a sword, side view", "a treasure chest, top-down"],
  box: ["a red wizard hat", "a glowing sword in hand", "a small green slime"],
  picture: ["add a small red hat", "make it night"],
};

/** A Quick action: its id, its label (an ellipsis when it asks for words first) and its price. */
export interface QuickAction { readonly id: string; readonly label: string; readonly price: string }

export interface Suggest {
  /** Shows recent prompts or the examples for a scope, the Quick actions, and the box tip under the examples. */
  show(what: ({ recent: readonly string[] } | { scope: ExampleScope }) & { actions?: readonly QuickAction[]; tip?: boolean }): void;
  close(): void;
  /** ↓ walks into the list, ↑ back out, Enter fills the field (or runs an action), Esc closes: true when handled. */
  key(ev: KeyboardEvent): boolean;
  place(): void;
}

export function createSuggest(app: HTMLElement, input: HTMLTextAreaElement, pick: (text: string) => void, act: (id: string) => void, t: T): Suggest {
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
    // Unmarked before it goes, so a reopened list has no row left highlighted.
    highlight(-1);
    box.remove();
    input.removeAttribute("aria-controls");
    input.setAttribute("aria-expanded", "false");
  };
  const use = (el: HTMLElement) => {
    close();
    const id = el.dataset.act;
    if (id) act(id);
    else pick(el.textContent ?? "");
  };
  // The field keeps focus (and an on-screen keyboard stays up): a press only picks.
  box.addEventListener("pointerdown", (ev) => ev.preventDefault());
  box.addEventListener("click", (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[role=option]");
    if (el) use(el);
  });
  const place = () => {
    if (!box.isConnected) return;
    const r = input.getBoundingClientRect();
    // As wide as its rows, from the field's start: never a wide empty panel over the art (round 6 QA, F13).
    box.style.minWidth = `${Math.min(r.width, 240)}px`;
    box.style.maxHeight = box.style.overflowY = "";
    placeBeside(box, app, r, false);
    const a = app.getBoundingClientRect();
    // Never past the editor's edge (M1): a short window scrolls the list in the room it has, 8 px from the edge.
    const fit = (room: number) => {
      if (box.offsetHeight <= room) return;
      box.style.maxHeight = `${Math.max(0, room)}px`;
      box.style.overflowY = "auto";
    };
    fit(box.style.top ? a.bottom - r.bottom - 16 : r.top - a.top - 16);
    // Never over a message in the toast lane: under the field the list moves past it; above the
    // field it gives up its top rows to it.
    const l = laneUnder(box, app);
    if (!l) return;
    if (box.style.top) {
      if (l.bottom + 8 + box.offsetHeight <= a.bottom - 8) box.style.top = `${l.bottom - a.top + 8}px`;
      return;
    }
    fit(box.getBoundingClientRect().bottom - l.bottom - 8);
  };
  return {
    show(what) {
      // Read on every show: the memo below is keyed by these words, so another language rebuilds the list.
      const title = t("recent" in what ? "aiHints.suggest.recent" : "aiHints.suggest.tryOne");
      const list = "recent" in what ? what.recent : EXAMPLES[what.scope];
      const acts = what.actions ?? [];
      const key = [title, ...list, ...acts.map((a) => a.label + a.price), what.tip].join("\n");
      if (box.dataset.key !== key) {
        box.dataset.key = key;
        highlight(-1);
        let n = 0;
        const group = (name: string, rows: HTMLElement[], gid: string) =>
          h("div", { role: "group", "aria-labelledby": gid }, h("div", { class: "ai-suggest-head", id: gid }, name), ...rows);
        box.replaceChildren(h("div", { role: "listbox", id: "ai-suggest-list", "aria-label": title },
          group(title, list.map((text) => h("div", { role: "option", id: `ai-suggest-${n++}`, "aria-selected": "false" }, h("span", {}, text))), "ai-sg-words"),
          acts.length ? group(t("aiHints.suggest.quickActions"), acts.map((a) => h("div", { role: "option", id: `ai-suggest-${n++}`, "aria-selected": "false", "data-act": a.id, "aria-label": `${a.label} ${a.price}`.trim() },
            h("span", {}, a.label), h("span", { class: "ai-suggest-price", "aria-hidden": "true" }, a.price))), "ai-sg-acts") : null),
        // The first-use gesture, said once where the examples are (not a hint over the art).
        ...(what.tip ? [h("p", { class: "ai-suggest-tip" }, t("aiHints.suggest.tip"))] : []));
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
      if (ev.key === "Enter" && at >= 0) return use(all[at]!), true;
      const step = ev.key === "ArrowDown" ? 1 : ev.key === "ArrowUp" && at >= 0 ? -1 : 0;
      if (step) highlight(Math.min(all.length - 1, at + step));
      return !!step;
    },
    place,
  };
}
