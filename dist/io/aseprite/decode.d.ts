import { PixelDocument, type Layer, type SourceRef } from "../../core/document.js";
import type { HistoryOptions } from "../../core/history.js";
import { type AseFile } from "./reader.js";
import { SourcePixels } from "./render.js";
/** One Pixiful layer read from the file: a layer's cels at one z-index, or a composed group. */
export interface SourceItem {
    readonly ref: SourceRef;
    /** Render order: Aseprite sorts cels by layer index + z, then by z. */
    readonly order: number;
}
export declare const zSuffix: (z: number) => string;
/** The Pixiful layers a file opens as, bottom to top. */
export declare function sourceItems(file: AseFile): SourceItem[];
/** The visibility Pixiful gives a layer read from the file. */
export declare function loadedVisible(file: AseFile, ref: SourceRef): boolean;
export declare const clampDuration: (ms: number) => number;
/** The layer properties Pixiful shows for an item. */
export declare function itemLayer(file: AseFile, ref: SourceRef): Omit<Layer, "id">;
/** The pixels Pixiful keeps for an item in one source frame. */
export declare function itemRaster(px: SourcePixels, ref: SourceRef, frame: number, width: number, height: number, dx?: number, dy?: number): Promise<Uint32Array>;
export declare function decodeAseprite(bytes: Uint8Array, opts?: {
    history?: HistoryOptions;
    maxLiveBytes?: number;
}): Promise<PixelDocument>;
