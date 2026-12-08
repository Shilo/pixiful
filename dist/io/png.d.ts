/**
 * A PNG encoder without a canvas, for images larger than a canvas may be: iOS Safari draws nothing
 * into a canvas over 16,777,216 pixels (4096 × 4096), yet exports go up to 64 MiB pixels.
 * Rows use the Up filter (a row repeated by an export scale becomes zeros) and the browser's zlib.
 */
import type { PixelBuffer } from "../core/index.js";
export declare function encodePngPortable(buf: PixelBuffer): Promise<Blob>;
