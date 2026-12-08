/*!
 * Draws the layers and cels of a parsed Aseprite file the way Aseprite's renderer
 * does (src/render/render.cpp and src/doc/render_plan.cpp, MIT,
 * Copyright (c) 2018-2026 Igara Studio S.A., Copyright (c) 2001-2018 David Capello).
 */
import { BLEND_FUNCTIONS, blendNormal } from "../../core/blend.js";
import { BLEND_MODES, type BlendMode } from "../../core/document.js";
import { AsepriteFormatError } from "./errors.js";
import { keyed } from "../../index.js";
import { CEL_TYPE, HEADER_FLAG, LAYER_FLAG, LAYER_TYPE, celKey, resolveCel, type AseCel, type AseFile, type AseLayer } from "./reader.js";
import { inflate } from "./zlib.js";

const mul = (a: number, b: number): number => {
  const t = a * b + 0x80;
  return ((t >> 8) + t) >> 8;
};
const rgba = (r: number, g: number, b: number, a: number) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;

export function blendName(stored: number): BlendMode {
  return BLEND_MODES[stored] ?? "normal";
}

export const isBackground = (l: AseLayer) => (l.flags & LAYER_FLAG.background) !== 0;
export const isReference = (l: AseLayer) => (l.flags & LAYER_FLAG.reference) !== 0;
export const ownVisible = (l: AseLayer) => (l.flags & LAYER_FLAG.visible) !== 0;

/** Opacity of a layer as Aseprite reads it (0..255). */
export function layerOpacity(file: AseFile, l: AseLayer): number {
  if (isBackground(l)) return 255;
  if (l.type === LAYER_TYPE.group && !(file.header.flags & HEADER_FLAG.composeGroups)) return 255;
  return file.header.flags & HEADER_FLAG.layerOpacity ? l.opacity : 255;
}

/** Blend mode of a layer as Aseprite reads it. */
export function layerBlend(file: AseFile, l: AseLayer): BlendMode {
  if (isBackground(l)) return "normal";
  if (l.type === LAYER_TYPE.group && !(file.header.flags & HEADER_FLAG.composeGroups)) return "normal";
  return blendName(l.blend);
}

/** Visible with every ancestor visible (Aseprite's isVisibleHierarchy). */
export function visibleHierarchy(file: AseFile, index: number): boolean {
  for (let i = index; i >= 0; i = file.layers[i]!.parent) if (!ownVisible(file.layers[i]!)) return false;
  return true;
}

/** Decoded pixels of the file, cached per stored image. */
export class SourcePixels {
  private images = new Map<number, Uint32Array | Uint8Array>();
  /** Tiles by tileset id and by the palette they were converted with. */
  private tiles = new Map<number, Map<Uint32Array, Uint32Array[]>>();
  constructor(readonly file: AseFile) {}

  /** Raw pixels of an image cel in the file's color depth (RGBA as Uint32, gray+alpha or indices as Uint8), or tile values. */
  async image(cel: AseCel): Promise<Uint32Array | Uint8Array> {
    const hit = this.images.get(cel.data.start);
    if (hit) return hit;
    const { depth } = this.file.header;
    const bpp = cel.type === CEL_TYPE.tilemap ? 4 : depth / 8;
    const size = cel.w * cel.h * bpp;
    const payload = this.file.bytes.subarray(cel.data.start, cel.data.end);
    let raw: Uint8Array;
    if (cel.type === CEL_TYPE.raw) {
      if (payload.length < size) throw keyed(new AsepriteFormatError("This Aseprite file is damaged (a cel has too few pixels)."), "error.aseprite.celTooFewPixels");
      raw = payload.slice(0, size);
    } else raw = await inflate(payload, size);
    const out = bpp === 4 ? new Uint32Array(raw.buffer, raw.byteOffset, cel.w * cel.h) : raw;
    this.images.set(cel.data.start, out);
    return out;
  }

  /** The tiles of a tileset as RGBA, converted with the given palette. */
  async tileset(id: number, palette: Uint32Array): Promise<Uint32Array[]> {
    // Only indexed tiles depend on the palette.
    if (this.file.header.depth !== 8) palette = this.file.frames[0]!.palette;
    const byPalette = this.tiles.get(id) ?? new Map<Uint32Array, Uint32Array[]>();
    this.tiles.set(id, byPalette);
    const hit = byPalette.get(palette);
    if (hit) return hit;
    const ts = this.file.tilesets.get(id);
    const out: Uint32Array[] = [];
    if (ts?.data) {
      const { depth } = this.file.header;
      const bpp = depth / 8;
      const tileSize = ts.tw * ts.th;
      const bytes = await inflate(this.file.bytes.subarray(ts.data.start, ts.data.end), tileSize * ts.count * bpp);
      const raw = depth === 32 ? new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4) : bytes;
      for (let t = 0; t < ts.count; t++) {
        const tile = new Uint32Array(tileSize);
        for (let i = 0; i < tileSize; i++) tile[i] = toRGBA(depth, raw, t * tileSize + i, palette, this.file.header.transparentIndex, false);
        out.push(tile);
      }
    }
    byPalette.set(palette, out);
    return out;
  }
}

