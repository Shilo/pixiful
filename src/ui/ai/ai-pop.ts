/**
 * The Generate tool's ▾ popover (ruling 3): settings first (the model, its options,
 * Colors), then More, a compact command list of extras grouped Fix / Redraw / Frames,
 * one line each with its price, then AI providers…. On a phone it is a sheet above the
 * dock. Loaded by import() the first time the popover opens, with its styles, so a run
 * from the bar alone never downloads it.
 */
import type { AiActionInfo, AiModelInfo, AiOptionInfo, AiProviderDefinition } from "../../ai/types.js";
import { h, tip, icon } from "./ai-kit.js";
import type { AiHost, SetupKind } from "./ai-surface.js";
import { oneClick } from "./ai-hints.js";
import type { MessageKey } from "../i18n.js";

/** Its styles, adopted by the surface when this part loads. */
export const POP_CSS = /* css */ `
/* ---------------------------------------------------------------- popover */
.ai-pop { display: grid; gap: 2px; }
/* One heading style for Model, Options, Colors, More and More's groups (M5). */
.ai-section, .ai-more .ai-row-label { font-size: 12px; font-weight: 600; color: var(--pixiful-label-2); }
.ai-section { padding: 10px 10px 4px; }
.ai-section.ai-group { padding: 8px 10px 2px; font-size: 11px; }
.op-row > .ai-section { padding: 0; }
/* A model or an extra: one line, its name on the left and its price, muted, on the right. */
.ai-row {
  width: 100%; min-height: 30px; height: auto; padding: 0 10px; gap: 12px;
  justify-content: space-between; text-align: start; border-radius: 10px; font-weight: 400;
}
.ai-row[aria-checked="true"] { background: var(--pixiful-accent-tint); }
.ai-row-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai-row-price { flex: none; font-size: 12px; color: var(--pixiful-label-2); font-variant-numeric: tabular-nums; }
/* Can't run on this box or canvas: it stays readable (AA), and its tip says why. */
.ai-row[aria-disabled="true"] { cursor: default; }
.ai-row[aria-disabled="true"] .ai-row-label { color: var(--pixiful-label-2); }
.seg[data-choice="model"] button[aria-disabled="true"] { color: var(--pixiful-label-2); cursor: default; }
@media (pointer: coarse) {
  .ai-row, .ai-more { min-height: 44px; }
  /* Every target in the popover is 44 px on touch (round 6 QA, M1): the model and color segments, Options, the fields. */
  .ai-pop :is(button, select, input:not([type="checkbox"], [type="radio"])) { min-height: 44px; }
  .ai-pop .seg { height: auto; flex-shrink: 0; }
  .ai-pop .seg button { flex: none; height: 44px; min-width: 44px; }
}
/* The chosen model in one plain line: what you get and the price. */
.ai-about { margin: 0; padding: 0 10px 4px; font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }
.ai-more { width: 100%; min-height: 32px; height: auto; padding: 0 10px; gap: 10px; justify-content: space-between; text-align: start; border-radius: 10px; }
.ai-more .ai-row-about { font-size: 12px; color: var(--pixiful-label-2); font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai-more-chevron { flex: none; display: inline-flex; color: var(--pixiful-label-2); transition: rotate var(--pixiful-dur) var(--pixiful-ease); }
.ai-more-chevron svg { width: 16px; height: 16px; }
.ai-more[aria-expanded="true"] .ai-more-chevron { rotate: 180deg; }
.ai-more > span:first-child { display: flex; gap: 8px; align-items: baseline; min-width: 0; }
.ai-opts { display: grid; gap: 2px; padding: 2px 0 4px 12px; }
.ai-opts .op-row input[type="number"] { width: 76px; }
.ai-opts .op-row input[type="text"] { width: 140px; }
.ai-opts .op-row select { inline-size: 132px; }
.ai-opts .ai-opt-hint { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); padding: 0 10px 4px; }
.ai-pop .ai-sep { border: 0; border-top: 0.5px solid var(--pixiful-separator); margin: 4px 8px; }
.ai-pop .ai-note { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); padding: 2px 10px 6px; margin: 0; }
.ai-pop .op-act svg { width: 18px; height: 18px; color: var(--pixiful-label-2); }
/* A phone: a sheet attached to the dock, at most 60% of the editor's height, that never covers the prompt (ruling 15). */
@container pe (max-width: 640px) {
  .pop:has(.ai-pop) {
    left: 8px !important; right: 8px; top: auto !important; bottom: var(--ai-dock, 8px) !important;
    max-width: none !important; max-height: min(60%, calc(100% - var(--ai-dock, 8px) - 8px)) !important;
    border-radius: 16px; padding-top: 12px;
  }
  .pop:has(.ai-pop)::before {
    content: ""; position: absolute; top: 5px; left: 50%; translate: -50% 0; width: 36px; height: 4px; border-radius: 2px; background: var(--pixiful-fill);
  }
  .pop .options-pop:has(.ai-pop) { width: auto; }
}
`;

