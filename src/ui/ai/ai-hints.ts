/**
 * Small helpers for the Generate tool's hints: the prompt history, the cost
 * shown beside Generate (docs/research/ai/industry-benchmark.md §4, R2 and R6)
 * and where a float sits beside the bar.
 */

/** Prompts kept for ↑ / ↓; Recent lists the first five. */
export const HISTORY_MAX = 20;
/** A run whose upper cost bound reaches this (US dollars) shows its cost beside Generate. */
export const EXPENSIVE_USD = 0.05;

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

/**
 * The cost to show beside Generate: a host's own label always, else the amount of an estimate
 * whose upper bound is expensive ("≈ $0.08–0.15 per run" → "≈ $0.08–0.15"), else null.
 */
export function visibleCost(costLabel: string | undefined, hint: string | undefined): string | null {
  if (costLabel) return costLabel;
  const m = hint ? /(?:≈\s*)?\$\s*(\d+(?:\.\d+)?)(?:\s*[–-]\s*\$?\s*(\d+(?:\.\d+)?))?/.exec(hint) : null;
  return m && Number(m[2] ?? m[1]) >= EXPENSIVE_USD ? m[0] : null;
}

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
