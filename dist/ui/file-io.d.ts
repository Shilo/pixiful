/**
 * File operations: new, open, adopt, export, save, project download and the clipboard.
 */
import type { ExportOptions, ImageSource, SaveResult } from "../types.js";
import { PixelDocument, type Color } from "../core/index.js";
import type { Workspace } from "./workspace.js";
export declare function newDocument(ws: Workspace, width: number, height: number, background?: Color): void;
export declare function openFromPicker(ws: Workspace): Promise<void>;
export declare function openFile(ws: Workspace, read: () => File | Promise<File>, native?: {
    onOpened(file: File): void;
    latest(): boolean;
}): Promise<boolean | "deferred" | undefined>;
export declare function createDrawing(ws: Workspace, width: number, height: number, background?: Color): Promise<boolean>;
export declare function recoverDrawing(ws: Workspace, read: () => Promise<{
    project: Blob | string;
    title: string;
    dirty: boolean;
}>, onOpened: () => void, prepareMount?: () => Promise<void>, unreadable?: () => Error): Promise<boolean>;
/** A clipping refusal must leave the floating selection available to place or cancel. */
export declare function settleStandalone(ws: Workspace, current?: () => boolean): (() => boolean) | undefined;
/**
 * Opens an image or project; replaces the current document. When opens
 * overlap, only the most recent request is applied.
 */
export declare function open(ws: Workspace, source: ImageSource | {
    project: unknown;
}, protect?: boolean): Promise<void>;
/** Re-attaches a document kept across an element disconnect. */
export declare function adoptDocument(ws: Workspace, doc: PixelDocument, title: string): void;
export declare function setDoc(ws: Workspace, doc: PixelDocument): void;
export declare function loadPalette(ws: Workspace): Promise<void>;
export declare function exportImage(ws: Workspace, opts?: ExportOptions, source?: PixelDocument, frameId?: string): Promise<Blob>;
export declare function projectBlob(ws: Workspace, source?: PixelDocument): Promise<Blob>;
export declare function downloadProject(ws: Workspace): Promise<void>;
/**
 * Builds the save payload from one frozen copy of the document, so every
 * format describes the same revision even if the user keeps drawing.
 */
export declare function buildSaveResult(ws: Workspace, settled?: boolean): Promise<{
    result: SaveResult;
    revision: number;
    doc: PixelDocument;
}>;
export declare function save(ws: Workspace): Promise<boolean>;
export declare function copy(ws: Workspace): Promise<void>;
export declare function cut(ws: Workspace): Promise<void>;
export declare function onPaste(ws: Workspace, ev: ClipboardEvent): Promise<void>;
/**
 * Edit → Paste: reads an image from the system clipboard where the browser allows it, else pastes
 * the editor's own clipboard (what ⌘/Ctrl+V does when the clipboard holds no image).
 */
export declare function pasteFromClipboard(ws: Workspace): Promise<void>;
export declare function onDrop(ws: Workspace, transfer: DataTransfer): Promise<void>;
