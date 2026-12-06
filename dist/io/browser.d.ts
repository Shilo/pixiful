/** Browser-only image I/O: decoding sources into pixels and encoding PNG. */
import { PixelBuffer } from "../core/index.js";
import type { ImageSource } from "../types.js";
import { ImageLoadError } from "../errors.js";
export { ImageLoadError };
/** Decodes any supported source into a PixelBuffer at its natural size. */
/** Largest encoded file accepted for import. */
export declare const MAX_IMPORT_BYTES: number;
export declare function decodeImage(source: ImageSource): Promise<PixelBuffer>;
/** Encodes pixels as a PNG Blob (lossless). */
export declare function encodePng(buf: PixelBuffer): Promise<Blob>;
/** Triggers a browser download of a Blob. */
export declare function downloadBlob(blob: Blob, filename: string): void;
/** Writes a PNG of `buf` to the system clipboard where supported. */
export declare function copyImageToClipboard(buf: PixelBuffer): Promise<boolean>;
/** Finds an image in a paste event's clipboard data. */
export declare function imageFromClipboardEvent(e: ClipboardEvent): File | null;
/** Opens a file chooser and resolves with the chosen file (or null). */
export declare function pickFile(accept: string): Promise<File | null>;
export declare function sanitizeFilename(name: string): string;
/** Keep a supplied name within the usual 255-byte file name limit without cutting a code point. */
export declare function imageDownloadBasename(name: string, extension: string): string;
