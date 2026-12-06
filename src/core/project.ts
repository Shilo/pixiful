/**
 * Native project format: a single JSON document that preserves everything
 * editable (layers, frames, timing, palette, per-cel pixels). Cel pixels are
 * raw RGBA, deflate-compressed when `CompressionStream` is available, then
 * base64-encoded. Empty cels are omitted.
 */
import { PixelBuffer } from "./buffer.js";
import { fromBase64 as decodeBase64, pipeBytes, StreamLimitError, toBase64, yieldToEventLoop } from "./codec.js";
import { parseHex, toHex } from "./color.js";
import { BLEND_MODES, MAX_SIZE, PixelDocument, ensureBlendModes, type DocumentOrigin, type Frame, type Layer, type SourceRef } from "./document.js";
import type { HistoryOptions } from "./history.js";

export const PROJECT_FORMAT = "pixel-editor-project";
/** Version 2 adds layer blend modes and imported-file origins; files without them are still written as version 1. */
export const PROJECT_VERSION = 2;
export const PROJECT_MIME = "application/json";
export const PROJECT_EXTENSION = ".pxproj";

export interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  version: number;
  width: number;
  height: number;
  palette: string[];
  layers: Array<Pick<Layer, "id" | "name" | "visible" | "locked" | "opacity" | "alphaLocked" | "blend" | "origin">>;
  frames: Array<Pick<Frame, "id" | "duration" | "origin">>;
  cels: Array<{ layer: string; frame: string; encoding: "deflate-raw+base64" | "base64"; data: string }>;
  /** The imported file the document came from (version 2). */
  origin?: { format: DocumentOrigin["format"]; dx: number; dy: number; data: string };
}

type CelOf<T> = { layer: string; frame: string; encoding: ProjectFile["cels"][number]["encoding"]; data: T };

/** The project with each cel's packed bytes passed through `encode` (base64 text, or Blob parts). */
async function serializeWith<T>(doc: PixelDocument, encode: (bytes: Uint8Array) => T | Promise<T>): Promise<Omit<ProjectFile, "cels"> & { cels: CelOf<T>[] }> {
  const cels: CelOf<T>[] = [];
  const layerIds = new Set(doc.layers.map((l) => l.id));
  const frameIds = new Set(doc.frames.map((f) => f.id));
  // Every cel starts compressing at once (large ones in workers, see compress); results are written in order.
  const jobs: Array<{ layer: string; frame: string; raw: Uint8Array; packed: Promise<Uint8Array | null> }> = [];
  for (const [key, buf] of doc._celEntries()) {
    const [layer, frame] = key.split("/") as [string, string];
    if (!layerIds.has(layer) || !frameIds.has(frame) || buf.isEmpty()) continue;
    const raw = new Uint8Array(buf.data.buffer, buf.data.byteOffset, buf.data.byteLength);
    jobs.push({ layer, frame, raw, packed: compress(raw) });
  }
  // A failed job must not leave the others' rejections unhandled.
  void Promise.allSettled(jobs.map((j) => j.packed));
  for (const { layer, frame, raw, packed: pending } of jobs) {
    const packed = await pending;
    cels.push({ layer, frame, encoding: packed ? "deflate-raw+base64" : "base64", data: await encode(packed ?? raw) });
  }
  const v2 = !!doc.origin || doc.layers.some((l) => (l.blend && l.blend !== "normal") || l.origin) || doc.frames.some((f) => f.origin);
  return {
    format: PROJECT_FORMAT,
    // Older editors refuse version 2 rather than silently drawing blended layers as normal.
    version: v2 ? PROJECT_VERSION : 1,
    width: doc.width,
    height: doc.height,
    palette: doc.palette.map(toHex),
    layers: doc.layers.map(({ id, name, visible, locked, opacity, alphaLocked, blend, origin }) => ({
      id, name, visible, locked, opacity, ...(alphaLocked ? { alphaLocked: true } : {}),
      ...(blend && blend !== "normal" ? { blend } : {}), ...(origin ? { origin } : {}),
    })),
    frames: doc.frames.map(({ id, duration, origin }) => ({ id, duration, ...(origin ? { origin } : {}) })),
    cels,
    ...(doc.origin ? { origin: { format: doc.origin.format, dx: doc.origin.dx, dy: doc.origin.dy, data: toBase64(doc.origin.bytes) } } : {}),
  };
}

