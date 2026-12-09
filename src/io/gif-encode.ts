/**
 * Encodes a document's animation as a GIF in a worker when possible, falling
 * back to the main thread (e.g. when a Content Security Policy forbids blob:
 * workers). Cancellable through an AbortSignal.
 */
import { encodeGif, type GifFrame, type PixelDocument } from "../core/index.js";
import { keyed } from "../index.js";
import GifWorker from "../core/gif.worker.ts?worker&inline";

export async function encodeDocumentGif(doc: PixelDocument, scale: number, signal?: AbortSignal): Promise<Blob> {
  // Flatten on this thread, yielding regularly so a Cancel is seen promptly,
  // then hand the buffers over without copying.
  const frames = await flatten(doc, signal);
  const { width, height } = doc;
  let worker: Worker | null = null;
  try {
    worker = new GifWorker();
  } catch {
    worker = null;
  }
  if (!worker) {
    signal?.throwIfAborted();
    const bytes = encodeGif(width, height, frames, { scale });
    return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "image/gif" });
  }
  const w = worker;
  return new Promise<Blob>((resolve, reject) => {
    const abort = () => {
      w.terminate();
      reject(new DOMException("GIF export cancelled", "AbortError"));
    };
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    w.onmessage = (e: MessageEvent<{ ok: boolean; bytes?: Uint8Array<ArrayBuffer>; message?: string; key?: string }>) => {
      signal?.removeEventListener("abort", abort);
      w.terminate();
      if (e.data.ok && e.data.bytes) resolve(new Blob([e.data.bytes], { type: "image/gif" }));
      else if (e.data.message === undefined) reject(keyed(new Error("GIF export failed"), "error.gif.failed"));
      else reject(e.data.key ? keyed(new Error(e.data.message), e.data.key) : new Error(e.data.message));
    };
    w.onerror = () => {
      // Worker failed to start or crashed: finish on this thread instead.
      signal?.removeEventListener("abort", abort);
      w.terminate();
      try {
        // The transferred buffers are detached now; flatten again for the fallback.
        const again = doc.frames.map((f) => ({ data: doc.composite(f.id).data, duration: f.duration }));
        resolve(new Blob([encodeGif(width, height, again, { scale }) as Uint8Array<ArrayBuffer>], { type: "image/gif" }));
      } catch (err) {
        reject(err);
      }
    };
    w.postMessage({ width, height, frames, opts: { scale } }, frames.map((f) => f.data.buffer));
  });
}

async function flatten(doc: PixelDocument, signal?: AbortSignal): Promise<GifFrame[]> {
  const out: GifFrame[] = [];
  let t = performance.now();
  for (const f of doc.frames) {
    signal?.throwIfAborted();
    out.push({ data: doc.composite(f.id).data, duration: f.duration });
    if (performance.now() - t > 12) {
      await new Promise((r) => setTimeout(r, 0));
      t = performance.now();
    }
  }
  signal?.throwIfAborted();
  return out;
}
