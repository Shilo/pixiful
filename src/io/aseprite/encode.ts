/*!
 * Writes a Pixiful document as an Aseprite file, following the chunk layout of
 * Aseprite's MIT-licensed encoder (src/dio/aseprite_encoder.cpp, Copyright (c)
 * 2018-2026 Igara Studio S.A., Copyright (c) 2001-2018 David Capello).
 *
 * A document opened from an Aseprite file keeps that file (`doc.origin`). Saving
 * re-reads it and copies, byte for byte, everything Pixiful did not change:
 * cels whose pixels still match, groups, tags, slices, tilesets, user data and
 * the color profile. Only edited cels are encoded again.
 */
import type { PixelBuffer } from "../../core/buffer.js";
import type { Color } from "../../core/color.js";
import type { Frame, Layer, PixelDocument, SourceRef } from "../../core/document.js";
import { BLEND_MODES } from "../../core/document.js";
import { MAX_PALETTE, clampDuration, itemLayer, itemRaster, loadedVisible, sourceItems } from "./decode.js";
import {
  CEL_TYPE, CHUNK, FRAME_MAGIC, HEADER_FLAG, LAYER_FLAG, LAYER_TYPE, MAGIC, celKey, parseAseprite, resolveCel,
  type AseCel, type AseFile, type AseLayer, type ChunkGroup, type Range,
} from "./reader.js";
import { SourcePixels, blendName, celShownAt, isBackground, ownVisible, renderGroup } from "./render.js";
import { yieldToEventLoop } from "../../core/codec.js";
import { lanes, type Lanes } from "../../core/codec-offload.js";
import { LARGE_CEL_BYTES, deflate, deflateLarge } from "./zlib.js";

