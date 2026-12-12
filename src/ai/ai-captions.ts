/**
 * Captions of attached pictures (`AiAttachment.note`): one sanitized line each, and the prompt lines for
 * endpoints without a per-picture text field. Pure; shared by the runtime and the adapters.
 */

/** The most characters of a caption. */
export const CAPTION_MAX = 120;

/** A caption as sent: one line, control and direction characters removed, spaces collapsed, at most 120 characters; "" when none. */
export function caption(a: { readonly note?: unknown } | undefined): string {
  if (typeof a?.note !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return a.note.replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim().slice(0, CAPTION_MAX).trim();
}

/** One prompt line for picture `n` (1-based, its place among the pictures sent; 0: the only one): "Picture 2: use this sword." */
export const captionLine = (n: number, text: string) => `Picture${n ? ` ${n}` : ""}: ${/[.!?]$/.test(text) ? text : `${text}.`}`;

/**
 * `prompt` with a line per captioned picture of `sent`, in order (numbered when more than one is sent); a line that would take the prompt past
 * `max` characters is left out (the person's words are never cut). Without captions, `prompt` unchanged.
 */
export function withCaptions(prompt: string, sent: readonly { readonly note?: unknown }[] = [], max = 1000): string {
  let out = prompt;
  sent.forEach((a, i) => {
    const c = caption(a);
    if (!c) return;
    const line = captionLine(sent.length > 1 ? i + 1 : 0, c);
    const next = out ? `${out}\n${line}` : line;
    if (next.length <= max) out = next;
  });
  return out;
}

// ───────── words that fit (Enhance prompt) ─────────

/** A sentence end: . ! ? before a space, or a CJK full stop, exclamation or question mark. */
export const SENTENCE = /[.!?](?=\s)|[。！？]/g;
/** A clause break: a comma, semicolon or colon (or a spaced dash) with a space, or a CJK comma, enumeration comma, semicolon or colon. */
export const CLAUSE = /\s*(?:[,;:]|\s[–—-])\s|[，、；：]/g;

/** Where the last break of `re` in `head` ends a sentence (after the mark) or a clause (before it), keeping ≥ `least` characters; else -1. */
export function lastBreak(head: string, re: RegExp, after: boolean, least: number, max: number): number {
  let at = -1;
  for (const m of head.matchAll(re)) {
    const end = after ? m.index! + m[0].length : m.index!;
    if (end <= max && end >= least && end > 0) at = end;
  }
  return at;
}
