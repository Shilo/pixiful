/**
 * The AI providers dialog (keys, and what leaves the editor). It uses the
 * workspace's modal dialog, so focus, Escape and inert chrome behave exactly
 * like every other Pixiful dialog.
 */
import type { AiOptions, AiProviderDefinition } from "../../ai/types.js";
import type { AiRuntime } from "../../ai/ai-runtime.js";
import type { AiHost, SetupKind } from "./ai-surface.js";
/** Its styles, adopted by the surface when this part loads. */
export declare const DIALOG_CSS = "\n/* ---------------------------------------------------------------- dialogs */\n.ai-setup { display: grid; gap: 14px; }\n.ai-setup p { margin: 0; }\n.ai-intro { color: var(--pixiful-label-2); }\n.ai-providers { display: grid; gap: 2px; margin: 0; padding: 0; border: 0; min-width: 0; }\n/* What the radios mean, over them: the one checked is the provider Generate uses. */\n.ai-providers legend { padding: 0 0 4px; font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }\n.ai-provider {\n  display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 6px 10px;\n  border-radius: 10px; cursor: pointer;\n}\n.ai-provider:has(input:checked) { background: var(--pixiful-accent-tint); }\n.ai-provider:has(input:focus-visible) { outline: 2px solid var(--pixiful-accent); outline-offset: -2px; }\n.ai-provider input { flex: none; margin: 0; accent-color: var(--pixiful-accent); }\n.ai-provider-text { display: grid; flex: 1 1 auto; min-width: 0; }\n.ai-provider-name { font-weight: 600; }\n.ai-provider-tag { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }\n.ai-provider-status { flex: none; font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); text-align: end; max-inline-size: 16ch; overflow-wrap: anywhere; }\n/* --ai-danger (in the AI sheet) reads at 4.5:1 on the chosen row's tint too, in both themes (M7). */\n.ai-provider-status[data-state=\"rejected\"] { color: var(--ai-danger); }\n.ai-key { display: grid; gap: 8px; }\n.ai-key-label { font-weight: 600; }\n.ai-key .ai-key-field {\n  inline-size: 100%; font: inherit; color: var(--pixiful-label); height: var(--pixiful-ctl); padding: 0 12px;\n  border: 0; border-radius: var(--pixiful-r-ctl); background: var(--pixiful-fill-2); user-select: text; -webkit-user-select: text;\n}\n.ai-key .ai-key-field:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }\n/* A text field drawn as dots: password managers then never offer to save the key. */\n.ai-key .ai-key-field[type=\"text\"] { -webkit-text-security: disc; }\n.ai-saved { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--pixiful-label-2); font-variant-numeric: tabular-nums; }\n.ai-links a {\n  height: auto; min-width: 0; padding: 0; border-radius: 4px; background: none; color: var(--pixiful-label); font: inherit;\n  text-decoration: underline; text-decoration-color: var(--pixiful-label-3); text-underline-offset: 2px;\n}\n.ai-links a:hover { text-decoration-color: currentColor; background: none; }\n.ai-remember { display: flex; align-items: center; gap: 8px; cursor: pointer; }\n.ai-remember input { margin: 0; accent-color: var(--pixiful-accent); }\n.ai-risk, .ai-disclaimer, .ai-kept { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }\n.ai-risk { margin-top: -4px !important; padding-inline-start: 24px; }\n.ai-links { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; }\n.ai-links a svg { width: 12px; height: 12px; vertical-align: -1px; margin-inline-start: 2px; }\n.ai-where { padding: 10px 12px; border-radius: 10px; background: var(--pixiful-fill-2); font-size: 12px; line-height: 17px; color: var(--pixiful-label-2); display: grid; gap: 4px; }\n.ai-where b { color: var(--pixiful-label); font-weight: 600; }\n.ai-where a { color: inherit; text-underline-offset: 2px; }\n/* Remove all keys: quiet, at the far left, away from Done; the Remove that confirms it is the strong one, at the end. */\n.ai-dialog .actions button.danger:first-child { margin-inline-end: auto; background: transparent; padding: 0 4px; }\n.ai-key-error { margin: -4px 0 0; min-height: 16px; font-size: 12px; line-height: 16px; color: var(--pixiful-danger); }\n.ai-provider input[hidden] { display: none; }\n/* A short window: the actions scroll with the text instead of covering it. */\n@container pe (max-height: 400px) { .ai-dialog .actions { position: static; } }\n@media (pointer: coarse) {\n  .ai-provider { min-height: 56px; }\n  .ai-remember input { width: 22px; height: 22px; }\n}\n";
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
/** "AI providers": choose a service, paste a key, check it, save it. */
export declare function openSetup(ctx: SetupContext): Promise<void>;