type Values = Record<string, boolean | number | string>;
type Choice = { def: AiProviderDefinition; model: AiModelInfo };
type TierChoice = { label: string; checked: boolean; fee: string | null; why: string | null; hint?: string | null; pick: () => void };

/** What the popover reads from the surface and calls back (the surface passes itself). */
export interface PopSurface {
  readonly host: AiHost;
  readonly bar: HTMLElement;
  readonly pop: HTMLElement | null;
  readonly runtime: unknown;
  readonly catalog: ReadonlyArray<{ def: AiProviderDefinition; models: readonly AiModelInfo[] }>;
  readonly broken: ReadonlyArray<{ text: () => string }>;
  readonly hostOnly: boolean;
  readonly choice: Choice | null;
  readonly action: AiActionInfo | null;
  readonly values: Values;
  readonly modelValues: Values;
  readonly palette: "document" | "keep";
  readonly barInPop: boolean;
  ids: number;
  optionsOpen: boolean;
  moreOpen: boolean;
  lastParams: unknown;
  root(): ShadowRoot | Document;
  modelOptions(): readonly AiOptionInfo[];
  actions(): AiActionInfo[];
  refusal(a: AiActionInfo): string | null;
  /** The price of a run of `a` (else the model), as the bar says it: parts and frames included (M11). */
  fee(a?: AiActionInfo | null, c?: Choice | null): string | null;
  choose(c: Choice): void;
  runNow(a: AiActionInfo): void;
  pickAction(a: AiActionInfo | null): void;
  setPalette(p: "document" | "keep"): Promise<void>;
  /** Attach picture…: the system's picker. */
  pickPicture(): void;
  /** The tier choices of `def` (else the chosen provider) for the request now; null without tiers. */
  tierChoices(def?: AiProviderDefinition): { byModel: boolean; list: TierChoice[] } | null;
  /** Why a model can't use the pictures attached when another can (shown disabled), else null. */
  picsWhy(c: Choice): string | null;
  setup(initial?: AiProviderDefinition, kind?: SetupKind): void;
  renderBar(): void;
  renderPop(): void;
}

/** The More list, grouped by what an action does (labels and ids come from the provider). */
const GROUPS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["Fix", ["remove-background", "clean-up", "reduce-colors", "pixelate", "unzoom"]],
  ["Redraw", ["rotate", "resize", "match-style"]],
  ["Frames", ["animate", "rotations", "edit-frames"]],
];

/** What each group is called (the names above are ids: a provider's `group` holds one). */
const GROUP_KEYS: Readonly<Record<string, MessageKey>> = { Fix: "ai.pop.group.fix", Redraw: "ai.pop.group.redraw", Frames: "ai.pop.group.frames", Other: "ai.pop.group.ungrouped" };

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

/** Radio groups (A1): one Tab stop, arrows move and choose. One choice may span groups (one provider's models after another's). */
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

/** Up to three short choices fit side by side; longer words get a menu or rows, never a wrapped button. */
const short = (labels: readonly string[]) => labels.length <= 3 && labels.reduce((n, l) => n + l.length, 0) <= 18;

