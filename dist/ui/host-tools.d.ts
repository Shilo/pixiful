import type { HostChrome } from "../host/types.js";
import { type HostToolEntry } from "./workspace-shared.js";
import type { Workspace } from "./workspace.js";
/** Replaces the host's chrome without replacing corresponding controls. */
export declare function setHostChrome(ws: Workspace, chrome: HostChrome | null, matchesTool: () => boolean): void;
/** True when a letter is one of the editor's own shortcuts (a host tool may not use it). */
export declare function reservedKey(ws: Workspace, key: string): boolean;
/**
 * Puts the host's tools in the native tool controls, after the built-in tools: the rail, the compact
 * dock (the same element) and the tools popover. An empty list removes them.
 */
export declare function setHostTools(ws: Workspace, tools: HostToolEntry[]): void;
export declare function renderSaveButton(ws: Workspace): void;
/** What the host said about its save, else the editor's words for the state, in the language of the moment. */
export declare function hostSaveText(ws: Workspace): string;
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