function toRGBA(depth: number, raw: Uint8Array | Uint32Array, i: number, palette: Uint32Array, ti: number, background: boolean): number {
  if (depth === 32) return raw[i]!;
  if (depth === 16) {
    const v = raw[i * 2]!, a = raw[i * 2 + 1]!;
    return a ? rgba(v, v, v, a) : 0;
  }
  const idx = raw[i]!;
  if (idx === ti && !background) return 0;
  return palette[idx] ?? 0;
}

/**
 * Draws one stored cel onto a canvas-sized RGBA buffer with Aseprite's normal
 * blend, at its position shifted by (dx, dy). `opacity` multiplies the pixels'
 * alpha (cel × layer opacity); blending modes are applied by the caller.
 */
export async function drawCel(px: SourcePixels, layer: AseLayer, cel: AseCel, frame: number, out: Uint32Array, width: number, height: number, dx: number, dy: number, opacity: number, blend: BlendMode = "normal"): Promise<void> {
  const { file } = px;
  const { depth, transparentIndex } = file.header;
  const palette = file.frames[frame]?.palette ?? file.frames[0]!.palette;
  const fn = BLEND_FUNCTIONS[blend] ?? blendNormal;
  const bg = isBackground(layer);
  const put = (x: number, y: number, c: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height || !(c >>> 24)) return;
    const i = y * width + x;
    out[i] = fn(out[i]!, c, opacity);
  };
  if (cel.type === CEL_TYPE.tilemap) {
    const ts = file.tilesets.get(layer.tileset);
    if (!ts || !cel.tileMasks) return;
    const tiles = await px.tileset(ts.id, palette);
    const map = (await px.image(cel)) as Uint32Array;
    const { id: idMask, x: xm, y: ym, d: dm } = cel.tileMasks;
    const shift = idMask ? 31 - Math.clz32(idMask & -idMask) : 0;
    const zeroIsEmpty = (ts.flags & 4) !== 0;
    const min = Math.min(ts.tw, ts.th);
    // Only tiles that reach the canvas are drawn.
    const cx = cel.x + dx, cy = cel.y + dy;
    const u0 = Math.max(0, Math.floor(-cx / ts.tw)), u1 = Math.min(cel.w, Math.ceil((width - cx) / ts.tw));
    const v0 = Math.max(0, Math.floor(-cy / ts.th)), v1 = Math.min(cel.h, Math.ceil((height - cy) / ts.th));
    for (let v = v0; v < v1; v++) {
      for (let u = u0; u < u1; u++) {
        const t = map[v * cel.w + u]!;
        if (zeroIsEmpty ? (t & idMask) === 0 : t === 0xffffffff) continue;
        const tile = tiles[(t & idMask) >>> shift];
        if (!tile) continue;
        const fx = (t & xm) !== 0, fy = (t & ym) !== 0, fd = (t & dm) !== 0;
        const ox = cx + u * ts.tw, oy = cy + v * ts.th;
        // Only the part of the tile on the canvas.
        const ye = Math.min(ts.th, height - oy), xe = Math.min(ts.tw, width - ox);
        for (let y = Math.max(0, -oy); y < ye; y++) {
          for (let x = Math.max(0, -ox); x < xe; x++) {
            let sx = fx ? ts.tw - 1 - x : x;
            let sy = fy ? ts.th - 1 - y : y;
            if (fd) [sx, sy] = [sy, sx];
            const inside = fd ? sx < min && sy < min : true;
            put(ox + x, oy + y, inside ? tile[sy * ts.tw + sx]! : 0);
          }
        }
      }
    }
    return;
  }
  const img = await px.image(cel);
  const x0 = cel.x + dx, y0 = cel.y + dy;
  const ys = Math.max(0, -y0), ye = Math.min(cel.h, height - y0);
  const xs = Math.max(0, -x0), xe = Math.min(cel.w, width - x0);
  for (let y = ys; y < ye; y++) {
    for (let x = xs; x < xe; x++) put(x0 + x, y0 + y, toRGBA(depth, img, y * cel.w + x, palette, transparentIndex, bg));
  }
}

