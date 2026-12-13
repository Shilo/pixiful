import { type IconName } from "./icons.js";
import type { MenuItem } from "./menu.js";
import type { MessageKey, T } from "./i18n.js";
interface PanelAction {
    labelKey: MessageKey;
    icon: IconName;
    kbd?: string;
    aboutKey?: MessageKey;
    allowed?: () => boolean;
    disabled?: () => boolean;
    checkbox?: () => boolean;
    run: () => unknown;
}
/** One action can be used in a panel, its overflow menu, and the Main menu. */
export declare function createPanelAction(t: T, action: PanelAction): {
    button: HTMLButtonElement;
    sync: () => void;
    items: (overflowOnly?: boolean) => Extract<MenuItem, {
        run: () => unknown;
    }>[];
};
export {};
