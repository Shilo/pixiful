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
const SENTENCE = /[.!?](?=\s)|[。！？]/g;
/** A clause break: a comma, semicolon or colon (or a spaced dash) with a space, or a CJK comma, enumeration comma, semicolon or colon. */
const CLAUSE = /\s*(?:[,;:]|\s[–—-])\s|[，、；：]/g;

/** Where the last break of `re` in `head` ends a sentence (after the mark) or a clause (before it), keeping ≥ `least` characters; else -1. */
function lastBreak(head: string, re: RegExp, after: boolean, least: number, max: number): number {
  let at = -1;
  for (const m of head.matchAll(re)) {
    const end = after ? m.index! + m[0].length : m.index!;
    if (end <= max && end >= least && end > 0) at = end;
  }
  return at;
}

/** The longest start of `t` within `max` UTF-16 units that ends on a whole character (never half a surrogate pair or grapheme). */
function graphemes(t: string, max: number): string {
  const Seg = (Intl as { Segmenter?: new (l?: string, o?: { granularity: "grapheme" }) => { segment(s: string): Iterable<{ index: number; segment: string }> } }).Segmenter;
  if (Seg) {
    let end = 0;
    for (const { index, segment } of new Seg(undefined, { granularity: "grapheme" }).segment(t)) {
      if (index + segment.length > max) break;
      end = index + segment.length;
    }
    return t.slice(0, end);
  }
  const c = t.charCodeAt(max - 1);
  return t.slice(0, c >= 0xd800 && c <= 0xdbff ? max - 1 : max);
}

/**
 * `t` within `max` characters: whole when it fits, else cut after the last sentence that fits, else before the
 * last clause break, else at the last space; never inside a word. A sentence or clause end counts only when it keeps
 * at least half of `max` (one early full stop would drop most of the words). Text with no space to cut at (one long
 * word, or CJK without breaks) is cut at the last whole character that fits.
 */
export function fitWords(t: string, max: number): string {
  if (t.length <= max) return t;
  const head = t.slice(0, max + 1);
  const least = max / 2;
  let at = lastBreak(head, SENTENCE, true, least, max);
  if (at > 0) return t.slice(0, at).trimEnd();
  at = lastBreak(head, CLAUSE, false, least, max);
  if (at > 0) return t.slice(0, at).trimEnd();
  const sp = head.lastIndexOf(" ");
  return (sp > 0 ? t.slice(0, sp) : graphemes(t, max)).replace(/[\s,;:，、；：–—-]+$/, "");
}

/**
 * The whole part of a reply cut off by its length limit: up to its last complete sentence, else its last clause
 * break; "" when nothing whole remains.
 */
export function wholeWords(t: string): string {
  const s = t.trim();
  if (/[.!?。！？]["'”’)]?$/.test(s)) return s;
  const at = lastBreak(s + " ", SENTENCE, true, 1, s.length);
  if (at > 0) return s.slice(0, at).trim();
  const c = lastBreak(s, CLAUSE, false, 1, s.length);
  return c > 0 ? s.slice(0, c).trim() : "";
}
