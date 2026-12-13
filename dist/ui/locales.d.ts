/** The languages with a catalog (src/locales/<id>.json). English is the source and the fallback. */
export declare const LOCALES: readonly string[];
/**
 * The catalog that serves a language tag, or "" when none does. Any variant of a language finds it:
 * "pt-PT" finds "pt-BR", and "zh-TW" finds "zh-Hans", which its readers read far more easily than English.
 */
export declare function supportedLocale(tag: string | null | undefined): string;
/** The catalog for the browser's languages, in the person's order of preference, else English. */
export declare function browserLocale(): string;
/**
 * The language to show for what was asked for: that language when there is a catalog for it, English
 * when there is none, and the browser's when none was named.
 */
export declare function resolveLocale(requested: string | null | undefined): string;
