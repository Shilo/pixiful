/**
 * Native project format: a single JSON document that preserves everything
 * editable (layers, frames, timing, palette, per-cel pixels). Cel pixels are
 * raw RGBA, deflate-compressed when `CompressionStream` is available, then
 * base64-encoded. Empty cels are omitted.
 */
import { PixelBuffer } from "./buffer.js";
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

export async function serializeProject(doc: PixelDocument): Promise<ProjectFile> {
  const cels: ProjectFile["cels"] = [];
  const layerIds = new Set(doc.layers.map((l) => l.id));
  const frameIds = new Set(doc.frames.map((f) => f.id));
  for (const [key, buf] of doc._celEntries()) {
    const [layer, frame] = key.split("/") as [string, string];
    if (!layerIds.has(layer) || !frameIds.has(frame) || buf.isEmpty()) continue;
    const raw = new Uint8Array(buf.data.buffer, buf.data.byteOffset, buf.data.byteLength);
    const packed = await compress(raw);
    cels.push({ layer, frame, encoding: packed ? "deflate-raw+base64" : "base64", data: toBase64(packed ?? raw) });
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

export async function projectToJSON(doc: PixelDocument): Promise<string> {
  return JSON.stringify(await serializeProject(doc));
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
  for (const cel of cels) {
    const layer = layerIds.get(String(cel?.layer));
    const frame = frameIds.get(String(cel?.frame));
    if (!layer || !frame) continue;
    const k = `${layer}/${frame}`;
    if (seen.has(k)) fail("The project lists the same cel twice.");
    seen.add(k);
    if (cel.encoding !== "base64" && cel.encoding !== "deflate-raw+base64") fail("A cel in this project uses an unknown encoding.");
    if (typeof cel.data !== "string") fail("A cel in this project is damaged (missing data).");
    let bytes = fromBase64(cel.data);
    if (cel.encoding === "deflate-raw+base64") bytes = await decompress(bytes, expected);
    if (bytes.length !== expected) fail("A cel in this project is damaged (unexpected size).");
    doc._setCel(layer, frame, new PixelBuffer(width, height, new Uint32Array(bytes.buffer, bytes.byteOffset, width * height).slice()));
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

async function pipe(
  data: Uint8Array,
  stream: { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> },
  maxBytes = Infinity,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // Both sides are observed so a corrupt stream never leaves an unhandled rejection.
  const written = writer.write(data as Uint8Array<ArrayBuffer>).then(() => writer.close()).catch(() => {});
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      await written;
      throw new ProjectFormatError("A cel in this project is damaged (it expands beyond its size).");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

async function compress(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  return pipe(data, new CompressionStream("deflate-raw") as unknown as { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> });
}

async function decompress(data: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new ProjectFormatError("This browser cannot decompress project data.");
  try {
    return await pipe(data, new DecompressionStream("deflate-raw") as unknown as { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> }, maxBytes);
  } catch (e) {
    if (e instanceof ProjectFormatError) throw e;
    throw new ProjectFormatError("A cel in this project is damaged (could not decompress).");
  }
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  let s: string;
  try {
    s = atob(b64);
  } catch {
    throw new ProjectFormatError("A cel in this project is damaged (invalid base64).");
  }
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
