/**
 * Image helpers the runtime hands every provider as `ctx.codec`: PNG and mask
 * encoding with nearest-neighbor scale and a centered transparent pad, base64
 * without a data: prefix, decoding and cropping. Encoding and decoding come
 * from the caller, so this module stays testable in Node.
 */
import { PixelBuffer } from "../core/buffer.js";
import type { AiCodec, AiRaster } from "./types.js";
export interface CodecIo {
    encodePng(buf: PixelBuffer | AiRaster): Promise<Blob>;
    decodeImage(b: Blob): Promise<AiRaster>;
}
type Size = {
    width: number;
    height: number;
};
/** Nearest-neighbor ×scale (sides rounded, at least 1), then centered on a transparent `pad` canvas. */
export declare function scaleAndPad(r: AiRaster, scale?: number, pad?: Size, fill?: number): AiRaster;
/** Copies a rectangle; pixels outside `r` are transparent. */
export declare function cropRaster(r: AiRaster, x: number, y: number, w: number, h: number): AiRaster;
export declare function createCodec(io: CodecIo): AiCodec;
/**
 * The codec over the browser's canvas encoder and decoder (src/io/browser.ts). The editor hands
 * them in, so the lazy AI code shares no module with the editor chunk but core.
 */
export declare function browserCodec(io: {
    encodePng(buf: PixelBuffer): Promise<Blob>;
    decodeImage(b: Blob): Promise<PixelBuffer>;
}): AiCodec;
export {};
