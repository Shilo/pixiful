/**
 * Captions of attached pictures (`AiAttachment.note`): one sanitized line each, and the prompt lines for
 * endpoints without a per-picture text field. Pure; shared by the runtime and the adapters.
 */
/** The most characters of a caption. */
export declare const CAPTION_MAX = 120;
/** A caption as sent: one line, control and direction characters removed, spaces collapsed, at most 120 characters; "" when none. */
export declare function caption(a: {
    readonly note?: unknown;
} | undefined): string;
/** One prompt line for picture `n` (1-based, its place among the pictures sent; 0: the only one): "Picture 2: use this sword." */
export declare const captionLine: (n: number, text: string) => string;
/**
 * `prompt` with a line per captioned picture of `sent`, in order (numbered when more than one is sent); a line that would take the prompt past
 * `max` characters is left out (the person's words are never cut). Without captions, `prompt` unchanged.
 */
export declare function withCaptions(prompt: string, sent?: readonly {
    readonly note?: unknown;
}[], max?: number): string;
/**
 * `t` within `max` characters: whole when it fits, else cut after the last sentence that fits, else before the
 * last clause break, else at the last space; never inside a word. A sentence or clause end counts only when it keeps
 * at least half of `max` (one early full stop would drop most of the words). Text with no space to cut at (one long
 * word, or CJK without breaks) is cut at the last whole character that fits.
 */
export declare function fitWords(t: string, max: number): string;
/**
 * The whole part of a reply cut off by its length limit: up to its last complete sentence, else its last clause
 * break; "" when nothing whole remains.
 */
export declare function wholeWords(t: string): string;
