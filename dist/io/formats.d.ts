/**
 * Recognizes Aseprite files without loading the Aseprite codec, which is
 * imported only when a file needs it.
 */
import type { HistoryOptions } from "../core/history.js";
import type { PixelDocument } from "../core/document.js";
/** File chooser types for Aseprite sprites. */
export declare const ASEPRITE_ACCEPT = ".aseprite,.ase";
export declare const ASEPRITE_EXTENSION = ".aseprite";
export declare const ASEPRITE_MIME = "application/x-aseprite";
export declare const isAsepriteName: (name: string) => boolean;
/** True when a URL's path names an Aseprite file. */
export declare function isAsepriteUrl(source: string | URL): boolean;
/**
 * True when the Blob starts with an Aseprite header: magic number 0xA5E0 at byte 4, a color depth
 * of 8, 16 or 32 bits, and the first frame's magic number 0xF1FA right after the header (the header
 * magic alone also turns up in some JPEG and WebP files).
 */
export declare function isAsepriteBlob(blob: Blob): Promise<boolean>;
/** Reads an Aseprite file from a Blob or a URL. */
export declare function asepriteBytes(source: Blob | string | URL): Promise<Uint8Array>;
/** Opens Aseprite bytes as a document (loads the codec on first use). */
export declare function openAseprite(bytes: Uint8Array, opts?: {
    history?: HistoryOptions;
    maxLiveBytes?: number;
}): Promise<PixelDocument>;
/** Saves a document as an Aseprite file (loads the codec on first use). */
export declare function saveAseprite(doc: PixelDocument): Promise<Blob>;
