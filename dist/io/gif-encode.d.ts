/**
 * Encodes a document's animation as a GIF in a worker when possible, falling
 * back to the main thread (e.g. when a Content Security Policy forbids blob:
 * workers). Cancellable through an AbortSignal.
 */
import { type PixelDocument } from "../core/index.js";
export declare function encodeDocumentGif(doc: PixelDocument, scale: number, signal?: AbortSignal): Promise<Blob>;
