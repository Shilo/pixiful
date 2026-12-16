/**
 * Error classes the public API can raise. Kept in a dependency-free module so
 * the small entry chunk can export them for `instanceof` checks.
 *
 * Library code imports them through src/index.ts, never from this file, so the
 * bundler places this one definition inside dist/index.js and core.js and the
 * editor chunk import it from there. A direct import would split it into its
 * own chunk, which the loader would have to fetch before it can ask for the
 * editor (an extra round trip on every cold mount). Tests may import it here.
 */
/**
 * What the editor shows for a message in its own language. Code without the user interface (the document,
 * the tools, file formats, AI) keeps writing English, for logs and for hosts, and names the message
 * beside it: `key` is its place in the catalogs (src/locales/en.json) and `vars` fill its placeholders.
 * The editor translates where it displays; text without a key is shown as it is.
 */
export interface Keyed {
    readonly key?: string;
    readonly vars?: Readonly<Record<string, unknown>>;
}
/** Names the catalog message of an error, a refusal or a notice. Returns the same object. */
export declare function keyed<T extends object>(target: T, key: string, vars?: Readonly<Record<string, unknown>>): T & Keyed;
/** An image could not be fetched or decoded (including cross-origin images without CORS). */
export declare class ImageLoadError extends Error {
    name: string;
}
/** A project file is malformed, too large or from a newer, unsupported version. */
export declare class ProjectFormatError extends Error {
    name: string;
}
/** An operation would exceed the document's live-memory budget. Nothing is changed. */
export declare class MemoryBudgetError extends RangeError {
    name: string;
}
/** Why an edit was refused. `code` is stable; `message` is user-facing English. */
export type RefusalCode = "structure-fixed" | "cel-protected" | "tool-disabled" | "paste-disabled" | "display-read-only" | "replace-disabled" | "out-of-bounds" | "clipped" | "stale" | "unknown-address" | "duplicate-address" | "invalid-input" | "budget" | "busy" | "preflight" | "no-session" | "disposed" | "playback" | "export-disabled";
export interface Refusal extends Keyed {
    readonly code: RefusalCode;
    readonly message: string;
    /** The cel the refusal is about, when there is one. */
    readonly address?: Readonly<{
        frameId: string;
        layerId: string;
    }>;
}
/**
 * An edit was refused by the host's policy or by validation. Nothing changed:
 * no pixels, no history entry, no committed-change event.
 */
export declare class EditRefusedError extends Error {
    name: string;
    /** Set by the editor when it raises the error (see `refusedError`). */
    readonly reason: Refusal;
}
