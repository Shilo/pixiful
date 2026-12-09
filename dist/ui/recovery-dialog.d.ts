/**
 * The Recover work dialog. It loads with the other rare dialogs (lazy-dialogs.ts); the Main
 * menu's recoverable-work attention is in recovery-attention.ts.
 */
import type { RecoveryProvider } from "../types.js";
import type { Workspace } from "./workspace.js";
export declare function openRecovery(ws: Workspace, provider: RecoveryProvider): void;
