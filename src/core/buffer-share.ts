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

/** `data` is readonly to everyone else: only an unsharing borrower gets a new array. */
const setData = (b: PixelBuffer, data: Uint32Array<ArrayBuffer>) => ((b as { data: Uint32Array<ArrayBuffer> }).data = data);

/** Borrower → the buffer whose memory it reads. */
const lenders = new WeakMap<PixelBuffer, PixelBuffer>();
/** Lender → its borrowers (weak: a snapshot that is dropped costs nothing). */
const loans = new WeakMap<PixelBuffer, Array<WeakRef<PixelBuffer>>>();

const lenderOf = (b: PixelBuffer): PixelBuffer | undefined => {
  const owner = lenders.get(b);
  return owner && owner.data === b.data ? owner : undefined;
};

const borrowersOf = (owner: PixelBuffer): PixelBuffer[] => {
  const out: PixelBuffer[] = [];
  for (const r of loans.get(owner) ?? []) {
    const s = r.deref();
    if (s && s.data === owner.data && lenders.get(s) === owner) out.push(s);
  }
  return out;
};

/** A buffer reading `b`'s memory until either of them is written through `unshare`. */
export function shareBuffer(b: PixelBuffer): PixelBuffer {
  const owner = lenderOf(b) ?? b;
  const copy = new PixelBuffer(owner.width, owner.height, owner.data);
  lenders.set(copy, owner);
  loans.set(owner, [...borrowersOf(owner), copy].map((s) => new WeakRef(s)));
  return copy;
}

/** Called before `b` is written: whoever shares its memory gets a copy first. */
export function unshare(b: PixelBuffer): void {
  if (lenders.has(b)) {
    // A borrower being written takes its own copy; its lender and other borrowers keep theirs.
    const owner = lenderOf(b);
    lenders.delete(b);
    if (owner) setData(b, b.data.slice());
    return;
  }
  if (!loans.has(b)) return;
  const borrowers = borrowersOf(b);
  loans.delete(b);
  if (!borrowers.length) return;
  // One copy for all borrowers: the first owns it, the rest borrow from it.
  const [first, ...rest] = borrowers as [PixelBuffer, ...PixelBuffer[]];
  setData(first, b.data.slice());
  lenders.delete(first);
  for (const s of rest) {
    setData(s, first.data);
    lenders.set(s, first);
  }
  if (rest.length) loans.set(first, rest.map((s) => new WeakRef(s)));
}

/**
 * Ends a borrow without copying: later writes to the lender no longer copy for `b`, which must not be
 * read afterwards. A dropped borrower would otherwise count until garbage collection clears its
 * WeakRef, and the next write to each of its cels would make a needless full copy.
 */
export function release(b: PixelBuffer): void {
  // Its lender's list keeps a WeakRef until the next share or write rebuilds it; `borrowersOf` skips it.
  lenders.delete(b);
}

/** Whether `b` shares its memory with another buffer. */
export function isShared(b: PixelBuffer): boolean {
  return !!lenderOf(b) || borrowersOf(b).length > 0;
}

/**
 * The buffer's bytes, safe to read across awaits: a view of its own memory, or a copy when that
 * memory is shared (a write elsewhere would change it meanwhile).
 */
export function stableBytes(b: PixelBuffer): Uint8Array<ArrayBuffer> {
  const view = new Uint8Array(b.data.buffer, b.data.byteOffset, b.data.byteLength);
  return isShared(b) ? view.slice() : view;
}
