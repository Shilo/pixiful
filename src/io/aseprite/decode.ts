/** Opens a parsed Aseprite file as a Pixiful document. */
import { PixelBuffer } from "../../core/buffer.js";
import { DEFAULT_MAX_LIVE_BYTES, MAX_SIZE, PixelDocument, type Frame, type Layer, type SourceRef } from "../../core/document.js";
import type { HistoryOptions } from "../../core/history.js";
import { PROJECT_LIMITS } from "../../core/project.js";
import { AsepriteFormatError } from "./errors.js";
import { keyed } from "../../index.js";
import { CEL_TYPE, HEADER_FLAG, LAYER_FLAG, LAYER_TYPE, celKey, parseAseprite, type AseFile } from "./reader.js";
import { SourcePixels, celShownAt, isBackground, isReference, layerBlend, layerOpacity, layerRaster, needsIsolation, renderGroup, visibleHierarchy } from "./render.js";

/** One Pixiful layer read from the file: a layer's cels at one z-index, or a composed group. */
export interface SourceItem {
  readonly ref: SourceRef;
  /** Render order: Aseprite sorts cels by layer index + z, then by z. */
  readonly order: number;
}

export const zSuffix = (z: number) => ` (z${z > 0 ? "+" : "−"}${Math.abs(z)})`;

/** The Pixiful layers a file opens as, bottom to top. */
export function sourceItems(file: AseFile): SourceItem[] {
  const items: SourceItem[] = [];
  // Aseprite counts render order per item of the plan. Without composed groups every layer (groups
  // too) is an item, so the order is the layer index. With composed groups only the root's children
  // are items; a group that renders the same flattened (no blend, opacity or z inside) keeps its slot.
  const compose = (file.header.flags & HEADER_FLAG.composeGroups) !== 0;
  let rootOrder = 0;
  const visit = (i: number, slot: number) => {
    const l = file.layers[i]!;
    const order = compose ? slot : i;
    if (l.type === LAYER_TYPE.group) {
      if (needsIsolation(file, i)) items.push({ ref: { index: i, baked: true }, order });
      else for (const c of l.children) visit(c, slot);
      return;
    }
    // The layer itself always opens, even when every cel is shown at another z-index. A Background
    // is drawn before every other layer whatever its cels' z-indexes, so it is never split.
    items.push({ ref: { index: i }, order });
    if (isBackground(l)) return;
    const zs = new Set<number>();
    for (let f = 0; f < file.frames.length; f++) {
      const z = file.cels.get(celKey(i, f))?.z;
      if (z) zs.add(z);
    }
    for (const z of [...zs].sort((a, b) => a - b)) items.push({ ref: { index: i, z }, order: order + z });
  };
  for (const l of file.layers) if (l.parent < 0) visit(l.index, ++rootOrder);
  // Aseprite draws Background layers in a pass of their own, before every other layer.
  const pass = (it: SourceItem) => (!it.ref.baked && isBackground(file.layers[it.ref.index]!) ? 0 : 1);
  return items
    .map((it, n) => ({ it, n }))
    .sort((a, b) => pass(a.it) - pass(b.it) || a.it.order - b.it.order || (a.it.ref.z ?? 0) - (b.it.ref.z ?? 0) || a.n - b.n)
    .map(({ it }) => it);
}

/** The visibility Pixiful gives a layer read from the file. */
export function loadedVisible(file: AseFile, ref: SourceRef): boolean {
  const l = file.layers[ref.index]!;
  return visibleHierarchy(file, ref.index) && !isReference(l);
}

/** Pixiful shows at most this many palette colors; the rest stay in the file while the palette is not edited. */
export const MAX_PALETTE = 4096;

export const clampDuration = (ms: number) => Math.min(10000, Math.max(10, Math.round(ms)));

/** The layer properties Pixiful shows for an item. */
export function itemLayer(file: AseFile, ref: SourceRef): Omit<Layer, "id"> {
  const l = file.layers[ref.index]!;
  const blend = layerBlend(file, l);
  return {
    name: (l.name || (ref.baked ? "Group" : "Layer")).slice(0, 200 - 8) + (ref.z ? zSuffix(ref.z) : ""),
    visible: loadedVisible(file, ref),
    locked: !(l.flags & LAYER_FLAG.editable),
    opacity: layerOpacity(file, l) / 255,
    ...(blend !== "normal" ? { blend } : {}),
    origin: ref,
  };
}

