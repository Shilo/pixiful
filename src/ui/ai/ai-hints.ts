/**
 * Small helpers for the Generate tool's hints: the prompt history, every
 * price in one format (docs/research/ai/industry-benchmark.md §4, R2 and ruling 11)
 * and where a float sits beside the bar.
 */
import type { MessageKey, T } from "../i18n.js";

/** Prompts kept for ↑ / ↓; Recent lists the first five. */
export const HISTORY_MAX = 20;

/** A sent prompt and what it changed: "create", "box", "layer" (a layer or the whole picture) or an action id. */
export interface SentPrompt {
  readonly text: string;
  readonly scope: string;
}

/**
 * The saved history (JSON from AiStorage), newest first; anything unreadable is an empty history.
 * Plain strings, from before prompts kept their scope, read as creates.
 */
export function readHistory(raw: string | null | undefined): SentPrompt[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return (Array.isArray(list) ? list : []).flatMap((p: unknown): SentPrompt[] => {
      const o = typeof p === "string" ? { text: p, scope: "create" } : p as Partial<SentPrompt> | null;
      return typeof o?.text === "string" && typeof o.scope === "string" && o.text.trim() ? [{ text: o.text, scope: o.scope }] : [];
    }).slice(0, HISTORY_MAX);
  } catch {
    return [];
  }
}

/** The history after sending `prompt` for `scope`: newest first, no repeats, at most HISTORY_MAX. */
export function remember(history: readonly SentPrompt[], prompt: string, scope: string): SentPrompt[] {
  const text = prompt.trim();
  return text ? [{ text, scope }, ...history.filter((p) => p.text !== text || p.scope !== scope)].slice(0, HISTORY_MAX) : [...history];
}

/** An amount in one format: cents under $1 ("8¢"), dollars from $1 ("$1.20"). */
const money = (usd: number): string => (usd < 1 ? `${Math.max(1, Math.round(usd * 100))}¢` : `$${usd.toFixed(2)}`);

/**
 * Every price in one format (ruling 11): "1¢", "8–15¢", "$1.20", with no "≈" (the owner's call,
 * 8 December 2026: prices are shown muted instead). A count of PixelLab generations is converted at its documented
 * rate once a plan's are spent, $0.005–0.01 each (docs/research/ai/pixellab-api.md). A host's own
 * label is shown as it is; null without an amount. `times` multiplies a run in parts; `top` scales
 * only the upper end (a run billed by its frames that makes fewer than the most it can).
 */
