/**
 * Recognizes Aseprite files without loading the Aseprite codec, which is
 * imported only when a file needs it.
 */
import type { HistoryOptions } from "../core/history.js";
import type { PixelDocument } from "../core/document.js";
import { ImageLoadError, keyed } from "../index.js";

/** File chooser types for Aseprite sprites. */
export const ASEPRITE_ACCEPT = ".aseprite,.ase";
export const ASEPRITE_EXTENSION = ".aseprite";
export const ASEPRITE_MIME = "application/x-aseprite";

/** Most Aseprite files open in the editor; this bounds the download before parsing. */
const MAX_ASEPRITE_BYTES = 256 * 1024 * 1024;

export const isAsepriteName = (name: string): boolean => /\.(aseprite|ase)$/i.test(name);

/** True when a URL's path names an Aseprite file. */
export function isAsepriteUrl(source: string | URL): boolean {
  try {
    return isAsepriteName(new URL(String(source), typeof location !== "undefined" ? location.href : "http://x/").pathname);
  } catch {
    return false;
  }
}

/**
 * True when the Blob starts with an Aseprite header: magic number 0xA5E0 at byte 4, a color depth
 * of 8, 16 or 32 bits, and the first frame's magic number 0xF1FA right after the header (the header
 * magic alone also turns up in some JPEG and WebP files).
 */
export async function isAsepriteBlob(blob: Blob): Promise<boolean> {
  if (blob.size < 144) return false;
  const head = new Uint8Array(await blob.slice(0, 134).arrayBuffer());
  const depth = head[12]! | (head[13]! << 8);
  return head[4] === 0xe0 && head[5] === 0xa5 && (depth === 8 || depth === 16 || depth === 32) && head[132] === 0xfa && head[133] === 0xf1;
}

/** Reads an Aseprite file from a Blob or a URL. */
export async function asepriteBytes(source: Blob | string | URL): Promise<Uint8Array> {
  let blob: Blob;
  if (source instanceof Blob) blob = source;
  else {
    let res: Response;
    try {
      res = await fetch(String(source));
    } catch {
      throw keyed(new ImageLoadError("Could not load the Aseprite file. The server must allow cross-origin access (CORS); otherwise pass the file as a File or Blob."), "error.aseprite.cors");
    }
    if (!res.ok) throw keyed(new ImageLoadError(`Could not load the Aseprite file (HTTP ${res.status}).`), "error.aseprite.http", { status: res.status });
    if (Number(res.headers.get("content-length")) > MAX_ASEPRITE_BYTES) throw keyed(new ImageLoadError("This file is too large to open (over 256 MB)."), "error.fileTooLarge");
    blob = await res.blob();
  }
  if (blob.size > MAX_ASEPRITE_BYTES) throw keyed(new ImageLoadError("This file is too large to open (over 256 MB)."), "error.fileTooLarge");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Opens Aseprite bytes as a document (loads the codec on first use). */
export async function openAseprite(bytes: Uint8Array, opts: { history?: HistoryOptions; maxLiveBytes?: number } = {}): Promise<PixelDocument> {
  const { decodeAseprite } = await import("./aseprite/index.js");
  return decodeAseprite(bytes, opts);
}

/** Saves a document as an Aseprite file (loads the codec on first use). */
export async function saveAseprite(doc: PixelDocument): Promise<Blob> {
  const { encodeAseprite } = await import("./aseprite/index.js");
  return new Blob([await encodeAseprite(doc) as Uint8Array<ArrayBuffer>], { type: ASEPRITE_MIME });
}
