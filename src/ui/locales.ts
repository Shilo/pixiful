/**
 * The languages Pixiful speaks and how a language tag finds one of them. No catalog is imported here,
 * so the standalone app's shell can decide its language before the editor's code has loaded.
 */
import { matchLocale } from "svelte-whisper";

/** The languages with a catalog (src/locales/<id>.json). English is the source and the fallback. */
export const LOCALES: readonly string[] = ["en", "de", "es", "fr", "id", "ja", "ko", "pt-BR", "tr", "zh-Hans"];

/**
 * The catalog that serves a language tag, or "" when none does. Any variant of a language finds it:
 * "pt-PT" finds "pt-BR", and "zh-TW" finds "zh-Hans", which its readers read far more easily than English.
 */
export function supportedLocale(tag: string | null | undefined): string {
  return tag ? matchLocale([tag], LOCALES) : "";
}

/** The catalog for the browser's languages, in the person's order of preference, else English. */
export function browserLocale(): string {
  const nav = typeof navigator === "undefined" ? null : navigator;
  return matchLocale([...(nav?.languages ?? []), nav?.language ?? ""].filter(Boolean), LOCALES) || "en";
}

/**
 * The language to show for what was asked for: that language when there is a catalog for it, English
 * when there is none, and the browser's when none was named.
 */
export function resolveLocale(requested: string | null | undefined): string {
  return requested ? supportedLocale(requested) || "en" : browserLocale();
}
