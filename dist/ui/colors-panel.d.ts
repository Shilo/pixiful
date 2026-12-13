import type { MenuItem } from "./menu.js";
import type { Workspace } from "./workspace.js";
export declare function renderColors(ws: Workspace): void;
/** The swatch strip in the palette bar: the document palette, with the current color ringed. */
export declare function renderQuick(ws: Workspace): void;
/**
 * Marks the swatches of a color as selected, with a roving tab stop on the first of them (the
 * first swatch when none is). Only the swatches whose state changes are written. Returns the
 * first selected swatch.
 */
export declare function selectSwatch(list: HTMLElement, hex: string): HTMLElement | null;
export declare function paletteMenuItems(ws: Workspace): MenuItem[];
