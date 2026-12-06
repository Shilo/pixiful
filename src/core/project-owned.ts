/**
 * Documents the editor serializes that nothing else can change: its own frozen copies
 * (`doc.snapshot()` taken for one save). The project writer reads their cels while it compresses,
 * instead of copying every cel first as it does for a document the caller may still edit.
 * Internal: not exported from the package.
 */
import type { PixelDocument } from "./document.js";

const owned = new WeakSet<PixelDocument>();

/** Marks a frozen copy that only the project writer will read from now on. */
export function ownedSnapshot(doc: PixelDocument): PixelDocument {
  owned.add(doc);
  return doc;
}

export const isOwnedSnapshot = (doc: PixelDocument): boolean => owned.has(doc);
