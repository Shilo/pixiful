import type { Workspace } from "./workspace.js";
/** True while there is work a close would lose: unsaved edits or a floating paste. */
export declare function hasUnsavedWork(ws: Workspace): boolean;
/**
 * Asks before closing when there is unsaved work, then calls `onClose`. Resolves true when the
 * editor closed, false when the user kept editing (or there is no `onClose`).
 */
export declare function requestClose(ws: Workspace): Promise<boolean>;