export async function serializeProject(doc: PixelDocument): Promise<ProjectFile> {
  return serializeWith(doc, toBase64);
}

export async function projectToJSON(doc: PixelDocument): Promise<string> {
  return JSON.stringify(await serializeProject(doc));
}

/** Compressed bytes per base64 slice of a Blob project: a multiple of 3, so slices join without padding. */
const BLOB_SLICE_BYTES = 3 * 256 * 1024;

/** Base64 of `bytes` as Blob parts, a slice at a time, yielding to the event loop between slices. */
async function base64Parts(bytes: Uint8Array): Promise<Blob[]> {
  const parts: Blob[] = [];
  let last = performance.now();
  for (let o = 0; o < bytes.length; o += BLOB_SLICE_BYTES) {
    parts.push(new Blob([toBase64(bytes.subarray(o, Math.min(bytes.length, o + BLOB_SLICE_BYTES)))]));
    if (performance.now() - last > 8) {
      await yieldToEventLoop();
      last = performance.now();
    }
  }
  return parts;
}

/**
 * The same bytes as `projectToJSON`, as a Blob assembled from parts. A large project never exists as
 * one string, so there is no long `JSON.stringify` and no long UTF-8 encode of that string into the
 * Blob (about 90 ms on the main thread for a 3840x2160 cel, 13-load-paths.md).
 */
export async function projectToBlob(doc: PixelDocument): Promise<Blob> {
  const file = await serializeWith(doc, base64Parts);
  // "cels":[] appears once: it is a top-level key, and quotes inside string values are escaped.
  const head = JSON.stringify({ ...file, cels: [] });
  const at = head.indexOf('"cels":[]');
  const parts: BlobPart[] = [head.slice(0, at + 8)];
  file.cels.forEach(({ data, ...cel }, i) => {
    parts.push(`${i ? "," : ""}${JSON.stringify(cel).slice(0, -1)},"data":"`, ...data, '"}');
  });
  parts.push(head.slice(at + 8));
  return new Blob(parts, { type: PROJECT_MIME });
}

import { ProjectFormatError } from "../errors.js";
export { ProjectFormatError };

export function isProjectFile(value: unknown): value is ProjectFile {
  return typeof value === "object" && value !== null && (value as { format?: unknown }).format === PROJECT_FORMAT;
}

/** Limits applied while opening untrusted project files. */
export const PROJECT_LIMITS = {
  /** Largest project text accepted (characters). */
  maxChars: 512 * 1024 * 1024,
  maxLayers: 256,
  maxFrames: 4096,
  /** Upper bound for all decoded pixel data together. */
  maxDecodedBytes: 512 * 1024 * 1024,
};

const fail = (msg: string): never => {
  throw new ProjectFormatError(msg);
};

