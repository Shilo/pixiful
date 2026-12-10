import type { MenuItem } from "./menu.js";
import { type KeyedRow } from "./keyed.js";
import type { FrameTile } from "./workspace-shared.js";
import type { Workspace } from "./workspace.js";
export declare function presentTimeline(ws: Workspace, open: boolean): void;
export declare function revealFrame(ws: Workspace, tile?: HTMLElement | null): void;
export declare function renderFrames(ws: Workspace): void;
/** One filmstrip tile: a frame, or a position of the active clip. */
export declare function frameTile(ws: Workspace, tile: FrameTile, current: boolean): KeyedRow<FrameTile>;
export declare function togglePlay(ws: Workspace): void;
/** Stops playback. `keepShown` (standalone only) leaves the timeline on the frame that was showing. */
export declare function stopPlay(ws: Workspace, keepShown?: boolean): void;
export declare function animatePanelItems(ws: Workspace, overflowOnly?: boolean): MenuItem[];
export declare function frameMenuItems(ws: Workspace): MenuItem[];
export declare function frameMenuLabels(ws: Workspace, items?: MenuItem[]): string;
export declare function openFrameMenu(ws: Workspace, anchor: HTMLElement): void;
export declare function openDurationDialog(ws: Workspace): void;
export declare function setFrameDuration(ws: Workspace, id: string, value: string): void;
