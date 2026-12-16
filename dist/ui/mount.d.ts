import type { PixelEditorOptions } from "../types.js";
import { Workspace } from "./workspace.js";
import { type I18n } from "./i18n.js";
/**
 * The editor's language, ready before the editor is built, so the first paint is in it and not in
 * English first. A catalog that cannot be fetched leaves English; the editor says so once it is up.
 */
export declare function prepareLanguage(options: PixelEditorOptions): Promise<I18n>;
export declare function mount(root: ShadowRoot, options: PixelEditorOptions, i18n?: I18n): Workspace;
export type { Workspace };
