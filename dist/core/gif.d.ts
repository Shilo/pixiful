export interface GifFrame {
    /** Packed RGBA pixels, width*height long. */
    data: Uint32Array;
    /** Frame duration in milliseconds. */
    duration: number;
}
export interface GifOptions {
    /** 0 = loop forever (default); n = play n+1 times. */
    loop?: number;
    /** Integer upscale applied while encoding (nearest neighbour). */
    scale?: number;
}
export declare function encodeGif(width: number, height: number, frames: GifFrame[], opts?: GifOptions): Uint8Array;
/** Median-cut quantisation of 0xBBGGRR colours. */
export declare function medianCut(colors: number[], max: number): number[];
