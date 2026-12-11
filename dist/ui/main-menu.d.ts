import { type IconName } from "./icons.js";
import type { MenuItem } from "./menu.js";
import type { Workspace } from "./workspace.js";
export declare function openDocMenu(ws: Workspace): void;
/**
 * Enter or exit full screen. Page full screen (Fullscreen API) can be left
 * from here; browser full screen (F11, ⌃⌘F) matches display-mode but cannot
 * be left by script, so the row names the key instead.
 */
export declare function fullscreenItems(ws: Workspace): MenuItem[];
export declare function panelVisibilityItems(ws: Workspace, source: "main" | "toolbar"): MenuItem[];
export declare function panelMenus(ws: Workspace): MenuItem[];
/** Host rows are refreshed each time the main menu opens. */
export declare function hostMenuItems(ws: Workspace): Array<{
    label: string;
    icon: IconName;
    run: () => void | Promise<void>;
    disabled?: boolean;
    section?: "app";
}>;
/**
 * The language picker (`languageMenu`): Automatic, which names the browser's language, then the editor's
 * languages by their English names. Each is written in its own language, with its name in the language
 * of the moment beside it. A pick is reported to the host (`localechange`), which keeps it; the editor stores nothing.
 */
export declare function languageItems(ws: Workspace): MenuItem[];
