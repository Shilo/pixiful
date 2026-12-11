export interface CodecJob {
    id: number;
    /** deflate and inflate: raw deflate (project cels); zlib: deflate with the zlib wrapper (Aseprite cels). */
    op: "deflate" | "inflate" | "zlib";
    bytes: Uint8Array<ArrayBuffer>;
    /** inflate: exact output size; more output is an error. */
    expected?: number;
}
export type CodecReply = {
    id: number;
    ok: true;
    bytes: Uint8Array<ArrayBuffer>;
}
/**
 * `data`: the input itself is damaged (or expands beyond `expected`, `limit`), so the main thread
 * would fail the same way. Otherwise the failure is this worker's (out of memory, a stream that
 * cannot be made) and the main thread runs the job again.
 */
 | {
    id: number;
    ok: false;
    limit: boolean;
    data: boolean;
    message: string;
}
/** Sent once on start: workers run here, so the pool may start the rest. */
 | {
    ready: true;
};
