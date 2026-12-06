/**
 * The Generate tool's ▾ popover: the model, its options, More (actions), Colors and
 * AI providers…. Loaded by import() the first time the popover opens, with its styles,
 * so a run from the bar alone never downloads it.
 */
import type { AiActionInfo, AiModelInfo, AiOptionInfo, AiProviderDefinition } from "../../ai/types.js";
import { h, tip } from "../dom.js";
import { icon } from "../icons.js";
import type { AiHost } from "./ai-surface.js";
import { oneClick } from "./ai-hints.js";

/** Its styles, adopted by the surface when this part loads. */
export const POP_CSS = /* css */ `
/* ---------------------------------------------------------------- popover */
.ai-pop { display: grid; gap: 2px; }
/* One heading style for Model, Other models, Options, More, Colors and More's groups (M5). */
.ai-section, .ai-more .ai-row-label { font-size: 12px; font-weight: 600; color: var(--pixiful-label-2); }
.ai-section { padding: 10px 10px 4px; }
.ai-section.ai-group { padding: 8px 10px 2px 12px; color: var(--pixiful-label-3); }
.ai-group { font-size: 11px; color: var(--pixiful-label-3); padding: 6px 10px 2px; }
.op-row > .ai-section { padding: 0; }
.ai-row {
  width: 100%; height: auto; min-height: calc(var(--pixiful-ctl) + 8px); padding: 6px 10px; gap: 10px;
  justify-content: space-between; text-align: start; border-radius: 10px;
}
.ai-row[aria-checked="true"] { background: var(--pixiful-accent-tint); }
.ai-row-text { display: grid; min-width: 0; }
.ai-row-label { font-weight: 500; }
.ai-row-about { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); white-space: normal; }
.ai-row-facts { font-size: 11px; line-height: 14px; color: var(--pixiful-label-2); white-space: normal; }
.ai-cost { white-space: nowrap; }
.ai-row .ai-check { flex: none; display: inline-flex; color: var(--pixiful-accent); }
.ai-row .ai-check svg { width: 16px; height: 16px; }
.ai-row:not([aria-checked="true"]) .ai-check { visibility: hidden; }
/* Can't run on this canvas or box: dimmed, and the reason is its last line. */
.ai-row[aria-disabled="true"] { cursor: default; }
.ai-row[aria-disabled="true"] .ai-row-label { color: var(--pixiful-label-3); }
.ai-more { width: 100%; height: auto; min-height: calc(var(--pixiful-ctl) + 8px); padding: 6px 10px; gap: 10px; justify-content: space-between; text-align: start; border-radius: 10px; }
.ai-more .ai-row-about { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ai-more-chevron { flex: none; display: inline-flex; color: var(--pixiful-label-2); transition: rotate var(--pixiful-dur) var(--pixiful-ease); }
.ai-more-chevron svg { width: 16px; height: 16px; }
.ai-more[aria-expanded="true"] .ai-more-chevron { rotate: 180deg; }
.ai-opts { display: grid; gap: 2px; padding: 2px 0 4px 12px; }
.ai-opts .op-row input[type="number"] { width: 76px; }
.ai-opts .op-row input[type="text"] { width: 140px; }
.ai-opts .op-row select { inline-size: 132px; }
.ai-opts .ai-opt-hint { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); padding: 0 10px 4px; }
.ai-pop .ai-sep { border: 0; border-top: 0.5px solid var(--pixiful-separator); margin: 6px 8px; }
.ai-pop .op-row + .ai-note { padding-top: 0; }
.ai-pop .ai-note { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); padding: 2px 10px 6px; margin: 0; }
.ai-pop .op-act svg { width: 18px; height: 18px; color: var(--pixiful-label-2); }
`;

type Values = Record<string, boolean | number | string>;
type Choice = { def: AiProviderDefinition; model: AiModelInfo };

/** What the popover reads from the surface and calls back (the surface passes itself). */
export interface PopSurface {
  readonly host: AiHost;
  readonly bar: HTMLElement;
  readonly pop: HTMLElement | null;
  readonly runtime: unknown;
  readonly catalog: ReadonlyArray<{ def: AiProviderDefinition; models: readonly AiModelInfo[] }>;
  readonly broken: ReadonlyArray<{ text: string }>;
  readonly hostOnly: boolean;
  readonly choice: Choice | null;
  readonly action: AiActionInfo | null;
  readonly values: Values;
  readonly modelValues: Values;
  readonly palette: "document" | "keep";
  readonly lastCost: string | null;
  readonly barInPop: boolean;
  ids: number;
  otherOpen: boolean;
  optionsOpen: boolean;
  moreOpen: boolean;
  lastParams: unknown;
  root(): ShadowRoot | Document;
  actions(): AiActionInfo[];
  refusal(a: AiActionInfo): string | null;
  choose(c: Choice): void;
  runNow(a: AiActionInfo): void;
  pickAction(a: AiActionInfo | null): void;
  setPalette(p: "document" | "keep"): Promise<void>;
  setup(initial?: AiProviderDefinition, title?: string): void;
  renderBar(): void;
  renderPop(): void;
}