export function price(costLabel: string | undefined, hint: string | undefined, times = 1, top = 1): string | null {
  if (costLabel) return costLabel;
  const usd = hint && /\$\s*(\d+(?:\.\d+)?)(?:\s*[–-]\s*\$?\s*(\d+(?:\.\d+)?))?/.exec(hint);
  const gen = !usd && hint && /(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?\s*generation/.exec(hint);
  const range = usd ? [+usd[1]!, +(usd[2] ?? usd[1]!)] : gen ? [+gen[1]! * 0.005, +(gen[2] ?? gen[1]!) * 0.01] : null;
  if (!range) return null;
  const [a, b] = [range[0]!, Math.max(range[0]!, range[1]! * top)].map((v) => money(v * times)) as [string, string];
  return `${a === b ? a : a.endsWith("¢") && b.endsWith("¢") ? `${a.slice(0, -1)}–${b}` : `${a}–${b}`}`;
}

/**
 * What a run cost, as the provider reported it: "0.6¢" (a tenth of a cent under 10¢), "12¢", "$1.20",
 * the same when estimated, or its units ("3 generations"); null when nothing was reported.
 */
export function spent(cost: { usd?: number; units?: { amount: number; unit: string }; estimated?: boolean } | undefined): string | null {
  if (typeof cost?.usd === "number") {
    const c = cost.usd * 100;
    const text = cost.usd >= 1 ? `$${cost.usd.toFixed(2)}` : c < 10 ? `${String(Math.max(0.1, Math.round(c * 10) / 10))}¢` : `${Math.round(c)}¢`;
    return text;
  }
  return cost?.units ? `${cost.units.amount} ${cost.units.unit}` : null;
}

/** One line of facts for a tip that never leaves a "·" at a line's end: each fact holds together, the dot stays with the one before it (facts already joined keep their breaks). */
export const facts = (...list: Array<string | null | undefined>): string =>
  list.filter((x): x is string => !!x).map((x) => x.replace(/(?<!·) /g, " ")).join(" · ");

/**
 * Places `el` (absolutely positioned in `app`) beside `r` on the side toward the middle: below a
 * rectangle in the upper half, above one in the lower half. `center` centers it on `r`, else it
 * starts where `r` starts; it never leaves `app`.
 */
export function placeBeside(el: HTMLElement, app: HTMLElement, r: DOMRect, center: boolean): void {
  const a = app.getBoundingClientRect();
  const x = (center ? (r.left + r.right - el.offsetWidth) / 2 : r.left) - a.left;
  el.style.left = `${Math.max(8, Math.min(x, a.width - el.offsetWidth - 8))}px`;
  const below = (r.top + r.bottom) / 2 - a.top < a.height / 2;
  el.style.top = below ? `${r.bottom - a.top + 8}px` : "";
  el.style.bottom = below ? "" : `${a.bottom - r.top + 8}px`;
}

/** The toast lane's rectangle when a message shows there and `el` would cover it, else null. */
export function laneUnder(el: HTMLElement, app: HTMLElement): DOMRect | null {
  const lane = app.querySelector<HTMLElement>(".feedback");
  if (!lane || ![...lane.children].some((c) => (c as HTMLElement).offsetHeight)) return null;
  const l = lane.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  return b.top < l.bottom + 8 && b.bottom > l.top - 8 && b.left < l.right && b.right > l.left ? l : null;
}

/**
 * Placed beside `r`, then clear of a message in the toast lane: past it, on the side away from `r`,
 * when it still fits in the editor (else it stays by `r`, over the passing message).
 */
export function placeClear(el: HTMLElement, app: HTMLElement, r: DOMRect, center: boolean): void {
  placeBeside(el, app, r, center);
  const l = laneUnder(el, app);
  if (!l) return;
  const a = app.getBoundingClientRect();
  const hgt = el.offsetHeight;
  if (el.style.top) {
    if (l.bottom + 8 + hgt <= a.bottom - 8) el.style.top = `${l.bottom - a.top + 8}px`;
  } else if (l.top - 8 - hgt >= a.top + 8) el.style.bottom = `${a.bottom - l.top + 8}px`;
}

/** A one-press action: no words and no options to see first (H5, L4). */
export const oneClick = (a: { prompt?: string; options?: readonly unknown[] }): boolean => a.prompt === "none" && !a.options?.length;

/**
 * How long a run usually takes, as [typical, longer than usual] seconds, by provider/model.
 * From live PixelLab runs (round 6, 64×64 creates and edits): Fast 12–29 s (one 55 s),
 * Better 19–27 s, Best 63–82 s. UI-only, so it can't promise anything a provider
 * doesn't; a model without a hint just counts.
 */
export const TIME_HINTS: Readonly<Record<string, readonly [number, number]>> = {
  "pixellab/pixel-art": [20, 60],
  "pixellab/pixel-art-pro-flash": [25, 60],
  "pixellab/pixel-art-pro": [70, 150],
};

export const clock = (s: number): string => (s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);

/** The running time for the canvas tag: "12 s · usually ~20 s", past the range "1:05 · taking longer than usual" (round 6 QA, D6). */
export function runTime(t: T, seconds: number, hint?: readonly [number, number]): string {
  if (!hint) return clock(seconds);
  return seconds > hint[1] ? t("ai.run.longer", { time: clock(seconds) }) : t("ai.run.usually", { time: clock(seconds), usual: clock(hint[0]) });
}

/** The key names said in messages: never translated, so they are placeholders there. */
export const KEYS = { enter: "Enter", esc: "Esc", del: "Del", delete: "Delete" } as const;

/** Failure codes whose message names only the provider. */
const FAILURES: Readonly<Record<string, MessageKey>> = {
  auth: "ai.failure.auth", forbidden: "ai.failure.forbidden", quota: "ai.failure.quota", refused: "ai.failure.refused", invalid: "ai.failure.invalid",
  timeout: "ai.failure.timeout", cancelled: "ai.failure.cancelled", "bad-response": "ai.failure.badResponse", policy: "ai.failure.policy",
  memory: "ai.failure.memory", busy: "ai.failure.busy", empty: "ai.failure.empty",
};

/**
 * The words for a failure code in the editor's language: the same sentences the runtime writes in English
 * (failureMessage in ai-runtime.ts), for a failure that brought no message of its own.
 */
export function failureText(t: T, f: { code: string; retryAfterMs?: number }, provider: string, extra: { model?: string; limit?: { width: number; height: number } } = {}): string {
  const secs = f.retryAfterMs ? Math.ceil(f.retryAfterMs / 1000) : 0;
  switch (f.code) {
    case "rate-limit": return secs ? t("ai.failure.rateLimitIn", { provider, count: secs }) : t("ai.failure.rateLimitLater", { provider });
    case "too-large": return extra.limit ? t("ai.failure.tooLargeLimit", { model: extra.model ?? provider, width: extra.limit.width, height: extra.limit.height })
      : t("ai.failure.tooLarge", { provider });
    case "unsupported": return extra.model === undefined ? t("ai.failure.unsupported") : t("ai.failure.unsupportedModel", { model: extra.model });
    // Only OpenAI answers a bad key without CORS headers, which looks like a dropped connection.
    case "network": return t(/openai/i.test(provider) ? "ai.failure.networkKey" : "ai.failure.network", { provider });
    case "stale": return t("ai.staleDoc");
  }
  return t(Object.hasOwn(FAILURES, f.code) ? FAILURES[f.code]! : "ai.failure.unknown", { provider });
}
