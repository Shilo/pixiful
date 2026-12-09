/**
 * The dialogs that drawing does not need (New, Rename, Canvas size, Shortcuts, Export, Recover
 * work and the close prompt) and the color popover ship in a chunk of their own, so the first stroke does not wait for them. The chunk is
 * fetched once the first editor is idle after its first frame, so opening one later is as
 * synchronous as before. An open asked for before then waits for the fetch; while it loads, the
 * latest request wins, and a failed fetch is reported as a notice and retried on the next open.
 */
import type { RecoveryProvider } from "../types.js";
import type { Workspace } from "./workspace.js";
type Chunk = typeof import("./rare-dialogs.js");
/** Loads the rare dialogs chunk (once; again after a failure). */
export declare function loadRareDialogs(): Promise<Chunk>;
/** Fetches the chunk in idle time after the next frame; once per page. */
export declare function prefetchRareDialogs(): void;
export declare const openNewDialog: (ws: Workspace) => void;
export declare const openRenameDialog: (ws: Workspace) => void;
export declare const openResizeDialog: (ws: Workspace) => void;
export declare const openShortcuts: (ws: Workspace) => void;
export declare const openExportDialog: (ws: Workspace) => void;
export declare const openRecovery: (ws: Workspace, provider: RecoveryProvider) => void;
export declare const openColors: (ws: Workspace, initial: "primary" | "secondary") => void;
/** Close.requestClose from the chunk: resolves false (with a notice) when the chunk cannot load. */
export declare function requestClose(ws: Workspace): Promise<boolean>;
export {};
