/*!
 * Aseprite (.ase/.aseprite) file parser. The format follows Aseprite's published
 * specification (docs/ase-file-specs.md) and its MIT-licensed decoder
 * (src/dio/aseprite_decoder.cpp), Copyright (c) 2018-2026 Igara Studio S.A.,
 * Copyright (c) 2001-2018 David Capello. See THIRD_PARTY_NOTICES.md.
 *
 * Parsing only indexes the file: every chunk keeps its byte range, so the
 * writer can copy what Pixiful does not edit. Pixels are inflated later.
 */
import { AsepriteFormatError } from "./errors.js";
import { keyed } from "../../index.js";

export const MAGIC = 0xa5e0;
export const FRAME_MAGIC = 0xf1fa;

export const CHUNK = {
  oldPalette: 0x0004,
  oldPalette64: 0x000b, // 11: the spec says 0x0011, Aseprite reads 11
  layer: 0x2004,
  cel: 0x2005,
  celExtra: 0x2006,
  colorProfile: 0x2007,
  externalFiles: 0x2008,
  mask: 0x2016,
  path: 0x2017,
  tags: 0x2018,
  palette: 0x2019,
  userData: 0x2020,
  slice: 0x2022,
  tileset: 0x2023,
} as const;

export const HEADER_FLAG = { layerOpacity: 1, composeGroups: 2, layerUuid: 4 } as const;
export const LAYER_FLAG = { visible: 1, editable: 2, lockMove: 4, background: 8, preferLinked: 16, collapsed: 32, reference: 64 } as const;
export const LAYER_TYPE = { image: 0, group: 1, tilemap: 2 } as const;
export const CEL_TYPE = { raw: 0, linked: 1, compressed: 2, tilemap: 3 } as const;

/** Byte range of a whole chunk (its 6-byte header included). */
export interface Range {
  readonly start: number;
  readonly end: number;
}

/** A chunk with the user-data and cel-extra chunks that follow it (they attach to it). */
export interface ChunkGroup {
  readonly main: Range;
  readonly extras: Range[];
}

export interface AseHeader {
  frames: number;
  width: number;
  height: number;
  depth: 8 | 16 | 32;
  flags: number;
  speed: number;
  transparentIndex: number;
  ncolors: number;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
}

export interface AseLayer {
  readonly index: number;
  readonly group: ChunkGroup;
  readonly flags: number;
  readonly type: number;
  readonly level: number;
  /** As stored (only meaningful for image layers, or groups when groups are composed). */
  readonly blend: number;
  readonly opacity: number;
  readonly name: string;
  readonly tileset: number;
  /** Byte offset of the layer UUID inside the file, or -1. */
  readonly uuidAt: number;
  /** Index of the parent group, or -1 at the root. */
  parent: number;
  readonly children: number[];
}

export interface AseCel {
  readonly layer: number;
  readonly frame: number;
  readonly group: ChunkGroup;
  readonly x: number;
  readonly y: number;
  readonly opacity: number;
  readonly type: number;
  readonly z: number;
  readonly w: number;
  readonly h: number;
  /** Pixel or tile payload (compressed for types 2 and 3). */
  readonly data: Range;
  /** Everything after the common cel fields (size, masks and payload), copied when the cel is written again. */
  readonly body: Range;
  /** Frame a linked cel points to (type 1), else -1. */
  readonly link: number;
  /** For a linked cel, the cel holding its pixels. */
  readonly root?: AseCel;
  readonly tileMasks?: { id: number; x: number; y: number; d: number };
}

export interface AseTileset {
  readonly id: number;
  readonly flags: number;
  readonly count: number;
  readonly tw: number;
  readonly th: number;
  readonly group: ChunkGroup;
  /** Compressed tile images, when the tiles are stored in this file. */
  readonly data: Range | null;
}

export interface AseTag {
  readonly from: number;
  readonly to: number;
  /** Byte offset of the tag's from/to WORDs. */
  readonly at: number;
}

export interface AseSliceKey {
  readonly frame: number;
  /** Byte offset of the key (its frame DWORD, then x and y LONGs). */
  readonly at: number;
}

export interface AseSlice {
  readonly group: ChunkGroup;
  readonly keys: AseSliceKey[];
}

export interface AseFrame {
  readonly duration: number;
  /** Duration field as stored (0 means "use the header speed"). */
  readonly rawDuration: number;
  /** The palette in effect for this frame (straight RGBA colors). */
  readonly palette: Uint32Array;
  /** Palette chunks in this frame. */
  readonly paletteGroups: ChunkGroup[];
}