export function renderPop(s: PopSurface): void {
  const pop = s.pop;
  if (!pop) return;
  const focused = s.root().activeElement as HTMLElement | null;
  const focusedLabel = focused?.getAttribute("aria-label");
  const focusedId = focused && pop.contains(focused) ? focused.id : "";
  const { t, field } = s.host;
  /** A model's, action's, option's or choice's name, in the editor's language where the provider names a message for it. */
  const name = (x: { readonly label: string; readonly keys?: Readonly<Record<string, string>> }) => field(x, "label");
  /** Its description or hint, the same way; undefined when it has none. */
  const about = <F extends "description" | "hint">(x: { readonly keys?: Readonly<Record<string, string>> } & Readonly<Partial<Record<F, string>>>, f: F) => (x[f] === undefined ? undefined : field(x, f));
  const out: Array<HTMLElement | null> = [h("span", { class: "tool-name" }, t("ai.generate"))];
  /** A plain line read with a row (its description, or why it can't run), as the tip says it. */
  const said = (text: string | null | undefined) => {
    if (!text) return null;
    const id = `ai-d${++s.ids}`;
    return [id, h("span", { class: "sr-only", id }, text)] as const;
  };
  /**
   * A model or extra on one line: its name and its price; the description is its tip and its
   * accessible description, and so is the reason it can't run here (ruling 3, 14).
   */
  const row = (label: string, checked: boolean | null, about: string | undefined, cost: string | null, run: () => void, why?: string | null) => {
    const d = said([why ?? about, cost].filter(Boolean).join(" "));
    return h("button", { type: "button", class: "ai-row", ...(checked === null ? { "data-now": "" } : { role: "radio", "aria-checked": String(checked) }), "aria-label": label,
      "data-tip": tip(label, undefined, why ?? about ?? ""), ...(d && { "aria-describedby": d[0] }), ...(why && { "aria-disabled": "true" }),
      onclick: () => (why ? s.host.announce(why) : run()) },
    h("span", { class: "ai-row-label" }, label), cost ? h("span", { class: "ai-row-price", "aria-hidden": "true" }, cost) : null, d?.[1]);
  };
  /** A fold (Options, More) that names what is chosen inside while closed. */
  const fold = (id: string, label: string, open: boolean, about: string | null, toggle: () => void) =>
    h("button", { type: "button", class: "ai-more", id, "aria-expanded": String(open), onclick: () => (toggle(), s.renderPop()) },
      h("span", {}, h("span", { class: "ai-row-label", id: `${id}-label` }, label), about ? h("span", { class: "ai-row-about" }, about) : null),
      h("span", { class: "ai-more-chevron", html: icon("chevronDown") }));
  /** A description and its price on one line, without ". ·". */
  const line = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(" · ").replace(". ·", " ·");
  if (!s.runtime) out.push(h("p", { class: "ai-note" }, t("ai.gettingReady")));
  else if (!s.catalog.length) out.push(h("p", { class: "ai-note" }, s.broken[0]?.text() ?? t(s.hostOnly ? "ai.unavailable" : "ai.pop.addKey")));
  else {
    // Settings first: the model, listed flat per provider in their order, then its options and Colors.
    const c = s.choice;
    const one = s.catalog.length === 1 && s.catalog[0]!.models.length > 1 && short(s.catalog[0]!.models.map(name));
    const p = s.fee(null);
    const chosen = c ? h("p", { class: "ai-about", id: "ai-model-about" }, line(about(c.model, "description"),
      p ? (c.def.costLabel ? p : t("aiHints.cost.perRun", { price: p })) : c.model.costHint === undefined ? undefined : field(c.model, "costHint"))) : null;
    /** Tiers side by side ("Fast | Better | Best"), as every tool's segments are; merged where they run the same. */
    const seg = (id: string, title: string, list: readonly TierChoice[], kind: string) =>
      h("div", { class: "op-row" }, h("span", { class: "ai-section", id }, title), h("span", { class: "op-ctl" },
        h("div", { class: "seg", role: "radiogroup", "aria-labelledby": id, "aria-describedby": "ai-model-about", "data-choice": kind }, ...list.map((t) =>
          // One that can't run here says why instead; one that can't use the pictures attached says so and stays pickable.
          h("button", { type: "button", role: "radio", "aria-checked": String(t.checked), "aria-label": t.label, ...(t.why && { "aria-disabled": "true" }),
            "data-tip": tip(t.label, undefined, t.why ?? ([t.hint, t.fee].filter(Boolean).join(" · "))), onclick: () => (t.why ? s.host.announce(t.why) : t.pick()) }, t.label)))));
    const first = s.catalog.length === 1 ? s.tierChoices(s.catalog[0]!.def) : null;
    if (first?.byModel) {
      // One provider whose models are its tiers: one choice per tier that runs something different (none when all run the same).
      if (first.list.length > 1) out.push(seg("ai-models", t("ai.pop.model"), first.list, "model"));
      out.push(chosen);
    } else if (one) {
      const { def, models } = s.catalog[0]!;
      out.push(seg("ai-models", t("ai.pop.model"), models.map((m) => ({ label: name(m), checked: c?.model === m, fee: line(about(m, "description"), s.fee(null, { def, model: m })), why: null, hint: s.picsWhy({ def, model: m }), pick: () => s.choose({ def, model: m }) })), "model"), chosen);
    } else {
      out.push(h("div", { class: "ai-section", id: "ai-models" }, t("ai.pop.model")));
      const group = h("div", { role: "radiogroup", "aria-labelledby": "ai-models", class: "ai-pop", "data-choice": "model" });
      for (const { def, models } of s.catalog) {
        const tiers = s.tierChoices(def);
        if (tiers?.byModel) {
          // A provider whose models are its tiers: a row per tier choice, or one for the provider when they all run the same.
          for (const t of tiers.list) {
            group.append(row(tiers.list.length > 1 ? `${def.label} · ${t.label}` : def.label, tiers.list.length > 1 ? t.checked : c?.def === def, t.hint ?? undefined, t.fee, t.pick, t.why));
            if (c?.def === def && t.checked && chosen) group.append(chosen);
          }
          continue;
        }
        for (const m of models) {
          group.append(row(s.catalog.length > 1 ? `${def.label} · ${name(m)}` : name(m), c?.def === def && c.model === m, s.picsWhy({ def, model: m }) ?? about(m, "description"), s.fee(null, { def, model: m }), () => s.choose({ def, model: m })));
          // The chosen one says what it gives under it.
          if (c?.model === m && chosen) group.append(chosen);
        }
      }
      out.push(group);
    }
    // A model whose tiers set its options (OpenAI's quality): their own choice under the model.
    const own = s.tierChoices();
    if (own && !own.byModel && own.list.length > 1) out.push(seg("ai-tiers", t("ai.pop.quality"), own.list, "tier"));
    // Only the options this request sends (a model's style words don't reach a whole-layer edit).
    const modelOptions = s.action ? [] : s.modelOptions();
    if (modelOptions.length) {
      // The model's settings stay folded: most people only describe what they want.
      const open = s.optionsOpen;
      out.push(fold("ai-options", t("ai.pop.options"), open, null, () => { s.optionsOpen = !open; }));
      if (open) out.push(optionControls(s, modelOptions, s.modelValues));
    }
    // An action that keeps its own colors (a normal map) has no Colors choice.
    if (s.action?.palette !== "keep") out.push(h("div", { class: "op-row" }, h("span", { class: "ai-section", id: "ai-colors" }, t("ai.pop.colors")), h("span", { class: "op-ctl" },
      h("div", { class: "seg", role: "radiogroup", "aria-labelledby": "ai-colors" },
        ...([["document", t("ai.pop.myPalette"), t("ai.pop.myPaletteAbout")], ["keep", t("ai.pop.aiColors"), t("ai.pop.aiColorsAbout")]] as const).map(([value, text, line]) =>
          h("button", { type: "button", role: "radio", "aria-checked": String(s.palette === value), "aria-label": text, "data-tip": tip(text, undefined, line),
            onclick: () => void s.setPalette(value) }, text))))));
    // Pictures go with words, or with an action that takes them; a row, so a phone's bar gains no button (paste and drop need none).
    if (!s.action || s.action.pictures) out.push(h("button", { type: "button", class: "op-act", "aria-label": t("ai.pop.attach"), "data-tip": tip(t("ai.pop.attach"), undefined, t("ai.pop.attachAbout")),
      onclick: () => s.pickPicture() }, h("span", { html: icon("image") }), h("span", {}, t("ai.pop.attach"))));
    const actions = s.actions();
    if (actions.length) {
      // More stays folded until asked for: the common case is just a description.
      // Folding only hides the list: the chosen action stays chosen, and the folded row names it.
      const open = s.moreOpen;
      out.push(h("hr", { class: "ai-sep" }), fold("ai-more", t("ai.pop.more"), open, open || !s.action ? null : name(s.action), () => { s.moreOpen = !open; }));
      if (open) {
        const list = h("div", { role: "group", "aria-labelledby": "ai-more-label", class: "ai-pop" });
        for (const [group] of [...GROUPS, ["Other"]] as const) {
          const known = GROUPS.find(([g]) => g === group)?.[1];
          const members = actions.filter((a) => actionGroup(a) === group)
            // Ids the table doesn't know follow the known ones, in the provider's order.
            .sort((x, y) => (known ? (known.indexOf(x.id) >>> 0) - (known.indexOf(y.id) >>> 0) : 0));
          if (!members.length) continue;
          const gid = `ai-g-${group}`;
          const radios = h("div", { role: "radiogroup", "aria-labelledby": gid, class: "ai-pop" });
          for (const a of members) {
            const p = s.fee(a);
            // No words and no options: the row runs at once (Stop still stops it), at its price.
            // Anything else is chosen first (an ellipsis says so), shows its options, and runs from the bar (L4).
            // One this canvas or box can't take says why in its tip, and does nothing.
            if (oneClick(a)) radios.append(row(name(a), null, about(a, "description"), p, () => s.runNow(a), s.refusal(a)));
            else {
              const picked = s.action?.id === a.id;
              radios.append(row(t("ai.action.asks", { action: name(a) }), picked, about(a, "description"), p, () => s.pickAction(picked ? null : a), s.refusal(a)));
              if (picked && a.options?.length) radios.append(optionControls(s, a.options, s.values));
            }
          }
          list.append(h("div", { class: "ai-section ai-group", id: gid }, t(GROUP_KEYS[group]!)), radios);
        }
        out.push(list);
      }
    }
  }
  if (s.runtime && !s.hostOnly) {
    out.push(h("hr", { class: "ai-sep" }), h("button", { type: "button", class: "op-act", "aria-label": t("ai.pop.providers"), onclick: () => s.setup(undefined, "providers") },
      h("span", { html: icon("sliders") }), h("span", {}, t("ai.pop.providers"))));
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
  // An option's name, its hint and its choices are the provider's text, in the editor's language where it names messages.
  const field = s.host.field;
  const name = (x: { readonly label: string; readonly keys?: Readonly<Record<string, string>> }) => field(x, "label");
  for (const o of list) {
    if (!applies(o, values, list)) continue;
    const value = values[o.id] ?? o.default;
    const set = (v: boolean | number | string) => {
      values[o.id] = v;
      s.lastParams = null;
      // The bar's ▾ dot follows, and options that depend on this one show or hide.
      s.renderBar();
      if (list.some((x) => x.when?.option === o.id)) s.renderPop();
    };
    if (o.type === "boolean") {
      const on = value === true;
      box.append(h("button", { type: "button", class: "op-switch", role: "switch", "aria-checked": String(on), "aria-label": name(o),
        onclick: () => (set(!on), s.renderPop()) },
        h("span", { class: "op-text" }, h("span", { class: "op-label" }, name(o)), o.hint ? h("span", { class: "op-about" }, field(o, "hint")) : null),
        h("span", { class: "sw", "aria-hidden": "true" })));
      continue;
    }
    let control: HTMLElement;
    if (o.type === "choice" && o.choices) {
      // Up to three short choices side by side; longer words ("High top-down") get a menu, never a wrapped button.
      if (short(o.choices.map(name))) {
        control = h("div", { class: "seg", role: "radiogroup", "aria-label": name(o) }, ...o.choices.map((c) =>
          h("button", { type: "button", role: "radio", "aria-checked": String(c.value === value), "aria-label": name(c), onclick: () => (set(c.value), s.renderPop()) }, name(c))));
      } else {
        const select = h("select", { "aria-label": name(o) }, ...o.choices.map((c) => h("option", { value: c.value, selected: c.value === value }, name(c))));
        select.addEventListener("change", () => set(select.value));
        control = h("span", { class: "select-box" }, select, h("span", { class: "dropdown-chevron", "aria-hidden": "true", html: icon("chevronDown") }));
      }
    } else {
      const input = h("input", { type: o.type === "number" ? "number" : "text", "aria-label": name(o), value: value === undefined ? "" : String(value),
        min: o.min, max: o.max, step: o.step });
      input.addEventListener("change", () => {
        if (o.type !== "number") return set(input.value);
        const n = Number(input.value);
        if (!Number.isFinite(n)) return;
        // The value kept is the one shown: 999 in a 2–256 field reads 256 at once.
        const v = Math.min(o.max ?? n, Math.max(o.min ?? n, n));
        input.value = String(v);
        set(v);
      });
      control = input;
    }
    box.append(h("div", { class: "op-row" }, h("span", { class: "op-label" }, name(o)), h("span", { class: "op-ctl" }, control)));
    if (o.hint) box.append(h("div", { class: "ai-opt-hint" }, field(o, "hint")));
  }
  return box;
}
