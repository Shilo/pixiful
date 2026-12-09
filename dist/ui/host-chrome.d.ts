import type { HostChromeControl } from "../host/types.js";
/** Wraps a native select so it carries the same chevron as the rest of the UI. */
export declare function selectBox(select: HTMLSelectElement): HTMLElement;
/** Keeps one control per id and kind, including when its text, options or handlers change. */
export declare class HostChromeControls {
    readonly container: HTMLElement;
    private readonly entries;
    constructor(container: HTMLElement);
    update(controls?: readonly HostChromeControl[]): void;
}
