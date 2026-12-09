/**
 * The standalone app's own language: the words of the page around the editor (updates, recovery,
 * saving to a file), and the policy only an app has. It detects the browser's language, remembers the
 * language picked in the editor's menu, and sets <html lang>. The editor inside has its own instance
 * and catalogs (src/ui/i18n.ts); the two exchange a language id and nothing else, exactly as a host
 * app and an embedded editor do.
 */
import { createWhisper } from "svelte-whisper";
import { browser } from "svelte-whisper/browser";
import en from "./locales/en.json";

export const i18n = createWhisper<typeof en>();
i18n.addDictionary("en", en);
i18n.registerLoader(import.meta.glob(["./locales/*.json", "!./locales/en.json"]));

export const t = i18n.t;

/** The pick is kept under this name. Only a pick is stored: the browser's language is read again on every visit. */
const language = browser(i18n, { persistKey: "pixiful.locale" });

/** Shows the language picked in the editor's menu and keeps it, or forgets the pick and follows the browser again (Automatic). */
export const pickLanguage = (choice: string | null): Promise<unknown> => (choice ? language.setLocale(choice) : language.resetLocale());

/**
 * Chooses the app's language (the pick, else the browser's) and waits for its words, so nothing is
 * shown in English first. Resolves with the pick to hand to the editor, or undefined: follow the browser.
 */
export async function startLanguage(): Promise<string | undefined> {
  await language.init({ fallback: "en" });
  return language.getChoice();
}
