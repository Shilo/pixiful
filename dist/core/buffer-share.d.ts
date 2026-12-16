/**
 * Copy-on-write cel buffers for document snapshots. A snapshot borrows each cel's memory instead of
 * copying it (a 4K × 4 document is 132 MB, about 85 ms to copy in one task). The first write to
 * either side copies that one cel: `PixelDocument.cel()`, the accessor every writer uses, calls
 * `unshare` first. The written buffer always keeps its own array, so the live document's buffers
 * never change identity or memory; a borrower's `data` is replaced instead.
 *
 * Internal to the editor's save paths (`PixelDocument._sharedSnapshot`): readers of a borrowed
 * buffer read `buffer.data` again after every await, or take `stableBytes`. The public
 * `snapshot()` stays an independent copy.
 */
import { PixelBuffer } from "./buffer.js";
/** A buffer reading `b`'s memory until either of them is written through `unshare`. */
export declare function shareBuffer(b: PixelBuffer): PixelBuffer;
/** Called before `b` is written: whoever shares its memory gets a copy first. */
export declare function unshare(b: PixelBuffer): void;
/**
 * Ends a borrow without copying: later writes to the lender no longer copy for `b`, which must not be
 * read afterwards. A dropped borrower would otherwise count until garbage collection clears its
 * WeakRef, and the next write to each of its cels would make a needless full copy.
 */
export declare function release(b: PixelBuffer): void;
/** Whether `b` shares its memory with another buffer. */
export declare function isShared(b: PixelBuffer): boolean;
/**
 * The buffer's bytes, safe to read across awaits: a view of its own memory, or a copy when that
 * memory is shared (a write elsewhere would change it meanwhile).
 */
export declare function stableBytes(b: PixelBuffer): Uint8Array<ArrayBuffer>;
