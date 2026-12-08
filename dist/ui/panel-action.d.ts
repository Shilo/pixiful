import { type IconName } from "./icons.js";
import type { MenuItem } from "./menu.js";
interface PanelAction {
    label: string;
    icon: IconName;
    kbd?: string;
    about?: string;
    allowed?: () => boolean;
    disabled?: () => boolean;
    checkbox?: () => boolean;
    run: () => unknown;
}
/** One action can be used in a panel, its overflow menu, and the Main menu. */
export declare function createPanelAction(action: PanelAction): {
    button: HTMLButtonElement;
    sync: () => void;
    items: (overflowOnly?: boolean) => Extract<MenuItem, {
        run: () => unknown;
    }>[];
};
export {};
