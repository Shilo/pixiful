/**
 * Native project format: a single JSON document that preserves everything
 * editable (layers, frames, timing, palette, per-cel pixels). Cel pixels are
 * raw RGBA, deflate-compressed when `CompressionStream` is available, then
 * base64-encoded. Empty cels are omitted.
 */
import { PixelBuffer } from "./buffer.js";
import { fromBase64 as decodeBase64, pipeBytes, StreamLimitError, toBase64, yieldToEventLoop } from "./codec.js";
import { inPool, lanes, POOL_MIN_BYTES } from "./codec-offload.js";
import { parseHex, toHex } from "./color.js";
import { BLEND_MODES, MAX_SIZE, PixelDocument, ensureBlendModes, type DocumentOrigin, type Frame, type Layer, type SourceRef } from "./document.js";
import type { HistoryOptions } from "./history.js";
import { ownedSnapshots } from "./project-owned.js";
import { stableBytes } from "./buffer-share.js";

export const PROJECT_FORMAT = "pixel-editor-project";
/** Version 2 adds layer blend modes and imported-file origins; files without them are still written as version 1. */
export const PROJECT_VERSION = 2;
/** The Blob type of a saved project. Hosts read it as JSON, so it stays generic. */
export const PROJECT_MIME = "application/json";
export { LEGACY_PROJECT_EXTENSIONS, PROJECT_EXTENSION, PROJECT_FILE_NAME, PROJECT_FILE_TYPE, titleFromFileName } from "./project-file.js";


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
async function serializeWith<T>(live: PixelDocument, encode: (bytes: Uint8Array) => T | Promise<T>): Promise<Omit<ProjectFile, "cels"> & { cels: CelOf<T>[] }> {
  // Compression yields between slices, so a document the caller can still edit (pixels, size, layers,
  // names, palette) is copied now (cels copy-on-write): the file holds it as it was when the save started.
  const doc = ownedSnapshots.has(live) ? live : live.snapshot();
  const cels: CelOf<T>[] = [];
  const layerIds = new Set(doc.layers.map((l) => l.id));
  const frameIds = new Set(doc.frames.map((f) => f.id));
  // A few cels compress at once (large ones in workers, see compress); results are written in order.
  const queue = lanes();
  const jobs: Array<{ layer: string; frame: string; buf: PixelBuffer; packed: Promise<Uint8Array | null> }> = [];
  for (const [key, buf] of doc._celEntries()) {
    const [layer, frame] = key.split("/") as [string, string];
    if (!layerIds.has(layer) || !frameIds.has(frame) || buf.isEmpty()) continue;
    // A snapshot's cels are copy-on-write: their bytes are read when each job runs, not now.
    const packed = queue.run(() => compress(buf));
    packed.catch(() => {}); // awaited in order below; an earlier failure must not leave this one unhandled
    jobs.push({ layer, frame, buf, packed });
  }
  try {
    for (const { layer, frame, buf, packed: pending } of jobs) {
      const packed = await pending;
      cels.push({ layer, frame, encoding: packed ? "deflate-raw+base64" : "base64", data: await encode(packed ?? stableBytes(buf)) });
    }
  } catch (e) {
    queue.cancel();
    throw e;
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
  const { cels, origin, ...head } = await serializeWith(doc, base64Parts);
  // Written piece by piece in serializeWith's key order (cels after frames, origin last), so the
  // bytes match JSON.stringify of the whole file.
  const parts: BlobPart[] = [`${JSON.stringify(head).slice(0, -1)},"cels":[`];
  cels.forEach(({ data, ...cel }, i) => {
    parts.push(`${i ? "," : ""}${JSON.stringify(cel).slice(0, -1)},"data":"`, ...data, '"}');
  });
  parts.push(`]${origin ? `,"origin":${JSON.stringify(origin)}` : ""}}`);
  return new Blob(parts, { type: PROJECT_MIME });
}

import { ProjectFormatError, keyed } from "../index.js";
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

/** Throws the error for a file that cannot be opened, with the catalog message of its sentence (see `Keyed`). */
const fail = (msg: string, key: string, vars?: Readonly<Record<string, unknown>>): never => {
  throw keyed(new ProjectFormatError(msg), key, vars);
};

export async function deserializeProject(input: string | ProjectFile, opts: { history?: HistoryOptions } = {}): Promise<PixelDocument> {
  let file: unknown = input;
  if (typeof input === "string" && input.length > PROJECT_LIMITS.maxChars) fail("This project file is too large to open.", "error.project.tooLarge");
  if (typeof input === "string") {
    try {
      file = JSON.parse(input);
    } catch {
      throw keyed(new ProjectFormatError("This file is not a valid project (it is not JSON)."), "error.project.notJson");
    }
  }
  if (!isProjectFile(file)) fail("This file is not a project created by this editor.", "error.project.notProject");
  const f = file as ProjectFile;
  if (typeof f.version !== "number" || !Number.isInteger(f.version) || f.version < 1) fail("This project file has no valid format version.", "error.project.noVersion");
  if (f.version > PROJECT_VERSION) fail(`This project was saved by a newer version (format ${f.version}). Update the editor to open it.`, "error.project.newer", { version: f.version });
  const { width, height } = f;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > MAX_SIZE || height > MAX_SIZE) {
    fail(`The project size must be between 1 and ${MAX_SIZE} pixels on each side.`, "error.project.size", { max: MAX_SIZE });
  }
  if (!Array.isArray(f.layers) || !f.layers.length || !Array.isArray(f.frames) || !f.frames.length) fail("The project has no layers or frames.", "error.project.empty");
  if (f.layers.length > PROJECT_LIMITS.maxLayers) fail(`The project has more than ${PROJECT_LIMITS.maxLayers} layers.`, "error.project.tooManyLayers", { count: PROJECT_LIMITS.maxLayers });
  if (f.frames.length > PROJECT_LIMITS.maxFrames) fail(`The project has more than ${PROJECT_LIMITS.maxFrames} frames.`, "error.project.tooManyFrames", { count: PROJECT_LIMITS.maxFrames });
  const cels = Array.isArray(f.cels) ? f.cels : [];
  const expected = width * height * 4;
  if (cels.length * expected > PROJECT_LIMITS.maxDecodedBytes) fail(`This project needs ${Math.round((cels.length * expected) / 1048576)} MB of pixel memory, more than this editor allows (${Math.round(PROJECT_LIMITS.maxDecodedBytes / 1048576)} MB).`, "error.project.memory", { count: Math.round((cels.length * expected) / 1048576), limit: Math.round(PROJECT_LIMITS.maxDecodedBytes / 1048576) });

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
  // Cels are checked in order, and a few are decoded and inflated at once (large ones in workers).
  // They are then taken in file order, so the first damaged cel decides the error, as when cels were
  // read one at a time. A cel that fails its checks ends the list: nothing after it is started, and
  // a cel that fails to decode or inflate cancels the ones not yet started.
  const queue = lanes();
  const decoded: Array<{ layer: string; frame: string; bytes: Promise<Uint8Array> } | { error: unknown }> = [];
  for (const cel of cels) {
    const layer = layerIds.get(String(cel?.layer));
    const frame = frameIds.get(String(cel?.frame));
    if (!layer || !frame) continue;
    try {
      if (!cel || typeof cel !== "object") fail("A cel in this project is damaged (missing data).", "error.project.celMissing");
      const k = `${layer}/${frame}`;
      if (seen.has(k)) fail("The project lists the same cel twice.", "error.project.celTwice");
      seen.add(k);
      if (cel.encoding !== "base64" && cel.encoding !== "deflate-raw+base64") fail("A cel in this project uses an unknown encoding.", "error.project.celEncoding");
      if (typeof cel.data !== "string") fail("A cel in this project is damaged (missing data).", "error.project.celMissing");
      // Decoded in its lane, just before its inflate: at most four decoded cels are alive at once
      // (all of them were, about 265 MB at 4K x 8, when every cel was decoded before the first inflate).
      const data = cel.data;
      const bytes = cel.encoding === "deflate-raw+base64"
        ? queue.run(() => decompress(fromBase64(data), expected, () => fromBase64(data)))
        : queue.run(async () => fromBase64(data));
      bytes.catch(() => {}); // awaited in order below; an earlier failure must not leave this one unhandled
      decoded.push({ layer, frame, bytes });
    } catch (error) {
      decoded.push({ error });
      break;
    }
  }
  try {
    for (const entry of decoded) {
      if ("error" in entry) throw entry.error;
      const { layer, frame } = entry;
      const bytes = await entry.bytes;
      if (bytes.length !== expected) fail("A cel in this project is damaged (unexpected size).", "error.project.celSize");
      // Decoded buffers are fresh and exactly one cel long: adopt them instead of copying 4 bytes per pixel again.
      const { buffer } = bytes;
      const px = buffer instanceof ArrayBuffer && bytes.byteOffset === 0 && buffer.byteLength === expected
        ? new Uint32Array(buffer)
        : new Uint32Array(bytes.buffer, bytes.byteOffset, width * height).slice();
      doc._setCel(layer, frame, new PixelBuffer(width, height, px));
    }
  } catch (e) {
    queue.cancel(); // inflates not yet started never start
    throw e;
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

async function compress(buf: PixelBuffer): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  const bytes = () => new Uint8Array(buf.data.buffer, buf.data.byteOffset, buf.data.byteLength);
  // The worker gets a copy, made when it takes the job: the cel stays in the document.
  const pooled = buf.data.byteLength >= POOL_MIN_BYTES ? await inPool("deflate", () => bytes().slice()) : null;
  // Written across yields, so from bytes a later write cannot change.
  return pooled ?? pipeBytes(stableBytes(buf), new CompressionStream("deflate-raw") as unknown as Pair);
}

/** `again` decodes the input once more if a worker took (detached) it and then could not run. */
async function decompress(data: Uint8Array, expected: number, again: () => Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw keyed(new ProjectFormatError("This browser cannot decompress project data."), "error.project.noDecompression");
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
    if (e instanceof StreamLimitError) throw keyed(new ProjectFormatError("A cel in this project is damaged (it expands beyond its size)."), "error.project.celExpands");
    throw keyed(new ProjectFormatError("A cel in this project is damaged (could not decompress)."), "error.project.celCompressed");
  }
}

function fromBase64(b64: string): Uint8Array {
  try {
    return decodeBase64(b64);
  } catch {
    throw keyed(new ProjectFormatError("A cel in this project is damaged (invalid base64)."), "error.project.celBase64");
  }
}
