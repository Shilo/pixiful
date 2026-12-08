/**
 * The standalone app's own language: the words of the page around the editor (updates, recovery,
 * saving to a file), and the policy only an app has. It detects the browser's language, remembers the
 * language picked in the editor's menu, and sets <html lang>. The editor inside has its own instance
 * and catalogs (src/ui/i18n.ts); the two exchange a language id and nothing else, exactly as a host
 * app and an embedded editor do.
 */
import { createWhisper, localeDir } from "svelte-whisper";
import en from "./locales/en.json";
import { browserLocale, supportedLocale } from "../src/ui/locales.js";

/** Where the picked language is kept. Only a pick is stored: the browser's language is read again on every visit. */
const STORE = "pixiful.locale";

export const i18n = createWhisper<typeof en>();
i18n.addDictionary("en", en);
i18n.registerLoader(import.meta.glob(["./locales/*.json", "!./locales/en.json"]));

export const t = i18n.t;

/** The language picked earlier, if it is still one Pixiful speaks. */
function storedLocale(): string | undefined {
  try {
    const stored = localStorage.getItem(STORE);
    return (stored && supportedLocale(stored) === stored && stored) || undefined;
  } catch {
    return undefined; // storage blocked: follow the browser
  }
}

/** Keeps a pick, or forgets it when the person went back to Automatic. */
export function rememberLocale(choice: string | null): void {
  try {
    if (choice) localStorage.setItem(STORE, choice);
    else localStorage.removeItem(STORE);
  } catch {
    /* not remembered */
  }
}

function page(): void {
  const locale = i18n.getLocale() || "en";
  document.documentElement.lang = locale;
  document.documentElement.dir = localeDir(locale);
}

/**
 * Chooses the app's language (the pick, else the browser's) and waits for its words, so nothing is
 * shown in English first. Resolves with the pick to hand to the editor, or undefined: follow the browser.
 */
export async function startLanguage(): Promise<string | undefined> {
  const choice = storedLocale();
  i18n.subscribe(page);
  await i18n.init({ fallback: "en", initial: choice ?? browserLocale() });
  page();
  return choice;
}
