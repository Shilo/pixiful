/**
 * The Export dialog and the host image download it can hand off to.
 */
import type { PixelEditorOptions } from "../types.js";
import type { Workspace } from "./workspace.js";
export declare function openHostImageDownload(ws: Workspace, provider: NonNullable<PixelEditorOptions["imageDownload"]>): void;
export declare function openExportDialog(ws: Workspace): void;
