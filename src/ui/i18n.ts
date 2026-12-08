/**
 * The editor's language. Every mounted editor has an instance of its own (svelte-whisper's core, which
 * keeps no state outside an instance), so two editors on one page may speak different languages and a
 * host that uses the same library for itself shares nothing with them: not the language, not the
 * catalogs, not a stored choice, not <html lang>.
 */
import { createWhisper, matchLocale, type Whisper, type WhisperKeys } from "svelte-whisper";
import en from "../locales/en.json";

/** The English catalog: the source every other language mirrors, and the type of every key. */
export type Catalog = typeof en;
export type MessageKey = WhisperKeys<Catalog>;
export type Vars = Record<string, unknown>;
/** Translate. Always text: the message in the editor's language, else in English. */
export type T = (key: MessageKey, vars?: Vars) => string;
export type I18n = Whisper<Catalog>;

// English ships inside the editor. Each other language is a file of its own, requested when it is first shown.
const files: Record<string, () => Promise<unknown>> = {
  de: () => import("../locales/de.json"),
  es: () => import("../locales/es.json"),
  fr: () => import("../locales/fr.json"),
  id: () => import("../locales/id.json"),
  ja: () => import("../locales/ja.json"),
  ko: () => import("../locales/ko.json"),
  "pt-BR": () => import("../locales/pt-BR.json"),
  tr: () => import("../locales/tr.json"),
  "zh-Hans": () => import("../locales/zh-Hans.json"),
};

/** The languages the editor speaks. */
export const LOCALES: readonly string[] = ["en", ...Object.keys(files)];

/**
 * The catalog that serves a language tag, or "" when none does. A language is matched in its script:
 * "zh-CN" finds "zh-Hans" and "zh-TW" finds nothing; "pt-PT" finds "pt-BR".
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
 * The language an editor shows for what its host asked for: the host's language when there is a
 * catalog for it, English when there is none, and the browser's when the host named none.
 */
export function resolveLocale(requested: string | null | undefined): string {
  return requested ? supportedLocale(requested) || "en" : browserLocale();
}

/** A new instance, in English at once. */
export function createI18n(): I18n {
  const i18n = createWhisper<Catalog>();
  i18n.addDictionary("en", en);
  i18n.registerLoader(files);
  // English is in memory, so this is done before it returns.
  void i18n.init({ fallback: "en", initial: "en" });
  return i18n;
}

/**
 * The catalog key of an undo step's label. The label itself is English data: it is stored in the
 * document and reported to hosts. "Layer properties" is `history.layerProperties`.
 */
export function historyKey(label: string): string {
  const words = label.replace(/[^p{L}p{N}]+/gu, " ").trim().split(" ");
  return "history." + words.map((word, i) => (i ? word.charAt(0).toUpperCase() : word.charAt(0).toLowerCase()) + word.slice(1)).join("");
}

/** Whether the catalogs have this message. For text named by data, such as an undo step's label. */
export function hasMessage(key: string): key is MessageKey {
  let node: unknown = en;
  for (const part of key.split(".")) {
    if (!node || typeof node !== "object" || !Object.hasOwn(node, part)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" || (!!node && typeof node === "object" && Object.hasOwn(node, "other"));
}
