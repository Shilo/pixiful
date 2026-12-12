import { PixelBuffer, clipRect, copyRows, unionRect, type Rect } from "./buffer.js";
import { release, shareBuffer, unshare } from "./buffer-share.js";
import { blendOver, type Color } from "./color.js";
import { compositeInto, type CompositeSource } from "./composite.js";
import { History, type ChangeSummary, type Command, type HistoryOptions } from "./history.js";
import { DEFAULT_PALETTE } from "./palette.js";
import {
  ALL_CAPABILITIES, CAPABILITY_KEY, CAPABILITY_LABEL, PRESET_CAPABILITIES, policyVerdict, refuse,
  type Capabilities, type CelAddress, type EditProposal, type HostSessionState,
} from "./session.js";
import { EditRefusedError, keyed, type Refusal } from "../index.js";

const readPixels = PixelBuffer.prototype.read;

export interface Layer {
  readonly id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  /** Transparency lock: painting changes only pixels that are already non-transparent. */
  alphaLocked?: boolean;
  /** 0..1 */
  opacity: number;
  /**
   * How the layer mixes with the layers below it (absent means normal). Set by
   * imported files such as Aseprite's; Pixiful offers no control for it.
   */
  blend?: BlendMode;
  /** Where an imported layer came from in its source file (see `PixelDocument.origin`). Copied with the layer. */
  origin?: SourceRef;
}

export interface Frame {
  readonly id: string;
  /** Display time in milliseconds. */
  duration: number;
  /** Where an imported frame came from in its source file. Copied with the frame. */
  origin?: SourceRef;
}

/** A clip position for a new frame: before position `occurrence` of clip `clip` (the clip's length appends). */
export interface ClipPlacement {
  readonly clip: string;
  readonly occurrence: number;
}

/** @internal A frame insertion or removal, as the editor's clip bookkeeping sees it. */
export type FrameStructureChange =
  | { readonly kind: "insert"; readonly frameId: string; readonly clipPositions: readonly ClipPlacement[] }
  | { readonly kind: "remove"; readonly frameId: string };

/** Options for `removeFrame` (and `addFrame`) beyond the user's own New, Duplicate and Delete. */
export interface FrameChangeOptions {
  /** `host` changes skip the user's `frames` capability (the host owns the structure); preflight still runs. Default `user`. */
  origin?: "user" | "host";
  /** Undo label (default "Add frame", "Duplicate frame" or "Delete frame"). */
  label?: string;
}

/** Options for `addFrame`. */
export interface FrameInsertOptions extends FrameChangeOptions {
  /** Milliseconds, 10–10000 (default: the duplicated or preceding frame's, or 100). */
  duration?: number;
  /** Initial cels of the new frame: content and, in a host session, the write boundary. */
  cels?: readonly { readonly layerId: string; readonly rect: Rect; readonly data?: Uint32Array }[];
  /** Host clip positions that show the new frame. */
  clipPositions?: readonly ClipPlacement[];
}

/** Layer blend modes (Aseprite's set). */
export type BlendMode =
  | "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "color-dodge" | "color-burn"
  | "hard-light" | "soft-light" | "difference" | "exclusion" | "hue" | "saturation" | "color" | "luminosity"
  | "addition" | "subtract" | "divide";
export const BLEND_MODES: readonly BlendMode[] = [
  "normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn",
  "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity",
  "addition", "subtract", "divide",
];
/** Blends `src` onto `backdrop` with an extra opacity of 0..255. */
export type BlendFunction = (backdrop: Color, src: Color, opacity: number) => Color;

let blenders: Readonly<Record<BlendMode, BlendFunction>> | null = null;
/** Installed by the lazy blend module (`core/blend.ts`); until then every layer composites as normal. */
export function installBlendModes(table: Readonly<Record<BlendMode, BlendFunction>>): void {
  blenders = table;
}
/** Loads the blend modes when a document needs them; resolves at once when it does not. */
export async function ensureBlendModes(layers: readonly Pick<Layer, "blend">[]): Promise<void> {
  if (!blenders && layers.some((l) => l.blend && l.blend !== "normal")) await import("./blend.js");
}
/** The blend function of a layer, or null for normal (Pixiful's own source-over). */
function blenderOf(layer: Layer): BlendFunction | null {
  return layer.blend && layer.blend !== "normal" ? blenders?.[layer.blend] ?? null : null;
}

/**
 * A pointer into an imported file: the index of the layer (or frame) it was read
 * from, and for layers split out by z-order the cel's z offset, or that the
 * layer is a group composited into one image. The format's own module reads it
 * on save to keep what Pixiful does not edit.
 */
export interface SourceRef {
  readonly index: number;
  readonly z?: number;
  readonly baked?: true;
}

/** The file an imported document came from, kept so saving back can preserve what Pixiful does not edit. */
export interface DocumentOrigin {
  readonly format: "aseprite";
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** Where the source canvas's top-left corner now is, after resizes and crops. */
  readonly dx: number;
  readonly dy: number;
}

export type LayerPropertyChange = "appearance" | "metadata";

export type DocChange =
  | { type: "pixels"; layerId: string; frameId: string; rect: Rect }
  | { type: "structure"; layerProperties?: LayerPropertyChange }
  | { type: "palette" }
  | { type: "resize" }
  | { type: "draft"; keys: string[] };

export type Anchor = "nw" | "n" | "ne" | "w" | "c" | "e" | "sw" | "s" | "se";

