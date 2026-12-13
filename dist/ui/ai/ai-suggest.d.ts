import type { T } from "../i18n.js";
/** Its styles, adopted by the surface when this part loads. */
export declare const SUGGEST_CSS = "\n/* ---------------------------------------------------------------- examples, recent prompts and quick actions, under the empty field */\n.ai-suggest {\n  position: absolute; z-index: 20; box-sizing: border-box; display: grid; align-content: start; gap: 2px; padding: 6px; overscroll-behavior: contain;\n  max-width: calc(100% - 16px); color: var(--pixiful-label); background: var(--pixiful-surface-solid);\n  border: 0.5px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel); box-shadow: var(--pixiful-shadow-pop);\n}\n.ai-suggest-head { font-size: 11px; line-height: 14px; color: var(--pixiful-label-2); padding: 2px 10px 4px; }\n.ai-suggest [role=\"group\"] + [role=\"group\"] .ai-suggest-head { padding-top: 8px; }\n.ai-suggest [role=\"listbox\"], .ai-suggest [role=\"group\"] { display: grid; gap: 2px; }\n.ai-suggest { max-inline-size: min(calc(44ch + 32px), calc(100% - 16px)); }\n.ai-suggest [role=\"option\"] {\n  display: flex; gap: 12px; justify-content: space-between; line-height: 30px; min-height: 30px; padding: 0 10px; border-radius: 7px; cursor: pointer;\n  white-space: nowrap;\n}\n.ai-suggest [role=\"option\"] > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }\n.ai-suggest-price { flex: none; font-size: 12px; color: var(--pixiful-label-2); font-variant-numeric: tabular-nums; }\n.ai-suggest [role=\"option\"][aria-selected=\"true\"] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }\n.ai-suggest [role=\"option\"][aria-selected=\"true\"] .ai-suggest-price { color: inherit; }\n.ai-suggest-tip { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); margin: 0; padding: 6px 10px 2px; white-space: normal; }\n@media (hover: hover) { .ai-suggest [role=\"option\"]:hover:not([aria-selected=\"true\"]) { background: var(--pixiful-hover); } }\n@media (pointer: coarse) { .ai-suggest [role=\"option\"] { min-height: 44px; line-height: 44px; } }\n@media (prefers-reduced-motion: no-preference) { .ai-suggest { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); } }\n";
export type ExampleScope = "create" | "box" | "picture";
/** A Quick action: its id, its label (an ellipsis when it asks for words first) and its price. */
export interface QuickAction {
    readonly id: string;
    readonly label: string;
    readonly price: string;
}
export interface Suggest {
    /** Shows recent prompts or the examples for a scope, the Quick actions, and the box tip under the examples. */
    show(what: ({
        recent: readonly string[];
    } | {
        scope: ExampleScope;
    }) & {
        actions?: readonly QuickAction[];
        tip?: boolean;
    }): void;
    close(): void;
    /** ↓ walks into the list, ↑ back out, Enter fills the field (or runs an action), Esc closes: true when handled. */
    key(ev: KeyboardEvent): boolean;
    place(): void;
}
export declare function createSuggest(app: HTMLElement, input: HTMLTextAreaElement, pick: (text: string) => void, act: (id: string) => void, t: T): Suggest;