export interface AseFile {
  readonly bytes: Uint8Array;
  readonly header: AseHeader;
  readonly layers: AseLayer[];
  readonly frames: AseFrame[];
  /** Cels by `layer/frame`. */
  readonly cels: Map<string, AseCel>;
  readonly tilesets: Map<number, AseTileset>;
  readonly tilesetGroups: ChunkGroup[];
  readonly tags: AseTag[];
  readonly tagsGroup: ChunkGroup | null;
  readonly slices: AseSlice[];
  readonly colorProfile: ChunkGroup | null;
  readonly externalFiles: ChunkGroup | null;
  /** User data of the sprite itself (frame 0, after the palette). */
  readonly spriteUserData: Range[];
}

/** Largest structures accepted while parsing untrusted files. */
export const LIMITS = { frames: 4096, layers: 1024, chunksPerFrame: 1 << 20, tags: 4096, sliceKeys: 1 << 16, paletteSize: 65536, celPixels: 1 << 26, tilesetPixels: 1 << 26, paletteEntries: 1 << 22 };

export const celKey = (layer: number, frame: number) => `${layer}/${frame}`;

export function isAseprite(bytes: Uint8Array): boolean {
  return bytes.length >= 128 && bytes[4] === (MAGIC & 255) && bytes[5] === MAGIC >> 8;
}

/** Throws the error for a file that cannot be opened, with the catalog message of its sentence (see `Keyed`). */
const fail = (msg: string, key: string, vars?: Readonly<Record<string, unknown>>): never => {
  throw keyed(new AsepriteFormatError(msg), key, vars);
};

class Cursor {
  private readonly view: DataView;
  constructor(readonly bytes: Uint8Array, public pos: number, public end: number) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  need(n: number): void {
    if (this.pos + n > this.end) fail("This Aseprite file is damaged (a chunk ends early).", "error.aseprite.chunkEndsEarly");
  }
  u8(): number {
    this.need(1);
    return this.view.getUint8(this.pos++);
  }
  u16(): number {
    this.need(2);
    const v = this.view.getUint16(this.pos, true);
    this.pos += 2;
    return v;
  }
  i16(): number {
    this.need(2);
    const v = this.view.getInt16(this.pos, true);
    this.pos += 2;
    return v;
  }
  u32(): number {
    this.need(4);
    const v = this.view.getUint32(this.pos, true);
    this.pos += 4;
    return v;
  }
  i32(): number {
    this.need(4);
    const v = this.view.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }
  skip(n: number): void {
    this.need(n);
    this.pos += n;
  }
  string(): string {
    const n = this.u16();
    this.need(n);
    const s = new TextDecoder().decode(this.bytes.subarray(this.pos, this.pos + n));
    this.pos += n;
    return s;
  }
}

const rgba = (r: number, g: number, b: number, a: number) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
const six = (v: number) => ((v & 63) << 2) | ((v & 63) >> 4);

