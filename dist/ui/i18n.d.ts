/**
 * The editor's language. Every mounted editor has an instance of its own (whisper-i18n's core, which
 * keeps no state outside an instance), so two editors on one page may speak different languages and a
 * host that uses the same library for itself shares nothing with them: not the language, not the
 * catalogs, not a stored choice, not <html lang>.
 */
import { type Whisper, type WhisperKeys } from "whisper-i18n";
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
/** Whether this instance shows the AI tool's words, so a change of language has to bring them along. */
export declare const usesAiWords: (i18n: I18n) => boolean;
/**
 * Fetches the AI tool's words in `locale` (and in English, which every other language falls back to) and
 * adds them to the instance. Rejects when the English words cannot be fetched: nothing of the tool can show
 * then. Another language that fails leaves the tool in English, and is tried again the next time.
 */
export declare function loadAiWords(i18n: I18n, locale: string): Promise<void>;
/** A new instance, in English at once. */
export declare function createI18n(): I18n;
/**
 * The catalog key of an undo step's label. The label itself is English data: it is stored in the
 * document and reported to hosts. "Layer properties" is `history.layerProperties`.
 */
export declare function historyKey(label: string): string;
/**
 * The catalog key of an AI action's name, from its English name: an action that changes the drawing
 * names its undo step after itself, and that label is English data.
 */
export declare function labelKey(label: string): MessageKey | undefined;
