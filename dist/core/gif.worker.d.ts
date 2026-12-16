/**
 * GIF encoding off the UI thread. Receives flattened frames (transferred, not
 * copied) and replies with the encoded bytes (also transferred).
 */
import { type GifFrame, type GifOptions } from "./gif.js";
export interface GifJob {
    width: number;
    height: number;
    frames: GifFrame[];
    opts: GifOptions;
}
