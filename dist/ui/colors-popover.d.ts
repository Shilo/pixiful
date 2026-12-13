import type { Workspace } from "./workspace.js";
/**
 * The color popover: primary/secondary targets, the palette, and a picker.
 * It can be pinned open for palette work.
 */
export declare function openColors(ws: Workspace, initial: "primary" | "secondary"): void;
