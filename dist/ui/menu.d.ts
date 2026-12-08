import { type IconName } from "./icons.js";
type Row = {
    label: string;
    icon: IconName;
};
export type MenuItem = (Row & {
    run: () => unknown;
    disabled?: boolean;
    checked?: boolean;
    checkbox?: () => boolean;
    closeOnSelect?: boolean;
    kbd?: string;
    value?: string;
    panelBack?: boolean;
    attention?: string;
    actionIcon?: IconName;
    description?: string;
}) | (Row & {
    items: MenuItem[];
    description?: string;
}) | (Row & {
    href: string;
}) | {
    note: string;
} | "sep";
/** Main and panel menus share the same placement and keyboard navigation. */
export declare function openMenu(items: MenuItem[], label: string, show: (menu: HTMLElement, reflow: () => void) => void, close: () => void, onError: (error: unknown) => void, bounds: () => DOMRect): void;
export {};
