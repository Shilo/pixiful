import { type IconName } from "./icons.js";
import type { T } from "./i18n.js";
/** `lang`: the language the label is written in, when it is not the editor's (a language's own name). */
type Row = {
    label: string;
    icon: IconName;
    lang?: string;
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
    value?: string;
}) | (Row & {
    href: string;
}) | {
    note: string;
} | "sep";
/** Main and panel menus share the same placement and keyboard navigation. */
export declare function openMenu(t: T, items: MenuItem[], label: string, show: (menu: HTMLElement, reflow: () => void) => void, close: () => void, onError: (error: unknown) => void, bounds: () => DOMRect): void;
export {};
