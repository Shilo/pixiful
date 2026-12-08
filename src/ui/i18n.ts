/**
 * The editor's language. Every mounted editor has an instance of its own (svelte-whisper's core, which
 * keeps no state outside an instance), so two editors on one page may speak different languages and a
 * host that uses the same library for itself shares nothing with them: not the language, not the
 * catalogs, not a stored choice, not <html lang>.
 */
import { createWhisper, type Whisper, type WhisperKeys } from "svelte-whisper";
import en from "../locales/en.json";
import type aiEn from "../locales/ai/en.json";

export { LOCALES, browserLocale, resolveLocale, supportedLocale } from "./locales.js";

/**
 * The English catalogs: the source every other language mirrors, and the type of every key. The words of
 * the AI tool are a catalog of their own (locales/ai), fetched with the tool: see `loadAiWords`.
 */
export type Catalog = typeof en & typeof aiEn;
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

// The AI tool's words, in every language and in English too: none of them ships inside the editor.
const aiFiles: Record<string, () => Promise<{ default: Record<string, unknown> }>> = {
  en: () => import("../locales/ai/en.json"),
  de: () => import("../locales/ai/de.json"),
  es: () => import("../locales/ai/es.json"),
  fr: () => import("../locales/ai/fr.json"),
  id: () => import("../locales/ai/id.json"),
  ja: () => import("../locales/ai/ja.json"),
  ko: () => import("../locales/ai/ko.json"),
  "pt-BR": () => import("../locales/ai/pt-BR.json"),
  tr: () => import("../locales/ai/tr.json"),
  "zh-Hans": () => import("../locales/ai/zh-Hans.json"),
};

/** The AI tool's English words once any editor fetched them: what `hasMessage` and `labelKey` read. */
let aiEnglish: Record<string, unknown> | undefined;
/** What each instance already has of the AI tool's words. An instance that has any needs them in every language it shows. */
const aiWords = new WeakMap<I18n, Set<string>>();

/** Whether this instance shows the AI tool's words, so a change of language has to bring them along. */
export const usesAiWords = (i18n: I18n): boolean => aiWords.has(i18n);

/**
 * Fetches the AI tool's words in `locale` (and in English, which every other language falls back to) and
 * adds them to the instance. Rejects when the English words cannot be fetched: nothing of the tool can show
 * then. Another language that fails leaves the tool in English, and is tried again the next time.
 */
export async function loadAiWords(i18n: I18n, locale: string): Promise<void> {
  const have = aiWords.get(i18n) ?? new Set<string>();
  // Marked before the first word arrives: a change of language during the fetch brings its words along too.
  aiWords.set(i18n, have);
  const add = async (id: string): Promise<void> => {
    if (have.has(id) || !aiFiles[id]) return;
    const words = (await aiFiles[id]()).default;
    if (id === "en") aiEnglish = words;
    if (have.has(id)) return;
    have.add(id);
    i18n.addDictionary(id, words);
  };
  await add("en");
  if (locale !== "en") await add(locale).catch((error) => console.error(`Pixiful: the AI tool's words in "${locale}" could not be loaded.`, error));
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
  const words = label.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ");
  return "history." + words.map((word, i) => (i ? word.charAt(0).toUpperCase() : word.charAt(0).toLowerCase()) + word.slice(1)).join("");
}

let labels: Map<string, MessageKey> | undefined;

/**
 * The catalog key of an AI action's name, from its English name: an action that changes the drawing
 * names its undo step after itself, and that label is English data.
 */
export function labelKey(label: string): MessageKey | undefined {
  if (!labels) {
    if (!aiEnglish) return undefined;
    labels = new Map();
    for (const [group, value] of Object.entries(aiEnglish)) {
      const actions = /^aiProvider/.test(group) && (value as { action?: Record<string, { label?: unknown }> }).action;
      if (!actions) continue;
      for (const [id, action] of Object.entries(actions)) {
        if (typeof action.label === "string" && !labels.has(action.label)) labels.set(action.label, `${group}.action.${id}.label` as MessageKey);
      }
    }
  }
  return labels.get(label);
}

/** Whether the catalogs have this message. For text named by data, such as an undo step's label. */
export function hasMessage(key: string): key is MessageKey {
  const parts = key.split(".");
  let node: unknown = Object.hasOwn(en, parts[0]!) ? en : aiEnglish;
  for (const part of parts) {
    if (!node || typeof node !== "object" || !Object.hasOwn(node, part)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" || (!!node && typeof node === "object" && Object.hasOwn(node, "other"));
}
