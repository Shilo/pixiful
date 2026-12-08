/**
 * Test harness for the provider adapters: a recording fake fetch, a fake codec
 * that needs no canvas, and a key marker that must never leak.
 */
import { vi } from "vitest";
import type { AiCodec, AiProgress, AiRaster, AiRunContext } from "../../../../src/ai/types.js";

export const KEY = "sk-TESTKEY-DO-NOT-LEAK-0123456789";

export interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  init: RequestInit;
  /** Parsed JSON body, or the FormData. */
  body: unknown;
}

export type Handler = (call: Call, index: number) => Response | Promise<Response>;

/** PixelLab's `/inpaint`, pixflux and bitforge: dropped routes (docs/architecture/ai-providers.md §4.1). */
export const LEGACY = /\/v[12]\/(inpaint|create-image-pixflux|create-image-bitforge|generate-image-pixflux|generate-image-bitforge)$/;

export function fakeFetch(handler: Handler): typeof fetch & { calls: Call[] } {
  const calls: Call[] = [];
  const f = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers = { ...(init.headers as Record<string, string>) };
    let body: unknown = init.body;
    if (typeof init.body === "string") body = JSON.parse(init.body);
    const call: Call = { url: String(input), method: init.method ?? "GET", headers, init, body };
    // Legacy PixelLab routes the adapter no longer uses: a test request reaching one is a regression.
    if (LEGACY.test(new URL(call.url, "http://relative.test").pathname)) throw new Error(`Legacy PixelLab route requested: ${call.url}`);
    calls.push(call);
    if (init.signal?.aborted) throw new DOMException("aborted", "AbortError");
    return handler(call, calls.length - 1);
  }) as typeof fetch & { calls: Call[] };
  f.calls = calls;
  return f;
}

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** A queue of responses, one per call, in order. */
export function queue(...items: (Response | (() => Response) | Error)[]): Handler {
  return (_c, i) => {
    const item = items[i];
    if (!item) throw new Error(`Unexpected call #${i}: ${_c.method} ${_c.url}`);
    if (item instanceof Error) throw item;
    return typeof item === "function" ? item() : item;
  };
}

/** The first 24 bytes of a PNG (signature + IHDR size): enough for the fake decoder. */
export function pngHeader(width: number, height: number): string {
  const b = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(b);
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b.toString("base64");
}

export interface FakePng {
  png?: { width: number; height: number; scale?: number; pad?: { width: number; height: number }; pixels?: number[] };
  mask?: { width: number; height: number; change: string; scale?: number; pad?: { width: number; height: number } };
}

const enc = (o: FakePng) => new Blob([JSON.stringify(o)], { type: "image/png" });

/** A codec whose "PNGs" are JSON descriptions, so tests can read what was encoded. */
export function fakeCodec(): AiCodec & { crops: [number, number, number, number][] } {
  const crops: [number, number, number, number][] = [];
  return {
    crops,
    async png(r, o = {}) {
      const png: NonNullable<FakePng["png"]> = { width: r.width, height: r.height };
      if (o.scale !== undefined) png.scale = o.scale;
      if (o.pad) png.pad = o.pad;
      if (r.height === 1) png.pixels = [...r.data];
      return enc({ png });
    },
    async maskPng(m, o) {
      return enc({ mask: { width: m.width, height: m.height, change: o.change, ...(o.scale ? { scale: o.scale } : {}), ...(o.pad ? { pad: o.pad } : {}) } });
    },
    async base64(b) {
      return Buffer.from(await b.arrayBuffer()).toString("base64");
    },
    blob(base64, type = "image/png") {
      return new Blob([Buffer.from(base64, "base64")], { type });
    },
    async decode(b): Promise<AiRaster> {
      const bytes = Buffer.from(await b.arrayBuffer());
      if (bytes[0] !== 0x89) throw new Error("fake decode: not a PNG");
      const width = bytes.readUInt32BE(16);
      const height = bytes.readUInt32BE(20);
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    crop(r, x, y, w, h) {
      crops.push([x, y, w, h]);
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
  };
}

/** Decodes a base64 fake PNG produced by fakeCodec. */
export const readFake = (base64: string): FakePng => JSON.parse(Buffer.from(base64, "base64").toString("utf8")) as FakePng;

export function context(f: typeof fetch, signal: AbortSignal = new AbortController().signal) {
  const progress: AiProgress[] = [];
  const codec = fakeCodec();
  const ctx: AiRunContext = { signal, fetch: f, codec, progress: (p) => progress.push(p) };
  return { ctx, progress, codec };
}

export const raster = (width: number, height: number): AiRaster => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
export const fullMask = (width: number, height: number) => ({ width, height, data: new Uint8Array(width * height).fill(1) });

/** Drives fake timers until the promise settles. */
export async function settle<T>(p: Promise<T>, stepMs = 1000, maxSteps = 500): Promise<T> {
  let done = false;
  const tracked = p.finally(() => {
    done = true;
  });
  tracked.catch(() => {});
  for (let i = 0; i < maxSteps && !done; i++) await vi.advanceTimersByTimeAsync(stepMs);
  return tracked;
}

/** Every string a test can see from a run: URLs, headers aside. */
export function leaks(texts: unknown[]): string[] {
  return texts.map((t) => (typeof t === "string" ? t : JSON.stringify(t))).filter((t) => t?.includes(KEY));
}
