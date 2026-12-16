/**
 * Documents the editor serializes that nothing else can change: its own frozen copies
 * (`doc.snapshot()` taken for one save). The project writer reads them while it compresses,
 * instead of taking its own snapshot as it does for a document the caller may still edit.
 * Internal: not exported from the package.
 */
import type { PixelDocument } from "./document.js";
export declare const ownedSnapshots: WeakSet<PixelDocument>;
/** Marks a frozen copy that only the project writer will read from now on. */
export declare function ownedSnapshot(doc: PixelDocument): PixelDocument;
