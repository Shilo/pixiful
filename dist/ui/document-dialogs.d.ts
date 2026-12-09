import type { Workspace } from "./workspace.js";
export declare function sizeFields(ws: Workspace, w: number, hgt: number): {
    wi: HTMLInputElement;
    hi: HTMLInputElement;
    read: () => readonly [number, number];
};
export declare function openNewDialog(ws: Workspace): void;
export declare function openRenameDialog(ws: Workspace): void;
export declare function openResizeDialog(ws: Workspace): void;
export declare function openShortcuts(ws: Workspace): void;
