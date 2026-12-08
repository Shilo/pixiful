/** Lazy chunk entry: everything heavy (engine + UI) loads from here. */
import { assertLittleEndian } from "../core/index.js";
import type { PixelEditorOptions } from "../types.js";
import { Workspace } from "./workspace.js";
import { createI18n, resolveLocale, type I18n } from "./i18n.js";

/**
 * The editor's language, ready before the editor is built, so the first paint is in it and not in
 * English first. A catalog that cannot be fetched leaves English; the editor says so once it is up.
 */
export async function prepareLanguage(options: PixelEditorOptions): Promise<I18n> {
  const i18n = createI18n();
  await i18n.setLocale(resolveLocale(options.locale));
  return i18n;
}

export function mount(root: ShadowRoot, options: PixelEditorOptions, i18n?: I18n): Workspace {
  assertLittleEndian();
  return new Workspace(root, options, [], i18n);
}

export type { Workspace };
