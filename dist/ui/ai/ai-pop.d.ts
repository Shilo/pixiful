/**
 * The Generate tool's ▾ popover (ruling 3): settings first (the model, its options,
 * Colors), then More, a compact command list of extras grouped Fix / Redraw / Frames,
 * one line each with its price, then AI providers…. On a phone it is a sheet above the
 * dock. Loaded by import() the first time the popover opens, with its styles, so a run
 * from the bar alone never downloads it.
 */
import type { AiActionInfo, AiModelInfo, AiOptionInfo, AiProviderDefinition } from "../../ai/types.js";
import type { AiHost, SetupKind } from "./ai-surface.js";
/** Its styles, adopted by the surface when this part loads. */
export declare const POP_CSS = "\n/* ---------------------------------------------------------------- popover */\n.ai-pop { display: grid; gap: 2px; }\n/* One heading style for Model, Options, Colors, More and More's groups (M5). */\n.ai-section, .ai-more .ai-row-label { font-size: 12px; font-weight: 600; color: var(--pixiful-label-2); }\n.ai-section { padding: 10px 10px 4px; }\n.ai-section.ai-group { padding: 8px 10px 2px; font-size: 11px; }\n.op-row > .ai-section { padding: 0; }\n/* A model or an extra: one line, its name on the left and its price, muted, on the right. */\n.ai-row {\n  width: 100%; min-height: 30px; height: auto; padding: 0 10px; gap: 12px;\n  justify-content: space-between; text-align: start; border-radius: 10px; font-weight: 400;\n}\n.ai-row[aria-checked=\"true\"] { background: var(--pixiful-accent-tint); }\n.ai-row-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.ai-row-price { flex: none; font-size: 12px; color: var(--pixiful-label-2); font-variant-numeric: tabular-nums; }\n/* Can't run on this box or canvas: it stays readable (AA), and its tip says why. */\n.ai-row[aria-disabled=\"true\"] { cursor: default; }\n.ai-row[aria-disabled=\"true\"] .ai-row-label { color: var(--pixiful-label-2); }\n.seg[data-choice=\"model\"] button[aria-disabled=\"true\"] { color: var(--pixiful-label-2); cursor: default; }\n@media (pointer: coarse) {\n  .ai-row, .ai-more { min-height: 44px; }\n  /* Every target in the popover is 44 px on touch (round 6 QA, M1): the model and color segments, Options, the fields. */\n  .ai-pop :is(button, select, input:not([type=\"checkbox\"], [type=\"radio\"])) { min-height: 44px; }\n  .ai-pop .seg { height: auto; flex-shrink: 0; }\n  .ai-pop .seg button { flex: none; height: 44px; min-width: 44px; }\n}\n/* The chosen model in one plain line: what you get and the price. */\n.ai-about { margin: 0; padding: 0 10px 4px; font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }\n.ai-more { width: 100%; min-height: 32px; height: auto; padding: 0 10px; gap: 10px; justify-content: space-between; text-align: start; border-radius: 10px; }\n.ai-more .ai-row-about { font-size: 12px; color: var(--pixiful-label-2); font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.ai-more-chevron { flex: none; display: inline-flex; color: var(--pixiful-label-2); transition: rotate var(--pixiful-dur) var(--pixiful-ease); }\n.ai-more-chevron svg { width: 16px; height: 16px; }\n.ai-more[aria-expanded=\"true\"] .ai-more-chevron { rotate: 180deg; }\n.ai-more > span:first-child { display: flex; gap: 8px; align-items: baseline; min-width: 0; }\n.ai-opts { display: grid; gap: 2px; padding: 2px 0 4px 12px; }\n.ai-opts .op-row input[type=\"number\"] { width: 76px; }\n.ai-opts .op-row input[type=\"text\"] { width: 140px; }\n.ai-opts .op-row select { inline-size: 132px; }\n.ai-opts .ai-opt-hint { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); padding: 0 10px 4px; }\n.ai-pop .ai-sep { border: 0; border-top: 0.5px solid var(--pixiful-separator); margin: 4px 8px; }\n.ai-pop .ai-note { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); padding: 2px 10px 6px; margin: 0; }\n.ai-pop .op-act svg { width: 18px; height: 18px; color: var(--pixiful-label-2); }\n/* A phone: a sheet attached to the dock, at most 60% of the editor's height, that never covers the prompt (ruling 15). */\n@container pe (max-width: 640px) {\n  .pop:has(.ai-pop) {\n    left: 8px !important; right: 8px; top: auto !important; bottom: var(--ai-dock, 8px) !important;\n    max-width: none !important; max-height: min(60%, calc(100% - var(--ai-dock, 8px) - 8px)) !important;\n    border-radius: 16px; padding-top: 12px;\n  }\n  .pop:has(.ai-pop)::before {\n    content: \"\"; position: absolute; top: 5px; left: 50%; translate: -50% 0; width: 36px; height: 4px; border-radius: 2px; background: var(--pixiful-fill);\n  }\n  .pop .options-pop:has(.ai-pop) { width: auto; }\n}\n";
type Values = Record<string, boolean | number | string>;
type Choice = {
    def: AiProviderDefinition;
    model: AiModelInfo;
};
type TierChoice = {
    label: string;
    checked: boolean;
    fee: string | null;
    why: string | null;
    hint?: string | null;
    pick: () => void;
};
/** What the popover reads from the surface and calls back (the surface passes itself). */
export interface PopSurface {
    readonly host: AiHost;
    readonly bar: HTMLElement;
    readonly pop: HTMLElement | null;
    readonly runtime: unknown;
    readonly catalog: ReadonlyArray<{
        def: AiProviderDefinition;
        models: readonly AiModelInfo[];
    }>;
    readonly broken: ReadonlyArray<{
        text: () => string;
    }>;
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
    tierChoices(def?: AiProviderDefinition): {
        byModel: boolean;
        list: TierChoice[];
    } | null;
    /** Why a model can't use the pictures attached when another can (shown disabled), else null. */
    picsWhy(c: Choice): string | null;
    setup(initial?: AiProviderDefinition, kind?: SetupKind): void;
    renderBar(): void;
    renderPop(): void;
}
export declare function renderPop(s: PopSurface): void;
export {};
