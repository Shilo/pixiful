import type { MenuItem } from "./menu.js";
import type { Workspace } from "./workspace.js";
export declare function renderColors(ws: Workspace): void;
/** The swatch strip in the palette bar: the document palette, with the current color ringed. */
export declare function renderQuick(ws: Workspace): void;
/**
 * The color popover: primary/secondary targets, the palette, and a picker.
 * It can be pinned open for palette work.
 */
export declare function openColors(ws: Workspace, initial: "primary" | "secondary"): void;
export declare function paletteMenuItems(ws: Workspace): MenuItem[];
