import type { MenuItem } from "./menu.js";
import type { Workspace } from "./workspace.js";
export type ZenEdge = "top" | "right" | "bottom" | "left";
export declare const ZEN_EDGES: readonly ZenEdge[];
export declare const ZEN_TIP_OFF: string;
export declare const ZEN_TIP_ON: string;
/** The View submenu (and the button beside the Main menu) for how the editor uses the screen. */
export declare const SCREEN_MENU_LABEL = "Screen";
export declare const SCREEN_TIP: string;
/** Groups that stay on screen in zen mode (the leading bar and Quick actions keep a few controls each). */
export declare const ZEN_KEEP = ".host-controls, .timeline.context-only, .exit-zen";
/** The controls the leading bar and Quick actions keep in zen mode. */
export declare const ZEN_KEPT_CONTROLS = ".doc-btn, .zen-btn, .save-btn, .close-btn";
/** Zen mode's peek, pointer and timer state (one per workspace). */
export declare class ZenState {
    /** Edges each hideable group is revealed from, from the last layout. */
    groups: Map<HTMLElement, ReadonlySet<ZenEdge>>;
    /** Edges with a group docked along them: these get touch handles. */
    handleEdges: Set<ZenEdge>;
    /** Edges whose groups are showing over the artwork. */
    readonly peek: Set<ZenEdge>;
    /** Edges opened by a handle stay until dismissed; the others follow the pointer. */
    readonly sticky: Set<ZenEdge>;
    dwell: {
        key: string;
        timer: ReturnType<typeof setTimeout>;
    } | null;
    readonly hideTimers: Map<ZenEdge, number>;
    idleTimer: ReturnType<typeof setTimeout> | null;
    /** Zen mode is on (the .zen-mode class; read on every pointer move, so kept here). */
    on: boolean;
    /**
     * The app's pointermove listener, attached only while zen mode is on: outside it there is
     * nothing to follow, and every listener on the path costs each move of a stroke.
     */
    move: ((ev: PointerEvent) => void) | null;
    moveBound: boolean;
    /** The controls rest (data-zen-idle is set); wokeAt is the last activity (performance.now()). */
    idle: boolean;
    wokeAt: number;
    freshTimer: ReturnType<typeof setTimeout> | null;
    introTimer: ReturnType<typeof setTimeout> | null;
    /** False after a press until the pointer leaves the edges: a stroke never ends in a peek. */
    armed: boolean;
    pointer: {
        x: number;
        y: number;
        pen: boolean;
    } | null;
    /** Shown edges the pointer left the editor through: they wait for it to come back. */
    held: Set<ZenEdge>;
    /** The edges the pointer last left the editor through, for an overshoot return. */
    exit: {
        edges: Set<ZenEdge>;
        at: number;
    } | null;
    /** Touches down on the editor, and a pending close from a one-finger touch on the artwork. */
    readonly touches: Set<number>;
    touchClose: ReturnType<typeof setTimeout> | null;
    /** Groups on screen before a panel was turned on in zen mode; the next layout shows the new ones briefly. */
    flashFrom: Set<HTMLElement> | null;
    /** Edges showing briefly after a panel was turned on, and until when (counted once menus close). */
    readonly brief: Set<ZenEdge>;
    briefUntil: number;
    briefTimer: ReturnType<typeof setTimeout> | null;
    /** The last input was the keyboard: focus in a shown group keeps it (WCAG 1.4.13). */
    keyboard: boolean;
    /** A handle drag in progress, or one that just ended (its click is not a tap). */
    handleDrag: {
        id: number;
        x: number;
        y: number;
        t: number;
        done: boolean;
        skip: boolean;
    } | null;
    /** The entry hint on screen, if any. */
    hint: string;
}
/** The touch handles, one per edge, built hidden. */
export declare function buildZenHandles(ws: Workspace): HTMLButtonElement[];
/** Zen mode follows the pointer to the edges; reaching for the artwork ends a peek. */
export declare function bindZen(ws: Workspace): void;
export declare function setZenMode(ws: Workspace, on: boolean): void;
export declare function zenMenuItem(ws: Workspace): MenuItem;
/** View → Screen and the Screen button's menu: one list, so the two never differ. */
export declare function screenItems(ws: Workspace): MenuItem[];
/**
 * The Screen button opens its menu, or is the zen mode toggle where there is no full screen.
 * It never shows a pressed state: with a menu it looks the same in and out of zen mode.
 */
export declare function syncScreenButton(ws: Workspace): void;
/** True when the element sits in a group zen mode is hiding right now. */
export declare function zenConcealed(ws: Workspace, el: Element): boolean;
/**
 * Maps every hideable group to the edges it docks against, measured while the
 * groups have their full size (during layout): its nearest edge when it
 * touches none, as a second row does.
 */
export declare function classifyZenGroups(ws: Workspace): void;
/** Marks the groups of the peeking edges, and any group whose menu is open. */
export declare function applyZenPeek(ws: Workspace): void;
export declare function openZenPeek(ws: Workspace, edges: Iterable<ZenEdge>, sticky: boolean): void;
/** Hides every peeking group. Returns whether anything was showing. */
export declare function closeZenPeek(ws: Workspace, apply?: boolean): boolean;
/** Each pointer-peeking edge leaves once nothing has kept it for a moment. */
export declare function updateZenHide(ws: Workspace): void;
/** A popover opened or closed: its group's peek and any brief reveal follow it. */
export declare function zenPopoverChanged(ws: Workspace, closed: boolean): void;
/** A panel turned on while zen mode hides it: the next layout shows it on its edge for a moment. */
export declare function flashNewZenGroups(ws: Workspace): void;
/** Clears zen mode's timers when the workspace goes away. */
export declare function disposeZen(ws: Workspace): void;
