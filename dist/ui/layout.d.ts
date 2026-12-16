import { PanelRegistration, type PanelSurface } from "./panels.js";
import { type Box, type FitRoom } from "./fit.js";
import type { Workspace } from "./workspace.js";
export declare function observeChrome(ws: Workspace): void;
export declare function refitChrome(ws: Workspace): void;
export declare function chromeBounds(ws: Workspace): Box;
/** The gap between end bars and Quick actions: the ordinary group gutter; each end bar is its own capsule. */
export declare const END_BAR_GAP = 12;
export declare function floatingGroups(ws: Workspace): NodeListOf<HTMLElement>;
/**
 * The rectangles of the floating groups. `visible` is what is on screen now.
 * `layout` also counts groups zen mode hides, which keep their docked places.
 * `artwork` is what the artwork fits around: in zen mode only the controls
 * that stay, measured as they rest, so a peek never moves the artwork.
 */
export declare function chromeRects(ws: Workspace, exclude?: ReadonlySet<HTMLElement>, use?: "visible" | "layout" | "artwork", list?: Iterable<HTMLElement>): Map<HTMLElement, Box>;
export declare function artworkObstacles(ws: Workspace, groups: ReadonlyMap<HTMLElement, Box>, gap: number): Box[];
export declare function measureRoom(ws: Workspace): FitRoom;
export declare function panelGap(ws: Workspace): number;
export declare function syncPanelChip(ws: Workspace, surface: PanelSurface, chip: HTMLButtonElement, use: boolean): void;
export declare function restoreOverflow(ws: Workspace): void;
/** A host shorter than its controls uses a scrollable dock with the same live controls. */
export declare function useOverflow(ws: Workspace): void;
export declare function openPanelChip(ws: Workspace, registration: PanelRegistration, surface: PanelSurface, chip: HTMLButtonElement): void;
/** Resolve preferred docks against the rectangles actually occupying each lane. */
export declare function layoutPanels(ws: Workspace, compact: boolean): void;
export declare function layoutChrome(ws: Workspace, reconsiderLauncher?: boolean): void;
/**
 * The chrome as a layout pass leaves it: the layout inputs, and the classes, inline style, artwork overlay and sizes
 * of the host box and each group. An observer pass that finds the same signature skips the pass
 * (the layout pass closes a panel popover, so one that is open always lays out).
 */
export declare function layoutSignature(ws: Workspace): string;
/**
 * Places the toast lanes under the top bars, clear of the docks. The app’s lane (persistent app
 * actions such as Update) takes the first slot; the editor’s notices stack below it, with the same gap.
 */
export declare function layoutFeedback(ws: Workspace): void;
/** Marks which ends of the swatch strip continue off the edge (CSS fades them). */
export declare function syncQuickFade(ws: Workspace): void;
/**
 * Lays out the chrome at the end of the current task. `always: false` (a render) lays out only
 * when an input in layoutKey() changed; observers and explicit chrome changes always lay out.
 */
export declare function requestLayout(ws: Workspace, opts?: Partial<NonNullable<Workspace["layoutRequest"]>>): void;
export declare function flushLayout(ws: Workspace): void;
/**
 * Everything outside the observers' reach that can change how the chrome is laid out: the bars'
 * content and labels, which groups and panels are shown, and the editor state layout reads.
 * Colors, the active layer or frame, history labels and stroke progress are deliberately absent.
 * A group whose size changes for any other reason is still caught by the ResizeObserver.
 */
export declare function layoutKey(ws: Workspace): string;
