import type { MenuItem } from "./menu.js";
import type { Workspace } from "./workspace.js";
export declare function renderStatus(ws: Workspace): void;
/** The pointer position shows only while rulers are on (precision work); otherwise the bar stays quiet. */
export declare function renderCoords(ws: Workspace): void;
export declare function zoomItems(ws: Workspace): MenuItem[];
export declare function backgroundItems(ws: Workspace): MenuItem[];
export declare function announceZoom(ws: Workspace): void;
export declare function toggleGrid(ws: Workspace): void;
/** Changes only this editor instance's transparency backdrop; artwork, history and saves are untouched. */
export declare function setBackdrop(ws: Workspace, mode: "theme" | "light" | "dark"): void;
export declare function focusZoomControl(ws: Workspace): void;
