import type { HostChrome } from "../host/types.js";
import { updateHostControls } from "./host-chrome.js";
import type { HostToolEntry } from "./workspace-shared.js";
import type { Workspace } from "./workspace.js";
/** Replaces the host's chrome without replacing corresponding controls. */
export declare function setHostChrome(ws: Workspace, chrome: HostChrome | null, matchesTool: () => boolean): void;
/** True when a letter is one of the editor's own shortcuts (a host tool may not use it). */
export declare function reservedKey(key: string): boolean;
/**
 * Puts the host's tools in the native tool controls, after the built-in tools: the rail, the compact
 * dock (the same element) and the tools popover. An empty list removes them.
 */
export declare function setHostTools(ws: Workspace, tools: HostToolEntry[]): void;
/** Shows or hides the native Save button and sets its label (host controller). */
export declare function setHostSaveControl(ws: Workspace, control: {
    visible: boolean;
    label: string | null;
    compactLabel: string | null;
    feedback?: "button";
    detail?: string;
} | null): void;
/** Reflects the host's save in the native Save button: pending, saved or failed (host controller). */
export declare function setHostSaveState(ws: Workspace, status: "idle" | "saving" | "saved" | "error", message?: string): void;
/** Builds a host tool's icon from path data with createElementNS: host text never reaches innerHTML. */
declare function hostIcon(paths: readonly string[]): SVGSVGElement;
declare function appendToolButtons(ws: Workspace, box: HTMLElement, anchor: HTMLElement): void;
export declare const hostUI: {
    updateHostControls: typeof updateHostControls;
    appendToolButtons: typeof appendToolButtons;
    hostIcon: typeof hostIcon;
};
export {};