let idCounter = 0;
const nextId = (prefix: string) => `${prefix}${(++idCounter).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const MAX_SIZE = 4096;

/** Default ceiling for live pixel buffers (all allocated cels together). */
export const DEFAULT_MAX_LIVE_BYTES = 512 * 1024 * 1024;

import { MemoryBudgetError } from "../index.js";
export { MemoryBudgetError };

/** What `assertBudget` can name as the operation that needs too much memory, and the catalog message of each sentence. */
const BUDGET_KEY = {
  "This change": "error.budget.change",
  "Drawing on this layer": "error.budget.draw",
  "Duplicating this layer": "error.budget.duplicateLayer",
  "Duplicating this frame": "error.budget.duplicateFrame",
  "Resizing the canvas": "error.budget.resize",
  "Writing these cels": "error.budget.write",
} as const;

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
  /** Identifies this document for its whole life; tokens and addresses are scoped to it. */
  readonly sessionId = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  /** @internal Host session data (keys, write boundaries, policy), or null for an ordinary document. Not part of the supported `/core` contract: use the host controller. */
  host: HostSessionState | null = null;
  /** Host draft records (detached, frozen values), changed only through `setDrafts`, so Undo covers them. */
  private draftRecords = new Map<string, unknown>();
  /** The imported file this document came from, if any (kept for saving back to that format). */
  origin: DocumentOrigin | null = null;
  /** Called with every refused edit (after nothing was changed). */
  onRefusal: ((r: Refusal) => void) | null = null;
  private preflightDepth = 0;

  /** True while a change is being checked or applied: committed reads and save acknowledgements must wait. */
  get mutating(): boolean {
    return this.preflightDepth > 0 || this.history.busy;
  }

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
  assertBudget(extraBytes: number, what: keyof typeof BUDGET_KEY = "This change"): void {
    const next = this.liveBytes() + extraBytes;
    if (next <= this.maxLiveBytes) return;
    const megabytes = (n: number) => Math.round(n / (1024 * 1024));
    const mb = (n: number) => `${megabytes(n)} MB`;
    throw keyed(
      new MemoryBudgetError(`${what} would use ${mb(next)} of pixel memory (limit ${mb(this.maxLiveBytes)}). Use a smaller canvas, or fewer layers or frames.`),
      BUDGET_KEY[what],
      { count: megabytes(next), limit: megabytes(this.maxLiveBytes) },
    );
  }

  /**
   * The cel buffer for a layer/frame pair, created empty on first access, for writing: a snapshot
   * that still shares its memory takes its own copy first. Readers use `peekCel`.
   */
  cel(layerId: string, frameId: string): PixelBuffer {
    const k = PixelDocument.key(layerId, frameId);
    let b = this.cels.get(k);
    if (b) unshare(b);
    else {
      this.assertBudget(this.width * this.height * 4, "Drawing on this layer");
      b = new PixelBuffer(this.width, this.height);
      this.cels.set(k, b);
    }
    return b;
  }

  /**
   * An independent copy of the document (layers, frames, palette, pixels) without history, for
   * saving and exporting. With `committed`, pixels of edits still in progress (an open stroke, a
   * floating paste preview) are left out, so the copy matches the undo history exactly.
   */
  snapshot(opts: { committed?: boolean } = {}): PixelDocument {
    const copy = this._sharedSnapshot(opts);
    for (const b of copy.cels.values()) unshare(b);
    return copy;
  }

  /**
   * @internal The editor's own save paths: a `snapshot()` whose cels are copy-on-write
   * (src/core/buffer-share.ts). It shares their memory until this document writes a cel through
   * `cel()`, which copies that cel first; cels of open edits (written without `cel()`) are copied
   * now. Readers re-read `buffer.data` after every await, or take `stableBytes`. Call
   * `_releaseShared()` once nothing reads the copy any more.
   */
  _sharedSnapshot(opts: { committed?: boolean } = {}): PixelDocument {
    const copy = new PixelDocument({ width: this.width, height: this.height, palette: this.palette, history: { maxBytes: 0 } });
    copy._restore(this.layers.map((l) => ({ ...l })), this.frames.map((f) => ({ ...f })));
    copy.origin = this.origin;
    copy.draftRecords = new Map(this.draftRecords);
    const open = new Map([...this.openEdits].map((e) => [PixelDocument.key(e.layerId, e.frameId), e]));
    for (const [k, b] of this.cels) {
      const [l, f] = k.split("/") as [string, string];
      if (!this.layer(l) || !this.frame(f)) continue;
      const e = open.get(k);
      const data = e && (opts.committed ? e.original.slice() : b.data.slice());
      copy._setCel(l, f, data ? new PixelBuffer(b.width, b.height, data as Uint32Array<ArrayBuffer>) : shareBuffer(b));
    }
    return copy;
  }

  /**
   * @internal Ends a `_sharedSnapshot()`: later writes to the document no longer copy cels for it
   * (a dropped snapshot would otherwise count until garbage collection). The copy must not be read
   * afterwards: its cels may show later writes.
   */
  _releaseShared(): void {
    for (const b of this.cels.values()) release(b);
  }

  /**
   * Nearest-neighbour sample of a frame (or of one layer's cel when `layerId`
   * is given) at a small size, as RGBA bytes. Reads only the sampled pixels,
   * so thumbnails of large documents cost almost nothing.
   */
  sample(frameId: string, tw: number, th: number, layerId?: string): Uint8ClampedArray<ArrayBuffer> {
    const out = new Uint8ClampedArray(tw * th * 4);
    const view = new Uint32Array(out.buffer);
    const cel = layerId ? this.peekCel(layerId, frameId)?.data : undefined;
    if (layerId && !cel) return out;

    // Resolve the visible cels once for the thumbnail.
    const sources: Array<{ data: Uint32Array; opacity: number; blend: BlendFunction | null }> = [];
    if (!cel) {
      for (const layer of this.layers) {
        if (!layer.visible || layer.opacity <= 0) continue;
        const buffer = this.peekCel(layer.id, frameId);
        if (buffer) sources.push({ data: buffer.data, opacity: layer.opacity, blend: blenderOf(layer) });
      }
      if (!sources.length) return out;
    }

    for (let y = 0; y < th; y++) {
      const sy = Math.min(this.height - 1, Math.floor(((y + 0.5) * this.height) / th));
      for (let x = 0; x < tw; x++) {
        const sx = Math.min(this.width - 1, Math.floor(((x + 0.5) * this.width) / tw));
        const i = sy * this.width + sx;
        let color = 0;
        if (cel) color = cel[i]!;
        else {
          for (const source of sources) {
            const pixel = source.data[i]!;
            if (pixel) color = source.blend ? source.blend(color, pixel, Math.round(source.opacity * 255)) : blendOver(color, pixel, source.opacity);
          }
        }
        view[y * tw + x] = color;
      }
    }
    return out;
  }

  /** The cel if it has been materialised; never allocates. */
  peekCel(layerId: string, frameId: string): PixelBuffer | undefined {
    return this.cels.get(PixelDocument.key(layerId, frameId));
  }

  /** Composited color of one pixel of a frame (visible layers only), without allocating. */
  compositePixel(frameId: string, x: number, y: number): Color {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
    const i = y * this.width + x;
    let c = 0;
    for (const layer of this.layers) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const s = this.cels.get(PixelDocument.key(layer.id, frameId))?.data[i];
      const blend = blenderOf(layer);
      if (s) c = blend ? blend(c, s, Math.round(layer.opacity * 255)) : blendOver(c, s, layer.opacity);
    }
    return c;
  }

  hasCel(layerId: string, frameId: string): boolean {
    return this.cels.has(PixelDocument.key(layerId, frameId));
  }

  /** Whether the cel is allocated in committed state (a cel created by an open, uncommitted edit is not). */
  hasCommittedCel(layerId: string, frameId: string): boolean {
    if (!this.hasCel(layerId, frameId)) return false;
    for (const e of this.openEdits) if (e.layerId === layerId && e.frameId === frameId && e.createdCel) return false;
    return true;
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
    compositeInto(dst, w, r, this.compositeSources(frameId, opts.includeHidden));
    return target;
  }

  /** @internal The cels `composite` folds for a frame, bottom to top: visible (or all) layers with pixels and opacity. */
  compositeSources(frameId: string, includeHidden = false): Array<CompositeSource & { readonly layer: Layer }> {
    const out: Array<CompositeSource & { layer: Layer }> = [];
    for (const layer of this.layers) {
      // `!(opacity > 0)` also skips NaN, which would otherwise reach the kernels.
      if ((!layer.visible && !includeHidden) || !(layer.opacity > 0)) continue;
      const data = this.cels.get(PixelDocument.key(layer.id, frameId))?.data;
      if (data) out.push({ layer, data, opacity: layer.opacity, blend: blenderOf(layer) });
    }
    return out;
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
  /**
   * @internal Set by the editor: the clip changes that go with a frame insertion or removal, applied and
   * reverted inside the same Undo step. Called after preflight and settle, before anything changes; it
   * may throw EditRefusedError to refuse the change.
   */
  frameStructureHook: ((change: FrameStructureChange) => { apply(): void; revert(): void } | null) | null = null;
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

  // ---------------------------------------------------------------- policy

  /** Whether the host policy allows a kind of change (always true without a host session). */
  can(cap: keyof Capabilities): boolean {
    const policy = this.host?.policy;
    const preset = policy?.preset ? PRESET_CAPABILITIES[policy.preset] : undefined;
    return (policy?.capabilities?.[cap] ?? preset?.[cap] ?? ALL_CAPABILITIES[cap]) !== false;
  }

  /** Throws (and reports) EditRefusedError when the policy forbids a kind of change. */
  requireCapability(cap: keyof Capabilities): void {
    if (this.can(cap)) return;
    this.refuseWith(keyed({ code: cap === "replaceDocument" ? "replace-disabled" : cap === "paste" ? "paste-disabled" : cap === "export" ? "export-disabled" : "structure-fixed", message: CAPABILITY_LABEL[cap] }, CAPABILITY_KEY[cap]));
  }

  /** Reports a refusal to listeners and throws it. */
  refuseWith(reason: Refusal): never {
    this.onRefusal?.(reason);
    refuse(reason);
  }

  /** Why a cel may not be written, or null when it may. */
  writeRefusal(layerId: string, frameId: string): Refusal | null {
    const address: CelAddress = { layerId, frameId };
    if (!this.layer(layerId) || !this.frame(frameId)) return keyed<Refusal>({ code: "unknown-address", message: "That layer or frame is not in this document.", address }, "refusal.unknownAddress");
    const w = this.host?.policy.writable;
    if (!w) return null;
    const v = policyVerdict(w(address));
    if (v === null) return null;
    // The host's own reason is the host's words; only the editor's sentence is in the catalogs.
    return v ? { code: "cel-protected", message: v, address } : keyed<Refusal>({ code: "cel-protected", message: "This layer is protected in this frame.", address }, "refusal.celProtected");
  }

  /** Document-space rectangle a cel may hold pixels in (its native bounds in a host session). */
  writeBounds(layerId: string, frameId: string): Rect {
    return this.host?.bounds.get(PixelDocument.key(layerId, frameId)) ?? { x: 0, y: 0, w: this.width, h: this.height };
  }

  /** Runs the host's preflight check; throws (and reports) EditRefusedError when it refuses. */
  preflight(proposal: Omit<EditProposal, "readProposed"> & { readProposed?: EditProposal["readProposed"] }): void {
    const reason = this.checkPolicy("preflight", proposal);
    if (reason) this.refuseWith(reason);
  }

  /** Checks a proposal without publishing a refusal while a preview is still staged. */
  checkPolicy(
    kind: "preflight" | "previewPaint",
    proposal: Omit<EditProposal, "readProposed"> & { readProposed?: EditProposal["readProposed"] },
  ): Refusal | null {
    const fn = this.host?.policy[kind];
    if (!fn) return null;
    this.preflightDepth++;
    let v: string | null;
    try {
      v = policyVerdict(fn({ readProposed: () => undefined, ...proposal }));
    } finally {
      this.preflightDepth--;
    }
    if (v === null) return null;
    return v ? { code: "preflight", message: v } : keyed<Refusal>({ code: "preflight", message: "The app did not allow this change." }, "refusal.preflight");
  }

  /** Native rectangle of a cel with `patch` laid over its current pixels (for preflight). */
  proposedRect(layerId: string, frameId: string, patch?: { r: Rect; after: Uint32Array }): { x: number; y: number; width: number; height: number; data: Uint8ClampedArray } {
    const b = this.writeBounds(layerId, frameId);
    if (patch && patch.r.x === b.x && patch.r.y === b.y && patch.r.w === b.w && patch.r.h === b.h) {
      return { x: b.x, y: b.y, width: b.w, height: b.h, data: new Uint8ClampedArray(patch.after.slice().buffer) };
    }
    const data = this.readRect(layerId, frameId, b);
    if (patch) {
      const view = new Uint32Array(data.buffer);
      const { r, after } = patch;
      const left = Math.max(b.x, r.x);
      const right = Math.min(b.x + b.w, r.x + r.w);
      if (left < right) {
        const top = Math.max(b.y, r.y);
        const bottom = Math.min(b.y + b.h, r.y + r.h);
        for (let y = top; y < bottom; y++) {
          const start = (y - r.y) * r.w + left - r.x;
          view.set(after.subarray(start, start + right - left), (y - b.y) * b.w + left - b.x);
        }
      }
    }
    return { x: b.x, y: b.y, width: b.w, height: b.h, data };
  }

  private planReader(plans: Array<{ layerId: string; frameId: string; r: Rect; after: Uint32Array }>): EditProposal["readProposed"] {
    let index: Map<string, (typeof plans)[number]> | undefined;
    return (address) => {
      if (!address) return undefined;
      index ??= new Map(plans.map((p) => [PixelDocument.key(p.layerId, p.frameId), p]));
      const p = index.get(PixelDocument.key(address.layerId, address.frameId));
      return p ? this.proposedRect(p.layerId, p.frameId, p) : undefined;
    };
  }

  /** @internal Releases a cel buffer so the cel is unallocated again (rollback of an edit that created it). */
  _dropCel(layerId: string, frameId: string): void {
    this.cels.delete(PixelDocument.key(layerId, frameId));
  }

  private structural(
    label: string,
    apply: () => void,
    revert: () => void,
    bytes = 64,
    cap: keyof Capabilities = "layers",
    layerProperties?: LayerPropertyChange,
    opts: { origin?: "user" | "host"; frameChange?: FrameStructureChange } = {},
  ): void {
    const origin = opts.origin ?? "user";
    // Capabilities limit the user; a host command changes the structure the host itself defined.
    if (origin === "user") this.requireCapability(cap);
    this.preflight({ label, origin, changes: [{ kind: "structure" }] });
    this.settle();
    // Clips showing the frames change in the same step, so Undo and Redo restore them with the frames.
    const clips = opts.frameChange && this.frameStructureHook ? this.frameStructureHook(opts.frameChange) : null;
    const notify = () => this.emit(layerProperties ? { type: "structure", layerProperties } : { type: "structure" });
    apply();
    clips?.apply();
    this.history.push({
      label,
      origin,
      bytes,
      changes: [{ kind: "structure" }],
      redo: () => {
        apply();
        clips?.apply();
        notify();
      },
      undo: () => {
        revert();
        clips?.revert();
        notify();
      },
    });
    notify();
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
    this.requireCapability("layers");
    const src = this.layer(id);
    if (!src) return null;
    const idx = this.layerIndex(id);
    const copy: Layer = { ...src, id: nextId("l"), name: `${src.name} copy` };
    const celBytes = this.width * this.height * 4;
    const estimate = this.frames.filter((f) => this.hasCel(id, f.id)).length * celBytes;
    this.assertBudget(estimate, "Duplicating this layer");
    // Captured lazily on the first apply, i.e. after structural() has run the preflight and settled
    // open edits: a pending paste that its settle refuses never reaches the copy, and a refused
    // duplicate leaves a floating selection untouched.
    let bufs: Array<readonly [string, PixelBuffer]> | null = null;
    this.structural(
      "Duplicate layer",
      () => {
        if (!bufs) {
          this.assertBudget(this.frames.filter((f) => this.hasCel(id, f.id)).length * celBytes, "Duplicating this layer");
          bufs = this.frames.filter((f) => this.hasCel(id, f.id)).map((f) => [f.id, this.peekCel(id, f.id)!.clone()] as const);
        }
        this.layers.splice(idx + 1, 0, copy);
        for (const [fid, b] of bufs) this.cels.set(PixelDocument.key(copy.id, fid), b);
      },
      () => {
        this.layers.splice(this.layerIndex(copy.id), 1);
        for (const [fid] of bufs ?? []) this.cels.delete(PixelDocument.key(copy.id, fid));
      },
      estimate + 64,
    );
    return copy;
  }

  removeLayer(id: string): boolean {
    const idx = this.layerIndex(id);
    if (idx < 0 || this.layers.length <= 1) return false;
    const layer = this.layers[idx]!;
    const capture = () => this.frames
      .map((f) => [PixelDocument.key(id, f.id), this.cels.get(PixelDocument.key(id, f.id))] as const)
      .filter((e): e is readonly [string, PixelBuffer] => !!e[1]);
    // What Undo restores is captured on the first apply, after the preflight and the settle of open
    // edits (a refused edit may have created a cel that must not come back).
    let removed: Array<readonly [string, PixelBuffer]> | null = null;
    this.structural(
      "Delete layer",
      () => {
        removed ??= capture();
        this.layers.splice(idx, 1);
        for (const [k] of removed) this.cels.delete(k);
      },
      () => {
        this.layers.splice(idx, 0, layer);
        for (const [k, b] of removed ?? []) this.cels.set(k, b);
      },
      capture().reduce((n, [, b]) => n + b.data.byteLength, 64),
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
    this.requireCapability("layers");
    this.preflight({ label: "Merge down", origin: "user", changes: [{ kind: "structure" }] });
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
    // The upper layer's blend mode is applied against the lower layer's pixels (as Aseprite's Merge Down does).
    const upBlend = blenderOf(upper);
    const merged = frames.map((fid) => {
      const out = new PixelBuffer(this.width, this.height);
      const lo = this.cels.get(PixelDocument.key(lower.id, fid))?.data;
      const up = this.cels.get(PixelDocument.key(upper.id, fid))?.data;
      for (let i = 0; i < out.data.length; i++) {
        let c = 0;
        if (lo && lo[i]) c = blendOver(0, lo[i]!, lowOp);
        if (up && up[i]) c = upBlend ? upBlend(c, up[i]!, Math.round(upOp * 255)) : blendOver(c, up[i]!, upOp);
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
    if ("opacity" in patch && !Number.isFinite(patch.opacity)) throw new RangeError("Layer opacity must be a finite number.");
    const prev: Partial<Layer> = {};
    for (const k of Object.keys(patch) as Array<keyof typeof patch>) (prev as Record<string, unknown>)[k] = layer[k];
    if (Object.keys(patch).every((k) => (prev as Record<string, unknown>)[k] === (patch as Record<string, unknown>)[k])) return;
    const affectsAppearance = ("visible" in patch && patch.visible !== prev.visible) ||
      ("opacity" in patch && patch.opacity !== prev.opacity);
    this.structural(label, () => Object.assign(layer, patch), () => Object.assign(layer, prev), 64,
      "layerProperties", affectsAppearance ? "appearance" : "metadata");
  }

  addFrame(afterIndex = this.frames.length - 1, duplicateFrom?: string, opts: FrameInsertOptions = {}): Frame {
    const origin = opts.origin ?? "user";
    if (origin === "user") this.requireCapability("frames");
    const src = duplicateFrom ? this.frame(duplicateFrom) : undefined;
    const frame: Frame = { id: nextId("f"), duration: opts.duration ?? src?.duration ?? this.frames[afterIndex]?.duration ?? 100, ...(src?.origin ? { origin: src.origin } : {}) };
    const celBytes = this.width * this.height * 4;
    const given = opts.cels ?? [];
    const estimate = (src ? this.layers.filter((l) => this.hasCel(l.id, src.id)).length : given.filter((c) => c.data).length) * celBytes;
    if (src) this.assertBudget(estimate, "Duplicating this frame");
    else if (estimate) {
      this.assertBudget(estimate, "Writing these cels");
      this.requireHistoryRoom(estimate + 64);
    }
    // A duplicate copies settled pixels only: captured on the first apply, after preflight and settle.
    let copies: Array<readonly [string, PixelBuffer]> | null = null;
    const created = () => given.filter((c) => c.data).map((c) => {
      const b = new PixelBuffer(this.width, this.height);
      b.write(c.rect, c.data!);
      return [c.layerId, b] as const;
    });
    this.structural(
      opts.label ?? (src ? "Duplicate frame" : "Add frame"),
      () => {
        if (!copies) {
          if (src) this.assertBudget(this.layers.filter((l) => this.hasCel(l.id, src.id)).length * celBytes, "Duplicating this frame");
          copies = src ? this.layers.filter((l) => this.hasCel(l.id, src.id)).map((l) => [l.id, this.peekCel(l.id, src.id)!.clone()] as const) : created();
        }
        this.frames.splice(afterIndex + 1, 0, frame);
        for (const [lid, b] of copies) this.cels.set(PixelDocument.key(lid, frame.id), b);
        // Kept after Undo: a frame id is never reused, so a stale boundary is inert until Redo.
        if (this.host) for (const c of given) this.host.bounds.set(PixelDocument.key(c.layerId, frame.id), { ...c.rect });
      },
      () => {
        this.frames.splice(this.frameIndex(frame.id), 1);
        for (const [lid] of copies ?? []) this.cels.delete(PixelDocument.key(lid, frame.id));
      },
      estimate + 64,
      "frames",
      undefined,
      { origin, frameChange: { kind: "insert", frameId: frame.id, clipPositions: opts.clipPositions ?? [] } },
    );
    return frame;
  }

  removeFrame(id: string, opts: FrameChangeOptions = {}): boolean {
    const idx = this.frameIndex(id);
    if (idx < 0 || this.frames.length <= 1) return false;
    const frame = this.frames[idx]!;
    const capture = () => this.layers
      .map((l) => [PixelDocument.key(l.id, id), this.cels.get(PixelDocument.key(l.id, id))] as const)
      .filter((e): e is readonly [string, PixelBuffer] => !!e[1]);
    // Captured on the first apply, after preflight and the settle of open edits.
    let removed: Array<readonly [string, PixelBuffer]> | null = null;
    this.structural(
      opts.label ?? "Delete frame",
      () => {
        removed ??= capture();
        this.frames.splice(idx, 1);
        for (const [k] of removed) this.cels.delete(k);
      },
      () => {
        this.frames.splice(idx, 0, frame);
        for (const [k, b] of removed ?? []) this.cels.set(k, b);
      },
      capture().reduce((n, [, b]) => n + b.data.byteLength, 64),
      "frames",
      undefined,
      { origin: opts.origin, frameChange: { kind: "remove", frameId: id } },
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
    this.structural("Reorder frame", () => move(from, to), () => move(to, from), 64, "frames");
  }

  setFrameDuration(id: string, ms: number): void {
    const f = this.frame(id);
    if (!Number.isFinite(ms)) return; // NaN would pass the clamp and reach the GIF encoder as a zero delay
    const v = Math.max(10, Math.min(10000, Math.round(ms)));
    if (!f || f.duration === v) return;
    const prev = f.duration;
    this.structural("Frame duration", () => (f.duration = v), () => (f.duration = prev), 64, "timing");
  }

  setPalette(colors: Color[], label = "Edit palette"): void {
    this.requireCapability("palette");
    this.preflight({ label, origin: "user", changes: [{ kind: "palette" }] });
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
    this.history.push({ label, bytes: next.length * 4 + 64, changes: [{ kind: "palette" }], redo: apply, undo: revert });
  }

  /**
   * Resizes the canvas (not scaling): content stays put relative to `anchor`.
   */
  resize(width: number, height: number, anchor: Anchor = "c"): void {
    assertSize(width, height);
    if (width === this.width && height === this.height) return;
    this.requireCapability("canvasSize");
    this.preflight({ label: "Resize canvas", origin: "user", changes: [{ kind: "structure" }] });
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
    const oldOrigin = this.origin;
    const newOrigin = oldOrigin && { ...oldOrigin, dx: oldOrigin.dx + ox, dy: oldOrigin.dy + oy };
    const apply = (w: number, h: number, cels: Map<string, PixelBuffer>, origin = oldOrigin) => {
      this.width = w;
      this.height = h;
      this.cels = new Map(cels);
      this.origin = origin;
      this.emit({ type: "resize" });
    };
    apply(width, height, newCels, newOrigin);
    let bytes = 64;
    for (const b of oldCels.values()) bytes += b.data.byteLength;
    for (const b of newCels.values()) bytes += b.data.byteLength;
    this.history.push({
      label: "Resize canvas",
      bytes,
      changes: [{ kind: "structure" }],
      redo: () => apply(width, height, newCels, newOrigin),
      undo: () => apply(oldW, oldH, oldCels),
    });
  }

  /** Crops every cel to `rect`. */
  crop(rect: Rect): void {
    const r = clipRect(rect, this.width, this.height);
    if (r.w < 1 || r.h < 1) return;
    this.requireCapability("canvasSize");
    this.preflight({ label: "Crop", origin: "user", changes: [{ kind: "structure" }] });
    this.settle();
    const oldW = this.width;
    const oldH = this.height;
    const oldCels = new Map(this.cels);
    const newCels = new Map<string, PixelBuffer>();
    for (const [k, b] of oldCels) newCels.set(k, new PixelBuffer(r.w, r.h, b.read(r)));
    const oldOrigin = this.origin;
    const newOrigin = oldOrigin && { ...oldOrigin, dx: oldOrigin.dx - r.x, dy: oldOrigin.dy - r.y };
    const apply = (w: number, h: number, cels: Map<string, PixelBuffer>, origin = oldOrigin) => {
      this.width = w;
      this.height = h;
      this.cels = new Map(cels);
      this.origin = origin;
      this.emit({ type: "resize" });
    };
    apply(r.w, r.h, newCels, newOrigin);
    this.history.push({
      label: "Crop",
      changes: [{ kind: "structure" }],
      bytes: (oldW * oldH + r.w * r.h) * 4 * oldCels.size,
      redo: () => apply(r.w, r.h, newCels, newOrigin),
      undo: () => apply(oldW, oldH, oldCels),
    });
  }

  // ---------------------------------------------------------------- checked host edits

  /** Copies a rectangle of a cel as straight RGBA bytes (R,G,B,A per pixel, row-major). Never allocates the cel. */
  readRect(layerId: string, frameId: string, r: Rect, opts: { committed?: boolean } = {}): Uint8ClampedArray<ArrayBuffer> {
    const bytes = r.w * r.h * 4;
    const cel = this.peekCel(layerId, frameId);
    if (!cel) return new Uint8ClampedArray(bytes);
    const open = opts.committed ? [...this.openEdits].find((e) => e.layerId === layerId && e.frameId === frameId) : undefined;
    const source = open ? new PixelBuffer(cel.width, cel.height, open.original) : cel;
    // Native rectangles already get their own storage from read(). Reuse that
    // copy as RGBA when there is no clipping or padding to account for.
    const read = source.read;
    let packed: Uint32Array<ArrayBuffer> | undefined;
    if (read === readPixels && bytes >= 0 && bytes <= cel.width * cel.height * 4 && bytes % 4 === 0) {
      packed = Reflect.apply(read, source, [r]);
      if (packed.byteLength === bytes) return new Uint8ClampedArray(packed.buffer);
    }
    const out = new Uint8ClampedArray(bytes);
    new Uint32Array(out.buffer).set(packed ?? Reflect.apply(read, source, [r]));
    return out;
  }

  private validateTargets(targets: readonly CelAddress[]): void {
    if (!Array.isArray(targets) || targets.length === 0) this.refuseWith(keyed({ code: "invalid-input", message: "Name at least one cel." }, "refusal.cels.none"));
    if (targets.length > this.layers.length * this.frames.length) this.refuseWith(keyed({ code: "invalid-input", message: "Too many cels in one change." }, "refusal.cels.tooMany"));
    const seen = new Set<string>();
    for (const t of targets) {
      if (!t || typeof t.layerId !== "string" || typeof t.frameId !== "string") this.refuseWith(keyed({ code: "invalid-input", message: "Each cel needs a layerId and a frameId." }, "refusal.cels.incomplete"));
      const k = PixelDocument.key(t.layerId, t.frameId);
      if (seen.has(k)) this.refuseWith(keyed({ code: "duplicate-address", message: "The same cel is named twice in one change.", address: { layerId: t.layerId, frameId: t.frameId } }, "refusal.cels.duplicate"));
      seen.add(k);
      const r = this.writeRefusal(t.layerId, t.frameId);
      if (r) this.refuseWith(r);
    }
  }

  private requireIdle(): void {
    if (this.history.stepping) this.refuseWith(keyed({ code: "busy", message: "The editor is still applying a change. Try again after it finishes." }, "refusal.busy"));
  }

  private requireHistoryRoom(bytes: number): void {
    if (bytes > this.history.limitBytes) this.refuseWith(keyed({ code: "budget", message: "This change is too large to keep undoable. Change fewer or smaller cels at once." }, "refusal.tooLargeToUndo"));
  }

  /** The common offset range that keeps every visible pixel in its native cel. */
  translationLimits(targets: readonly CelAddress[]): { minX: number; maxX: number; minY: number; maxY: number } {
    let minX = -Infinity, maxX = Infinity, minY = -Infinity, maxY = Infinity;
    for (const { layerId, frameId } of targets) {
      const cel = this.peekCel(layerId, frameId);
      if (!cel) continue;
      const b = this.writeBounds(layerId, frameId);
      const right = b.x + b.w - 1;
      const bottom = b.y + b.h - 1;
      const { data, width } = cel;
      for (let y = b.y; y <= bottom; y++) {
        const row = y * width;
        let left = b.x;
        while (left <= right && !(data[row + left]! >>> 24)) left++;
        if (left > right) continue;
        let last = right;
        while (last > left && !(data[row + last]! >>> 24)) last--;
        minX = Math.max(minX, b.x - left);
        maxX = Math.min(maxX, right - last);
        minY = Math.max(minY, b.y - y);
        maxY = Math.min(maxY, bottom - y);
      }
    }
    return { minX, maxX, minY, maxY };
  }

  /** Fits a keyboard step by looking only at the strips it could push outside. */
  clampNudge(targets: readonly CelAddress[], dx: number, dy: number): [number, number] {
    for (const { layerId, frameId } of targets) {
      if (!dx && !dy) break;
      const cel = this.peekCel(layerId, frameId);
      if (!cel) continue;
      const b = this.writeBounds(layerId, frameId);
      const { data, width } = cel;
      const xStep = Math.sign(dx);
      const yStep = Math.sign(dy);
      const xEdge = dx > 0 ? b.x + b.w - 1 : b.x;
      const yEdge = dy > 0 ? b.y + b.h - 1 : b.y;
      horizontal: for (let room = 0; room < Math.min(Math.abs(dx), b.w); room++) {
        const x = xEdge - room * xStep;
        for (let y = b.y; y < b.y + b.h; y++) {
          if (!(data[y * width + x]! >>> 24)) continue;
          dx = room * xStep;
          break horizontal;
        }
      }
      vertical: for (let room = 0; room < Math.min(Math.abs(dy), b.h); room++) {
        const row = (yEdge - room * yStep) * width;
        for (let x = b.x; x < b.x + b.w; x++) {
          if (!(data[row + x]! >>> 24)) continue;
          dy = room * yStep;
          break vertical;
        }
      }
    }
    return [dx, dy];
  }

  /**
   * Moves the whole content of one or more cels by an integer number of
   * document pixels, inside each cel's write boundary. Every member is checked
   * before anything changes: unless `allowClipping`, a visible pixel (alpha > 0)
   * that would leave its boundary refuses the entire move. Words that land
   * outside are dropped (only fully transparent ones when clipping is not
   * allowed); vacated pixels become 0,0,0,0. Layers, frames, timing and other
   * cels are untouched. Returns the recorded command, or null for a no-op.
   */
  translateCels(targets: readonly CelAddress[], dx: number, dy: number, opts: { label?: string; origin?: "user" | "host"; allowClipping?: boolean } = {}): Command | null {
    this.requireIdle();
    if (!Number.isSafeInteger(dx) || !Number.isSafeInteger(dy)) this.refuseWith(keyed({ code: "invalid-input", message: "Move by whole pixels." }, "refusal.wholePixels"));
    this.validateTargets(targets);
    if (dx === 0 && dy === 0) return null;
    const label = opts.label ?? "Move";
    const plans: Array<{ layerId: string; frameId: string; r: Rect; before: Uint32Array; after: Uint32Array }> = [];
    for (const t of targets) {
      const cel = this.peekCel(t.layerId, t.frameId);
      if (!cel) continue;
      const bounds = this.writeBounds(t.layerId, t.frameId);
      const right = bounds.x + bounds.w;
      const bottom = bounds.y + bounds.h;
      // Only source pixels with destinations inside this rectangle can survive.
      const fromLeft = Math.max(bounds.x, bounds.x - dx);
      const fromTop = Math.max(bounds.y, bounds.y - dy);
      const fromRight = Math.min(right, right - dx);
      const fromBottom = Math.min(bottom, bottom - dy);
      let minX = right, minY = bottom, maxX = -1, maxY = -1;
      const { data, width } = cel;
      const checkClipping = !opts.allowClipping;
      for (let y = bounds.y; y < bottom; y++) {
        const row = y * width;
        let left = bounds.x;
        while (left < right && data[row + left] === 0) left++;
        if (left === right) continue;
        let last = right - 1;
        while (last > left && data[row + last] === 0) last--;
        if (checkClipping && (left < fromLeft || last >= fromRight || y < fromTop || y >= fromBottom)) {
          const endsOutside = y < fromTop || y >= fromBottom || fromLeft >= fromRight;
          for (let x = left; x <= last; x++) {
            if (!endsOutside && x >= fromLeft && x < fromRight) x = fromRight;
            if (x > last) break;
            if (data[row + x]! >>> 24) {
              this.refuseWith(keyed({ code: "clipped", message: "That move would push pixels outside this part's area. Nothing was moved.", address: { layerId: t.layerId, frameId: t.frameId } }, "refusal.clipped.move"));
            }
          }
        }
        if (left < minX) minX = left;
        if (last > maxX) maxX = last;
        if (y < minY) minY = y;
        maxY = y;
      }
      if (maxX < minX) continue;
      const old = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
      const x0 = Math.max(minX, fromLeft);
      const y0 = Math.max(minY, fromTop);
      const x1 = Math.min(maxX + 1, fromRight);
      const y1 = Math.min(maxY + 1, fromBottom);
      const survives = x0 < x1 && y0 < y1;
      const r = survives ? unionRect(old, { x: x0 + dx, y: y0 + dy, w: x1 - x0, h: y1 - y0 }) : old;
      const before = cel.read(r);
      const after = new Uint32Array(before.length);
      if (survives) {
        for (let y = y0; y < y1; y++) {
          const row = y * width;
          after.set(data.subarray(row + x0, row + x1), (y + dy - r.y) * r.w + x0 + dx - r.x);
        }
      }
      plans.push({ layerId: t.layerId, frameId: t.frameId, r, before, after });
    }
    if (!plans.length) return null;
    const bytes = plans.reduce((n, p) => n + p.before.byteLength * 2 + 48, 96);
    this.requireHistoryRoom(bytes);
    const changes: ChangeSummary[] = plans.map((p) => ({ kind: "pixels", layerId: p.layerId, frameId: p.frameId, rect: { ...p.r } }));
    this.preflight({ label, origin: opts.origin ?? "user", changes, readProposed: this.planReader(plans) });
    return this.applyPatches(label, plans, bytes, changes, opts.origin ?? "user");
  }

  /**
   * Replaces rectangles of one or more cels with straight RGBA bytes, all or
   * nothing. Each write must lie inside the document and its cel's write
   * boundary; `data` must hold exactly width × height × 4 bytes.
   */
  writeCels(writes: ReadonlyArray<CelAddress & { x: number; y: number; width: number; height: number; data: Uint8Array | Uint8ClampedArray }>, opts: { label?: string; origin?: "user" | "host" } = {}): Command | null {
    this.requireIdle();
    if (!Array.isArray(writes)) this.refuseWith(keyed({ code: "invalid-input", message: "Pass an array of cel writes." }, "refusal.write.notArray"));
    this.validateTargets(writes);
    const label = opts.label ?? "Replace pixels";
    let newCels = 0;
    for (const w of writes) {
      const address = { layerId: w.layerId, frameId: w.frameId };
      const ints = [w.x, w.y, w.width, w.height].every((n) => Number.isSafeInteger(n));
      if (!ints || w.width < 1 || w.height < 1) this.refuseWith(keyed({ code: "invalid-input", message: "A write needs whole-number x, y, width and height (width and height at least 1).", address }, "refusal.write.rect"));
      if (!(w.data instanceof Uint8Array || w.data instanceof Uint8ClampedArray) || w.data.length !== w.width * w.height * 4) {
        this.refuseWith(keyed({ code: "invalid-input", message: `Pixel data must be ${w.width * w.height * 4} bytes of RGBA (width × height × 4).`, address }, "refusal.write.bytes", { count: w.width * w.height * 4 }));
      }
      const b = this.writeBounds(w.layerId, w.frameId);
      if (w.x < b.x || w.y < b.y || w.x + w.width > b.x + b.w || w.y + w.height > b.y + b.h) {
        this.refuseWith(keyed({ code: "out-of-bounds", message: "That write is outside this cel's area.", address }, "refusal.write.outside"));
      }
      if (!this.hasCel(w.layerId, w.frameId)) newCels++;
    }
    this.assertBudget(newCels * this.width * this.height * 4, "Writing these cels");
    const plans: Array<{ layerId: string; frameId: string; r: Rect; before: Uint32Array; after: Uint32Array }> = [];
    for (const w of writes) {
      const r = { x: w.x, y: w.y, w: w.width, h: w.height };
      const cel = this.peekCel(w.layerId, w.frameId);
      const before = cel ? cel.read(r) : new Uint32Array(r.w * r.h);
      const bytes = new Uint8Array(r.w * r.h * 4);
      bytes.set(w.data);
      const after = new Uint32Array(bytes.buffer);
      let changed = false;
      for (let i = 0; i < after.length && !changed; i++) if (after[i] !== before[i]) changed = true;
      if (changed) plans.push({ layerId: w.layerId, frameId: w.frameId, r, before, after });
    }
    if (!plans.length) return null;
    const bytes = plans.reduce((n, p) => n + p.before.byteLength * 2 + 48, 96);
    this.requireHistoryRoom(bytes);
    const changes: ChangeSummary[] = plans.map((p) => ({ kind: "pixels", layerId: p.layerId, frameId: p.frameId, rect: { ...p.r } }));
    this.preflight({ label, origin: opts.origin ?? "host", changes, readProposed: this.planReader(plans) });
    return this.applyPatches(label, plans, bytes, changes, opts.origin ?? "host");
  }

  private applyPatches(
    label: string,
    plans: Array<{ layerId: string; frameId: string; r: Rect; before: Uint32Array; after: Uint32Array }>,
    bytes: number,
    changes: ChangeSummary[],
    origin: "user" | "host",
  ): Command {
    this.settle();
    // Cels this change allocates go back to unallocated when it is undone or rolled back.
    const fresh = new Set(plans.filter((p) => !this.hasCel(p.layerId, p.frameId)).map((p) => PixelDocument.key(p.layerId, p.frameId)));
    const apply = (which: "before" | "after") => {
      for (const p of plans) {
        if (!this.layer(p.layerId) || !this.frame(p.frameId)) continue;
        if (which === "before" && fresh.has(PixelDocument.key(p.layerId, p.frameId))) {
          this._dropCel(p.layerId, p.frameId);
          continue;
        }
        const cel = this.cel(p.layerId, p.frameId);
        if (cel.width !== this.width || cel.height !== this.height) continue;
        cel.write(p.r, p[which]);
      }
      for (const p of plans) this.emit({ type: "pixels", layerId: p.layerId, frameId: p.frameId, rect: { ...p.r } });
    };
    apply("after");
    const cmd: Command = { label, bytes, origin, changes, undo: () => apply("before"), redo: () => apply("after") };
    this.history.push(cmd);
    return cmd;
  }

  // ---------------------------------------------------------------- draft records

  /** A host draft record (a frozen copy), or undefined. */
  getDraft(key: string): unknown {
    return this.draftRecords.get(key);
  }

  draftEntries(): Array<[string, unknown]> {
    return [...this.draftRecords.entries()];
  }

  /**
   * Sets or deletes (value `undefined`) host draft records as one undoable
   * step. Values are JSON data, copied and frozen before anything changes.
   */
  setDrafts(patch: Readonly<Record<string, unknown>>, opts: { label?: string; origin?: "user" | "host" } = {}): Command | null {
    this.requireIdle();
    if (!patch || typeof patch !== "object") this.refuseWith(keyed({ code: "invalid-input", message: "Pass an object of draft records." }, "refusal.drafts.notObject"));
    const label = opts.label ?? "Edit";
    const next = new Map<string, unknown>();
    const prev = new Map<string, unknown>();
    let bytes = 64;
    for (const [key, value] of Object.entries(patch)) {
      if (!key || key.length > 256) this.refuseWith(keyed({ code: "invalid-input", message: "Draft keys must be 1 to 256 characters." }, "refusal.drafts.keyLength"));
      let json: string | undefined;
      try {
        json = value === undefined ? undefined : JSON.stringify(value);
      } catch {
        this.refuseWith(keyed({ code: "invalid-input", message: `Draft "${key}" is not JSON data.` }, "refusal.drafts.notJson", { key }));
      }
      if (value !== undefined && json === undefined) this.refuseWith(keyed({ code: "invalid-input", message: `Draft "${key}" is not JSON data.` }, "refusal.drafts.notJson", { key }));
      const old = this.draftRecords.get(key);
      const oldJson = old === undefined ? undefined : JSON.stringify(old);
      if (oldJson === json) continue;
      prev.set(key, old);
      next.set(key, json === undefined ? undefined : deepFreeze(JSON.parse(json)));
      bytes += ((oldJson?.length ?? 0) + (json?.length ?? 0)) * 2;
    }
    if (!next.size) return null;
    this.requireHistoryRoom(bytes);
    const changes: ChangeSummary[] = [{ kind: "draft", keys: [...next.keys()] }];
    this.preflight({ label, origin: opts.origin ?? "host", changes });
    this.settle();
    const apply = (values: Map<string, unknown>) => {
      for (const [k, v] of values) {
        if (v === undefined) this.draftRecords.delete(k);
        else this.draftRecords.set(k, v);
      }
      this.emit({ type: "draft", keys: [...values.keys()] });
    };
    apply(next);
    const cmd: Command = { label, bytes, origin: opts.origin ?? "host", changes, undo: () => apply(prev), redo: () => apply(next) };
    this.history.push(cmd);
    return cmd;
  }

  /** Groups several history entries made inside `fn` into one undo step (all or nothing). */
  batch(label: string, fn: () => void): void {
    this.history.group(label, fn);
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

const getCel = PixelDocument.prototype.cel;
const hasCel = PixelDocument.prototype.hasCel;

/** Edge length of the square tiles that undo patches are recorded in. */
export const PATCH_TILE = 32;

/** A stroke often enters a tile from the bottom or right. Check the far corners
 * before scanning the whole unchanged prefix. A miss still compares every word. */
function changedTile(r: Rect, w: number, before: Uint32Array, data: Uint32Array): boolean {
  const first = r.y * w + r.x, last = first + (r.h - 1) * w;
  const right = r.w - 1;
  if (data[last] !== before[last] || data[last + right] !== before[last + right] ||
      data[first + right] !== before[first + right]) return true;
  for (let row = first; row <= last; row += w) {
    for (let i = row; i <= row + right; i++) if (data[i] !== before[i]) return true;
  }
  return false;
}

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
  private readonly before: Uint32Array<ArrayBuffer>;
  private readonly tilesX: number;
  private tiles = new Set<number>();
  private stroke?: {
    tiles: Map<number, { r: Rect; before: Uint32Array; after: Uint32Array<ArrayBuffer>; changed: boolean }>;
    pending: Set<number>;
  };
  private bounds: Rect | null = null;
  private stagedPaint: { rect: Rect | null } | null = null;
  private done = false;
  private rejected = false;
  /** Write boundary when smaller than the cel (host sessions); pixels outside it are kept. */
  private readonly limit: Rect | null;
  /** Where the edit came from, for the committed-change feed. */
  origin: "user" | "host" = "user";
  /** True when this edit allocated the cel (it was never drawn before). */
  readonly createdCel: boolean;

  constructor(
    private readonly doc: PixelDocument,
    readonly layerId: string,
    readonly frameId: string,
    readonly label: string,
  ) {
    const refusal = doc.writeRefusal(layerId, frameId);
    if (refusal) doc.refuseWith(refusal);
    this.createdCel = !doc.hasCel(layerId, frameId);
    this.buffer = doc.cel(layerId, frameId);
    // The first edit of an unallocated cel already starts with all zero words.
    this.before = this.createdCel && doc.cel === getCel && doc.hasCel === hasCel
      ? new Uint32Array(this.buffer.data.length)
      : this.buffer.data.slice();
    const b = doc.writeBounds(layerId, frameId);
    this.limit = b.x === 0 && b.y === 0 && b.w === this.buffer.width && b.h === this.buffer.height ? null : b;
    this.tilesX = Math.ceil(this.buffer.width / PATCH_TILE);
    doc._trackEdit(this, true);
  }

  get dirtyRect(): Rect | null {
    return this.bounds;
  }

  get commitRefused(): boolean {
    return this.rejected;
  }

  /** Read-only view of the cel as it was when the edit began. */
  get original(): Uint32Array<ArrayBuffer> {
    return this.before;
  }

  touch(rect: Rect): void {
    let r = clipRect(rect, this.buffer.width, this.buffer.height);
    if (r.w < 1 || r.h < 1) return;
    const lim = this.limit;
    if (lim) {
      // Pixels outside the write boundary keep their original values.
      const w = this.buffer.width;
      const d = this.buffer.data;
      for (let y = r.y; y < r.y + r.h; y++) {
        const inY = y >= lim.y && y < lim.y + lim.h;
        for (let x = r.x; x < r.x + r.w; x++) {
          if (inY && x >= lim.x && x < lim.x + lim.w) continue;
          const j = y * w + x;
          d[j] = this.before[j]!;
        }
      }
      const outer = r;
      r = clipRect({ x: Math.max(outer.x, lim.x), y: Math.max(outer.y, lim.y), w: Math.min(outer.x + outer.w, lim.x + lim.w) - Math.max(outer.x, lim.x), h: Math.min(outer.y + outer.h, lim.y + lim.h) - Math.max(outer.y, lim.y) }, this.buffer.width, this.buffer.height);
      if (r.w < 1 || r.h < 1) {
        if (!this.stagedPaint) this.emitPixels(outer);
        return;
      }
    }
    this.trackRect(r);
    this.emitPixels(r);
  }

  /** @internal Records the live footprint of an unrestricted floating preview. The previous
   * destination has already been restored by the caller and is dirty for display only. */
  _recordFloating(source: Rect, overhang: Rect | null, dirty: Rect): void {
    const b = this.bounds;
    // The source already owns every tile inside these bounds. As long as the
    // new destination fits inside it, the live footprint is unchanged.
    if (overhang || !b || b.x !== source.x || b.y !== source.y || b.w !== source.w || b.h !== source.h) {
      this.tiles.clear();
      this.bounds = null;
      this.trackRect(source);
      if (overhang) this.trackRect(overhang);
    }
    this.emitPixels({ ...dirty });
  }

  /** @internal Prepare undo during wide freehand strokes. Only previewPaint flushes a sample. */
  _prepareStroke(): void {
    if (this.buffer.read === readPixels) this.stroke = { tiles: new Map(), pending: new Set() };
  }

  private trackRect(r: Rect): void {
    if (!this.stagedPaint) this.stroke = undefined;
    const tx0 = Math.floor(r.x / PATCH_TILE);
    const ty0 = Math.floor(r.y / PATCH_TILE);
    const tx1 = Math.floor((r.x + r.w - 1) / PATCH_TILE);
    const ty1 = Math.floor((r.y + r.h - 1) / PATCH_TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const t = ty * this.tilesX + tx;
      this.tiles.add(t);
      this.stroke?.pending.add(t);
    }
    this.bounds = unionRect(this.bounds, r);
  }

  private emitPixels(rect: Rect): void {
    if (this.stagedPaint) this.stagedPaint.rect = unionRect(this.stagedPaint.rect, rect);
    else this.doc.emit({ type: "pixels", layerId: this.layerId, frameId: this.frameId, rect });
  }

  private prepareTiles(): void {
    if (!this.stroke) return;
    // Bound the extra pixel storage to 2 MiB, even on a long no-op stroke.
    if (this.tiles.size > 256) {
      this.stroke = undefined;
      return;
    }
    // One before-image per tile. Repeated samples over the same area share
    // one redo copy until the stroke reaches another tile or commits.
    const { data, width } = this.buffer;
    const { tiles, pending } = this.stroke;
    for (const t of pending) {
      let patch = tiles.get(t);
      if (!patch) {
        const r = this.tileRect(t);
        patch = { r, before: copyRows(this.before, width, r), after: new Uint32Array(r.w * r.h), changed: false };
        tiles.set(t, patch);
      }
      copyRows(data, width, patch.r, patch.after);
      patch.changed = changedTile(patch.r, width, this.before, data);
    }
    pending.clear();
  }

  /**
   * Applies an input sample while withholding pixel events until the host accepts it. Either way
   * the sample sends one pixel event, for the union of what it touched: a fast move stamps many
   * times, and each event runs every document listener.
   */
  previewPaint(update: () => void): Refusal | null {
    const { doc, layerId, frameId } = this;
    if (!doc.host?.policy.previewPaint) {
      if (this.stagedPaint) {
        update();
        return null;
      }
      const staged: { rect: Rect | null } = { rect: null };
      this.stagedPaint = staged;
      try {
        update();
      } finally {
        this.stagedPaint = null;
      }
      if (this.stroke && this.stroke.tiles.size !== this.tiles.size) this.prepareTiles();
      if (staged.rect) this.emitPixels(staged.rect);
      return null;
    }
    this.stroke = undefined;
    const native = doc.writeBounds(layerId, frameId);
    const before = this.buffer.read(native);
    const previousBounds = this.bounds;
    const previousTiles = new Set(this.tiles);
    const staged: { rect: Rect | null } = { rect: null };
    this.stagedPaint = staged;
    let accepted = false;
    try {
      update();
      const rect = staged.rect;
      if (rect) {
        const refusal = doc.checkPolicy("previewPaint", this.pixelProposal(rect));
        if (refusal) return refusal;
      }
      accepted = true;
    } finally {
      this.stagedPaint = null;
      if (!accepted) {
        this.buffer.write(native, before);
        this.bounds = previousBounds;
        this.tiles = previousTiles;
      }
    }
    if (staged.rect) this.emitPixels(staged.rect);
    return null;
  }

  private pixelProposal(rect: Rect) {
    const { doc, layerId, frameId } = this;
    return {
      label: this.label,
      origin: this.origin,
      changes: [{ kind: "pixels", layerId, frameId, rect: { ...rect } }],
      readProposed: (a) => (a?.layerId === layerId && a?.frameId === frameId ? doc.proposedRect(layerId, frameId) : undefined),
    } satisfies EditProposal;
  }

  private tileRect(t: number): Rect {
    const x = (t % this.tilesX) * PATCH_TILE;
    const y = Math.floor(t / this.tilesX) * PATCH_TILE;
    return clipRect({ x, y, w: PATCH_TILE, h: PATCH_TILE }, this.buffer.width, this.buffer.height);
  }

  /** Puts the cel back to its pre-edit state wherever it was touched. */
  restore(): void {
    this.stroke = undefined;
    if (!this.bounds) return;
    const { width, height, data } = this.buffer;
    const b = this.bounds;
    const left = Math.floor(b.x / PATCH_TILE) * PATCH_TILE;
    const top = Math.floor(b.y / PATCH_TILE) * PATCH_TILE;
    const right = Math.ceil((b.x + b.w) / PATCH_TILE) * PATCH_TILE;
    const bottom = Math.ceil((b.y + b.h) / PATCH_TILE) * PATCH_TILE;
    // Large rectangular previews tend to touch every tile inside their dirty bounds. Copy
    // contiguous rows in that case, without slicing the same row again for each tile.
    if (this.tiles.size === ((right - left) / PATCH_TILE) * ((bottom - top) / PATCH_TILE)) {
      const endX = Math.min(right, width);
      const endY = Math.min(bottom, height);
      if (left === 0 && endX === width && top === 0 && endY === height) data.set(this.before);
      else for (let y = top; y < endY; y++) {
        const row = y * width;
        data.set(this.before.subarray(row + left, row + endX), row + left);
      }
    } else {
      for (const t of this.tiles) {
        const r = this.tileRect(t);
        for (let y = r.y; y < r.y + r.h; y++) {
          const s = y * width + r.x;
          data.set(this.before.subarray(s, s + r.w), s);
        }
      }
    }
    this.emitPixels(this.bounds);
    this.tiles.clear();
    this.bounds = null;
  }

  /** Records the edit. Returns false (and records nothing) when no pixel changed. */
  commit(): boolean {
    if (this.done) return false;
    this.done = true;
    if (!this.bounds) {
      this.doc._trackEdit(this, false);
      this.releaseIfFresh();
      return false;
    }
    const { width: w, height: h, data } = this.buffer;
    const rects: Rect[] = [];
    const patches: Array<{ r: Rect; before: Uint32Array; after: Uint32Array }> = [];
    let bounds: Rect | null = null;
    if (this.stroke?.pending.size) this.prepareTiles();
    const prepared = this.stroke?.tiles;
    // History owns these arrays once committed. A stale edit must not refill them.
    this.stroke = undefined;
    if (prepared) {
      // The last flush checked each pending tile against the original.
      for (const patch of prepared.values()) {
        if (!patch.changed) continue;
        patches.push(patch);
        bounds = unionRect(bounds, patch.r);
      }
    } else for (const t of [...this.tiles].sort((a, b) => a - b)) {
      const r = this.tileRect(t);
      if (!changedTile(r, w, this.before, data)) continue;
      // Keep sparse changes as tiles, but copy adjacent changed tiles in one strip.
      // Large edits then need one copy per strip row instead of a copy per tile row.
      const last = rects.at(-1);
      if (last?.y === r.y && last.x + last.w === r.x) last.w += r.w;
      else rects.push(r);
    }
    for (const r of rects) {
      bounds = unionRect(bounds, r);
      patches.push({ r, before: copyRows(this.before, w, r), after: this.buffer.read(r) });
    }
    if (!patches.length || !bounds) {
      this.doc._trackEdit(this, false);
      this.releaseIfFresh();
      return false;
    }
    const { doc, layerId, frameId } = this;
    const dirty = bounds;
    const proposal = this.pixelProposal(dirty);
    try {
      // The policy may have changed since the stroke began: check the target again before it commits.
      const refusal = doc.writeRefusal(layerId, frameId);
      if (refusal) doc.refuseWith(refusal);
      doc.preflight(proposal);
    } catch (err) {
      // Refused: put the pixels back (and the cel's allocation state) and record nothing. The edit stays
      // open until then, so a snapshot taken by the policy copies this cel rather than sharing it.
      for (const p of patches) this.buffer.write(p.r, p.before);
      doc._trackEdit(this, false);
      this.releaseIfFresh();
      doc.emit({ type: "pixels", layerId, frameId, rect: dirty });
      if (err instanceof EditRefusedError) {
        this.rejected = true;
        return false;
      }
      throw err;
    }
    doc._trackEdit(this, false);
    const fresh = this.createdCel;
    const apply = (which: "before" | "after") => {
      // Never resurrect a cel of a deleted layer or frame, and never write into
      // a buffer of a different size (resize/crop entries restore whole cels).
      if (!doc.layer(layerId) || !doc.frame(frameId)) return;
      if (which === "before" && fresh) {
        // The edit created the cel: undoing it leaves the cel unallocated again.
        doc._dropCel(layerId, frameId);
        doc.emit({ type: "pixels", layerId, frameId, rect: dirty });
        return;
      }
      const buf = doc.cel(layerId, frameId);
      if (buf.width !== w || buf.height !== h) return;
      for (const p of patches) buf.write(p.r, p[which]);
      doc.emit({ type: "pixels", layerId, frameId, rect: dirty });
    };
    doc.history.push({
      label: this.label,
      origin: this.origin,
      changes: proposal.changes,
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
    this.releaseIfFresh();
  }

  /** An edit that created its cel and changed nothing leaves the cel unallocated, as it found it. */
  private releaseIfFresh(): void {
    if (!this.createdCel || this.doc.peekCel(this.layerId, this.frameId) !== this.buffer) return;
    if (this.buffer.isEmpty()) this.doc._dropCel(this.layerId, this.frameId);
  }
}

function assertSize(w: number, h: number): void {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > MAX_SIZE || h > MAX_SIZE) {
    throw keyed(new RangeError(`Canvas size must be whole numbers between 1 and ${MAX_SIZE}.`), "error.canvasSize", { max: MAX_SIZE });
  }
}

function anchorFactors(a: Anchor): [number, number] {
  const x = a.includes("w") ? 0 : a.includes("e") ? 1 : 0.5;
  const y = a.startsWith("n") ? 0 : a.startsWith("s") ? 1 : 0.5;
  return [x, y];
}

function translateInto(src: PixelBuffer, w: number, h: number, ox: number, oy: number): PixelBuffer {
  const out = new PixelBuffer(w, h);
  const overlap = clipRect({ x: ox, y: oy, w: src.width, h: src.height }, w, h);
  for (let row = 0; row < overlap.h; row++) {
    const y = overlap.y + row;
    const start = (y - oy) * src.width + overlap.x - ox;
    out.data.set(src.data.subarray(start, start + overlap.w), y * w + overlap.x);
  }
  return out;
}

function deepFreeze<T>(v: T): T {
  if (v && typeof v === "object") {
    for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
    Object.freeze(v);
  }
  return v;
}
