import { type IconName } from "./icons.js";
import type { Workspace } from "./workspace.js";
/**
 * One choice of several. A choice with words (`text`) is named by them and `title` is its tooltip line;
 * a choice with an icon is named by `title`. `key` is its shortcut, and `tip` the tooltip of an icon
 * choice when it differs from its name ("Line (L)").
 */
export declare function seg<T extends string>(ws: Workspace, label: string, value: T, items: Array<{
    value: T;
    icon?: IconName;
    text?: string;
    title: string;
    key?: string;
    tip?: string;
}>, set: (v: T) => void): HTMLElement;
/** Exact stepper for integer brush sizes: − 4 px + */
export declare function sizeControl(ws: Workspace, value: number, set: (n: number) => void): HTMLElement[];
/** A pressed/unpressed option in the bar: icon plus label (icon only when space is short). */
export declare function toggle(ws: Workspace, label: string, on: boolean, set: (v: boolean) => void, iconName?: IconName): HTMLElement;
/** A labeled switch with one plain line of explanation (options popover). */
export declare function switchRow(ws: Workspace, label: string, about: string, on: boolean, set: (v: boolean) => void): HTMLElement;
export declare function renderOptions(ws: Workspace): void;
/**
 * Builds the active tool's options into `o`, keeping keyboard focus on the same control.
 *
 * The bar (`full` false) shows the main option and any option that is
 * switched on. The popover (`full` true) shows
 * every option with a label and a line of explanation.
 */
export declare function fillOptions(ws: Workspace, o: HTMLElement, full: boolean, hostName: string | null): void;
/** Narrowest hosts: every tool in a popover above the single-tool dock. */
export declare function toggleToolsPopover(ws: Workspace, anchor: HTMLElement): void;
export declare function openToolsPopover(ws: Workspace, anchor: HTMLElement): void;
/** Every option of the active tool, labeled, in a popover (More in the bar; Options on compact hosts). */
export declare function openOptionsPopover(ws: Workspace, anchor: HTMLElement): void;
