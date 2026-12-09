import type { Workspace } from "./workspace.js";
export declare function queueThumbs(ws: Workspace): void;
/** Thumbnail size: at most 64 px on the long side, aspect preserved. */
export declare function thumbSize(ws: Workspace): [number, number];
export declare function markThumbs(ws: Workspace, frameId: string, layerId: string | null | undefined, rect: unknown): void;
export declare function drawThumbs(ws: Workspace): void;
