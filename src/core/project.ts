/**
 * Native project format: a single JSON document that preserves everything
 * editable (layers, frames, timing, palette, per-cel pixels). Cel pixels are
 * raw RGBA, deflate-compressed when `CompressionStream` is available, then
 * base64-encoded. Empty cels are omitted.
 */
import { PixelBuffer } from "./buffer.js";
import { parseHex, toHex } from "./color.js";
import { PixelDocument, type Frame, type Layer } from "./document.js";

export const PROJECT_FORMAT = "pixel-editor-project";
export const PROJECT_VERSION = 1;
export const PROJECT_MIME = "application/json";
export const PROJECT_EXTENSION = ".pxproj";

export interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  version: number;
  width: number;
  height: number;
  palette: string[];
  layers: Array<Pick<Layer, "id" | "name" | "visible" | "locked" | "opacity">>;
  frames: Array<Pick<Frame, "id" | "duration">>;
  cels: Array<{ layer: string; frame: string; encoding: "deflate-raw+base64" | "base64"; data: string }>;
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
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    width: doc.width,
    height: doc.height,
    palette: doc.palette.map(toHex),
    layers: doc.layers.map(({ id, name, visible, locked, opacity }) => ({ id, name, visible, locked, opacity })),
    frames: doc.frames.map(({ id, duration }) => ({ id, duration })),
    cels,
  };
}

export async function projectToJSON(doc: PixelDocument): Promise<string> {
  return JSON.stringify(await serializeProject(doc));
}

export class ProjectFormatError extends Error {
  override name = "ProjectFormatError";
}

export function isProjectFile(value: unknown): value is ProjectFile {
  return typeof value === "object" && value !== null && (value as { format?: unknown }).format === PROJECT_FORMAT;
}

export async function deserializeProject(input: string | ProjectFile): Promise<PixelDocument> {
  let file: unknown = input;
  if (typeof input === "string") {
    try {
      file = JSON.parse(input);
    } catch {
      throw new ProjectFormatError("This file is not a valid project (it is not JSON).");
    }
  }
  if (!isProjectFile(file)) throw new ProjectFormatError("This file is not a project created by this editor.");
  if (file.version > PROJECT_VERSION) {
    throw new ProjectFormatError(`This project was saved by a newer version (format ${file.version}). Update the editor to open it.`);
  }
  const { width, height } = file;
  if (!Array.isArray(file.layers) || !file.layers.length || !Array.isArray(file.frames) || !file.frames.length) {
    throw new ProjectFormatError("The project has no layers or frames.");
  }
  const palette = (file.palette ?? []).map(parseHex).filter((c): c is number => c !== null);
  const doc = new PixelDocument({ width, height, palette });
  doc._restore(
    file.layers.map((l) => ({
      id: String(l.id),
      name: String(l.name ?? "Layer"),
      visible: l.visible !== false,
      locked: !!l.locked,
      opacity: clamp01(Number(l.opacity ?? 1)),
    })),
    file.frames.map((f) => ({ id: String(f.id), duration: Math.max(10, Number(f.duration) || 100) })),
  );
  const expected = width * height * 4;
  for (const cel of file.cels ?? []) {
    if (!doc.layer(cel.layer) || !doc.frame(cel.frame)) continue;
    let bytes = fromBase64(cel.data);
    if (cel.encoding === "deflate-raw+base64") bytes = await decompress(bytes);
    if (bytes.length !== expected) throw new ProjectFormatError("A cel in this project is damaged (unexpected size).");
    doc._setCel(cel.layer, cel.frame, new PixelBuffer(width, height, new Uint32Array(bytes.buffer, bytes.byteOffset, width * height).slice()));
  }
  doc.history.clear();
  return doc;
}

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1);

async function pipe(data: Uint8Array, stream: { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> }): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  void writer.write(data as Uint8Array<ArrayBuffer>);
  void writer.close();
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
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

async function decompress(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new ProjectFormatError("This browser cannot decompress project data.");
  try {
    return await pipe(data, new DecompressionStream("deflate-raw") as unknown as { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> });
  } catch {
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
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
