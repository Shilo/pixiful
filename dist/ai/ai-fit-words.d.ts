/**
 * `t` within `max` characters: whole when it fits, else cut after the last sentence that fits, else before the
 * last clause break, else at the last space; never inside a word. A sentence or clause end counts only when it keeps
 * at least half of `max` (one early full stop would drop most of the words). Text with no space to cut at (one long
 * word, or CJK without breaks) is cut at the last whole character that fits.
 */
export declare function fitWords(t: string, max: number): string;
