/**
 * Inflates up to `expected` bytes. Aseprite reads leniently to the end of the
 * chunk, so junk after a complete stream is accepted once enough bytes came out.
 */
export declare function inflate(data: Uint8Array, expected: number): Promise<Uint8Array>;
export declare function deflate(data: Uint8Array): Promise<Uint8Array>;
