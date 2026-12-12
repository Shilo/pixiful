import { CLAUSE, lastBreak, SENTENCE } from "./ai-captions.js";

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
