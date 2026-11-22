/**
 * Error classes the public API can raise. Kept in a dependency-free module so
 * the small entry chunk can export them for `instanceof` checks.
 */

/** An image could not be fetched or decoded (including cross-origin images without CORS). */
export class ImageLoadError extends Error {
  override name = "ImageLoadError";
}

/** A project file is malformed, too large or from a newer, unsupported version. */
export class ProjectFormatError extends Error {
  override name = "ProjectFormatError";
}

/** An operation would exceed the document's live-memory budget. Nothing is changed. */
export class MemoryBudgetError extends RangeError {
  override name = "MemoryBudgetError";
}
