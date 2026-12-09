/**
 * Small helpers for the Generate tool's hints: the prompt history, every
 * price in one format (docs/research/ai/industry-benchmark.md §4, R2 and ruling 11)
 * and where a float sits beside the bar.
 */
import type { T } from "../i18n.js";
/** Prompts kept for ↑ / ↓; Recent lists the first five. */
export declare const HISTORY_MAX = 20;
/** A sent prompt and what it changed: "create", "box", "layer" (a layer or the whole picture) or an action id. */
export interface SentPrompt {
    readonly text: string;
    readonly scope: string;
}
/**
 * The saved history (JSON from AiStorage), newest first; anything unreadable is an empty history.
 * Plain strings, from before prompts kept their scope, read as creates.
 */
export declare function readHistory(raw: string | null | undefined): SentPrompt[];
/** The history after sending `prompt` for `scope`: newest first, no repeats, at most HISTORY_MAX. */
export declare function remember(history: readonly SentPrompt[], prompt: string, scope: string): SentPrompt[];
/**
 * Every price in one format (ruling 11): "1¢", "8–15¢", "$1.20", with no "≈" (the owner's call,
 * 8 December 2026: prices are shown muted instead). A count of PixelLab generations is converted at its documented
 * rate once a plan's are spent, $0.005–0.01 each (docs/research/ai/pixellab-api.md). A host's own
 * label is shown as it is; null without an amount. `times` multiplies a run in parts; `top` scales
 * only the upper end (a run billed by its frames that makes fewer than the most it can).
 */
export declare function price(costLabel: string | undefined, hint: string | undefined, times?: number, top?: number): string | null;
/**
 * What a run cost, as the provider reported it: "0.6¢" (a tenth of a cent under 10¢), "12¢", "$1.20",
 * the same when estimated, or its units ("3 generations"); null when nothing was reported.
 */
export declare function spent(cost: {
    usd?: number;
    units?: {
        amount: number;
        unit: string;
    };
    estimated?: boolean;
} | undefined): string | null;
/** One line of facts for a tip that never leaves a "·" at a line's end: each fact holds together, the dot stays with the one before it (facts already joined keep their breaks). */
export declare const facts: (...list: Array<string | null | undefined>) => string;
/**
 * Places `el` (absolutely positioned in `app`) beside `r` on the side toward the middle: below a
 * rectangle in the upper half, above one in the lower half. `center` centers it on `r`, else it
 * starts where `r` starts; it never leaves `app`.
 */
export declare function placeBeside(el: HTMLElement, app: HTMLElement, r: DOMRect, center: boolean): void;
/** The toast lane's rectangle when a message shows there and `el` would cover it, else null. */
export declare function laneUnder(el: HTMLElement, app: HTMLElement): DOMRect | null;
/**
 * Placed beside `r`, then clear of a message in the toast lane: past it, on the side away from `r`,
 * when it still fits in the editor (else it stays by `r`, over the passing message).
 */
export declare function placeClear(el: HTMLElement, app: HTMLElement, r: DOMRect, center: boolean): void;
/** A one-press action: no words and no options to see first (H5, L4). */
export declare const oneClick: (a: {
    prompt?: string;
    options?: readonly unknown[];
}) => boolean;
/**
 * How long a run usually takes, as [typical, longer than usual] seconds, by provider/model.
 * From live PixelLab runs (round 6, 64×64 creates and edits): Fast 12–29 s (one 55 s),
 * Better 19–27 s, Best 63–82 s. UI-only, so it can't promise anything a provider
 * doesn't; a model without a hint just counts.
 */
export declare const TIME_HINTS: Readonly<Record<string, readonly [number, number]>>;
export declare const clock: (s: number) => string;
/** The running time for the canvas tag: "12 s · usually ~20 s", past the range "1:05 · taking longer than usual" (round 6 QA, D6). */
export declare function runTime(t: T, seconds: number, hint?: readonly [number, number]): string;
/** The key names said in messages: never translated, so they are placeholders there. */
export declare const KEYS: {
    readonly enter: "Enter";
    readonly esc: "Esc";
    readonly del: "Del";
    readonly delete: "Delete";
};
/**
 * The words for a failure code in the editor's language: the same sentences the runtime writes in English
 * (failureMessage in ai-runtime.ts), for a failure that brought no message of its own.
 */
export declare function failureText(t: T, f: {
    code: string;
    retryAfterMs?: number;
}, provider: string, extra?: {
    model?: string;
    limit?: {
        width: number;
        height: number;
    };
}): string;
