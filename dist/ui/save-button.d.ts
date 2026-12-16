import type { Workspace } from "./workspace.js";
export declare function renderSaveButton(ws: Workspace): void;
/** What the host said about its save, else the editor's words for the state, in the language of the moment. */
export declare function hostSaveText(ws: Workspace): string;
