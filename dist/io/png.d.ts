/**
 * PNG without a canvas, so pixels are exact: a canvas premultiplies alpha (a semi-transparent color
 * comes back changed in every browser), Brave adds noise to every canvas read and write, and iOS
 * Safari draws nothing into a canvas over 16,777,216 pixels (4096 × 4096) while exports go up to
 * 64 MiB pixels. The encoder uses the Up filter (a row repeated by an export scale becomes zeros);
 * both directions use the browser's zlib.
 */
import { PixelBuffer } from "../core/index.js";
export declare function encodePngPortable(buf: PixelBuffer): Promise<Blob>;
/**
 * Decodes a still PNG to straight RGBA: every color type and bit depth, interlacing, palette and
 * key transparency. 16-bit samples keep their high byte and color chunks (gAMA, iCCP…) are ignored,
 * as the canvas path does with colorSpaceConversion "none"; fully transparent pixels are 0,0,0,0.
 * Returns null for anything to leave to the browser: not a PNG, animated, larger than `maxSide`,
 * damaged (a bad critical-chunk CRC, truncated, or broken zlib), over 65,536 chunks, or no DecompressionStream.
 */
export declare function decodePngPortable(bytes: Uint8Array, maxSide: number): Promise<{
    width: number;
    height: number;
    data: Uint8ClampedArray;
} | null>;
/**
 * A still PNG (decodePngPortable) or a GIF's first frame (src/io/gif-decode.ts, loaded on the
 * first GIF) as a PixelBuffer, without a canvas: a canvas premultiplies alpha (a semi-transparent
 * color comes back changed) and gets noise in Brave. Null leaves the file to the browser.
 */
export declare function decodeExactBlob(blob: Blob, maxSide: number, onTooLarge?: (width: number, height: number) => never): Promise<PixelBuffer | null>;
