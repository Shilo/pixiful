import type { HostChromeControl } from "../host/types.js";
/** Keeps one control per id and kind, including when its text, options or handlers change. */
export declare function updateHostControls(container: HTMLElement, controls?: readonly HostChromeControl[]): void;