/** Whether a layer's cel in a frame belongs to the Pixiful layer for z-index `z` (a Background keeps every cel at 0). */
export function celShownAt(file: AseFile, layerIndex: number, frame: number, z: number): boolean {
  if (isBackground(file.layers[layerIndex]!)) return z === 0;
  return (file.cels.get(celKey(layerIndex, frame))?.z ?? 0) === z;
}

/**
 * The pixels Pixiful keeps for one source layer in one frame: the cel drawn
 * with its own opacity (layer opacity and blend stay on the Pixiful layer), and
 * for an indexed Background the canvas filled with the transparent entry first.
 * `z` selects cels by z-index: Pixiful splits a layer by the z-indexes it uses.
 */
export async function layerRaster(px: SourcePixels, layerIndex: number, frame: number, width: number, height: number, dx = 0, dy = 0, z: number | null = 0): Promise<Uint32Array> {
  const { file } = px;
  const layer = file.layers[layerIndex]!;
  const out = new Uint32Array(width * height);
  const palette = file.frames[frame]?.palette ?? file.frames[0]!.palette;
  // The fill belongs to the layer's own place, not to its cels shown at another z-index.
  if (isBackground(layer) && file.header.depth === 8 && (z === 0 || z === null)) {
    const fill = palette[file.header.transparentIndex] ?? 0;
    // Only the source canvas is filled; area added by a resize stays empty.
    const x0 = Math.max(0, dx), y0 = Math.max(0, dy);
    const x1 = Math.min(width, dx + file.header.width), y1 = Math.min(height, dy + file.header.height);
    for (let y = y0; y < y1; y++) out.fill(fill, y * width + x0, y * width + x1);
  }
  const cel = resolveCel(file, layerIndex, frame);
  if (cel && (z === null || celShownAt(file, layerIndex, frame, z))) await drawCel(px, layer, cel, frame, out, width, height, dx, dy, cel.opacity);
  return out;
}

/** Leaf layers (image and tilemap) below `group`, in order, or every layer of the file when `group` is -1. */
function planItems(file: AseFile, group: number, frame: number, compose: boolean): Array<{ index: number; order: number; z: number }> {
  const items: Array<{ index: number; order: number; z: number }> = [];
  let order = 0;
  const add = (i: number) => {
    order++;
    const l = file.layers[i]!;
    if (l.type === LAYER_TYPE.group && !compose) for (const c of l.children) add(c);
    else items.push({ index: i, order, z: file.cels.get(celKey(i, frame))?.z ?? 0 });
  };
  for (const i of group < 0 ? file.layers.filter((l) => l.parent < 0).map((l) => l.index) : file.layers[group]!.children) add(i);
  if (items.some((it) => it.z)) {
    for (const it of items) it.order += it.z;
    items.sort((a, b) => a.order - b.order || a.z - b.z);
  }
  return items;
}

/**
 * Renders the children of a group into a transparent canvas the way Aseprite
 * composes a group separately (header flag 2): each child with its own blend
 * mode and opacity, nested groups composed the same way.
 */
export async function renderGroup(px: SourcePixels, group: number, frame: number, width: number, height: number, dx = 0, dy = 0): Promise<Uint32Array> {
  const { file } = px;
  const out = new Uint32Array(width * height);
  for (const item of planItems(file, group, frame, true)) {
    const l = file.layers[item.index]!;
    if (!ownVisible(l) || isReference(l)) continue;
    const op = layerOpacity(file, l);
    const blend = layerBlend(file, l);
    if (l.type === LAYER_TYPE.group) {
      const sub = await renderGroup(px, l.index, frame, width, height, dx, dy);
      const fn = BLEND_FUNCTIONS[blend] ?? blendNormal;
      for (let i = 0; i < out.length; i++) if (sub[i]) out[i] = fn(out[i]!, sub[i]!, op);
      continue;
    }
    const cel = resolveCel(file, l.index, frame);
    if (cel) await drawCel(px, l, cel, frame, out, width, height, dx, dy, mul(cel.opacity, op), blend);
  }
  return out;
}

/** Whether a composed group renders differently from its children drawn straight onto the canvas. */
export function needsIsolation(file: AseFile, group: number): boolean {
  if (!(file.header.flags & HEADER_FLAG.composeGroups)) return false;
  const g = file.layers[group]!;
  if (layerOpacity(file, g) < 255 || layerBlend(file, g) !== "normal") return true;
  const walk = (i: number): boolean => file.layers[i]!.children.some((c) => {
    const l = file.layers[c]!;
    if (l.type === LAYER_TYPE.group) return layerOpacity(file, l) < 255 || layerBlend(file, l) !== "normal" || walk(c);
    if (layerBlend(file, l) !== "normal") return true;
    for (let f = 0; f < file.frames.length; f++) if (file.cels.get(celKey(c, f))?.z) return true;
    return false;
  });
  return walk(group);
}
