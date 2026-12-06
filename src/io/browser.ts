/** Browser-only image I/O: decoding sources into pixels and encoding PNG. */
import { PixelBuffer, MAX_SIZE } from "../core/index.js";

import type { ImageSource } from "../types.js";

import { ImageLoadError } from "../errors.js";
export { ImageLoadError };

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement | OffscreenCanvas): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new ImageLoadError("Canvas 2D is not available in this browser.");
  return ctx;
}

/** Decodes any supported source into a PixelBuffer at its natural size. */
/** Largest encoded file accepted for import. */
export const MAX_IMPORT_BYTES = 256 * 1024 * 1024;

export async function decodeImage(source: ImageSource): Promise<PixelBuffer> {
  const tooBig = (w: number, h: number) => w > MAX_SIZE || h > MAX_SIZE;
  if (typeof ImageData !== "undefined" && source instanceof ImageData) {
    if (tooBig(source.width, source.height)) throw new ImageLoadError(`The image is ${source.width}×${source.height}; the largest canvas is ${MAX_SIZE}×${MAX_SIZE}.`);
    return PixelBuffer.fromRGBA(source.width, source.height, source.data);
  }
  if (source instanceof Blob && source.size > MAX_IMPORT_BYTES) throw new ImageLoadError("This file is too large to open (over 256 MB).");
  let bitmap: ImageBitmap | HTMLImageElement | HTMLCanvasElement;
  try {
    if (typeof source === "string" || source instanceof URL) {
      const res = await fetch(String(source));
      if (!res.ok) throw new ImageLoadError(`Could not load the image (HTTP ${res.status}).`);
      if (Number(res.headers.get("content-length")) > MAX_IMPORT_BYTES) throw new ImageLoadError("This image is too large to open (over 256 MB).");
      const blob = await res.blob();
      if (blob.size > MAX_IMPORT_BYTES) throw new ImageLoadError("This image is too large to open (over 256 MB).");
      bitmap = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    } else if (source instanceof Blob) {
      bitmap = await createImageBitmap(source, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    } else {
      bitmap = source as ImageBitmap | HTMLImageElement | HTMLCanvasElement;
    }
  } catch (err) {
    if (err instanceof ImageLoadError) throw err;
    if ((typeof source === "string" || source instanceof URL) && /^https?:/i.test(String(source)) && !String(source).startsWith(location.origin)) {
      throw new ImageLoadError("Could not load the image. The image server must allow cross-origin access (CORS); otherwise pass the image as a File or Blob.");
    }
    throw new ImageLoadError("This file could not be read as an image. Try a PNG, GIF, JPEG or WebP.");
  }
  const owned = bitmap !== source && "close" in bitmap && typeof bitmap.close === "function";
  try {
    const w = "naturalWidth" in bitmap && bitmap.naturalWidth ? bitmap.naturalWidth : bitmap.width;
    const h = "naturalHeight" in bitmap && bitmap.naturalHeight ? bitmap.naturalHeight : bitmap.height;
    if (!w || !h) throw new ImageLoadError("The image is empty.");
    if (tooBig(w, h)) throw new ImageLoadError(`The image is ${w}×${h}; the largest canvas is ${MAX_SIZE}×${MAX_SIZE}.`);
    const canvas = makeCanvas(w, h);
    const ctx = ctx2d(canvas);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bitmap as CanvasImageSource, 0, 0);
    const data = ctx.getImageData(0, 0, w, h);
    return PixelBuffer.fromRGBA(w, h, data.data);
  } finally {
    if (owned) (bitmap as ImageBitmap).close();
  }
}

/** Encodes pixels as a PNG Blob (lossless). */
export async function encodePng(buf: PixelBuffer): Promise<Blob> {
  const canvas = makeCanvas(buf.width, buf.height);
  const ctx = ctx2d(canvas);
  const bytes = new Uint8ClampedArray(buf.width * buf.height * 4);
  bytes.set(buf.bytes());
  ctx.putImageData(new ImageData(bytes, buf.width, buf.height), 0, 0);
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) =>
    (canvas as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed."))), "image/png"),
  );
}

/** Triggers a browser download of a Blob. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Writes a PNG of `buf` to the system clipboard where supported. */
export async function copyImageToClipboard(buf: PixelBuffer): Promise<boolean> {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") return false;
  try {
    const blob = await encodePng(buf);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

/** Finds an image in a paste event's clipboard data. */
export function imageFromClipboardEvent(e: ClipboardEvent): File | null {
  const items = e.clipboardData?.items;
  if (!items) return null;
  for (const item of items) if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
  return null;
}

/** Opens a file chooser and resolves with the chosen file (or null). */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.style.display = "none";
    input.addEventListener("change", () => {
      resolve(input.files?.[0] ?? null);
      input.remove();
    });
    input.addEventListener("cancel", () => {
      resolve(null);
      input.remove();
    });
    document.body.append(input);
    input.click();
  });
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 80) || "untitled";
}

/** Keep a supplied name within the usual 255-byte file name limit without cutting a code point. */
export function imageDownloadBasename(name: string, extension: string): string {
  let base = name.trim().replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f\ud800-\udfff]+/gu, "-")
    .replace(/[.\s]+$/u, "");
  if (/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\s*\.|$)/i.test(base)) base = `_${base}`;
  const encoder = new TextEncoder();
  let remaining = 254 - extension.length;
  let end = 0;
  for (const character of base) {
    remaining -= encoder.encode(character).length;
    if (remaining < 0) break;
    end += character.length;
  }
  return base.slice(0, end).replace(/[.\s]+$/u, "") || "untitled";
}
