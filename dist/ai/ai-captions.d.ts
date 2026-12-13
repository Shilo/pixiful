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
/** A sentence end: . ! ? before a space, or a CJK full stop, exclamation or question mark. */
export declare const SENTENCE: RegExp;
/** A clause break: a comma, semicolon or colon (or a spaced dash) with a space, or a CJK comma, enumeration comma, semicolon or colon. */
export declare const CLAUSE: RegExp;
/** Where the last break of `re` in `head` ends a sentence (after the mark) or a clause (before it), keeping ≥ `least` characters; else -1. */
export declare function lastBreak(head: string, re: RegExp, after: boolean, least: number, max: number): number;
