/// <reference lib="webworker" />
/**
 * GIF encoding off the UI thread. Receives flattened frames (transferred, not
 * copied) and replies with the encoded bytes (also transferred).
 */
import { encodeGif, type GifFrame, type GifOptions } from "./gif.js";

export interface GifJob {
  width: number;
  height: number;
  frames: GifFrame[];
  opts: GifOptions;
}

self.onmessage = (e: MessageEvent<GifJob>) => {
  try {
    const { width, height, frames, opts } = e.data;
    const bytes = encodeGif(width, height, frames, opts);
    (self as unknown as Worker).postMessage({ ok: true, bytes }, [bytes.buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, message: err instanceof Error ? err.message : String(err), key: (err as { key?: string } | null)?.key });
  }
};
