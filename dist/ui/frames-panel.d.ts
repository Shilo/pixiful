import type { MenuItem } from "./menu.js";
import type { Workspace } from "./workspace.js";
export declare function presentTimeline(ws: Workspace, open: boolean): void;
export declare function revealFrame(ws: Workspace, tile?: HTMLElement | null | undefined): void;
export declare function renderFrames(ws: Workspace): void;
/** Rows and labels have separate inputs. Stepping only changes the current row. */
export declare class Filmstrip {
    private readonly ws;
    current: HTMLElement | null;
    private playing;
    private tabStop;
    private readonly rows;
    private doc;
    private width;
    private height;
    private editable;
    private clipped;
    private framesDirty;
    private frameIds;
    private positions;
    private tiles;
    private name;
    private locale;
    constructor(ws: Workspace);
    invalidateFrames(): void;
    invalidateNames(): void;
    render(): void;
    syncPlayback(id: string): void;
    private findTile;
    private setTabStop;
    private moveFocus;
    private buildTiles;
    private tileName;
}
export declare function togglePlay(ws: Workspace): void;
/** Stops playback. `keepShown` (standalone only) leaves the timeline on the frame that was showing. */
export declare function stopPlay(ws: Workspace, keepShown?: boolean): void;
export declare function animatePanelItems(ws: Workspace, overflowOnly?: boolean): MenuItem[];
export declare function frameMenuItems(ws: Workspace): MenuItem[];
export declare function frameMenuLabels(ws: Workspace, items?: MenuItem[]): string;
export declare function openFrameMenu(ws: Workspace, anchor: HTMLElement): void;
export declare function openDurationDialog(ws: Workspace): void;
export declare function setFrameDuration(ws: Workspace, id: string, value: string): void;
