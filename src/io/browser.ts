/** Browser-only image I/O: decoding sources into pixels and encoding PNG. */
import { PixelBuffer, MAX_SIZE } from "../core/index.js";

import type { ImageSource } from "../types.js";

import { ImageLoadError, keyed } from "../index.js";
export { ImageLoadError };

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Frees a scratch canvas's pixels at once: Safari caps a page's total canvas memory (iOS blanks or
 * refuses canvases past it) and counts a dropped canvas until it is garbage collected.
 */
function release(c: HTMLCanvasElement | OffscreenCanvas): void {
  c.width = c.height = 0;
}

function ctx2d(c: HTMLCanvasElement | OffscreenCanvas): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw keyed(new ImageLoadError("Canvas 2D is not available in this browser."), "error.image.noCanvas");
  return ctx;
}

/** Largest encoded file accepted for import. */
export const MAX_IMPORT_BYTES = 256 * 1024 * 1024;

/**
 * A still PNG or a GIF's first frame decoded without a canvas (src/io/png.ts), so its pixels are
 * exact; else null, and the canvas decodes it. Files typed as another image format never load the
 * decoder; a PNG or GIF served under any other type is still recognized by its bytes.
 */
const exactImage = (blob: Blob) => (/^image\/(jpe?g|webp|avif|bmp)/i.test(blob.type) ? null : import("./png.js").then((m) => m.decodeExactBlob(blob, MAX_SIZE), () => null));

/** Decodes any supported source into a PixelBuffer at its natural size. */

export async function decodeImage(source: ImageSource): Promise<PixelBuffer> {
  const tooBig = (w: number, h: number) => w > MAX_SIZE || h > MAX_SIZE;
  if (typeof ImageData !== "undefined" && source instanceof ImageData) {
    if (tooBig(source.width, source.height)) throw keyed(new ImageLoadError(`The image is ${source.width}×${source.height}; the largest canvas is ${MAX_SIZE}×${MAX_SIZE}.`), "error.image.canvasTooLarge", { width: source.width, height: source.height, max: MAX_SIZE });
    return PixelBuffer.fromRGBA(source.width, source.height, source.data);
  }
  if (source instanceof Blob && source.size > MAX_IMPORT_BYTES) throw keyed(new ImageLoadError("This file is too large to open (over 256 MB)."), "error.fileTooLarge");
  let bitmap: ImageBitmap | HTMLImageElement | HTMLCanvasElement;
  try {
    if (typeof source === "string" || source instanceof URL) {
      const res = await fetch(String(source));
      if (!res.ok) throw keyed(new ImageLoadError(`Could not load the image (HTTP ${res.status}).`), "error.image.http", { status: res.status });
      if (Number(res.headers.get("content-length")) > MAX_IMPORT_BYTES) throw keyed(new ImageLoadError("This image is too large to open (over 256 MB)."), "error.image.tooLarge");
      const blob = await res.blob();
      if (blob.size > MAX_IMPORT_BYTES) throw keyed(new ImageLoadError("This image is too large to open (over 256 MB)."), "error.image.tooLarge");
      const exact = await exactImage(blob);
      if (exact) return exact;
      bitmap = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    } else if (source instanceof Blob) {
      const exact = await exactImage(source);
      if (exact) return exact;
      bitmap = await createImageBitmap(source, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    } else {
      bitmap = source as ImageBitmap | HTMLImageElement | HTMLCanvasElement;
    }
  } catch (err) {
    if (err instanceof ImageLoadError) throw err;
    if ((typeof source === "string" || source instanceof URL) && /^https?:/i.test(String(source)) && !String(source).startsWith(location.origin)) {
      throw keyed(new ImageLoadError("Could not load the image. The image server must allow cross-origin access (CORS); otherwise pass the image as a File or Blob."), "error.image.cors");
    }
    throw keyed(new ImageLoadError("This file could not be read as an image. Try a PNG, GIF, JPEG or WebP."), "error.image.unreadable");
  }
  const owned = bitmap !== source && "close" in bitmap && typeof bitmap.close === "function";
  try {
    const w = "naturalWidth" in bitmap && bitmap.naturalWidth ? bitmap.naturalWidth : bitmap.width;
    const h = "naturalHeight" in bitmap && bitmap.naturalHeight ? bitmap.naturalHeight : bitmap.height;
    if (!w || !h) throw keyed(new ImageLoadError("The image is empty."), "error.image.empty");
    if (tooBig(w, h)) throw keyed(new ImageLoadError(`The image is ${w}×${h}; the largest canvas is ${MAX_SIZE}×${MAX_SIZE}.`), "error.image.canvasTooLarge", { width: w, height: h, max: MAX_SIZE });
    const canvas = makeCanvas(w, h);
    try {
      const ctx = ctx2d(canvas);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bitmap as CanvasImageSource, 0, 0);
      const data = ctx.getImageData(0, 0, w, h);
      return PixelBuffer.fromRGBA(w, h, data.data);
    } finally {
      release(canvas);
    }
  } finally {
    if (owned) (bitmap as ImageBitmap).close();
  }
}

/**
 * Encodes pixels as a PNG Blob, exactly: without a canvas (src/io/png.ts), which premultiplies
 * alpha, gets noise in Brave and draws nothing past 4096 × 4096 on iOS Safari. Browsers without
 * CompressionStream (Safari before 16.4) keep the canvas.
 */
export async function encodePng(buf: PixelBuffer): Promise<Blob> {
  if (typeof CompressionStream !== "undefined") return (await import("./png.js")).encodePngPortable(buf);
  const canvas = makeCanvas(buf.width, buf.height);
  const ctx = ctx2d(canvas);
  const bytes = new Uint8ClampedArray(buf.width * buf.height * 4);
  bytes.set(buf.bytes());
  ctx.putImageData(new ImageData(bytes, buf.width, buf.height), 0, 0);
  try {
    if ("convertToBlob" in canvas) return await canvas.convertToBlob({ type: "image/png" });
    return await new Promise((resolve, reject) =>
      (canvas as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(keyed(new Error("PNG encoding failed."), "error.image.pngFailed"))), "image/png"),
    );
  } finally {
    release(canvas);
  }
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

/**
 * Writes a PNG of `buf` to the system clipboard where supported. Call it from the user's gesture
 * without awaiting first: Safari allows the write only in the gesture's task, so the item is
 * handed over at once with the PNG still encoding (a `ClipboardItem` takes a promise).
 */
export async function copyImageToClipboard(buf: PixelBuffer): Promise<boolean> {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") return false;
  try {
    const png = encodePng(buf);
    png.catch(() => {}); // the write reports a failed encoding
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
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
    // iOS and iPadOS grey out files whose extension has no system type (.pixiful, .pxproj, .aseprite, .gpl)
    // whenever `accept` lists one: there the chooser takes any file and the opener checks it.
    // Only touch WebKit has both a GestureEvent and touch points (Mac Safari has no touch points).
    if (!("GestureEvent" in globalThis && navigator.maxTouchPoints > 0)) input.accept = accept;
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
