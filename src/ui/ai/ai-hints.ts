/**
 * Small helpers for the Generate tool's hints: the prompt history, the cost
 * shown beside Generate (docs/research/ai/industry-benchmark.md §4, R2 and R6)
 * and where a float sits beside the bar.
 */

/** Prompts kept for ↑ / ↓; Recent lists the first five. */
export const HISTORY_MAX = 20;
/** A run whose upper cost bound reaches this (US dollars) shows its cost beside Generate. */
export const EXPENSIVE_USD = 0.05;

/** The saved history (JSON from AiStorage), newest first; anything unreadable is an empty history. */
export function readHistory(raw: string | null | undefined): string[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter((p): p is string => typeof p === "string" && !!p.trim()).slice(0, HISTORY_MAX) : [];
  } catch {
    return [];
  }
}

/** The history after sending `prompt`: newest first, no repeats, at most HISTORY_MAX. */
export function remember(history: readonly string[], prompt: string): string[] {
  const text = prompt.trim();
  return text ? [text, ...history.filter((p) => p !== text)].slice(0, HISTORY_MAX) : [...history];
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