export function parseAseprite(bytes: Uint8Array): AseFile {
  if (!isAseprite(bytes)) fail("This is not an Aseprite file.", "error.aseprite.notAseprite");
  const head = new Cursor(bytes, 0, 128);
  head.u32(); // file size (ignored: some writers get it wrong; the frames are bounded by the data)
  head.u16();
  const frameCount = head.u16();
  const width = head.u16();
  const height = head.u16();
  const depth = head.u16();
  const flags = head.u32();
  const speed = head.u16();
  head.skip(8);
  const transparentIndex = head.u8();
  head.skip(3);
  let ncolors = head.u16();
  if (ncolors === 0) ncolors = 256;
  head.skip(2); // pixel ratio
  const gridX = head.i16();
  const gridY = head.i16();
  const gridW = head.u16();
  const gridH = head.u16();
  if (depth !== 8 && depth !== 16 && depth !== 32) fail(`This Aseprite file uses an unknown color depth (${depth} bits).`, "error.aseprite.depth", { count: depth });
  if (width < 1 || height < 1) fail("This Aseprite file has an empty canvas.", "error.aseprite.emptyCanvas");
  if (frameCount < 1) fail("This Aseprite file has no frames.", "error.aseprite.noFrames");
  if (frameCount > LIMITS.frames) fail(`This Aseprite file has more than ${LIMITS.frames} frames.`, "error.aseprite.tooManyFrames", { count: LIMITS.frames });
  const header: AseHeader = { frames: frameCount, width, height, depth: depth as 8 | 16 | 32, flags, speed, transparentIndex, ncolors, gridX, gridY, gridW, gridH };

  const layers: AseLayer[] = [];
  const frames: AseFrame[] = [];
  const cels = new Map<string, AseCel>();
  const tilesets = new Map<number, AseTileset>();
  const tilesetGroups: ChunkGroup[] = [];
  const tags: AseTag[] = [];
  let tagsGroup: ChunkGroup | null = null;
  const slices: AseSlice[] = [];
  let colorProfile: ChunkGroup | null = null;
  let externalFiles: ChunkGroup | null = null;
  const spriteUserData: Range[] = [];

  let palette = new Uint32Array(Math.min(ncolors, LIMITS.paletteSize));
  for (let i = 0; i < palette.length; i++) palette[i] = rgba(0, 0, 0, 255);
  let ignoreOldPalette = false;
  let paletteEntries = 0; // across frames: each palette chunk keeps its own copy
  let level = 0;
  let previous = -1;

  let pos = 128;
  for (let f = 0; f < frameCount; f++) {
    if (pos + 16 > bytes.length) fail("This Aseprite file is damaged (it ends before its last frame).", "error.aseprite.endsEarly");
    const fh = new Cursor(bytes, pos, pos + 16);
    const frameSize = fh.u32();
    if (fh.u16() !== FRAME_MAGIC) fail("This Aseprite file is damaged (a frame header is invalid).", "error.aseprite.frameHeader");
    const oldCount = fh.u16();
    const rawDuration = fh.u16();
    fh.skip(2);
    const newCount = fh.u32();
    const chunkCount = newCount === 0 ? oldCount : newCount;
    const frameEnd = pos + frameSize;
    if (frameSize < 16 || frameEnd > bytes.length) fail("This Aseprite file is damaged (a frame is larger than the file).", "error.aseprite.frameTooLarge");
    if (chunkCount > LIMITS.chunksPerFrame) fail("This Aseprite file is damaged (too many chunks).", "error.aseprite.tooManyChunks");

    const paletteGroups: ChunkGroup[] = [];
    let owner: ChunkGroup | null = null; // the chunk later user data attaches to
    let afterPalette = false;
    let c = pos + 16;
    for (let k = 0; k < chunkCount && c < frameEnd; k++) {
      if (c + 6 > frameEnd) fail("This Aseprite file is damaged (a chunk header is cut off).", "error.aseprite.chunkHeader");
      const ch = new Cursor(bytes, c, frameEnd);
      const size = ch.u32();
      const type = ch.u16();
      if (size < 6 || c + size > frameEnd) fail("This Aseprite file is damaged (a chunk is larger than its frame).", "error.aseprite.chunkTooLarge");
      const range: Range = { start: c, end: c + size };
      const body = new Cursor(bytes, c + 6, c + size);
      const group = (): ChunkGroup => ({ main: range, extras: [] });

      if (type === CHUNK.userData || type === CHUNK.celExtra) {
        if (owner) owner.extras.push(range);
        else if (f === 0 && afterPalette && type === CHUNK.userData) spriteUserData.push(range);
      } else {
        owner = null;
        afterPalette = false;
        switch (type) {
          case CHUNK.oldPalette:
          case CHUNK.oldPalette64: {
            const g = group();
            paletteGroups.push(g);
            if (f === 0) afterPalette = true;
            if (ignoreOldPalette) break;
            let grown = palette;
            const packets = body.u16();
            let skip = 0;
            for (let p = 0; p < packets; p++) {
              skip += body.u8();
              let n = body.u8();
              if (!n) n = 256;
              // Old chunks describe at most 256 colors (Aseprite writes them only then).
              if (skip + n > Math.max(256, palette.length)) fail("This Aseprite file is damaged (its palette is invalid).", "error.aseprite.palette");
              if (grown === palette) grown = palette.slice();
              if (grown.length < skip + n) {
                const bigger = new Uint32Array(skip + n);
                bigger.set(grown);
                for (let i = grown.length; i < bigger.length; i++) bigger[i] = rgba(0, 0, 0, 255);
                grown = bigger;
              }
              for (let i = skip; i < skip + n; i++) {
                const r = body.u8(), gg = body.u8(), b = body.u8();
                grown[i] = type === CHUNK.oldPalette ? rgba(r, gg, b, 255) : rgba(six(r), six(gg), six(b), 255);
              }
            }
            if (grown !== palette && (paletteEntries += grown.length) > LIMITS.paletteEntries) fail("This Aseprite file has too many palette colors.", "error.aseprite.tooManyColors");
            palette = grown;
            break;
          }
          case CHUNK.palette: {
            const g = group();
            paletteGroups.push(g);
            if (f === 0) afterPalette = true;
            ignoreOldPalette = true;
            const newSize = body.u32();
            const from = body.u32();
            const to = body.u32();
            body.skip(8);
            if (newSize > LIMITS.paletteSize || to < from || to >= Math.max(newSize, palette.length)) fail("This Aseprite file is damaged (its palette is invalid).", "error.aseprite.palette");
            paletteEntries += newSize;
            if (paletteEntries > LIMITS.paletteEntries) fail("This Aseprite file has too many palette colors.", "error.aseprite.tooManyColors");
            const next = new Uint32Array(newSize);
            next.set(palette.subarray(0, newSize));
            for (let i = palette.length; i < newSize; i++) next[i] = rgba(0, 0, 0, 255);
            for (let i = from; i <= to; i++) {
              const entryFlags = body.u16();
              const r = body.u8(), gg = body.u8(), b = body.u8(), a = body.u8();
              if (i < newSize) next[i] = rgba(r, gg, b, a);
              if (entryFlags & 1) body.string();
            }
            palette = next;
            break;
          }
          case CHUNK.layer: {
            if (layers.length >= LIMITS.layers) fail(`This Aseprite file has more than ${LIMITS.layers} layers.`, "error.aseprite.tooManyLayers", { count: LIMITS.layers });
            const lflags = body.u16();
            const ltype = body.u16();
            const lvl = body.u16();
            body.skip(4);
            const blend = body.u16();
            const opacity = body.u8();
            body.skip(3);
            const name = body.string();
            const tileset = ltype === LAYER_TYPE.tilemap ? body.u32() : -1;
            let uuidAt = -1;
            if (flags & HEADER_FLAG.layerUuid) {
              uuidAt = body.pos;
              body.skip(16);
            }
            if (ltype !== LAYER_TYPE.image && ltype !== LAYER_TYPE.group && ltype !== LAYER_TYPE.tilemap) fail(`This Aseprite file has a layer of an unknown kind (${ltype}).`, "error.aseprite.layerKind", { kind: ltype });
            const g = group();
            const layer: AseLayer = { index: layers.length, group: g, flags: lflags, type: ltype, level: lvl, blend, opacity, name, tileset, uuidAt, parent: -1, children: [] };
            // Child levels describe the tree relative to the previous layer (spec NOTE.1).
            if (previous >= 0) {
              const prev = layers[previous]!;
              let parent: number;
              if (lvl === level) parent = prev.parent;
              else if (lvl > level) parent = prev.type === LAYER_TYPE.group ? prev.index : prev.parent;
              else {
                parent = prev.parent;
                for (let up = level - lvl; up > 0 && parent >= 0; up--) parent = layers[parent]!.parent;
              }
              layer.parent = parent;
            }
            if (layer.parent >= 0) layers[layer.parent]!.children.push(layer.index);
            layers.push(layer);
            previous = layer.index;
            level = lvl;
            owner = g;
            break;
          }
          case CHUNK.cel: {
            const fieldsEnd = c + 6 + 16;
            const li = body.u16();
            const x = body.i16();
            const y = body.i16();
            const opacity = body.u8();
            const ctype = body.u16();
            const z = body.i16();
            body.skip(5);
            const layer = layers[li];
            const g = group();
            owner = g;
            if (!layer || layer.type === LAYER_TYPE.group) break; // Aseprite skips such cels too
            let w = 0, h = 0, link = -1;
            let tileMasks: AseCel["tileMasks"];
            if (ctype === CEL_TYPE.linked) link = body.u16();
            else if (ctype === CEL_TYPE.raw || ctype === CEL_TYPE.compressed) {
              w = body.u16();
              h = body.u16();
            } else if (ctype === CEL_TYPE.tilemap) {
              w = body.u16();
              h = body.u16();
              const bits = body.u16();
              const id = body.u32(), xm = body.u32(), ym = body.u32(), dm = body.u32();
              body.skip(10);
              if (bits !== 32) break; // Aseprite supports 32-bit tiles only
              tileMasks = { id, x: xm, y: ym, d: dm };
            } else break; // unknown cel kind: skipped like Aseprite
            if (ctype !== CEL_TYPE.linked && (w < 1 || h < 1)) break;
            if (ctype !== CEL_TYPE.linked && w * h > LIMITS.celPixels) fail("This Aseprite file has a cel that is too large.", "error.aseprite.celTooLarge");
            // Aseprite links only to a cel it has already read (an earlier frame of the same layer); others are dropped.
            let root: AseCel | undefined;
            if (ctype === CEL_TYPE.linked) {
              const target = link < f ? cels.get(celKey(li, link)) : undefined;
              if (!target) break;
              root = target.root ?? target;
            }
            cels.set(celKey(li, f), { layer: li, frame: f, group: g, x, y, opacity, type: ctype, z, w, h, data: { start: body.pos, end: range.end }, body: { start: fieldsEnd, end: range.end }, link, tileMasks, root });
            break;
          }
          case CHUNK.colorProfile:
            if (f === 0) colorProfile = owner = group();
            break;
          case CHUNK.externalFiles:
            if (f === 0) externalFiles = owner = group();
            break;
          case CHUNK.tags: {
            if (f !== 0) break;
            const n = body.u16();
            if (n > LIMITS.tags) fail("This Aseprite file has too many tags.", "error.aseprite.tooManyTags");
            body.skip(8);
            for (let t = 0; t < n; t++) {
              const at = body.pos;
              const from = body.u16();
              const to = body.u16();
              body.skip(1 + 2 + 6 + 3 + 1);
              body.string();
              tags.push({ from, to, at });
            }
            tagsGroup = owner = group();
            break;
          }
          case CHUNK.slice: {
            if (f !== 0) break;
            const n = body.u32();
            const sflags = body.u32();
            body.skip(4);
            body.string();
            if (n > LIMITS.sliceKeys) fail("This Aseprite file has too many slice keys.", "error.aseprite.tooManySliceKeys");
            const keys: AseSliceKey[] = [];
            for (let i = 0; i < n; i++) {
              const at = body.pos;
              keys.push({ frame: body.u32(), at });
              body.skip(16 + (sflags & 1 ? 16 : 0) + (sflags & 2 ? 8 : 0));
            }
            const g = group();
            slices.push({ group: g, keys });
            owner = g;
            break;
          }
          case CHUNK.tileset: {
            if (f !== 0) break;
            const id = body.u32();
            const tflags = body.u32();
            const count = body.u32();
            const tw = body.u16();
            const th = body.u16();
            body.skip(2 + 14);
            body.string();
            if (tflags & 1) body.skip(8);
            let data: Range | null = null;
            if (tflags & 2) {
              const len = body.u32();
              body.need(len);
              data = { start: body.pos, end: body.pos + len };
            }
            const g = group();
            if (count > 1 << 20 || tw < 1 || th < 1 || tw * th * count > LIMITS.tilesetPixels) fail("This Aseprite file has a tileset that is too large.", "error.aseprite.tilesetTooLarge");
            tilesets.set(id, { id, flags: tflags, count, tw, th, group: g, data });
            tilesetGroups.push(g);
            owner = g;
            break;
          }
          default:
            // Deprecated or unknown chunks are skipped by size, so newer files still open.
            break;
        }
      }
      c += size;
    }
    frames.push({ duration: rawDuration || speed || 100, rawDuration, palette, paletteGroups });
    pos = frameEnd;
  }
  if (!layers.length) fail("This Aseprite file has no layers.", "error.aseprite.noLayers");
  return { bytes, header, layers, frames, cels, tilesets, tilesetGroups, tags, tagsGroup, slices, colorProfile, externalFiles, spriteUserData };
}

/** Resolves a linked cel to the cel holding its pixels (Aseprite links point to an earlier frame of the same layer). */
export function resolveCel(file: AseFile, layer: number, frame: number): AseCel | undefined {
  const cel = file.cels.get(celKey(layer, frame));
  if (!cel || cel.type !== CEL_TYPE.linked) return cel;
  // An old beta wrote links with their own position or opacity; Aseprite copies those.
  return { ...cel.root!, x: cel.x, y: cel.y, opacity: cel.opacity, z: cel.z, frame: cel.frame };
}