/** Whether an item has anything to draw in a source frame (a cel of its own, or an indexed Background's fill). */
export function itemDraws(file: AseFile, ref: SourceRef, frame: number): boolean {
  if (ref.baked) return true;
  const l = file.layers[ref.index]!;
  if (isBackground(l) && file.header.depth === 8) return true;
  return file.cels.has(celKey(ref.index, frame)) && celShownAt(file, ref.index, frame, ref.z ?? 0);
}

/** The pixels Pixiful keeps for an item in one source frame. */
export async function itemRaster(px: SourcePixels, ref: SourceRef, frame: number, width: number, height: number, dx = 0, dy = 0): Promise<Uint32Array> {
  if (ref.baked) return renderGroup(px, ref.index, frame, width, height, dx, dy);
  return layerRaster(px, ref.index, frame, width, height, dx, dy, ref.z ?? 0);
}

export async function decodeAseprite(bytes: Uint8Array, opts: { history?: HistoryOptions; maxLiveBytes?: number } = {}): Promise<PixelDocument> {
  const file = parseAseprite(bytes);
  const { width, height } = file.header;
  if (width > MAX_SIZE || height > MAX_SIZE) throw keyed(new AsepriteFormatError(`This sprite is ${width}×${height}; the largest canvas is ${MAX_SIZE}×${MAX_SIZE}.`), "error.aseprite.canvasTooLarge", { width, height, max: MAX_SIZE });
  const items = sourceItems(file);
  if (items.length > PROJECT_LIMITS.maxLayers) throw keyed(new AsepriteFormatError(`This sprite has more than ${PROJECT_LIMITS.maxLayers} layers.`), "error.aseprite.spriteTooManyLayers", { count: PROJECT_LIMITS.maxLayers });
  // Refuse before inflating anything: every cel becomes a full-canvas buffer, and while the file is
  // read its stored cels and tilesets are unpacked too.
  const budget = opts.maxLiveBytes ?? DEFAULT_MAX_LIVE_BYTES;
  const celBytes = width * height * 4;
  let cels = 0;
  for (const it of items) for (let f = 0; f < file.frames.length; f++) if (itemDraws(file, it.ref, f)) cels++;
  let unpacked = 0;
  for (const cel of file.cels.values()) if (!cel.root) unpacked += cel.w * cel.h * (cel.type === CEL_TYPE.tilemap ? 4 : file.header.depth / 8);
  for (const ts of file.tilesets.values()) unpacked += ts.tw * ts.th * ts.count * (4 + file.header.depth / 8);
  const needed = cels * celBytes + unpacked;
  if (needed > budget) {
    const megabytes = (n: number) => Math.round(n / 1048576);
    const mb = (n: number) => `${megabytes(n)} MB`;
    throw keyed(new AsepriteFormatError(`This sprite needs ${mb(needed)} of pixel memory, more than this editor allows (${mb(budget)}).`), "error.aseprite.memory", { count: megabytes(needed), limit: megabytes(budget) });
  }

  const layers: Layer[] = items.map((it) => ({ id: PixelDocument.newId("l"), ...itemLayer(file, it.ref) }));
  const frames: Frame[] = file.frames.map((f, i) => ({ id: PixelDocument.newId("f"), duration: clampDuration(f.duration), origin: { index: i } }));
  const palette = [...file.frames[0]!.palette.subarray(0, MAX_PALETTE)];
  const doc = new PixelDocument({ width, height, palette, history: opts.history, maxLiveBytes: opts.maxLiveBytes });
  doc._restore(layers, frames);
  const px = new SourcePixels(file);
  for (let n = 0; n < items.length; n++) {
    const { ref } = items[n]!;
    for (let f = 0; f < frames.length; f++) {
      if (!itemDraws(file, ref, f)) continue;
      const raster = await itemRaster(px, ref, f, width, height);
      if (raster.some((c) => c !== 0)) doc._setCel(layers[n]!.id, frames[f]!.id, new PixelBuffer(width, height, raster as Uint32Array<ArrayBuffer>));
    }
  }
  doc.origin = { format: "aseprite", bytes: bytes.slice() as Uint8Array<ArrayBuffer>, dx: 0, dy: 0 };
  doc.history.clear();
  return doc;
}