class Out {
  buf = new Uint8Array(1 << 16);
  len = 0;
  private view = new DataView(this.buf.buffer);
  private room(n: number): void {
    if (this.len + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.len + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }
  u8(v: number): void {
    this.room(1);
    this.buf[this.len++] = v & 255;
  }
  u16(v: number): void {
    this.room(2);
    this.view.setUint16(this.len, v & 0xffff, true);
    this.len += 2;
  }
  u32(v: number): void {
    this.room(4);
    this.view.setUint32(this.len, v >>> 0, true);
    this.len += 4;
  }
  zeros(n: number): void {
    this.room(n);
    this.buf.fill(0, this.len, this.len + n);
    this.len += n;
  }
  bytes(b: Uint8Array): void {
    this.room(b.length);
    this.buf.set(b, this.len);
    this.len += b.length;
  }
  string(s: string): void {
    let b = new TextEncoder().encode(s);
    if (b.length > 0xffff) b = b.subarray(0, 0xffff);
    this.u16(b.length);
    this.bytes(b);
  }
  setU16(at: number, v: number): void {
    this.view.setUint16(at, v & 0xffff, true);
  }
  setU32(at: number, v: number): void {
    this.view.setUint32(at, v >>> 0, true);
  }
  result(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

/** A chunk being built: its body is written to `out`, the header is patched by `end()`. */
class FrameWriter {
  chunks = 0;
  constructor(private out: Out) {}
  begin(type: number): number {
    const at = this.out.len;
    this.out.u32(0);
    this.out.u16(type);
    return at;
  }
  end(at: number): void {
    this.out.setU32(at, this.out.len - at);
    this.chunks++;
  }
  copy(bytes: Uint8Array, r: Range): void {
    this.out.bytes(bytes.subarray(r.start, r.end));
    this.chunks++;
  }
  copyGroup(bytes: Uint8Array, g: ChunkGroup, extras = true): void {
    this.copy(bytes, g.main);
    if (extras) for (const e of g.extras) this.copy(bytes, e);
  }
  /** Copies a cel's extra chunks; precise bounds (cel extra) move with the canvas like the cel. */
  copyCelExtras(bytes: Uint8Array, g: ChunkGroup, dx: number, dy: number): void {
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    for (const e of g.extras) {
      const at = this.out.len;
      this.copy(bytes, e);
      if ((dx || dy) && view.getUint16(e.start + 4, true) === CHUNK.celExtra && e.end - e.start >= 18 && view.getUint32(e.start + 6, true) & 1) {
        // FIXED 16.16 x and y follow the flags.
        this.out.setU32(at + 10, view.getInt32(e.start + 10, true) + dx * 65536);
        this.out.setU32(at + 14, view.getInt32(e.start + 14, true) + dy * 65536);
      }
    }
  }
  copyUserData(bytes: Uint8Array, g: ChunkGroup): void {
    for (const e of g.extras) if (new DataView(bytes.buffer, bytes.byteOffset).getUint16(e.start + 4, true) === CHUNK.userData) this.copy(bytes, e);
  }
}

const opaque = (c: number) => c >>> 24 === 255;
const sameImage = (a: Uint32Array, b: Uint32Array | undefined): boolean => {
  if (!b) return !a.some((c) => c >>> 24);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && (a[i]! >>> 24 || b[i]! >>> 24)) return false;
  return true;
};
const isEmpty = (b: PixelBuffer | undefined) => !b || !b.data.some((c) => c >>> 24);
const randomUuid = () => {
  const u = new Uint8Array(16);
  crypto.getRandomValues(u);
  return u;
};

/** How one output cel is written. */
type CelPlan =
  | { kind: "source"; raw: AseCel; data: AseCel; z: number; layer: AseLayer; part: Layer }
  | { kind: "pixels"; buffer: PixelBuffer; z: number; userData: ChunkGroup | null; part?: Layer; hint?: { cel: AseCel; layer: AseLayer } };

interface LayerRecord {
  kind: "group" | "leaf";
  level: number;
  /** Source layer whose chunk is the template (and whose user data is kept). */
  source: AseLayer | null;
  /** Pixiful layer shown for this record (leaves outside copied group subtrees). */
  pix: Layer | null;
  name: string;
  flags: number;
  type: number;
  blend: number;
  opacity: number;
  tileset: number;
  uuid: Uint8Array | null;
  /** Cels by output frame. */
  cels: Map<number, CelPlan>;
  parent: LayerRecord | null;
  /** Pixiful visibility differs from what was loaded (forces the flags to follow Pixiful). */
  changedVisibility: boolean;
}

export async function encodeAseprite(doc: PixelDocument): Promise<Uint8Array> {
  // Large cels go to the shared worker pool a few at a time, so an autosave's project cels are not
  // queued behind a whole sprite; when the save fails, the cels not yet started never start.
  const queue = lanes();
  try {
    return await encodeWith(doc, queue);
  } catch (e) {
    queue.cancel();
    throw e;
  }
}

async function encodeWith(doc: PixelDocument, queue: Lanes): Promise<Uint8Array> {
  let file: AseFile | null = null;
  if (doc.origin?.format === "aseprite") {
    try {
      file = parseAseprite(doc.origin.bytes);
    } catch {
      file = null; // a damaged origin only costs what it would have preserved
    }
  }
  const W = doc.width, H = doc.height;
  const dx = doc.origin?.dx ?? 0, dy = doc.origin?.dy ?? 0;
  const px = file ? new SourcePixels(file) : null;

  // ------------------------------------------------------------ validate origins
  const validRef = (r: SourceRef | undefined): r is SourceRef => {
    if (!file || !r) return false;
    const l = file.layers[r.index];
    if (!l) return false;
    return r.baked ? l.type === LAYER_TYPE.group : l.type !== LAYER_TYPE.group;
  };
  const refOf = (l: Layer) => (validRef(l.origin) ? l.origin : undefined);
  const frameRef = (f: Frame) => (file && f.origin && f.origin.index < file.frames.length ? f.origin.index : -1);
  const frames = doc.frames;
  const srcFrame = frames.map(frameRef);

  // ------------------------------------------------------------ output entries (bottom to top)
  type Entry = { main: Layer; ref: SourceRef | undefined; parts: Array<{ layer: Layer; z: number; ref: SourceRef | undefined }>; chain: number[] } | { empty: number; chain: number[] };
  const ancestors = (index: number): number[] => {
    const chain: number[] = [];
    for (let p = file!.layers[index]!.parent; p >= 0; p = file!.layers[p]!.parent) chain.unshift(p);
    return chain;
  };

  // Split z-layers go back into their layer. While the layers are exactly the ones opened, every
  // cel keeps its z. Otherwise Aseprite draws a cel at (layer index + z), so a merged part's z is
  // recomputed from where its layer now sits; with composed groups that index counts only root
  // items, so parts stay separate layers there.
  let exact = false;
  if (file) {
    const keyOf = (r: SourceRef) => `${r.index}:${r.z ?? 0}:${r.baked ? 1 : 0}`;
    const expected = sourceItems(file).map((it) => keyOf(it.ref));
    const current = doc.layers.map((l) => { const r = refOf(l); return r ? keyOf(r) : "new"; });
    exact = current.length === expected.length && current.every((k, i) => k === expected[i]);
  }
  // Aseprite draws a Background before every other layer, and stored z-indexes rely on that, so whether
  // each opened Background keeps its flag (bottom root layer, full opacity, normal blend, and colors
  // an indexed Background can hold) is decided before anything is merged.
  // The translucent palette colors an indexed Background can show (over a clear transparent entry).
  let clearColors: Set<number> | null = null;
  if (file?.header.depth === 8) {
    clearColors = new Set();
    for (const pal of new Set<ArrayLike<number>>([doc.palette, ...file.frames.map((f) => f.palette)])) {
      for (let i = 0; i < pal.length; i++) {
        const c = pal[i]!;
        if (c >>> 24 === 255) continue;
        clearColors.add(c);
      }
    }
  }
  // Frames where the bottom layer still shows its opened Background cel as it was (copied as stored),
  // on the same canvas: Aseprite fills the whole canvas, also an area a resize added.
  const bgAsOpened = new Set<Frame>();
  const bottomRef = doc.layers[0] ? refOf(doc.layers[0]) : undefined;
  const sameCanvas = !!file && W === file.header.width && H === file.header.height && !dx && !dy;
  if (clearColors && sameCanvas && bottomRef && !bottomRef.baked && !bottomRef.z && isBackground(file!.layers[bottomRef.index]!)) {
    for (const [fo, f] of frames.entries()) {
      const sf = srcFrame[fo]!;
      if (sf >= 0 && sameImage(await itemRaster(px!, bottomRef, sf, W, H, dx, dy), doc.peekCel(doc.layers[0]!.id, f.id)?.data)) bgAsOpened.add(f);
    }
  }
  const keepsBackground = (l: Layer | null): boolean => {
    const r = l ? refOf(l) : undefined;
    const src = r && !r.baked && !r.z ? file!.layers[r.index]! : null;
    // Aseprite draws a Background's pixels as they are. An indexed one is drawn over its transparent
    // entry's color, also in frames without a cel, and can only hold palette colors.
    const fill = (doc.palette[file!.header.transparentIndex] ?? 0) >>> 0;
    const fits = (c: number) => opaque(c) || (fill >>> 24 ? c === fill : !(c >>> 24) || clearColors!.has(c));
    return !!src && isBackground(src) && src.parent < 0 && l === doc.layers[0] && l.opacity === 1 && (l.blend ?? "normal") === "normal" &&
      (!clearColors || frames.every((f) => {
        if (bgAsOpened.has(f)) return true;
        const b = doc.peekCel(l.id, f.id);
        return b ? b.data.every(fits) : fits(0);
      }));
  };
  const sameLook = (a: Layer, b: Layer) => a.visible === b.visible && a.opacity === b.opacity && (a.blend ?? "normal") === (b.blend ?? "normal") && a.locked === b.locked;
  const bySource = new Map<number, Layer[]>();
  for (const l of file ? doc.layers : []) {
    const r = refOf(l);
    if (r && !r.baked) bySource.set(r.index, [...(bySource.get(r.index) ?? []), l]);
  }
  const mergeParts = (zKept: boolean) => {
    const canMerge = zKept || (!!file && !(file.header.flags & HEADER_FLAG.composeGroups));
    const merged = new Set<Layer>();
    const partsOf = new Map<Layer, Array<{ layer: Layer; z: number; ref: SourceRef | undefined }>>();
    for (const group of bySource.values()) {
      const main = group.find((l) => !l.origin!.z) ?? group[0]!;
      // A layer split by z-index keeps its z only where the order around it is the one we opened.
      const parts = [{ layer: main, z: zKept ? main.origin!.z ?? 0 : 0, ref: main.origin }];
      const used = new Set(frames.filter((f) => !isEmpty(doc.peekCel(main.id, f.id))).map((f) => f.id));
      for (const l of group) {
        if (l === main || !canMerge || !l.origin!.z || !sameLook(l, main)) continue;
        // A recomputed z is measured from the layer below, which must be written as its own layer.
        const below = doc.layers[doc.layers.indexOf(l) - 1];
        if (!zKept && below && refOf(below)?.z) continue;
        const mine = frames.filter((f) => !isEmpty(doc.peekCel(l.id, f.id))).map((f) => f.id);
        if (mine.some((id) => used.has(id))) continue;
        for (const id of mine) used.add(id);
        parts.push({ layer: l, z: zKept ? l.origin!.z : 0, ref: l.origin });
        merged.add(l);
      }
      partsOf.set(main, parts);
    }
    return { merged, partsOf };
  };
  let zKept = exact && doc.layers.every((l) => {
    const r = refOf(l);
    return !r || r.baked || !!r.z || !isBackground(file!.layers[r.index]!) || keepsBackground(l);
  });
  let { merged, partsOf } = mergeParts(zKept);
  // Stored z-indexes count on every split part going back into its layer: a part written as a layer
  // of its own moves the layers above it, so then every z is recomputed.
  if (zKept && doc.layers.some((l) => refOf(l)?.z && !merged.has(l))) {
    zKept = false;
    ({ merged, partsOf } = mergeParts(false));
  }
  const entries: Entry[] = [];
  // A new layer joins only the groups shared by the opened layers below and above it.
  const aboveChain: number[][] = [];
  for (let i = doc.layers.length - 1, next: number[] = []; i >= 0; i--) {
    aboveChain[i] = next;
    const r = refOf(doc.layers[i]!);
    if (r && !merged.has(doc.layers[i]!)) next = ancestors(r.index);
  }
  const shared = (a: number[], b: number[]) => {
    let k = 0;
    while (k < a.length && k < b.length && a[k] === b[k]) k++;
    return a.slice(0, k);
  };
  let lastChain: number[] = [];
  for (const [i, l] of doc.layers.entries()) {
    if (merged.has(l)) continue;
    const ref = refOf(l);
    const chain = ref ? ancestors(ref.index) : shared(lastChain, aboveChain[i]!);
    entries.push({ main: l, ref, parts: partsOf.get(l) ?? [{ layer: l, z: 0, ref }], chain });
    lastChain = chain;
  }
  // Groups with no image layers at all have no Pixiful layer: keep them after their source neighbor.
  if (file) {
    for (const g of file.layers) {
      if (g.type !== LAYER_TYPE.group) continue;
      const hasLeaf = (i: number): boolean => file!.layers[i]!.children.some((c) => file!.layers[c]!.type !== LAYER_TYPE.group || hasLeaf(c));
      if (hasLeaf(g.index) || ancestors(g.index).some((a) => entries.some((e) => "main" in e && e.ref?.baked && e.ref.index === a))) continue;
      let at = 0;
      entries.forEach((e, n) => {
        const idx = "main" in e ? e.ref?.index : e.empty;
        if (idx !== undefined && idx < g.index) at = n + 1;
      });
      entries.splice(at, 0, { empty: g.index, chain: ancestors(g.index) });
    }
  }

  // ------------------------------------------------------------ layer records
  const records: LayerRecord[] = [];
  const usedUuids = new Set<number>();
  const withUuid = file ? (file.header.flags & HEADER_FLAG.layerUuid) !== 0 : false;
  const uuidFor = (src: AseLayer | null): Uint8Array | null => {
    if (!withUuid) return null;
    if (src && src.uuidAt >= 0 && !usedUuids.has(src.index)) {
      usedUuids.add(src.index);
      return file!.bytes.slice(src.uuidAt, src.uuidAt + 16);
    }
    return randomUuid();
  };
  const sourceRecord = (src: AseLayer, level: number, parent: LayerRecord | null): LayerRecord => ({
    kind: src.type === LAYER_TYPE.group ? "group" : "leaf",
    level, source: src, pix: null, name: src.name, flags: src.flags, type: src.type, blend: src.blend, opacity: src.opacity,
    tileset: src.tileset, uuid: uuidFor(src), cels: new Map(), parent, changedVisibility: false,
  });
  const stack: Array<{ index: number; record: LayerRecord }> = [];
  /** The record written for each Pixiful layer (the top record of a copied group). */
  const recordOf = new Map<Layer, LayerRecord>();
  for (const e of entries) {
    let k = 0;
    while (k < stack.length && k < e.chain.length && stack[k]!.index === e.chain[k]) k++;
    stack.length = k;
    for (; k < e.chain.length; k++) {
      const rec = sourceRecord(file!.layers[e.chain[k]!]!, k, stack[k - 1]?.record ?? null);
      records.push(rec);
      stack.push({ index: e.chain[k]!, record: rec });
    }
    const parent = stack[stack.length - 1]?.record ?? null;
    if (!("main" in e)) {
      const rec = sourceRecord(file!.layers[e.empty]!, stack.length, parent);
      records.push(rec);
      // An empty group inside it finds it as its parent.
      stack.push({ index: e.empty, record: rec });
      continue;
    }
    const { main, ref } = e;
    const src = ref ? file!.layers[ref.index]! : null;
    const loaded = ref ? itemLayer(file!, ref) : null;
    const blend = main.blend ?? "normal";
    // A stored blend value Pixiful draws as Normal (one Aseprite keeps for internal use) is written back
    // while the layer stays Normal; a Background's values are settled at the end, once it is known
    // whether it stays one.
    const keepStored = !!src && !!loaded && !isBackground(src);
    const rec: LayerRecord = {
      kind: "leaf", level: stack.length, source: src, pix: main,
      name: loaded && main.name === loaded.name ? src!.name : main.name,
      flags: src ? src.flags : LAYER_FLAG.visible | LAYER_FLAG.editable,
      type: src && src.type !== LAYER_TYPE.group ? src.type : LAYER_TYPE.image,
      blend: keepStored && blend === (loaded!.blend ?? "normal") && blendName(src!.blend) === blend ? src!.blend : Math.max(0, BLEND_MODES.indexOf(blend)),
      opacity: Math.round(main.opacity * 255),
      tileset: src ? src.tileset : -1,
      uuid: uuidFor(src && !ref?.baked ? src : null),
      cels: new Map(), parent,
      changedVisibility: !ref || main.visible !== loadedVisible(file!, ref),
    };
    // A composed group that still looks exactly as it was opened is written back as the whole group.
    if (ref?.baked && src && (await groupUnchanged(file!, px!, src, main, frames, srcFrame, W, H, dx, dy, doc))) {
      appendSubtree(file!, src, stack.length, parent, records, uuidFor, srcFrame);
      recordOf.set(main, records[records.length - 1]!);
      continue;
    }
    if (ref?.baked) {
      rec.type = LAYER_TYPE.image;
      rec.flags = src!.flags & ~LAYER_FLAG.background;
    }
    records.push(rec);
    recordOf.set(main, rec);
    // Cels of this record.
    for (let fo = 0; fo < frames.length; fo++) {
      const fr = frames[fo]!;
      // A stored cel that shows nothing (off the canvas) gives way to a merged part drawn in that frame.
      const drawn = e.parts.find((p) => !isEmpty(doc.peekCel(p.layer.id, fr.id)));
      for (const part of e.parts) {
        if (rec.cels.has(fo)) break;
        if (drawn && part !== drawn) continue;
        const buffer = doc.peekCel(part.layer.id, fr.id);
        const sf = srcFrame[fo]!;
        const raw = part.ref && !part.ref.baked && sf >= 0 ? file!.cels.get(celKey(part.ref.index, sf)) : undefined;
        const data = raw && celShownAt(file!, part.ref!.index, sf, part.ref!.z ?? 0) ? resolveCel(file!, part.ref!.index, sf) : undefined;
        if (data && raw) {
          const raster = await itemRaster(px!, part.ref!, sf, W, H, dx, dy);
          if (sameImage(raster, buffer?.data)) {
            // A Background's cels keep their stored z while nothing moves (Aseprite ignores it there).
            const z = zKept && isBackground(file!.layers[part.ref!.index]!) ? raw.z : part.z;
            rec.cels.set(fo, { kind: "source", raw, data, z, layer: file!.layers[part.ref!.index]!, part: part.layer });
            continue;
          }
        }
        // A frame without a stored cel that shows what it showed (an indexed Background's fill) stays without one.
        if (!raw && sf >= 0 && part.ref && !part.ref.baked && !isEmpty(buffer) && sameImage(await itemRaster(px!, part.ref, sf, W, H, dx, dy), buffer!.data)) continue;
        if (!isEmpty(buffer)) {
          rec.cels.set(fo, { kind: "pixels", buffer: buffer!, z: part.z, userData: data?.group ?? null, part: part.layer, ...(data ? { hint: { cel: data, layer: file!.layers[part.ref!.index]! } } : {}) });
        }
      }
    }
  }

  // ------------------------------------------------------------ layer kinds and flags
  /** Writes every stored cel of a layer from the pixels Pixiful shows instead. */
  const toPixels = (rec: LayerRecord) => {
    for (const [fo, c] of rec.cels) {
      if (c.kind !== "source") continue;
      const buffer = doc.peekCel(c.part.id, frames[fo]!.id);
      if (isEmpty(buffer)) rec.cels.delete(fo);
      else rec.cels.set(fo, { kind: "pixels", buffer: buffer!, z: c.z, userData: c.data.group, part: c.part });
    }
  };
  for (const rec of records) {
    if (rec.kind !== "leaf" || !rec.pix) continue;
    // An edited tilemap layer is written as an image layer (its tileset stays in the file).
    if (rec.type === LAYER_TYPE.tilemap && [...rec.cels.values()].some((c) => c.kind === "pixels" || c.data.type !== CEL_TYPE.tilemap)) {
      rec.type = LAYER_TYPE.image;
      rec.tileset = -1;
      toPixels(rec);
    }
    rec.flags = (rec.flags & ~LAYER_FLAG.editable) | (rec.pix.locked ? 0 : LAYER_FLAG.editable);
  }
  // Background: only the bottom root layer, opaque, at full opacity and normal blend.
  const bottom = records[0];
  for (const rec of records) {
    if (!(rec.flags & LAYER_FLAG.background) || !rec.pix) continue;
    // Aseprite fills a Background to the whole canvas, so it must cover every pixel of every frame.
    const keep = rec === bottom && keepsBackground(rec.pix);
    if (!keep) {
      rec.flags &= ~LAYER_FLAG.background;
      // Its stored cels relied on the background's opaque transparent entry: write them from pixels.
      toPixels(rec);
    }
  }
  // A merged part draws just above the record of the layer under it: at that record's index with
  // z > 0, or at the next index with z <= 0 (cels of one index draw in z order).
  if (!zKept) {
    const zOf = new Map<Layer, number>();
    for (const [main, parts] of partsOf) {
      const mi = records.indexOf(recordOf.get(main)!);
      zOf.set(main, 0);
      for (const p of parts.slice(1)) {
        // The nearest layer below with a record of its own (merging never leaves one between, but stay safe).
        let j = doc.layers.indexOf(p.layer) - 1;
        while (j >= 0 && !recordOf.has(doc.layers[j]!)) j--;
        const t = j >= 0 ? records.indexOf(recordOf.get(doc.layers[j]!)!) : -1;
        zOf.set(p.layer, t >= mi ? t - mi : t + 1 - mi);
      }
    }
    for (const rec of records) {
      for (const c of rec.cels.values()) if (c.part && zOf.has(c.part)) c.z = zOf.get(c.part)!;
    }
  }

  // Visibility: Pixiful shows a layer only when every Aseprite ancestor is visible too.
  const groupVisible = new Map<LayerRecord, boolean>();
  for (const rec of records) if (rec.kind === "group") groupVisible.set(rec, ownVisible(rec.source!));
  for (const rec of records) {
    if (rec.kind !== "leaf" || !rec.pix || !rec.changedVisibility || !rec.pix.visible) continue;
    for (let p = rec.parent; p; p = p.parent) groupVisible.set(p, true);
  }
  for (const rec of records) {
    if (rec.kind === "group") {
      rec.flags = (rec.flags & ~LAYER_FLAG.visible) | (groupVisible.get(rec) ? LAYER_FLAG.visible : 0);
      continue;
    }
    if (!rec.pix) continue;
    let ancestorsVisible = true;
    let ancestorsChanged = false;
    for (let p = rec.parent; p; p = p.parent) {
      if (!groupVisible.get(p)) ancestorsVisible = false;
      if (groupVisible.get(p) !== ownVisible(p.source!)) ancestorsChanged = true;
    }
    if (rec.source && !rec.changedVisibility && !ancestorsChanged) continue; // keep the stored flag
    const visible = rec.pix.visible || (!ancestorsVisible && !!rec.source && ownVisible(rec.source));
    rec.flags = (rec.flags & ~LAYER_FLAG.visible) | (visible ? LAYER_FLAG.visible : 0);
  }
  // Aseprite ignores a Background's opacity and blend mode: the stored ones stay.
  for (const rec of records) {
    if (rec.pix && rec.flags & LAYER_FLAG.background) {
      rec.opacity = rec.source?.opacity ?? 255;
      rec.blend = rec.source?.blend ?? 0;
    }
  }

  // ------------------------------------------------------------ color depth and palette
  const sourcePalette0 = file ? [...file.frames[0]!.palette] : null;
  // A palette longer than Pixiful shows is kept whole while the part shown is unchanged.
  const cut = !!sourcePalette0 && sourcePalette0.length > MAX_PALETTE && doc.palette.length === MAX_PALETTE && doc.palette.every((c, i) => c === sourcePalette0[i]);
  const palette: Color[] = cut ? sourcePalette0! : doc.palette.length ? [...doc.palette] : [0xff000000];
  const paletteSame = !!sourcePalette0 && sourcePalette0.length === palette.length && sourcePalette0.every((c, i) => c === palette[i]);
  const perFrame = !!file && file.frames.some((f) => f.palette !== file!.frames[0]!.palette && !(f.palette.length === file!.frames[0]!.palette.length && f.palette.every((c, i) => c === file!.frames[0]!.palette[i])));
  const framePalette = (fo: number): Uint32Array | Color[] => (paletteSame && perFrame && srcFrame[fo]! >= 0 ? file!.frames[srcFrame[fo]!]!.palette : palette);
  let depth: 8 | 16 | 32 = file ? file.header.depth : 32;
  const ti = file ? file.header.transparentIndex : 0;
  if (depth === 8) {
    const extendsSource = !!sourcePalette0 && palette.length >= sourcePalette0.length && sourcePalette0.every((c, i) => c === palette[i]);
    if (!extendsSource || palette.length > 256 || (perFrame && !paletteSame)) depth = 32;
  }
  const encoded = new Map<CelPlan, Uint8Array>();
  const mapping = async (): Promise<boolean> => {
    for (const rec of records) {
      for (const [fo, c] of rec.cels) {
        if (c.kind !== "pixels") continue;
        // Indexes the source cel used stay where they still give the same color (duplicate colors keep their index).
        const h = c.hint && depth === 8 && file!.header.depth === 8 && c.hint.cel.type !== CEL_TYPE.tilemap ? c.hint.cel : null;
        const hint = h ? { cel: h, img: (await px!.image(h)) as Uint8Array, dx, dy } : null;
        const raw = mapPixels(c, rec, depth, framePalette(fo), ti, W, H, hint);
        if (!raw) return false;
        encoded.set(c, raw);
      }
    }
    return true;
  };
  if (depth !== 32 && !(await mapping())) {
    depth = 32;
    encoded.clear();
  }
  const promoted = !!file && depth !== file.header.depth;
  /** The cel written for a record in an output frame (an indexed Background promoted to RGBA is written from its pixels). */
  const planAt = (rec: LayerRecord, fo: number): CelPlan | null => {
    const c = rec.cels.get(fo);
    if (!c) return null;
    // An indexed Background fills the canvas with its transparent entry, also around a smaller cel:
    // as RGBA it is written from the pixels Pixiful shows.
    if (c.kind === "source" && promoted && rec.flags & LAYER_FLAG.background && c.part) {
      const buffer = doc.peekCel(c.part.id, frames[fo]!.id);
      return buffer ? { kind: "pixels", buffer, z: c.z, userData: c.data.group, part: c.part } : null;
    }
    return c;
  };
  type PixelsPlan = Extract<CelPlan, { kind: "pixels" }>;
  const pixelsOf = (c: PixelsPlan, rec: LayerRecord, fo: number) => encoded.get(c) ?? mapPixels(c, rec, depth, framePalette(fo), ti, W, H)!;
  const boundsOf = (c: PixelsPlan, rec: LayerRecord) =>
    (rec.flags & LAYER_FLAG.background) !== 0 ? { x: 0, y: 0, w: W, h: H } : contentBounds(c.buffer);
  // Large cels start compressing at once, on the worker pool's cores, and are written in order below.
  type Early = { bounds: { x: number; y: number; w: number; h: number } | null; packed?: Promise<Uint8Array> };
  const pending = new Map<LayerRecord, Map<number, Early>>();
  let last = performance.now();
  for (let fo = 0; fo < frames.length; fo++) {
    for (const rec of records) {
      const c = planAt(rec, fo);
      if (c?.kind !== "pixels") continue;
      const bounds = boundsOf(c, rec);
      const early: Early = { bounds };
      if (bounds && bounds.w * bounds.h * (depth / 8) >= LARGE_CEL_BYTES) {
        // Built when a worker takes the job; a buffer already mapped is copied, since the worker detaches it.
        early.packed = queue.run(() => deflateLarge(() => encoded.get(c)?.slice() ?? pixelsOf(c, rec, fo)));
        early.packed.catch(() => {}); // awaited in order below; an earlier failure must not leave this one unhandled
      }
      const byFrame = pending.get(rec) ?? new Map<number, Early>();
      byFrame.set(fo, early);
      pending.set(rec, byFrame);
      if (performance.now() - last > 8) {
        await yieldToEventLoop();
        last = performance.now();
      }
    }
  }

  // ------------------------------------------------------------ write
  const out = new Out();
  out.zeros(128);
  const outFrames = frames.length;
  const durationOf = (fo: number) => {
    const sf = srcFrame[fo]!;
    if (sf >= 0 && clampDuration(file!.frames[sf]!.duration) === frames[fo]!.duration) return Math.min(0xffff, file!.frames[sf]!.duration);
    return frames[fo]!.duration;
  };
  const identityFrames = !!file && outFrames === file.frames.length && srcFrame.every((sf, i) => sf === i);
  const layerIndex = new Map<LayerRecord, number>();
  records.forEach((r, i) => layerIndex.set(r, i));
  const emitted = new Map<LayerRecord, Map<number, number>>(); // source cel data → first output frame
  let prevPalette: ArrayLike<number> | null = null;
  // Aseprite reads an old chunk into a palette of the header's size, so every frame's must have that size.
  const oldPalettes = frames.every((_, fo) => fitsOldChunk(framePalette(fo)) && framePalette(fo).length === framePalette(0).length);

  for (let fo = 0; fo < outFrames; fo++) {
    const frameAt = out.len;
    out.zeros(16);
    const w = new FrameWriter(out);
    if (fo === 0) {
      if (file?.externalFiles) w.copyGroup(file.bytes, file.externalFiles);
      if (file?.colorProfile) w.copyGroup(file.bytes, file.colorProfile);
      else writeSrgbProfile(w, out);
    }
    // Palette (and the sprite's user data, which follows the first palette).
    const pal = framePalette(fo);
    if (paletteSame && identityFrames && !promoted) {
      for (const g of file!.frames[fo]!.paletteGroups) w.copyGroup(file!.bytes, g);
    } else if (!prevPalette || prevPalette.length !== pal.length || Array.prototype.some.call(pal, (c: number, i: number) => c !== prevPalette![i])) {
      writePalette(w, out, pal, oldPalettes);
    }
    prevPalette = pal;
    if (fo === 0) {
      if (file) for (const r of file.spriteUserData) w.copy(file.bytes, r);
      if (file) {
        for (const g of file.tilesetGroups) {
          if (promoted) await writeTilesetRGBA(w, out, file, px!, g, file.frames[0]!.palette);
          else w.copyGroup(file.bytes, g);
        }
        writeTags(w, out, file, srcFrame);
      }
      for (const rec of records) writeLayer(w, out, rec, withUuid, file);
      if (file) writeSlices(w, out, file, srcFrame, dx, dy);
    }
    // Cels
    for (const rec of records) {
      const c = planAt(rec, fo);
      if (!c) continue;
      const li = layerIndex.get(rec)!;
      if (c.kind === "source") {
        const seen = emitted.get(rec) ?? new Map<number, number>();
        emitted.set(rec, seen);
        const first = seen.get(c.data.data.start);
        if (c.raw.type === CEL_TYPE.linked && first !== undefined) {
          const at = w.begin(CHUNK.cel);
          celFields(out, li, c.data.x + dx, c.data.y + dy, c.data.opacity, CEL_TYPE.linked, c.z);
          out.u16(first);
          w.end(at);
          continue;
        }
        if (first === undefined) seen.set(c.data.data.start, fo);
        if (promoted && c.data.type !== CEL_TYPE.tilemap) {
          await writeSourceCelRGBA(w, out, file!, px!, c, li, dx, dy, srcFrame[fo]!);
          continue;
        }
        const at = w.begin(CHUNK.cel);
        celFields(out, li, c.data.x + dx, c.data.y + dy, c.data.opacity, c.data.type, c.z);
        out.bytes(file!.bytes.subarray(c.data.body.start, c.data.body.end));
        w.end(at);
        w.copyCelExtras(file!.bytes, c.data.group, dx, dy);
        continue;
      }
      const early = pending.get(rec)?.get(fo);
      const bounds = early ? early.bounds : boundsOf(c, rec);
      if (!bounds) continue;
      const packed = early?.packed ? await early.packed : await deflate(pixelsOf(c, rec, fo));
      const at = w.begin(CHUNK.cel);
      celFields(out, li, bounds.x, bounds.y, 255, CEL_TYPE.compressed, c.z);
      out.u16(bounds.w);
      out.u16(bounds.h);
      out.bytes(packed);
      w.end(at);
      if (c.userData) w.copyUserData(file!.bytes, c.userData);
    }
    // Frame header
    out.setU32(frameAt, out.len - frameAt);
    out.setU16(frameAt + 4, FRAME_MAGIC);
    out.setU16(frameAt + 6, Math.min(w.chunks, 0xffff));
    out.setU16(frameAt + 8, durationOf(fo));
    out.setU32(frameAt + 12, w.chunks);
  }

  // Header
  out.setU32(0, out.len);
  out.setU16(4, MAGIC);
  out.setU16(6, outFrames);
  out.setU16(8, W);
  out.setU16(10, H);
  out.setU16(12, depth);
  out.setU32(14, HEADER_FLAG.layerOpacity | (file ? file.header.flags & (HEADER_FLAG.composeGroups | HEADER_FLAG.layerUuid) : 0));
  out.setU16(16 + 2, file ? file.header.speed : 100);
  out.buf[28] = ti;
  const pal0 = framePalette(0);
  out.setU16(32, Math.min(pal0.length, 0xffff));
  if (file) {
    out.buf[34] = file.bytes[34]!; // pixel ratio
    out.buf[35] = file.bytes[35]!;
    out.setU16(36, clampShort(file.header.gridX + dx));
    out.setU16(38, clampShort(file.header.gridY + dy));
    out.setU16(40, file.header.gridW);
    out.setU16(42, file.header.gridH);
  } else {
    out.buf[34] = out.buf[35] = 1;
    out.setU16(40, 16);
    out.setU16(42, 16);
  }
  return out.result();
}

const clampShort = (v: number) => Math.max(-32768, Math.min(32767, v)) & 0xffff;

function celFields(out: Out, layer: number, x: number, y: number, opacity: number, type: number, z: number): void {
  out.u16(layer);
  out.u16(clampShort(x));
  out.u16(clampShort(y));
  out.u8(opacity);
  out.u16(type);
  out.u16(clampShort(z));
  out.zeros(5);
}

/**
 * The smallest rectangle holding every pixel with alpha. Scans in from each edge and stops at the
 * first such pixel, so a cel that fills the canvas costs a row and a column, not every pixel.
 */
function contentBounds(buf: PixelBuffer): { x: number; y: number; w: number; h: number } | null {
  const { width: w, height: h, data } = buf;
  const rowHas = (y: number) => {
    for (let i = y * w, end = i + w; i < end; i++) if (data[i]! >>> 24) return true;
    return false;
  };
  let y0 = 0;
  while (y0 < h && !rowHas(y0)) y0++;
  if (y0 === h) return null;
  let y1 = h - 1;
  while (!rowHas(y1)) y1--;
  const colHas = (x: number) => {
    for (let i = y0 * w + x, end = y1 * w + x; i <= end; i += w) if (data[i]! >>> 24) return true;
    return false;
  };
  let x0 = 0;
  while (!colHas(x0)) x0++;
  let x1 = w - 1;
  while (!colHas(x1)) x1--;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** The cel's pixels in the output color depth, or null when they cannot be stored in it. */
function mapPixels(c: Extract<CelPlan, { kind: "pixels" }>, rec: LayerRecord, depth: number, palette: ArrayLike<number>, ti: number, W: number, H: number, hint: { cel: AseCel; img: Uint8Array; dx: number; dy: number } | null = null): Uint8Array | null {
  const bg = (rec.flags & LAYER_FLAG.background) !== 0;
  const b = bg ? { x: 0, y: 0, w: W, h: H } : contentBounds(c.buffer);
  if (!b) return new Uint8Array(0);
  const src = c.buffer.data;
  if (depth === 32) {
    const out = new Uint32Array(b.w * b.h);
    for (let y = 0; y < b.h; y++) {
      for (let x = 0; x < b.w; x++) {
        const p = src[(b.y + y) * W + b.x + x]!;
        out[y * b.w + x] = p >>> 24 ? p : 0;
      }
    }
    return new Uint8Array(out.buffer);
  }
  if (depth === 16) {
    const out = new Uint8Array(b.w * b.h * 2);
    for (let y = 0; y < b.h; y++) {
      for (let x = 0; x < b.w; x++) {
        const p = src[(b.y + y) * W + b.x + x]!;
        const a = p >>> 24, r = p & 255;
        if (a && (r !== ((p >>> 8) & 255) || r !== ((p >>> 16) & 255))) return null;
        out[(y * b.w + x) * 2] = a ? r : 0;
        out[(y * b.w + x) * 2 + 1] = a;
      }
    }
    return out;
  }
  // Indexed: the first entry with the exact color; the transparent entry only stands for transparency
  // (or, on a Background, for its own color).
  const lookup = new Map<number, number>();
  for (let i = palette.length - 1; i >= 0; i--) if (bg || i !== ti) lookup.set(palette[i]!, i);
  if (bg) lookup.set(palette[ti]!, ti);
  // On a Background, a transparent pixel takes a fully transparent entry (the transparent one first).
  let clear: number | undefined;
  if (bg) {
    if (ti < palette.length && !(palette[ti]! >>> 24)) clear = ti;
    else for (let i = 0; i < palette.length && clear === undefined; i++) if (!(palette[i]! >>> 24)) clear = i;
  }
  const out = new Uint8Array(b.w * b.h);
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const p = src[(b.y + y) * W + b.x + x]!;
      let idx: number | undefined;
      if (!(p >>> 24)) idx = bg ? lookup.get(p) ?? clear : ti;
      else idx = lookup.get(p);
      if (hint && idx !== undefined) {
        const hx: number = b.x + x - hint.cel.x - hint.dx, hy: number = b.y + y - hint.cel.y - hint.dy;
        if (hx >= 0 && hy >= 0 && hx < hint.cel.w && hy < hint.cel.h) {
          const was = hint.img[hy * hint.cel.w + hx]!;
          if (was !== idx && was !== ti && palette[was] === p) idx = was;
        }
      }
      if (idx === undefined) return null;
      out[y * b.w + x] = idx;
    }
  }
  return out;
}

function writeSrgbProfile(w: FrameWriter, out: Out): void {
  const at = w.begin(CHUNK.colorProfile);
  out.u16(1); // sRGB
  out.u16(0);
  out.u32(0);
  out.zeros(8);
  w.end(at);
}

/** True when a palette fits the old color chunk (up to 256 opaque colors). */
const fitsOldChunk = (pal: ArrayLike<number>) => pal.length <= 256 && !Array.prototype.some.call(pal, (c: number) => c >>> 24 !== 255);

/** Writes a palette; `old` picks the old color chunk, decided once per file (Aseprite ignores old chunks after a new one). */
function writePalette(w: FrameWriter, out: Out, pal: ArrayLike<number>, old: boolean): void {
  const n = Math.max(1, Math.min(pal.length, 0xffff));
  const get = (i: number) => (i < pal.length ? pal[i]! : 0xff000000) >>> 0;
  if (old) {
    // The smaller old chunk, as Aseprite writes it for opaque palettes of up to 256 colors.
    const at = w.begin(CHUNK.oldPalette);
    out.u16(1);
    out.u8(0);
    out.u8(n === 256 ? 0 : n);
    for (let i = 0; i < n; i++) {
      const c = get(i);
      out.u8(c & 255);
      out.u8((c >>> 8) & 255);
      out.u8((c >>> 16) & 255);
    }
    w.end(at);
    return;
  }
  const at = w.begin(CHUNK.palette);
  out.u32(n);
  out.u32(0);
  out.u32(n - 1);
  out.zeros(8);
  for (let i = 0; i < n; i++) {
    const c = get(i);
    out.u16(0);
    out.u8(c & 255);
    out.u8((c >>> 8) & 255);
    out.u8((c >>> 16) & 255);
    out.u8(c >>> 24);
  }
  w.end(at);
}

function writeLayer(w: FrameWriter, out: Out, rec: LayerRecord, withUuid: boolean, file: AseFile | null): void {
  const at = w.begin(CHUNK.layer);
  out.u16(rec.flags & 0xffff);
  out.u16(rec.type);
  out.u16(rec.level);
  out.u16(0);
  out.u16(0);
  out.u16(rec.blend);
  out.u8(rec.opacity);
  out.zeros(3);
  out.string(rec.name);
  if (rec.type === LAYER_TYPE.tilemap) out.u32(rec.tileset);
  if (withUuid) out.bytes(rec.uuid ?? randomUuid());
  w.end(at);
  // The layer's own user data (color, text, properties).
  if (rec.source && file) for (const e of rec.source.group.extras) w.copy(file.bytes, e);
}

/** Tags keep their frames through reordering and deletion: each spans the output frames it still covers. */
function writeTags(w: FrameWriter, out: Out, file: AseFile, srcFrame: number[]): void {
  if (!file.tagsGroup) return;
  const kept: Array<{ n: number; from: number; to: number }> = [];
  file.tags.forEach((t, n) => {
    const at = srcFrame.flatMap((sf, fo) => (sf >= t.from && sf <= t.to ? [fo] : []));
    if (at.length) kept.push({ n, from: Math.min(...at), to: Math.max(...at) });
  });
  if (!kept.length) return;
  const g = file.tagsGroup;
  const at = w.begin(CHUNK.tags);
  out.u16(kept.length);
  out.zeros(8);
  for (const k of kept) {
    const t = file.tags[k.n]!;
    const end = file.tags[k.n + 1]?.at ?? g.main.end;
    out.u16(k.from);
    out.u16(k.to);
    out.bytes(file.bytes.subarray(t.at + 4, end));
  }
  w.end(at);
  // One user-data chunk per tag follows, in tag order.
  if (g.extras.length === file.tags.length) for (const k of kept) w.copy(file.bytes, g.extras[k.n]!);
  else if (kept.length === file.tags.length) for (const e of g.extras) w.copy(file.bytes, e);
}

function writeSlices(w: FrameWriter, out: Out, file: AseFile, srcFrame: number[], dx: number, dy: number): void {
  const view = new DataView(file.bytes.buffer, file.bytes.byteOffset);
  for (const s of file.slices) {
    // A key holds from its frame until the next key. Each output frame shows the key its source frame
    // showed (a new frame the one before it), and a key is written wherever that changes; an empty
    // key ends the slice where it showed none.
    const sorted = s.keys.map((k, i) => ({ frame: k.frame, at: k.at, end: s.keys[i + 1]?.at ?? s.group.main.end })).sort((a, b) => a.frame - b.frame);
    if (!sorted.length) continue;
    const inEffect = (sf: number) => {
      let key: (typeof sorted)[number] | null = null;
      for (const k of sorted) if (k.frame <= sf) key = k;
      return key;
    };
    const list: Array<{ frame: number; key: (typeof sorted)[number] | null }> = [];
    let prev: (typeof sorted)[number] | null = null;
    srcFrame.forEach((sf, fo) => {
      const key = sf >= 0 ? inEffect(sf) : prev;
      if (key !== prev) list.push({ frame: fo, key });
      prev = key;
    });
    if (!list.some((k) => k.key)) continue;
    const keySize = sorted[0]!.end - sorted[0]!.at;
    const head = s.group.main.start + 6;
    const at = w.begin(CHUNK.slice);
    out.u32(list.length);
    out.bytes(file.bytes.subarray(head + 4, s.keys[0]!.at));
    for (const { frame, key } of list) {
      out.u32(frame);
      if (!key) {
        out.zeros(keySize - 4);
        continue;
      }
      out.u32(view.getInt32(key.at + 4, true) + dx);
      out.u32(view.getInt32(key.at + 8, true) + dy);
      out.bytes(file.bytes.subarray(key.at + 12, key.end));
    }
    w.end(at);
    for (const e of s.group.extras) w.copy(file.bytes, e);
  }
}

/** True when a composed group's Pixiful layer still shows exactly what the group drew. */
async function groupUnchanged(file: AseFile, px: SourcePixels, src: AseLayer, layer: Layer, frames: Frame[], srcFrame: number[], W: number, H: number, dx: number, dy: number, doc: PixelDocument): Promise<boolean> {
  const loaded = itemLayer(file, { index: src.index, baked: true });
  if (layer.visible !== loaded.visible || layer.opacity !== loaded.opacity || (layer.blend ?? "normal") !== (loaded.blend ?? "normal")) return false;
  for (let fo = 0; fo < frames.length; fo++) {
    const sf = srcFrame[fo]!;
    const buffer = doc.peekCel(layer.id, frames[fo]!.id);
    if (sf < 0) {
      if (!isEmpty(buffer)) return false;
      continue;
    }
    if (!sameImage(await renderGroup(px, src.index, sf, W, H, dx, dy), buffer?.data)) return false;
  }
  return true;
}

/** Copies a group and everything in it, with the cels of the frames that still exist. */
function appendSubtree(file: AseFile, src: AseLayer, level: number, parent: LayerRecord | null, records: LayerRecord[], uuidFor: (l: AseLayer | null) => Uint8Array | null, srcFrame: number[]): void {
  const rec: LayerRecord = {
    kind: src.type === LAYER_TYPE.group ? "group" : "leaf", level, source: src, pix: null, name: src.name, flags: src.flags, type: src.type,
    blend: src.blend, opacity: src.opacity, tileset: src.tileset, uuid: uuidFor(src), cels: new Map(), parent, changedVisibility: false,
  };
  records.push(rec);
  if (src.type !== LAYER_TYPE.group) {
    srcFrame.forEach((sf, fo) => {
      if (sf < 0) return;
      const raw = file.cels.get(celKey(src.index, sf));
      const data = resolveCel(file, src.index, sf);
      if (raw && data) rec.cels.set(fo, { kind: "source", raw, data, z: raw.z, layer: src, part: null as unknown as Layer });
    });
  }
  for (const c of src.children) appendSubtree(file, file.layers[c]!, level + 1, rec, records, uuidFor, srcFrame);
}

/** A stored cel converted to RGBA (when the file must become RGBA), keeping its bounds and opacity. */
async function writeSourceCelRGBA(w: FrameWriter, out: Out, file: AseFile, px: SourcePixels, c: Extract<CelPlan, { kind: "source" }>, li: number, dx: number, dy: number, sf: number): Promise<void> {
  const { data } = c;
  const img = await px.image(data);
  const palette = file.frames[sf]?.palette ?? file.frames[0]!.palette;
  const bg = isBackground(c.layer);
  const rgbaPixels = new Uint32Array(data.w * data.h);
  for (let i = 0; i < rgbaPixels.length; i++) {
    if (file.header.depth === 16) {
      const v = img[i * 2]!, a = img[i * 2 + 1]!;
      rgbaPixels[i] = a ? ((a << 24) | (v << 16) | (v << 8) | v) >>> 0 : 0;
    } else {
      const idx = img[i]!;
      rgbaPixels[i] = idx === file.header.transparentIndex && !bg ? 0 : palette[idx] ?? 0;
    }
  }
  const at = w.begin(CHUNK.cel);
  celFields(out, li, data.x + dx, data.y + dy, data.opacity, CEL_TYPE.compressed, c.z);
  out.u16(data.w);
  out.u16(data.h);
  out.bytes(await deflate(new Uint8Array(rgbaPixels.buffer)));
  w.end(at);
  w.copyCelExtras(file.bytes, data.group, dx, dy);
}

/** A tileset rewritten with RGBA tiles (when the file must become RGBA). */
async function writeTilesetRGBA(w: FrameWriter, out: Out, file: AseFile, px: SourcePixels, g: ChunkGroup, palette: Uint32Array): Promise<void> {
  const ts = [...file.tilesets.values()].find((t) => t.group === g);
  if (!ts?.data) {
    w.copyGroup(file.bytes, g);
    return;
  }
  const tiles = await px.tileset(ts.id, palette);
  const all = new Uint32Array(ts.tw * ts.th * ts.count);
  tiles.forEach((t, i) => all.set(t, i * ts.tw * ts.th));
  const packed = await deflate(new Uint8Array(all.buffer));
  const at = w.begin(CHUNK.tileset);
  // Everything up to the data length stays as stored.
  out.bytes(file.bytes.subarray(g.main.start + 6, ts.data.start - 4));
  out.u32(packed.length);
  out.bytes(packed);
  w.end(at);
  for (const e of g.extras) w.copy(file.bytes, e);
}