export async function deserializeProject(input: string | ProjectFile, opts: { history?: HistoryOptions } = {}): Promise<PixelDocument> {
  let file: unknown = input;
  if (typeof input === "string" && input.length > PROJECT_LIMITS.maxChars) fail("This project file is too large to open.");
  if (typeof input === "string") {
    try {
      file = JSON.parse(input);
    } catch {
      throw new ProjectFormatError("This file is not a valid project (it is not JSON).");
    }
  }
  if (!isProjectFile(file)) fail("This file is not a project created by this editor.");
  const f = file as ProjectFile;
  if (typeof f.version !== "number" || !Number.isInteger(f.version) || f.version < 1) fail("This project file has no valid format version.");
  if (f.version > PROJECT_VERSION) fail(`This project was saved by a newer version (format ${f.version}). Update the editor to open it.`);
  const { width, height } = f;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > MAX_SIZE || height > MAX_SIZE) {
    fail(`The project size must be between 1 and ${MAX_SIZE} pixels on each side.`);
  }
  if (!Array.isArray(f.layers) || !f.layers.length || !Array.isArray(f.frames) || !f.frames.length) fail("The project has no layers or frames.");
  if (f.layers.length > PROJECT_LIMITS.maxLayers) fail(`The project has more than ${PROJECT_LIMITS.maxLayers} layers.`);
  if (f.frames.length > PROJECT_LIMITS.maxFrames) fail(`The project has more than ${PROJECT_LIMITS.maxFrames} frames.`);
  const cels = Array.isArray(f.cels) ? f.cels : [];
  const expected = width * height * 4;
  if (cels.length * expected > PROJECT_LIMITS.maxDecodedBytes) fail(`This project needs ${Math.round((cels.length * expected) / 1048576)} MB of pixel memory, more than this editor allows (${Math.round(PROJECT_LIMITS.maxDecodedBytes / 1048576)} MB).`);

  // IDs are re-issued on load: file IDs only link cels to layers and frames,
  // so malformed, duplicate or reserved IDs can never alias each other.
  const layerIds = new Map<string, string>();
  const frameIds = new Map<string, string>();
  const layers: Layer[] = f.layers.map((l) => {
    const id = PixelDocument.newId("l");
    const key = String(l?.id);
    if (!layerIds.has(key)) layerIds.set(key, id);
    const blend = BLEND_MODES.includes(l?.blend as never) && l.blend !== "normal" ? l.blend : undefined;
    const origin = sourceRef(l?.origin);
    return {
      id, name: (typeof l?.name === "string" && l.name ? l.name : "Layer").slice(0, 200), visible: l?.visible !== false, locked: !!l?.locked, opacity: clamp01(Number(l?.opacity ?? 1)),
      ...(l?.alphaLocked ? { alphaLocked: true } : {}), ...(blend ? { blend } : {}), ...(origin ? { origin } : {}),
    };
  });
  const frames: Frame[] = f.frames.map((fr) => {
    const id = PixelDocument.newId("f");
    const key = String(fr?.id);
    if (!frameIds.has(key)) frameIds.set(key, id);
    const origin = sourceRef(fr?.origin);
    return { id, duration: Math.min(10000, Math.max(10, Math.round(Number(fr?.duration)) || 100)), ...(origin ? { origin } : {}) };
  });
  const palette = (Array.isArray(f.palette) ? f.palette : []).slice(0, 4096).map((h) => parseHex(String(h))).filter((c): c is number => c !== null);
  await ensureBlendModes(layers);
  const doc = new PixelDocument({ width, height, palette, history: opts.history });
  doc._restore(layers, frames);
  // An origin that cannot be read is dropped: the drawing still opens, and saving writes a fresh file.
  const o = f.origin;
  if (o && o.format === "aseprite" && typeof o.data === "string" && o.data.length <= PROJECT_LIMITS.maxChars && Number.isInteger(o.dx) && Number.isInteger(o.dy)) {
    try {
      const bytes = fromBase64(o.data);
      doc.origin = { format: "aseprite", bytes: bytes as Uint8Array<ArrayBuffer>, dx: o.dx, dy: o.dy };
    } catch {
      /* ignored */
    }
  }
  const seen = new Set<string>();
  // Cels are checked and base64-decoded in order; compressed ones then inflate at once (large ones in workers).
  const decoded: Array<{ layer: string; frame: string; bytes: Promise<Uint8Array> }> = [];
  for (const cel of cels) {
    const layer = layerIds.get(String(cel?.layer));
    const frame = frameIds.get(String(cel?.frame));
    if (!layer || !frame) continue;
    const k = `${layer}/${frame}`;
    if (seen.has(k)) fail("The project lists the same cel twice.");
    seen.add(k);
    if (cel.encoding !== "base64" && cel.encoding !== "deflate-raw+base64") fail("A cel in this project uses an unknown encoding.");
    if (typeof cel.data !== "string") fail("A cel in this project is damaged (missing data).");
    const bytes = fromBase64(cel.data);
    const data = cel.data;
    decoded.push({ layer, frame, bytes: cel.encoding === "deflate-raw+base64" ? decompress(bytes, expected, () => fromBase64(data)) : Promise.resolve(bytes) });
  }
  void Promise.allSettled(decoded.map((d) => d.bytes));
  for (const { layer, frame, bytes: pending } of decoded) {
    const bytes = await pending;
    if (bytes.length !== expected) fail("A cel in this project is damaged (unexpected size).");
    // Decoded buffers are fresh and exactly one cel long: adopt them instead of copying 4 bytes per pixel again.
    const { buffer } = bytes;
    const px = buffer instanceof ArrayBuffer && bytes.byteOffset === 0 && buffer.byteLength === expected
      ? new Uint32Array(buffer)
      : new Uint32Array(bytes.buffer, bytes.byteOffset, width * height).slice();
    doc._setCel(layer, frame, new PixelBuffer(width, height, px));
  }
  doc.history.clear();
  return doc;
}

