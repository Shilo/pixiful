import { PixelBuffer, clipRect, unionRect, type Rect } from "./buffer.js";
import { blendOver, type Color } from "./color.js";
import { History, type Command, type HistoryOptions } from "./history.js";
import { DEFAULT_PALETTE } from "./palette.js";

export interface Layer {
  readonly id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  /** Transparency lock: painting changes only pixels that are already non-transparent. */
  alphaLocked?: boolean;
  /** 0..1 */
  opacity: number;
}

export interface Frame {
  readonly id: string;
  /** Display time in milliseconds. */
  duration: number;
}

export type DocChange =
  | { type: "pixels"; layerId: string; frameId: string; rect: Rect }
  | { type: "structure" }
  | { type: "palette" }
  | { type: "resize" };

export type Anchor = "nw" | "n" | "ne" | "w" | "c" | "e" | "sw" | "s" | "se";

let idCounter = 0;
const nextId = (prefix: string) => `${prefix}${(++idCounter).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const MAX_SIZE = 4096;

/** Default ceiling for live pixel buffers (all allocated cels together). */
export const DEFAULT_MAX_LIVE_BYTES = 512 * 1024 * 1024;

import { MemoryBudgetError } from "../errors.js";
export { MemoryBudgetError };

export interface NewDocumentOptions {
  width: number;
  height: number;
  palette?: Color[];
  background?: Color;
  history?: HistoryOptions;
  /** Ceiling for live pixel memory in bytes (default 512 MiB). */
  maxLiveBytes?: number;
}

/**
 * The editable document: a grid of cels (layer × frame), each a PixelBuffer.
 * Layers are ordered bottom → top. All mutations go through methods that
 * record a reversible Command, so undo/redo covers everything.
 */
export class PixelDocument {
  width: number;
  height: number;
  layers: Layer[] = [];
  frames: Frame[] = [];
  palette: Color[];
  readonly history: History;
  private cels = new Map<string, PixelBuffer>();
  private listeners = new Set<(c: DocChange) => void>();
  readonly maxLiveBytes: number;

  constructor(opts: NewDocumentOptions) {
    assertSize(opts.width, opts.height);
    this.width = opts.width;
    this.height = opts.height;
    this.palette = [...(opts.palette ?? DEFAULT_PALETTE)];
    this.history = new History(opts.history);
    this.maxLiveBytes = opts.maxLiveBytes ?? DEFAULT_MAX_LIVE_BYTES;
    this.layers.push({ id: nextId("l"), name: "Layer 1", visible: true, locked: false, opacity: 1 });
    this.frames.push({ id: nextId("f"), duration: 100 });
    if (opts.background) this.cel(this.layers[0]!.id, this.frames[0]!.id).data.fill(opts.background);
  }

  // ---------------------------------------------------------------- events

  subscribe(fn: (c: DocChange) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(change: DocChange): void {
    for (const fn of this.listeners) fn(change);
  }

  // ---------------------------------------------------------------- access

  static key(layerId: string, frameId: string): string {
    return `${layerId}/${frameId}`;
  }

  /** Bytes held by allocated cel buffers. */
  liveBytes(): number {
    let n = 0;
    for (const b of this.cels.values()) n += b.data.byteLength;
    return n;
  }

  /** Refuses, before allocating anything, an operation that would exceed the live-memory budget. */
  assertBudget(extraBytes: number, what = "This change"): void {
    const next = this.liveBytes() + extraBytes;
    if (next <= this.maxLiveBytes) return;
    const mb = (n: number) => `${Math.round(n / (1024 * 1024))} MB`;
    throw new MemoryBudgetError(`${what} would use ${mb(next)} of pixel memory (limit ${mb(this.maxLiveBytes)}). Use a smaller canvas, or fewer layers or frames.`);
  }

  /** The cel buffer for a layer/frame pair, created empty on first access. */
  cel(layerId: string, frameId: string): PixelBuffer {
    const k = PixelDocument.key(layerId, frameId);
    let b = this.cels.get(k);
    if (!b) {
      this.assertBudget(this.width * this.height * 4, "Drawing on this layer");
      b = new PixelBuffer(this.width, this.height);
      this.cels.set(k, b);
    }
    return b;
  }

  /** An independent copy (layers, frames, palette, pixels) without history, for exporting. */
  /**
   * A frozen copy of the document. With `committed`, pixels of edits still in
   * progress (an open stroke, a floating paste preview) are left out, so the
   * copy matches the undo history exactly.
   */
  snapshot(opts: { committed?: boolean } = {}): PixelDocument {
    const copy = new PixelDocument({ width: this.width, height: this.height, palette: this.palette, history: { maxBytes: 0 } });
    copy._restore(this.layers.map((l) => ({ ...l })), this.frames.map((f) => ({ ...f })));
    for (const [k, b] of this.cels) {
      const [l, f] = k.split("/") as [string, string];
      if (this.layer(l) && this.frame(f)) copy._setCel(l, f, b.clone());
    }
    if (opts.committed) {
      for (const e of this.openEdits) {
        if (copy.layer(e.layerId) && copy.frame(e.frameId)) copy.cel(e.layerId, e.frameId).data.set(e.original);
      }
    }
    return copy;
  }

  /**
   * Nearest-neighbour sample of a frame (or of one layer's cel when `layerId`
   * is given) at a small size, as RGBA bytes. Reads only the sampled pixels,
   * so thumbnails of large documents cost almost nothing.
   */
  sample(frameId: string, tw: number, th: number, layerId?: string): Uint8ClampedArray<ArrayBuffer> {
    const out = new Uint8ClampedArray(tw * th * 4);
    const view = new Uint32Array(out.buffer);
    const cel = layerId ? this.cels.get(PixelDocument.key(layerId, frameId))?.data : undefined;
    if (layerId && !cel) return out;
    for (let y = 0; y < th; y++) {
      const sy = Math.min(this.height - 1, Math.floor(((y + 0.5) * this.height) / th));
      for (let x = 0; x < tw; x++) {
        const sx = Math.min(this.width - 1, Math.floor(((x + 0.5) * this.width) / tw));
        view[y * tw + x] = cel ? cel[sy * this.width + sx]! : this.compositePixel(frameId, sx, sy);
      }
    }
    return out;
  }

  /** The cel if it has been materialised; never allocates. */
  peekCel(layerId: string, frameId: string): PixelBuffer | undefined {
    return this.cels.get(PixelDocument.key(layerId, frameId));
  }

  /** Composited colour of one pixel of a frame (visible layers only), without allocating. */
  compositePixel(frameId: string, x: number, y: number): Color {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
    const i = y * this.width + x;
    let c = 0;
    for (const layer of this.layers) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const s = this.cels.get(PixelDocument.key(layer.id, frameId))?.data[i];
      if (s) c = blendOver(c, s, layer.opacity);
    }
    return c;
  }

  hasCel(layerId: string, frameId: string): boolean {
    return this.cels.has(PixelDocument.key(layerId, frameId));
  }

  layer(id: string): Layer | undefined {
    return this.layers.find((l) => l.id === id);
  }
  frame(id: string): Frame | undefined {
    return this.frames.find((f) => f.id === id);
  }
  layerIndex(id: string): number {
    return this.layers.findIndex((l) => l.id === id);
  }
  frameIndex(id: string): number {
    return this.frames.findIndex((f) => f.id === id);
  }

  /**
   * Composites visible layers of a frame into `out` (allocated if absent).
   * `rect` limits work to a region, used for incremental redraws.
   */
  composite(frameId: string, out?: PixelBuffer, rect?: Rect, opts: { includeHidden?: boolean } = {}): PixelBuffer {
    const target = out ?? new PixelBuffer(this.width, this.height);
    const r = rect ? clipRect(rect, this.width, this.height) : { x: 0, y: 0, w: this.width, h: this.height };
    const w = this.width;
    const dst = target.data;
    for (let y = r.y; y < r.y + r.h; y++) dst.fill(0, y * w + r.x, y * w + r.x + r.w);
    for (const layer of this.layers) {
      if ((!layer.visible && !opts.includeHidden) || layer.opacity <= 0) continue;
      const k = PixelDocument.key(layer.id, frameId);
      const src = this.cels.get(k)?.data;
      if (!src) continue;
      const op = layer.opacity;
      for (let y = r.y; y < r.y + r.h; y++) {
        let i = y * w + r.x;
        const end = i + r.w;
        for (; i < end; i++) {
          const s = src[i]!;
          if (s === 0) continue;
          if (op >= 1 && s >>> 24 === 255) dst[i] = s;
          else dst[i] = blendOver(dst[i]!, s, op);
        }
      }
    }
    return target;
  }

  // ---------------------------------------------------------------- pixel edits

  /** Begin an undoable pixel edit on one cel. */
  beginEdit(layerId: string, frameId: string, label: string): CelEdit {
    return new CelEdit(this, layerId, frameId, label);
  }

  // ---------------------------------------------------------------- structure

  /**
   * Called before any structural change (layers, frames, palette, size).
   * The editor uses it to settle in-progress pixel edits first, so history
   * always records them in the order the user made them.
   */
  beforeStructuralChange: (() => void) | null = null;
  private openEdits = new Set<CelEdit>();

  /** @internal */
  _trackEdit(e: CelEdit, open: boolean): void {
    if (open) this.openEdits.add(e);
    else this.openEdits.delete(e);
  }

  private settle(): void {
    this.beforeStructuralChange?.();
    // Anything still open (e.g. a core-only caller) is committed rather than
    // left pointing at buffers the structural change is about to replace.
    for (const e of [...this.openEdits]) e.commit();
  }

  private structural(label: string, apply: () => void, revert: () => void, bytes = 64): void {
    this.settle();
    apply();
    this.history.push({
      label,
      bytes,
      redo: () => {
        apply();
        this.emit({ type: "structure" });
      },
      undo: () => {
        revert();
        this.emit({ type: "structure" });
      },
    });
    this.emit({ type: "structure" });
  }

  addLayer(name?: string, index = this.layers.length): Layer {
    const layer: Layer = { id: nextId("l"), name: name ?? this.uniqueLayerName(), visible: true, locked: false, opacity: 1 };
    this.structural(
      "Add layer",
      () => this.layers.splice(index, 0, layer),
      () => this.layers.splice(this.layerIndex(layer.id), 1),
    );
    return layer;
  }

  duplicateLayer(id: string): Layer | null {
    const src = this.layer(id);
    if (!src) return null;
    const idx = this.layerIndex(id);
    const copy: Layer = { ...src, id: nextId("l"), name: `${src.name} copy` };
    this.assertBudget(this.frames.filter((f) => this.hasCel(id, f.id)).length * this.width * this.height * 4, "Duplicating this layer");
    const bufs = this.frames
      .filter((f) => this.hasCel(id, f.id))
      .map((f) => [f.id, this.cel(id, f.id).clone()] as const);
    const bytes = bufs.reduce((n, [, b]) => n + b.data.byteLength, 64);
    this.structural(
      "Duplicate layer",
      () => {
        this.layers.splice(idx + 1, 0, copy);
        for (const [fid, b] of bufs) this.cels.set(PixelDocument.key(copy.id, fid), b);
      },
      () => {
        this.layers.splice(this.layerIndex(copy.id), 1);
        for (const [fid] of bufs) this.cels.delete(PixelDocument.key(copy.id, fid));
      },
      bytes,
    );
    return copy;
  }

  removeLayer(id: string): boolean {
    const idx = this.layerIndex(id);
    if (idx < 0 || this.layers.length <= 1) return false;
    const layer = this.layers[idx]!;
    const removed = this.frames
      .map((f) => [PixelDocument.key(id, f.id), this.cels.get(PixelDocument.key(id, f.id))] as const)
      .filter((e): e is readonly [string, PixelBuffer] => !!e[1]);
    this.structural(
      "Delete layer",
      () => {
        this.layers.splice(idx, 1);
        for (const [k] of removed) this.cels.delete(k);
      },
      () => {
        this.layers.splice(idx, 0, layer);
        for (const [k, b] of removed) this.cels.set(k, b);
      },
      removed.reduce((n, [, b]) => n + b.data.byteLength, 64),
    );
    return true;
  }

  moveLayer(id: string, toIndex: number): void {
    const from = this.layerIndex(id);
    const to = Math.max(0, Math.min(this.layers.length - 1, toIndex));
    if (from < 0 || from === to) return;
    const move = (a: number, b: number) => {
      const [l] = this.layers.splice(a, 1);
      this.layers.splice(b, 0, l!);
    };
    this.structural("Reorder layer", () => move(from, to), () => move(to, from));
  }

  /** Merges a layer into the one below it. */
  mergeDown(id: string): boolean {
    const idx = this.layerIndex(id);
    if (idx <= 0) return false;
    this.settle();
    const upper = this.layers[idx]!;
    const lower = this.layers[idx - 1]!;
    const lowerMeta = { visible: lower.visible, opacity: lower.opacity };
    // Only frames where either layer has pixels; blank cels stay unallocated.
    const frames = this.frames.filter((f) => this.hasCel(lower.id, f.id) || this.hasCel(upper.id, f.id)).map((f) => f.id);
    const before = frames.map((fid) => [fid, this.cels.get(PixelDocument.key(lower.id, fid))] as const);
    const upperCels = frames
      .map((fid) => [fid, this.cels.get(PixelDocument.key(upper.id, fid))] as const)
      .filter((e): e is readonly [string, PixelBuffer] => !!e[1]);
    // What you see is what you get: bake the visibility and opacity of both
    // layers into the merged pixels, then give the result full opacity.
    const lowOp = lower.visible ? lower.opacity : 0;
    const upOp = upper.visible ? upper.opacity : 0;
    const merged = frames.map((fid) => {
      const out = new PixelBuffer(this.width, this.height);
      const lo = this.cels.get(PixelDocument.key(lower.id, fid))?.data;
      const up = this.cels.get(PixelDocument.key(upper.id, fid))?.data;
      for (let i = 0; i < out.data.length; i++) {
        let c = 0;
        if (lo && lo[i]) c = blendOver(0, lo[i]!, lowOp);
        if (up && up[i]) c = blendOver(c, up[i]!, upOp);
        out.data[i] = c;
      }
      return [fid, out] as const;
    });
    this.structural(
      "Merge down",
      () => {
        for (const [fid, b] of merged) this.cels.set(PixelDocument.key(lower.id, fid), b);
        lower.visible = true;
        lower.opacity = 1;
        this.layers.splice(idx, 1);
        for (const [fid] of upperCels) this.cels.delete(PixelDocument.key(upper.id, fid));
      },
      () => {
        for (const [fid, b] of before) {
          if (b) this.cels.set(PixelDocument.key(lower.id, fid), b);
          else this.cels.delete(PixelDocument.key(lower.id, fid));
        }
        Object.assign(lower, lowerMeta);
        this.layers.splice(idx, 0, upper);
        for (const [fid, b] of upperCels) this.cels.set(PixelDocument.key(upper.id, fid), b);
      },
      merged.length * this.width * this.height * 4 + 64,
    );
    return true;
  }

  updateLayer(id: string, patch: Partial<Omit<Layer, "id">>, label = "Layer properties"): void {
    const layer = this.layer(id);
    if (!layer) return;
    const prev: Partial<Layer> = {};
    for (const k of Object.keys(patch) as Array<keyof typeof patch>) (prev as Record<string, unknown>)[k] = layer[k];
    if (Object.keys(patch).every((k) => (prev as Record<string, unknown>)[k] === (patch as Record<string, unknown>)[k])) return;
    this.structural(label, () => Object.assign(layer, patch), () => Object.assign(layer, prev));
  }

  addFrame(afterIndex = this.frames.length - 1, duplicateFrom?: string): Frame {
    const src = duplicateFrom ? this.frame(duplicateFrom) : undefined;
    const frame: Frame = { id: nextId("f"), duration: src?.duration ?? this.frames[afterIndex]?.duration ?? 100 };
    if (src) this.assertBudget(this.layers.filter((l) => this.hasCel(l.id, src.id)).length * this.width * this.height * 4, "Duplicating this frame");
    const copies = src
      ? this.layers.filter((l) => this.hasCel(l.id, src.id)).map((l) => [l.id, this.cel(l.id, src.id).clone()] as const)
      : [];
    this.structural(
      src ? "Duplicate frame" : "Add frame",
      () => {
        this.frames.splice(afterIndex + 1, 0, frame);
        for (const [lid, b] of copies) this.cels.set(PixelDocument.key(lid, frame.id), b);
      },
      () => {
        this.frames.splice(this.frameIndex(frame.id), 1);
        for (const [lid] of copies) this.cels.delete(PixelDocument.key(lid, frame.id));
      },
      copies.reduce((n, [, b]) => n + b.data.byteLength, 64),
    );
    return frame;
  }

  removeFrame(id: string): boolean {
    const idx = this.frameIndex(id);
    if (idx < 0 || this.frames.length <= 1) return false;
    const frame = this.frames[idx]!;
    const removed = this.layers
      .map((l) => [PixelDocument.key(l.id, id), this.cels.get(PixelDocument.key(l.id, id))] as const)
      .filter((e): e is readonly [string, PixelBuffer] => !!e[1]);
    this.structural(
      "Delete frame",
      () => {
        this.frames.splice(idx, 1);
        for (const [k] of removed) this.cels.delete(k);
      },
      () => {
        this.frames.splice(idx, 0, frame);
        for (const [k, b] of removed) this.cels.set(k, b);
      },
      removed.reduce((n, [, b]) => n + b.data.byteLength, 64),
    );
    return true;
  }

  moveFrame(id: string, toIndex: number): void {
    const from = this.frameIndex(id);
    const to = Math.max(0, Math.min(this.frames.length - 1, toIndex));
    if (from < 0 || from === to) return;
    const move = (a: number, b: number) => {
      const [f] = this.frames.splice(a, 1);
      this.frames.splice(b, 0, f!);
    };
    this.structural("Reorder frame", () => move(from, to), () => move(to, from));
  }

  setFrameDuration(id: string, ms: number): void {
    const f = this.frame(id);
    const v = Math.max(10, Math.min(10000, Math.round(ms)));
    if (!f || f.duration === v) return;
    const prev = f.duration;
    this.structural("Frame duration", () => (f.duration = v), () => (f.duration = prev));
  }

  setPalette(colors: Color[], label = "Edit palette"): void {
    this.settle();
    const prev = this.palette;
    const next = [...colors];
    const apply = () => {
      this.palette = next;
      this.emit({ type: "palette" });
    };
    const revert = () => {
      this.palette = prev;
      this.emit({ type: "palette" });
    };
    apply();
    this.history.push({ label, bytes: next.length * 4 + 64, redo: apply, undo: revert });
  }

  /**
   * Resizes the canvas (not scaling): content stays put relative to `anchor`.
   */
  resize(width: number, height: number, anchor: Anchor = "c"): void {
    assertSize(width, height);
    if (width === this.width && height === this.height) return;
    this.assertBudget(this.cels.size * width * height * 4, "Resizing the canvas");
    this.settle();
    const oldW = this.width;
    const oldH = this.height;
    const oldCels = new Map(this.cels);
    const [ax, ay] = anchorFactors(anchor);
    const ox = Math.round((width - oldW) * ax);
    const oy = Math.round((height - oldH) * ay);
    const newCels = new Map<string, PixelBuffer>();
    for (const [k, b] of oldCels) newCels.set(k, translateInto(b, width, height, ox, oy));
    const apply = (w: number, h: number, cels: Map<string, PixelBuffer>) => {
      this.width = w;
      this.height = h;
      this.cels = new Map(cels);
      this.emit({ type: "resize" });
    };
    apply(width, height, newCels);
    let bytes = 64;
    for (const b of oldCels.values()) bytes += b.data.byteLength;
    for (const b of newCels.values()) bytes += b.data.byteLength;
    this.history.push({
      label: "Resize canvas",
      bytes,
      redo: () => apply(width, height, newCels),
      undo: () => apply(oldW, oldH, oldCels),
    });
  }

  /** Crops every cel to `rect`. */
  crop(rect: Rect): void {
    const r = clipRect(rect, this.width, this.height);
    if (r.w < 1 || r.h < 1) return;
    this.settle();
    const oldW = this.width;
    const oldH = this.height;
    const oldCels = new Map(this.cels);
    const newCels = new Map<string, PixelBuffer>();
    for (const [k, b] of oldCels) newCels.set(k, new PixelBuffer(r.w, r.h, b.read(r)));
    const apply = (w: number, h: number, cels: Map<string, PixelBuffer>) => {
      this.width = w;
      this.height = h;
      this.cels = new Map(cels);
      this.emit({ type: "resize" });
    };
    apply(r.w, r.h, newCels);
    this.history.push({
      label: "Crop",
      bytes: (oldW * oldH + r.w * r.h) * 4 * oldCels.size,
      redo: () => apply(r.w, r.h, newCels),
      undo: () => apply(oldW, oldH, oldCels),
    });
  }

  /** Groups several history entries made inside `fn` into one undo step. */
  batch(label: string, fn: () => void): void {
    const recorded: Command[] = [];
    const realPush = this.history.push.bind(this.history);
    this.history.push = (c: Command) => void recorded.push(c);
    try {
      fn();
    } catch (err) {
      // All or nothing: undo whatever the batch already applied, then rethrow.
      this.history.push = realPush;
      for (let i = recorded.length - 1; i >= 0; i--) recorded[i]!.undo();
      throw err;
    } finally {
      this.history.push = realPush;
    }
    if (!recorded.length) return;
    realPush({
      label,
      bytes: recorded.reduce((n, c) => n + c.bytes, 0),
      undo: () => {
        for (let i = recorded.length - 1; i >= 0; i--) recorded[i]!.undo();
      },
      redo: () => {
        for (const c of recorded) c.redo();
      },
    });
  }

  /** Internal: used by the serializer to restore cels without history. */
  _setCel(layerId: string, frameId: string, buf: PixelBuffer): void {
    this.cels.set(PixelDocument.key(layerId, frameId), buf);
  }

  /** Internal: used by the serializer. */
  _celEntries(): IterableIterator<[string, PixelBuffer]> {
    return this.cels.entries();
  }

  /** Internal: replace structure wholesale (deserialisation). */
  _restore(layers: Layer[], frames: Frame[]): void {
    this.layers = layers;
    this.frames = frames;
    this.cels.clear();
  }

  static newId(prefix: "l" | "f"): string {
    return nextId(prefix);
  }

  private uniqueLayerName(): string {
    let n = this.layers.length + 1;
    while (this.layers.some((l) => l.name === `Layer ${n}`)) n++;
    return `Layer ${n}`;
  }
}

/** Edge length of the square tiles that undo patches are recorded in. */
export const PATCH_TILE = 32;

/**
 * An in-progress, undoable pixel edit of one cel. Tools draw into `buffer`,
 * call `touch(rect)` for every area changed, and `commit()` once. Shape tools
 * call `restore()` before redrawing their preview.
 *
 * Changes are tracked as 32×32 tiles rather than one bounding box, so a thin
 * diagonal stroke across a large canvas records a few KiB, not megabytes.
 */
export class CelEdit {
  readonly buffer: PixelBuffer;
  private readonly before: Uint32Array;
  private readonly tilesX: number;
  private tiles = new Set<number>();
  private bounds: Rect | null = null;
  private done = false;

  constructor(
    private readonly doc: PixelDocument,
    readonly layerId: string,
    readonly frameId: string,
    readonly label: string,
  ) {
    this.buffer = doc.cel(layerId, frameId);
    this.before = this.buffer.data.slice();
    this.tilesX = Math.ceil(this.buffer.width / PATCH_TILE);
    doc._trackEdit(this, true);
  }

  get dirtyRect(): Rect | null {
    return this.bounds;
  }

  /** Read-only view of the cel as it was when the edit began. */
  get original(): Uint32Array {
    return this.before;
  }

  touch(rect: Rect): void {
    const r = clipRect(rect, this.buffer.width, this.buffer.height);
    if (r.w < 1 || r.h < 1) return;
    const tx0 = Math.floor(r.x / PATCH_TILE);
    const ty0 = Math.floor(r.y / PATCH_TILE);
    const tx1 = Math.floor((r.x + r.w - 1) / PATCH_TILE);
    const ty1 = Math.floor((r.y + r.h - 1) / PATCH_TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) this.tiles.add(ty * this.tilesX + tx);
    this.bounds = unionRect(this.bounds, r);
    this.doc.emit({ type: "pixels", layerId: this.layerId, frameId: this.frameId, rect: r });
  }

  private tileRect(t: number): Rect {
    const x = (t % this.tilesX) * PATCH_TILE;
    const y = Math.floor(t / this.tilesX) * PATCH_TILE;
    return clipRect({ x, y, w: PATCH_TILE, h: PATCH_TILE }, this.buffer.width, this.buffer.height);
  }

  /** Puts the cel back to its pre-edit state wherever it was touched. */
  restore(): void {
    if (!this.bounds) return;
    const w = this.buffer.width;
    for (const t of this.tiles) {
      const r = this.tileRect(t);
      for (let y = r.y; y < r.y + r.h; y++) {
        const s = y * w + r.x;
        this.buffer.data.set(this.before.subarray(s, s + r.w), s);
      }
    }
    this.doc.emit({ type: "pixels", layerId: this.layerId, frameId: this.frameId, rect: this.bounds });
    this.tiles.clear();
    this.bounds = null;
  }

  /** Records the edit. Returns false (and records nothing) when no pixel changed. */
  commit(): boolean {
    if (this.done) return false;
    this.done = true;
    this.doc._trackEdit(this, false);
    if (!this.bounds) return false;
    const w = this.buffer.width;
    const h = this.buffer.height;
    const patches: Array<{ r: Rect; before: Uint32Array; after: Uint32Array }> = [];
    let bounds: Rect | null = null;
    for (const t of this.tiles) {
      const r = this.tileRect(t);
      const before = new Uint32Array(r.w * r.h);
      for (let row = 0; row < r.h; row++) {
        const s = (r.y + row) * w + r.x;
        before.set(this.before.subarray(s, s + r.w), row * r.w);
      }
      const after = this.buffer.read(r);
      let changed = false;
      for (let i = 0; i < after.length; i++) {
        if (after[i] !== before[i]) {
          changed = true;
          break;
        }
      }
      if (!changed) continue;
      patches.push({ r, before, after });
      bounds = unionRect(bounds, r);
    }
    if (!patches.length || !bounds) return false;
    const { doc, layerId, frameId } = this;
    const dirty = bounds;
    const apply = (which: "before" | "after") => {
      // Never resurrect a cel of a deleted layer or frame, and never write into
      // a buffer of a different size (resize/crop entries restore whole cels).
      if (!doc.layer(layerId) || !doc.frame(frameId)) return;
      const buf = doc.cel(layerId, frameId);
      if (buf.width !== w || buf.height !== h) return;
      for (const p of patches) buf.write(p.r, p[which]);
      doc.emit({ type: "pixels", layerId, frameId, rect: dirty });
    };
    doc.history.push({
      label: this.label,
      bytes: patches.reduce((n, p) => n + p.before.byteLength * 2 + 48, 96),
      undo: () => apply("before"),
      redo: () => apply("after"),
    });
    return true;
  }

  /** Abandons the edit, restoring the cel. */
  cancel(): void {
    if (this.done) return;
    this.restore();
    this.done = true;
    this.doc._trackEdit(this, false);
  }
}

function assertSize(w: number, h: number): void {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > MAX_SIZE || h > MAX_SIZE) {
    throw new RangeError(`Canvas size must be whole numbers between 1 and ${MAX_SIZE}.`);
  }
}

function anchorFactors(a: Anchor): [number, number] {
  const x = a.includes("w") ? 0 : a.includes("e") ? 1 : 0.5;
  const y = a.startsWith("n") ? 0 : a.startsWith("s") ? 1 : 0.5;
  return [x, y];
}

function translateInto(src: PixelBuffer, w: number, h: number, ox: number, oy: number): PixelBuffer {
  const out = new PixelBuffer(w, h);
  for (let y = 0; y < src.height; y++) {
    const ty = y + oy;
    if (ty < 0 || ty >= h) continue;
    for (let x = 0; x < src.width; x++) {
      const tx = x + ox;
      if (tx < 0 || tx >= w) continue;
      out.data[ty * w + tx] = src.data[y * src.width + x]!;
    }
  }
  return out;
}
