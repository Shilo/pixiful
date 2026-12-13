export declare function decodeGifPortable(bytes: Uint8Array, maxSide: number): Promise<{
    width: number;
    height: number;
    data: Uint8ClampedArray;
} | null>;