function sourceRef(v: unknown): SourceRef | undefined {
  if (!v || typeof v !== "object") return undefined;
  const { index, z, baked } = v as Record<string, unknown>;
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) > 0xffff) return undefined;
  return {
    index: index as number,
    ...(Number.isInteger(z) && z !== 0 && Math.abs(z as number) <= 0x7fff ? { z: z as number } : {}),
    ...(baked === true ? { baked: true as const } : {}),
  };
}

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1);

type Pair = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> };

/** Cels at least this large (raw bytes; 512x512) compress and inflate in the worker pool when it runs. */
const POOL_MIN_BYTES = 1 << 20;
let poolModule: Promise<typeof import("./codec-pool.js") | null> | null = null;

/**
 * Runs a job in the compression worker pool (src/core/codec-pool.ts, loaded on first use). Resolves
 * null when workers are unavailable here, so the caller runs the job on this thread.
 */
async function inPool(op: "deflate" | "inflate", bytes: () => Uint8Array<ArrayBuffer>, expected?: number): Promise<Uint8Array | null> {
  if (typeof Worker === "undefined") return null;
  poolModule ??= import("./codec-pool.js").catch(() => null);
  const pool = await poolModule;
  if (!pool) return null;
  try {
    return await pool.run(op, bytes, expected);
  } catch (e) {
    if (e instanceof pool.PoolUnavailable) return null;
    throw e;
  }
}

async function compress(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  // The worker gets a copy, made when it takes the job: the cel stays in the document.
  const pooled = data.length >= POOL_MIN_BYTES ? await inPool("deflate", () => data.slice()) : null;
  return pooled ?? pipeBytes(data, new CompressionStream("deflate-raw") as unknown as Pair);
}

/** `again` decodes the input once more if a worker took (detached) it and then could not run. */
async function decompress(data: Uint8Array, expected: number, again: () => Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new ProjectFormatError("This browser cannot decompress project data.");
  try {
    let input = data;
    if (expected >= POOL_MIN_BYTES) {
      const owned = data.byteOffset === 0 && data.buffer instanceof ArrayBuffer && data.byteLength === data.buffer.byteLength;
      let handed = false;
      const pooled = await inPool("inflate", () => {
        handed = true;
        return (owned ? data : data.slice()) as Uint8Array<ArrayBuffer>;
      }, expected);
      if (pooled) return pooled;
      if (handed && owned) input = again();
    }
    return await pipeBytes(input, new DecompressionStream("deflate-raw") as unknown as Pair, { expected });
  } catch (e) {
    if (e instanceof StreamLimitError) throw new ProjectFormatError("A cel in this project is damaged (it expands beyond its size).");
    throw new ProjectFormatError("A cel in this project is damaged (could not decompress).");
  }
}

function fromBase64(b64: string): Uint8Array {
  try {
    return decodeBase64(b64);
  } catch {
    throw new ProjectFormatError("A cel in this project is damaged (invalid base64).");
  }
}