/** The More list, grouped by what an action does (labels and ids come from the provider). */
const GROUPS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["Fix", ["remove-background", "clean-up", "reduce-colors", "pixelate", "unzoom"]],
  ["Redraw", ["rotate", "resize", "match-style"]],
  ["Frames", ["animate", "rotations", "edit-frames"]],
];

function actionGroup(a: AiActionInfo): string {
  return (GROUPS.find(([g]) => g === a.group) ?? GROUPS.find(([, ids]) => ids.includes(a.id)))?.[0] ?? (a.output === "frames" || a.input === "frames" ? "Frames" : "Redraw");
}

/** Shown now: an option that depends on another (`when`) only while that one has a listed value. */
function applies(o: AiOptionInfo, values: Values, list: readonly AiOptionInfo[]): boolean {
  const w = o.when;
  if (!w || typeof w !== "object" || !Array.isArray(w.values)) return true;
  const other = list.find((x) => x.id === w.option);
  return !other || w.values.includes(values[other.id] ?? other.default ?? "");
}

/** Radio groups (A1): one Tab stop, arrows move and choose. One choice may span groups (Model and Other models). */
function rove(gs: HTMLElement[]): void {
  const items = () => gs.flatMap((g) => [...g.querySelectorAll<HTMLElement>(":scope > [role=radio], :scope > .seg > [role=radio]")]);
  const all = items();
  const on = all.find((el) => el.getAttribute("aria-checked") === "true") ?? all[0];
  for (const el of all) el.tabIndex = el === on ? 0 : -1;
  for (const g of gs) g.addEventListener("keydown", (ev) => {
    const step = ev.key === "ArrowDown" || ev.key === "ArrowRight" ? 1 : ev.key === "ArrowUp" || ev.key === "ArrowLeft" ? -1 : 0;
    const list = items();
    const i = list.indexOf(ev.target as HTMLElement);
    if (!step || i < 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const next = list[(i + step + list.length) % list.length]!;
    next.focus();
    // One that can't run only says why when pressed; others are chosen as they are reached.
    if (next.getAttribute("aria-disabled") !== "true") next.click();
  });
}

export function renderPop(s: PopSurface): void {
  const pop = s.pop;
  if (!pop) return;
  const focused = s.root().activeElement as HTMLElement | null;
  const focusedLabel = focused?.getAttribute("aria-label");
  const focusedId = focused && pop.contains(focused) ? focused.id : "";
  const out: Array<HTMLElement | null> = [h("span", { class: "tool-name" }, "Generate")];
  /** A model or action row; its description and price (or why it can't run) are its accessible description. */
  const radio = (label: string, checked: boolean | null, about: string | undefined, facts: string | HTMLElement | null | undefined, run: () => void, why?: string | null) => {
    const said: string[] = [];
    const line = (cls: string, text: string | HTMLElement | null | undefined) => {
      if (!text) return null;
      const id = `ai-d${++s.ids}`;
      said.push(id);
      return h("span", { class: cls, id }, text);
    };
    const text = h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label" }, label), line("ai-row-about", about), line("ai-row-facts", why ?? facts));
    return h("button", { type: "button", class: "ai-row", ...(checked === null ? { "data-now": "" } : { role: "radio", "aria-checked": String(checked) }), "aria-label": label,
      ...(said.length && { "aria-describedby": said.join(" ") }), ...(why && { "aria-disabled": "true" }),
      onclick: () => (why ? s.host.announce(why) : run()) }, text, h("span", { class: "ai-check", html: icon("check") }));
  };
  /** A fold (Other models, Options, More) that names what it holds while closed. */
  const fold = (id: string, label: string, open: boolean, about: string | null, toggle: () => void) =>
    h("button", { type: "button", class: "ai-more", id, "aria-expanded": String(open), onclick: () => (toggle(), s.renderPop()) },
      h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label", id: `${id}-label` }, label), about ? h("span", { class: "ai-row-about" }, about) : null),
      h("span", { class: "ai-more-chevron", html: icon("chevronDown") }));
  const some = (labels: string[]) => labels.slice(0, 3).join(", ") + (labels.length > 3 ? "…" : "");
  if (!s.runtime) out.push(h("p", { class: "ai-note" }, "Getting ready…"));
  else if (!s.catalog.length) out.push(h("p", { class: "ai-note" }, s.broken[0]?.text ?? (s.hostOnly ? "AI isn't available right now." : "Add a key to start.")));
  else {
    out.push(h("div", { class: "ai-section", id: "ai-models" }, "Model"));
    const group = h("div", { role: "radiogroup", "aria-labelledby": "ai-models", class: "ai-pop", "data-choice": "model" });
    const row = (def: AiProviderDefinition, m: AiModelInfo) => {
      const facts = h("span", { class: "ai-cost" }, def.costLabel ?? m.costHint ?? `Billed by ${def.label}`);
      return radio(s.catalog.length > 1 ? `${def.label} · ${m.label}` : m.label, s.choice?.def === def && s.choice.model === m, m.description, facts,
        () => s.choose({ def, model: m }));
    };
    // Each provider's first model is the one to use; the rest (and why) are one fold away. The order never changes.
    const other: Array<{ def: AiProviderDefinition; m: AiModelInfo }> = [];
    for (const { def, models } of s.catalog) {
      models.forEach((m, i) => {
        if (i === 0) group.append(row(def, m));
        else other.push({ def, m });
      });
    }
    out.push(group);
    if (other.length) {
      const open = s.otherOpen;
      out.push(fold("ai-other", "Other models", open, !open && other.some((x) => x.m === s.choice?.model) ? s.choice!.model.label : null, () => { s.otherOpen = !open; }));
      if (open) {
        const more = h("div", { role: "radiogroup", "aria-labelledby": "ai-other-label", class: "ai-pop", "data-choice": "model" });
        let last: AiProviderDefinition | null = null;
        for (const { def, m } of other) {
          if (s.catalog.length > 1 && def !== last) more.append(h("div", { class: "ai-group", "aria-hidden": "true" }, def.label));
          last = def;
          more.append(row(def, m));
        }
        out.push(more);
      }
    }
    const modelOptions = s.choice?.model.options ?? [];
    if (modelOptions.length) {
      // The model's settings stay folded: most people only describe what they want.
      const open = s.optionsOpen;
      out.push(fold("ai-options", "Options", open, open ? null : some(modelOptions.map((o) => o.label)), () => { s.optionsOpen = !open; }));
      if (open) out.push(optionControls(s, modelOptions, s.modelValues));
    }
    const actions = s.actions();
    if (actions.length) {
      // More stays folded until asked for: the common case is just a description.
      // Folding only hides the list: the chosen action stays chosen, and the folded row names it.
      const open = s.moreOpen;
      out.push(h("hr", { class: "ai-sep" }), fold("ai-more", "More", open, open ? null : s.action ? s.action.label : some(actions.map((a) => a.label)), () => { s.moreOpen = !open; }));
    }
    if (actions.length && s.moreOpen) {
      const list = h("div", { role: "group", "aria-labelledby": "ai-more-label", class: "ai-pop" });
      for (const [name] of [...GROUPS, ["Other"]] as const) {
        const known = GROUPS.find(([g]) => g === name)?.[1];
        const members = actions.filter((a) => actionGroup(a) === name)
          // Ids the table doesn't know follow the known ones, in the provider's order.
          .sort((x, y) => (known ? (known.indexOf(x.id) >>> 0) - (known.indexOf(y.id) >>> 0) : 0));
        if (!members.length) continue;
        const gid = `ai-g-${name}`;
        const radios = h("div", { role: "radiogroup", "aria-labelledby": gid, class: "ai-pop" });
        const now: HTMLElement[] = [];
        for (const a of members) {
          // No words and no options: the row runs at once (Stop still stops it), at its price.
          // Anything else is chosen first, shows its options, and runs with Generate (L4).
          // One this canvas or box can't take says why instead, and does nothing.
          if (oneClick(a)) now.push(radio(a.label, null, a.description, `Runs now${a.costHint ? ` · ${a.costHint}` : ""}`, () => s.runNow(a), s.refusal(a)));
          else {
            const picked = s.action?.id === a.id;
            radios.append(radio(a.label, picked, a.description, a.costHint, () => s.pickAction(picked ? null : a), s.refusal(a)));
            if (picked && a.options?.length) radios.append(optionControls(s, a.options, s.values));
          }
        }
        list.append(h("div", { class: "ai-section ai-group", id: gid }, name), ...(radios.childElementCount ? [radios] : []), ...now);
      }
      out.push(list);
    }
    // An action that keeps its own colors (a normal map) has no Colors choice.
    if (s.action?.palette !== "keep") out.push(h("hr", { class: "ai-sep" }), h("div", { class: "op-row" }, h("span", { class: "ai-section", id: "ai-colors" }, "Colors"), h("span", { class: "op-ctl" },
      h("div", { class: "seg", role: "radiogroup", "aria-labelledby": "ai-colors" },
        ...([["document", "My palette", "Snap results to your palette"], ["keep", "Its own colors", "Keep the colors the AI chose"]] as const).map(([value, text, about]) =>
          h("button", { type: "button", role: "radio", "aria-checked": String(s.palette === value), "aria-label": text, "data-tip": tip(text, undefined, about),
            onclick: () => void s.setPalette(value) }, text))))),
      h("p", { class: "ai-note" }, s.palette === "document" ? "Uses your palette and the colors already in the art." : "Results keep the colors the AI chose. Your palette stays the same."));
    if (s.lastCost) out.push(h("p", { class: "ai-note" }, s.lastCost));
  }
  if (s.runtime && !s.hostOnly) {
    out.push(h("hr", { class: "ai-sep" }), h("button", { type: "button", class: "op-act", "aria-label": "AI providers…", onclick: () => s.setup(undefined, "AI providers") },
      h("span", { html: icon("sliders") }), h("span", {}, "AI providers…")));
  }
  if (s.barInPop) out.splice(1, 0, s.bar);
  pop.replaceChildren(...out.filter((x): x is HTMLElement => !!x));
  const groups = [...pop.querySelectorAll<HTMLElement>("[role=radiogroup]")];
  rove(groups.filter((g) => g.dataset.choice === "model"));
  for (const g of groups) if (g.dataset.choice !== "model") rove([g]);
  s.host.describe(pop);
  // The rebuilt popover keeps focus on the same control (the folds have ids, not labels).
  if (focusedId) pop.querySelector<HTMLElement>(`#${focusedId}`)?.focus();
  else if (focusedLabel) [...pop.querySelectorAll<HTMLElement>("[aria-label]")].find((el) => el.getAttribute("aria-label") === focusedLabel)?.focus();
  // Grown or shrunk: placed again inside the window (it flips or scrolls instead of running off it).
  s.host.layout();
}

function optionControls(s: PopSurface, list: readonly AiOptionInfo[], values: Values): HTMLElement {
  const box = h("div", { class: "ai-opts" });
  for (const o of list) {
    if (!applies(o, values, list)) continue;
    const value = values[o.id] ?? o.default;
    const set = (v: boolean | number | string) => {
      values[o.id] = v;
      s.lastParams = null;
      // The bar's options chip follows, and options that depend on this one show or hide.
      s.renderBar();
      if (list.some((x) => x.when?.option === o.id)) s.renderPop();
    };
    if (o.type === "boolean") {
      const on = value === true;
      box.append(h("button", { type: "button", class: "op-switch", role: "switch", "aria-checked": String(on), "aria-label": o.label,
        onclick: () => (set(!on), s.renderPop()) },
        h("span", { class: "op-text" }, h("span", { class: "op-label" }, o.label), o.hint ? h("span", { class: "op-about" }, o.hint) : null),
        h("span", { class: "sw", "aria-hidden": "true" })));
      continue;
    }
    let control: HTMLElement;
    if (o.type === "choice" && o.choices) {
      // Up to three short choices side by side; longer words ("High top-down") get a menu, never a wrapped button.
      if (o.choices.length <= 3 && o.choices.reduce((n, c) => n + c.label.length, 0) <= 18) {
        control = h("div", { class: "seg", role: "radiogroup", "aria-label": o.label }, ...o.choices.map((c) =>
          h("button", { type: "button", role: "radio", "aria-checked": String(c.value === value), "aria-label": c.label, onclick: () => (set(c.value), s.renderPop()) }, c.label)));
      } else {
        const select = h("select", { "aria-label": o.label }, ...o.choices.map((c) => h("option", { value: c.value, selected: c.value === value }, c.label)));
        select.addEventListener("change", () => set(select.value));
        control = h("span", { class: "select-box" }, select, h("span", { class: "dropdown-chevron", "aria-hidden": "true", html: icon("chevronDown") }));
      }
    } else {
      const input = h("input", { type: o.type === "number" ? "number" : "text", "aria-label": o.label, value: value === undefined ? "" : String(value),
        min: o.min, max: o.max, step: o.step });
      input.addEventListener("change", () => {
        if (o.type !== "number") return set(input.value);
        const n = Number(input.value);
        if (Number.isFinite(n)) set(Math.min(o.max ?? n, Math.max(o.min ?? n, n)));
      });
      control = input;
    }
    box.append(h("div", { class: "op-row" }, h("span", { class: "op-label" }, o.label), h("span", { class: "op-ctl" }, control)));
    if (o.hint) box.append(h("div", { class: "ai-opt-hint" }, o.hint));
  }
  return box;
}
