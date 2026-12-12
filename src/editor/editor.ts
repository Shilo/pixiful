/**
 * Editor controller: owns the document, tool state, selection and actions.
 * It is UI-agnostic — the viewport feeds it pointer input in document
 * coordinates, and the UI renders from its state and events.
 */
import {
  PixelBuffer, PixelDocument, Selection, TRANSPARENT, clipRect, ellipse, floodFill, isLCorner, line,
  rectangle, rectFromPoints, snapLine, flipHorizontal, flipVertical, rotateClockwise, DEFAULT_FOREGROUND, DEFAULT_BACKGROUND,
  type CelEdit, type Color, type Rect, type DocChange, type CelAddress, type LayerPropertyChange, type FrameStructureChange,
} from "../core/index.js";
import { EditRefusedError, keyed, type Keyed, type Refusal } from "../index.js";
import { refusedError } from "../core/session.js";
import { alignedMaskWords, unionRect } from "../core/buffer.js";
import { brushRows, stampRows, type BrushRow } from "../core/raster.js";
import { Emitter } from "./emitter.js";

const findFrame = PixelDocument.prototype.frame;
const findInArray = Array.prototype.find;

export type { ToolId } from "../types.js";
import type { ToolId } from "../types.js";
export type ShapeKind = "line" | "rect" | "ellipse";
export type SelectMode = "rect" | "wand";

export interface ToolSettings {
  size: number;
  shape: "square" | "round";
  pixelPerfect: boolean;
  eraserSize: number;
  fillGlobal: boolean;
  shapeKind: ShapeKind;
  shapeFilled: boolean;
  selectMode: SelectMode;
  /** Symmetry: mirror painting across the document's vertical and/or horizontal centre line. */
  mirrorX: boolean;
  mirrorY: boolean;
}

export interface Floating {
  buffer: PixelBuffer;
  /** Null for a rectangle; otherwise 1 where the floating block owns the pixel. */
  mask: Uint8Array | null;
  /** Every pixel in the buffer replaces its destination, including translucent pixels. */
  coversBounds: boolean;
  x: number;
  y: number;
  /** True when lifted from the canvas (move), false when pasted. */
  lifted: boolean;
}

export interface PointerInput {
  /** Document coordinates (fractional). */
  x: number;
  y: number;
  button: number; // 0 primary, 2 secondary
  shift: boolean;
  alt: boolean;
  ctrl: boolean;
}

/**
 * What a `state` event changed, so a listener can skip work for state it does not show. Advisory:
 * a `state` event without one (hosts and the controller emit those) means anything may have
 * changed, and a listener that ignores the payload keeps working.
 *
 * - document: a new document (setDocument)
 * - structure: layers or frames added, removed, reordered, or the document resized
 * - layer-properties: a layer's visibility, opacity, lock or name
 * - palette: the document palette
 * - history: an edit, undo or redo; the saved state
 * - tool: the tool, a held tool or the host tool
 * - settings: tool settings
 * - colors: the primary or secondary color
 * - layer / frame / clip: the active layer, frame, or host clip position
 * - onion: onion skin
 * - stroke: a stroke or drag started or ended
 * - selection: the selection or floating pixels
 */
export type StateChange =
  | "document" | "structure" | "layer-properties" | "palette" | "history" | "tool" | "settings"
  | "colors" | "layer" | "frame" | "clip" | "onion" | "stroke" | "selection";

export interface EditorEvents extends Record<string, unknown> {
  /** Any state the UI shows changed (tool, colors, layers, history...); the payload says what, when known. */
  state: StateChange | undefined;
  /** Pixels changed in a region of a frame (layerId null = whole frame/structure). */
  pixels: { frameId: string; rect: Rect | null; layerId?: string | null; layerProperties?: LayerPropertyChange };
  /** The document object was replaced (new / open). */
  document: PixelDocument;
  /** Unsaved-changes flag flipped. */
  dirty: boolean;
  /** Short user-facing message (e.g. "Layer is locked"). */
  notice: { message: string; tone: "info" | "error" } & Keyed;
  /** Overlay (selection, preview cursor, floating) needs a redraw. */
  overlay: void;
  /** The undo history changed (an edit was made, undone or redone). */
  history: void;
  /** The active frame changed (navigation, not an edit). */
  frame: string;
  /** The displayed frame changed (playback), independent of the edit target. */
  display: string;
  /** An edit was refused by policy or validation; nothing changed. */
  refused: Refusal;
  /** A host tool was activated (label) or deactivated (null). */
  hosttool: string | null;
  /** Host draft records changed (commit, undo or redo). */
  draft: string[];
  /** The user asked to save (Ctrl/⌘+S, Save) in a host session: the host saves. */
  saverequest: void;
  /** Host clips, the active clip or its position changed. */
  clip: void;
}

/** One position in a host clip: the source frame it shows (repeats allowed), with playback overrides. */
export interface ClipOccurrence {
  readonly frameId: string;
  readonly alternateFrameId?: string;
  /** Milliseconds for this position in playback (the frame's own duration otherwise). */
  readonly duration?: number;
  /** Short filmstrip label (the position number otherwise). */
  readonly label?: string;
}

/** A host-supplied playback sequence (controller.setClips). */
export interface Clip {
  readonly key: string;
  readonly name: string;
  readonly occurrences: readonly ClipOccurrence[];
}

/** Clips with the active clip, its position and the edit target, as a frame change leaves them. */
interface ClipView {
  readonly clips: readonly Clip[] | null;
  readonly key: string | null;
  readonly occurrence: number | null;
  readonly frameId: string;
}

/** One step of playback: the frame shown, for how long, and its clip position (null without clips). */
export interface PlayStep {
  frameId: string;
  duration: number;
  occurrence: number | null;
}

const clampInt = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));

export class Editor {
  readonly events = new Emitter<EditorEvents>();
  doc!: PixelDocument;
  tool: ToolId = "pencil";
  /** Tool restored after a temporary switch (Space for hand, Alt for picker). */
  private heldTool: ToolId | null = null;
  settings: ToolSettings = {
    size: 1,
    shape: "square",
    pixelPerfect: false,
    eraserSize: 1,
    fillGlobal: false,
    shapeKind: "rect",
    shapeFilled: false,
    selectMode: "rect",
    mirrorX: false,
    mirrorY: false,
  };
  primary: Color = DEFAULT_FOREGROUND;
  secondary: Color = DEFAULT_BACKGROUND;
  activeLayerId = "";
  activeFrameId = "";
  selection: Selection | null = null;
  floating: Floating | null = null;
  /** Pixel under the pointer, or null when outside the canvas. */
  hover: { x: number; y: number } | null = null;
  /**
   * Off by default (as in other pixel editors): a ghost the user did not ask for can be taken for
   * real pixels. O, the timeline button and the View menu turn it on; host sessions keep their own choice.
   */
  onionSkin = false;
  /** Drawing in progress (UI recedes). */
  stroking = false;

  private edit: CelEdit | null = null;
  private start: { x: number; y: number } | null = null;
  private last: { x: number; y: number } | null = null;
  /** Point before the last retained pencil stamp, for Clean lines. */
  private previous?: [number, number];
  private spans?: Uint16Array;
  /** Pixel-perfect bookkeeping: how many retained stamps of this stroke cover each destination pixel. */
  private ink = new Map<number, number>();
  private strokeColor: Color = 0;
  private paintRefused = false;

  get paintRejected(): boolean { return this.paintRefused; }
  private dragOffset: { x: number; y: number } | null = null;
  /** The selection before a rectangle marquee started: a cancelled marquee (a second finger landing) puts it back. */
  private marqueeFrom: { sel: Selection | null } | null = null;
  private clipboard: PixelBuffer | null = null;
  private unsubscribe: (() => void) | null = null;
  private wasDirty = false;
  /** Frame shown during playback; the edit target (`activeFrameId`) does not move. */
  playFrameId: string | null = null;
  /** Set while a host-supplied composite is displayed: painting is refused, picking samples source pixels. */
  displayReadOnly: string | null = null;
  /** Native horizontal interval reflected in an editable host display. Raster history stays in source coordinates. */
  displayReflection: Readonly<{ x: number; width: number }> | null = null;

  /** Converts a horizontal pixel edge between the source and its displayed position. */
  rasterEdgeX(x: number): number {
    const bounds = this.displayReflection;
    return bounds ? 2 * bounds.x + bounds.width - x : x;
  }

  /** Converts a column between the source and its displayed position. */
  rasterPixelX(x: number): number {
    return this.rasterEdgeX(x + 0.5) - 0.5;
  }

  rasterDeltaX(dx: number): number {
    return this.displayReflection ? -dx : dx;
  }
  /** Label of the active host tool, or null when a built-in tool is active. */
  hostTool: string | null = null;
  /**
   * Host clips (controller.setClips). While set, stepping, playback, onion skin and the filmstrip follow
   * the active clip only; with none active they do nothing. Null: the whole document, as before.
   */
  clips: readonly Clip[] | null = null;
  activeClip: Clip | null = null;
  /** Position in the active clip of the edit target (a source frame can appear more than once). */
  activeOccurrence: number | null = null;
  /** Position in the active clip shown during playback. */
  playOccurrence: number | null = null;
  /** While true, refusals are reported to the controller but not shown as notices (the host presents them). */
  quietRefusals = false;
  /** Whole-cel Move in progress (host sessions): one preview edit per moved cel. */
  private celMove: {
    edits: CelEdit[];
    targets: CelAddress[];
    limits: ReturnType<PixelDocument["translationLimits"]>;
    sx: number;
    sy: number;
    dx: number;
    dy: number;
  } | null = null;

  constructor(doc?: PixelDocument) {
    this.setDocument(doc ?? new PixelDocument({ width: 32, height: 32 }));
  }

  // ------------------------------------------------------------------ document

  setDocument(doc: PixelDocument): void {
    // Never replace the document while a change to it is being checked or applied (e.g. from a preflight callback).
    if (this.doc?.mutating) {
      throw refusedError(keyed({ code: "busy", message: "The document cannot be replaced while a change is being checked or applied." }, "refusal.replaceBusy"));
    }
    this.commitFloating();
    this.cancelStroke();
    this.unsubscribe?.();
    if (this.doc) {
      this.doc.history.onChange = null;
      this.doc.beforeStructuralChange = null;
      this.doc.frameStructureHook = null;
    }
    if (this.doc) this.doc.onRefusal = null;
    this.doc = doc;
    this.playFrameId = null;
    this.playOccurrence = null;
    // Clips name frames of one document: a new document starts without them.
    const hadClips = this.clips !== null;
    this.clips = null;
    this.activeClip = null;
    this.activeOccurrence = null;
    if (hadClips) queueMicrotask(() => this.events.emit("clip", undefined));
    doc.onRefusal = (r) => this.events.emit("refused", r);
    // Structural changes (layer/frame/palette/size) settle open edits first,
    // so they enter history in the order the user made them.
    doc.beforeStructuralChange = () => {
      if (this.stroking && this.edit && !this.floating) {
        this.edit.commit();
        this.edit = null;
        this.stroking = false;
      }
      this.commitFloating();
    };
    doc.frameStructureHook = (change) => this.clipStep(change);
    this.activeLayerId = doc.layers.at(-1)!.id;
    this.enforceToolPolicy();
    // Host sessions keep their own onion-skin choice (default off); ordinary documents keep the editor's.
    if (doc.host) this.onionSkin = doc.host.onionSkin ?? false;
    this.activeFrameId = doc.frames[0]!.id;
    this.selection = null;
    this.floating = null;
    this.implicitTransformSelection = false;
    this.unsubscribe = doc.subscribe((c) => this.onDocChange(c));
    doc.history.onChange = () => this.onHistory();
    this.wasDirty = this.dirty;
    this.events.emit("document", doc);
    this.events.emit("pixels", { frameId: this.activeFrameId, rect: null });
    this.events.emit("dirty", this.wasDirty);
    this.events.emit("state", "document");
  }

  private onDocChange(c: DocChange): void {
    if (c.type === "draft") {
      this.events.emit("draft", c.keys);
      this.events.emit("overlay", undefined);
      return;
    }
    if (c.type === "pixels") {
      this.events.emit("pixels", { frameId: c.frameId, rect: c.rect, layerId: c.layerId });
      return;
    }
    if (c.type === "structure" || c.type === "resize") {
      if (!this.doc.layer(this.activeLayerId)) this.activeLayerId = this.doc.layers.at(-1)!.id;
      if (!this.doc.frame(this.activeFrameId)) this.activeFrameId = this.doc.frames.at(-1)!.id;
      if (c.type === "resize") this.selection = null;
      this.pruneClips();
      const layerProperties = c.type === "structure" ? c.layerProperties : undefined;
      this.events.emit("pixels", { frameId: this.activeFrameId, rect: null, ...(layerProperties && { layerProperties }) });
    }
    const change: StateChange = c.type === "palette" ? "palette" : c.type === "structure" && c.layerProperties ? "layer-properties" : "structure";
    this.events.emit("state", change);
  }

  private onHistory(): void {
    this.syncDirty();
    this.events.emit("history", undefined);
    this.events.emit("state", "history");
  }

  /** Emits `dirty` when the combined unsaved state flips. */
  private syncDirty(): void {
    const dirty = this.dirty;
    if (dirty !== this.wasDirty) {
      this.wasDirty = dirty;
      this.events.emit("dirty", dirty);
    }
  }

  /** Unsaved changes, including pixels that are moved or pasted but not yet placed. */
  get dirty(): boolean {
    return this.doc.history.dirty || this.floating !== null;
  }

  /** Marks the given history revision (default: current) as saved. */
  markSaved(revision?: number): void {
    this.doc.history.markSaved(revision);
  }

  markUnsaved(): void {
    this.doc.history.markUnsaved();
    this.syncDirty();
    this.events.emit("state", "history");
  }

  get activeLayer() {
    return this.doc.layer(this.activeLayerId)!;
  }

  // ------------------------------------------------------------------ state setters

  /** Whether the host policy lets the user pick a built-in tool. */
  toolAllowed(tool: ToolId): boolean {
    const allowed = this.doc.host?.policy.tools;
    return !allowed || tool === "hand" || allowed.includes(tool);
  }

  /** The frame on screen: the playback frame while playing, otherwise the edit target. */
  get displayFrameId(): string {
    return this.playFrameId && this.doc.frame(this.playFrameId) ? this.playFrameId : this.activeFrameId;
  }

  get playing(): boolean {
    return this.playFrameId !== null;
  }

  /**
   * Shows a frame without moving the edit target (playback). Pass null to show the edit target again.
   * `occurrence` is the clip position shown (a repeated source frame has several).
   */
  setPlayFrame(id: string | null, occurrence: number | null = null): void {
    if (id !== null && !this.doc.frame(id)) return;
    if (id === null) occurrence = null;
    if (id === this.playFrameId && occurrence === this.playOccurrence) return;
    if (id !== null && this.playFrameId === null) {
      this.cancelStroke();
      this.commitFloating();
    }
    this.playFrameId = id;
    this.playOccurrence = occurrence;
    this.events.emit("display", this.displayFrameId);
  }

  /** What playback steps through: the active clip's positions, or every frame without clips. */
  playSequence(): PlayStep[] {
    if (this.clips) {
      const c = this.activeClip;
      if (!c) return [];
      const frames = this.doc.frames;
      const positions = c.occurrences;
      // A long clip can revisit hundreds of frames on every tick.
      // The host supplies frozen positions with plain data properties.
      if (frames.length >= 64 && positions.length >= 32 && Object.isFrozen(positions) &&
          Object.getPrototypeOf(positions) === Array.prototype && this.doc.frame === findFrame &&
          frames.find === findInArray) {
        const byId = new Map<string, (typeof frames)[number]>();
        for (let i = 0; i < frames.length; i++) {
          const frame = frames[i];
          if (!frame) {
            byId.clear();
            break;
          }
          if (!byId.has(frame.id)) byId.set(frame.id, frame);
        }
        if (byId.size) {
          const steps: PlayStep[] = [];
          for (let i = 0; i < positions.length; i++) {
            if (!(i in positions)) continue;
            const o = positions[i]!;
            const frame = byId.get(o.frameId);
            if (frame) steps.push({ frameId: o.frameId, duration: o.duration ?? frame.duration ?? 100, occurrence: i });
          }
          return steps;
        }
      }
      return positions
        .map((o, i) => ({ frameId: o.frameId, duration: o.duration ?? this.doc.frame(o.frameId)?.duration ?? 100, occurrence: i }))
        .filter((s) => this.doc.frame(s.frameId));
    }
    return this.doc.frames.map((f) => ({ frameId: f.id, duration: f.duration, occurrence: null }));
  }

  /** Where playback starts in a sequence: the edit target's position. */
  playStart(seq: readonly PlayStep[]): number {
    const i = this.clips ? seq.findIndex((s) => s.occurrence === this.activeOccurrence) : seq.findIndex((s) => s.frameId === this.activeFrameId);
    return Math.max(0, i);
  }

  // ------------------------------------------------------------------ clips

  /** Replaces the host clips (already validated). The active clip is kept when its key remains and still holds the target. */
  setClips(clips: readonly Clip[] | null): void {
    const key = this.activeClip?.key;
    this.clips = clips;
    const next = (key !== undefined && clips?.find((c) => c.key === key)) || null;
    const occ = next ? this.occurrenceOf(next, this.activeFrameId, this.activeOccurrence) : null;
    this.activeClip = occ === null ? null : next;
    this.activeOccurrence = occ;
    this.clipChanged();
  }

  /** Makes a clip active (null: none) and moves the edit target to one of its positions. */
  setActiveClip(clip: Clip | null, occurrence?: number): void {
    if (!clip) {
      if (!this.activeClip) return;
      this.activeClip = null;
      this.activeOccurrence = null;
      return this.clipChanged();
    }
    this.activeClip = clip;
    this.selectOccurrence(occurrence ?? this.occurrenceOf(clip, this.activeFrameId, null) ?? 0);
  }

  /** Edits the source frame at a position of the active clip. */
  selectOccurrence(i: number): void {
    const o = this.activeClip?.occurrences[i];
    if (!o || !this.doc.frame(o.frameId)) return;
    this.activeOccurrence = i;
    this.setActiveFrame(o.frameId);
    this.clipChanged();
  }

  /** The position of a frame in a clip, preferring `prefer` when it shows that frame. */
  private occurrenceOf(clip: Clip, frameId: string, prefer: number | null): number | null {
    const matches = (o: ClipOccurrence | undefined) =>
      o?.frameId === frameId || o?.alternateFrameId === frameId;
    if (prefer !== null && matches(clip.occurrences[prefer])) return prefer;
    const i = clip.occurrences.findIndex(matches);
    return i < 0 ? null : i;
  }

  /**
   * The clip side of a frame insertion or removal (`PixelDocument.frameStructureHook`): the clips, the
   * active clip and position and the edit target before and after it, applied and reverted with the frame
   * in the same Undo step. Removing a frame drops its positions and clears it as an alternate; a clip left
   * empty is dropped, as `setClips` refuses empty clips. Inserting adds the frame at the given positions.
   * Without clips there is nothing to carry.
   */
  private clipStep(change: FrameStructureChange): { apply(): void; revert(): void } | null {
    const before: ClipView = { clips: this.clips, key: this.activeClip?.key ?? null, occurrence: this.activeOccurrence, frameId: this.activeFrameId };
    const refuse = (message: string): never => {
      throw refusedError({ code: "invalid-input", message });
    };
    if (!before.clips) {
      if (change.kind === "insert" && change.clipPositions.length) refuse("No clips are set: call setClips() first.");
      return null;
    }
    let { key, occurrence, frameId } = before;
    const clips: Clip[] = [];
    if (change.kind === "insert") {
      const lists = new Map(before.clips.map((c) => [c.key, [...c.occurrences]]));
      for (const p of change.clipPositions) {
        const list = lists.get(p.clip) ?? refuse(`There is no clip "${String(p.clip)}".`);
        if (!Number.isInteger(p.occurrence) || p.occurrence < 0 || p.occurrence > list.length) {
          refuse(`Clip "${p.clip}" takes a new position from 0 to ${list.length}.`);
        }
        list.splice(p.occurrence, 0, Object.freeze({ frameId: change.frameId }));
        if (p.clip === key && occurrence !== null && p.occurrence <= occurrence) occurrence++;
      }
      for (const c of before.clips) clips.push(Object.freeze({ ...c, occurrences: Object.freeze(lists.get(c.key)!) }));
    } else {
      const gone = change.frameId;
      for (const c of before.clips) {
        const occurrences = c.occurrences.filter((o) => o.frameId !== gone).map((o) => {
          if (o.alternateFrameId !== gone) return o;
          const { alternateFrameId: _, ...rest } = o;
          return Object.freeze(rest);
        });
        if (c.key === key && occurrence !== null) {
          if (!occurrences.length) {
            key = null;
            occurrence = null;
          } else {
            // The target keeps its place in the clip: positions removed before it shift it back.
            const removedBefore = c.occurrences.slice(0, occurrence).filter((o) => o.frameId === gone).length;
            occurrence = Math.min(occurrence - removedBefore, occurrences.length - 1);
            if (frameId === gone) frameId = occurrences[occurrence]!.frameId;
          }
        }
        if (occurrences.length) clips.push(Object.freeze({ ...c, occurrences: Object.freeze(occurrences) }));
      }
    }
    const after: ClipView = { clips: Object.freeze(clips), key, occurrence, frameId };
    return { apply: () => this.showClipView(after), revert: () => this.showClipView(before) };
  }

  /** Restores clips, the active clip and position, and the edit target when its frame exists. */
  private showClipView(v: ClipView): void {
    this.clips = v.clips;
    this.activeClip = (v.key !== null && v.clips?.find((c) => c.key === v.key)) || null;
    this.activeOccurrence = this.activeClip ? v.occurrence : null;
    if (v.frameId !== this.activeFrameId && this.doc.frame(v.frameId)) {
      this.activeFrameId = v.frameId;
      this.events.emit("frame", v.frameId);
    }
    this.clipChanged();
  }

  /** One synchronous pass. Use a known position count, or count lookups while pruning. */
  clipFrameLookup(): (id: string, positions?: number) => boolean {
    const doc = this.doc;
    let lookups = 0;
    let next = 0;
    let ids: Set<string> | undefined;
    return (id, positions = ++lookups) => {
      if (positions < 32 || doc.frames.length < 64 || doc.frame !== findFrame || doc.frames.find !== findInArray) {
        return !!doc.frame(id);
      }
      // Only visit the prefix the clips need. Resume at the first unseen
      // frame on a miss, so even a late reference costs at most one pass.
      ids ??= new Set<string>();
      if (ids.has(id)) return true;
      while (next < doc.frames.length) {
        const key = doc.frames[next++]!.id;
        ids.add(key);
        if (key === id) return true;
      }
      return false;
    };
  }

  /**
   * Drops positions whose primary frame was removed, then clips left empty. Frame insertions and removals
   * carry their clips (`clipStep`), so this only acts when clips were set after a frame change that is
   * then undone or redone.
   */
  private pruneClips(): void {
    if (!this.clips) return;
    const hasFrame = this.clipFrameLookup();
    const live = (o: ClipOccurrence) => hasFrame(o.frameId);
    const alternateLive = (o: ClipOccurrence) =>
      o.alternateFrameId === undefined || hasFrame(o.alternateFrameId);
    if (this.clips.every((c) => c.occurrences.every((o) => live(o) && alternateLive(o)))) return;
    const pruned = this.clips.map((c) => {
      const occurrences = c.occurrences.filter(live).map((o) =>
        alternateLive(o) ? o : Object.freeze({ ...o, alternateFrameId: undefined }),
      );
      return Object.freeze({ ...c, occurrences: Object.freeze(occurrences) });
    }).filter((c) => c.occurrences.length);
    this.setClips(Object.freeze(pruned));
  }

  private clipChanged(): void {
    this.events.emit("clip", undefined);
    this.events.emit("state", "clip");
  }

  /**
   * Frames drawn faintly under the edit target, with their opacity: the previous and next positions of
   * the active clip (or of the document without clips). The target's own frame is never ghosted, and a
   * frame both before and after is drawn once. Clips set but none active: none.
   */
  onionNeighbours(): Array<[string, number]> {
    let cur = this.activeFrameId;
    let prev: string | undefined;
    let next: string | undefined;
    if (this.clips) {
      const c = this.activeClip;
      const i = this.activeOccurrence;
      if (!c || i === null) return [];
      cur = c.occurrences[i]?.frameId ?? cur;
      prev = c.occurrences[i - 1]?.frameId;
      next = c.occurrences[i + 1]?.frameId;
    } else {
      const i = this.doc.frameIndex(cur);
      prev = this.doc.frames[i - 1]?.id;
      next = this.doc.frames[i + 1]?.id;
    }
    const out: Array<[string, number]> = [];
    if (prev && prev !== cur && this.doc.frame(prev)) out.push([prev, 0.24]);
    if (next && next !== cur && next !== prev && this.doc.frame(next)) out.push([next, 0.12]);
    return out;
  }

  /** Activates (label) or deactivates (null) a host tool; built-in tool choice is kept for later. */
  setHostTool(label: string | null): void {
    if (label === this.hostTool) return;
    if (label !== null) {
      this.cancelStroke();
      this.commitFloating();
    }
    this.hostTool = label;
    this.events.emit("hosttool", label);
    this.events.emit("state", "tool");
    this.events.emit("overlay", undefined);
  }

  /** Selects a built-in tool. Returns false (and reports why) when the host policy does not allow it. */
  setTool(tool: ToolId): boolean {
    if (!this.toolAllowed(tool)) {
      this.events.emit("refused", keyed({ code: "tool-disabled", message: "That tool is not available in this editor." }, "refusal.toolUnavailable"));
      return false;
    }
    if (this.hostTool !== null) this.setHostTool(null);
    if (tool === this.tool && this.heldTool === null) return true;
    this.cancelStroke();
    if (tool !== "move" && tool !== "select") this.commitFloating();
    this.tool = tool;
    this.heldTool = null;
    this.events.emit("state", "tool");
    this.events.emit("overlay", undefined);
    return true;
  }

  /** Temporarily switch tools while a key is held. */
  holdTool(tool: ToolId): boolean {
    if (this.stroking || this.heldTool !== null || this.tool === tool || !this.toolAllowed(tool) || this.hostTool !== null) return false;
    this.releasePending = false;
    this.heldTool = this.tool;
    this.tool = tool;
    this.events.emit("state", "tool");
    return true;
  }

  releaseTool(): void {
    if (this.heldTool === null) return;
    // The key came up in the middle of a drag: go back when the drag ends.
    if (this.stroking) {
      this.releasePending = true;
      return;
    }
    this.releasePending = false;
    this.tool = this.heldTool;
    this.heldTool = null;
    this.events.emit("state", "tool");
  }

  /** A held tool whose key was released during a drag (applied when the drag ends). */
  private releasePending = false;

  get isHolding(): boolean {
    return this.heldTool !== null;
  }

  /** The tool selected in the workspace, before any held shortcut. */
  get selectedTool(): ToolId {
    return this.heldTool ?? this.tool;
  }

  /** Applies a settings patch. A patch that changes nothing (after clamping) emits nothing. */
  updateSettings(patch: Partial<ToolSettings>): void {
    const s = this.settings;
    const before = { ...s };
    Object.assign(s, patch);
    s.size = clampInt(s.size, 1, 64);
    s.eraserSize = clampInt(s.eraserSize, 1, 64);
    if ((Object.keys(s) as Array<keyof ToolSettings>).every((k) => s[k] === before[k])) return;
    this.events.emit("state", "settings");
    this.events.emit("overlay", undefined);
  }

  // Color setters emit only when a value changes, so a repeated choice does not re-render the workspace.
  setPrimary(c: Color): void {
    if (this.primary === c >>> 0) return;
    this.primary = c >>> 0;
    this.events.emit("state", "colors");
  }

  setSecondary(c: Color): void {
    if (this.secondary === c >>> 0) return;
    this.secondary = c >>> 0;
    this.events.emit("state", "colors");
  }

  swapColors(): void {
    if (this.primary === this.secondary) return;
    [this.primary, this.secondary] = [this.secondary, this.primary];
    this.events.emit("state", "colors");
  }

  setActiveLayer(id: string): void {
    if (!this.doc.layer(id) || id === this.activeLayerId) return;
    this.commitFloating();
    this.activeLayerId = id;
    this.events.emit("state", "layer");
  }

  setActiveFrame(id: string): void {
    if (!this.doc.frame(id)) return;
    // A frame outside the active clip leaves it; inside, the target's clip position follows.
    if (this.activeClip) {
      const occ = this.occurrenceOf(this.activeClip, id, this.activeOccurrence);
      if (occ !== this.activeOccurrence) {
        if (occ === null) this.activeClip = null;
        this.activeOccurrence = occ;
        if (id === this.activeFrameId) return this.clipChanged();
        this.events.emit("clip", undefined);
      }
    }
    if (id === this.activeFrameId) return;
    this.commitFloating();
    this.activeFrameId = id;
    this.events.emit("frame", id);
    this.events.emit("state", "frame");
  }

  stepFrame(delta: number): void {
    // With clips, stepping stays within the active clip (and does nothing with none active).
    if (this.clips) {
      const c = this.activeClip;
      if (!c || this.activeOccurrence === null) return;
      const m = c.occurrences.length;
      return this.selectOccurrence((((this.activeOccurrence + delta) % m) + m) % m);
    }
    const n = this.doc.frames.length;
    const i = this.doc.frameIndex(this.activeFrameId);
    this.setActiveFrame(this.doc.frames[(((i + delta) % n) + n) % n]!.id);
  }

  setOnionSkin(on: boolean): void {
    if (on === this.onionSkin && (!this.doc.host || this.doc.host.onionSkin === on)) return;
    this.onionSkin = on;
    if (this.doc.host) this.doc.host.onionSkin = on;
    this.events.emit("pixels", { frameId: this.activeFrameId, rect: null });
    this.events.emit("state", "onion");
  }

  setHover(p: { x: number; y: number } | null): void {
    const next = p && this.doc ? { x: Math.floor(p.x), y: Math.floor(p.y) } : null;
    if (next?.x === this.hover?.x && next?.y === this.hover?.y) return;
    this.hover = next;
    this.events.emit("overlay", undefined);
  }

  // ------------------------------------------------------------------ pointer

  /** True when the canvas shows a brush cursor (the footprint preview) for the current tool. */
  get brushCursor(): boolean {
    const t = this.tool;
    return this.hostTool === null && t !== "hand" && t !== "move" && t !== "select";
  }

  private tip?: { shape: ToolSettings["shape"]; rows: BrushRow[] };

  private get tipSize(): number {
    return this.tool === "pencil" ? this.settings.size : this.tool === "eraser" ? this.settings.eraserSize : 1;
  }

  /** Stamps and cursor share solid rows, with an exclusive right edge. */
  brushRows(): BrushRow[] {
    const { shape } = this.settings;
    const size = this.tipSize;
    if (size !== this.tip?.rows.length || shape !== this.tip.shape) {
      this.tip = { shape, rows: brushRows(size, shape) };
    }
    return this.tip.rows;
  }

  /** Built-in input is inert while a host tool owns the canvas or playback runs, and for disallowed tools. */
  private builtInInputAllowed(): boolean {
    if (this.hostTool !== null) return false;
    if (this.playing) {
      this.events.emit("refused", keyed({ code: "playback", message: "Pause playback to edit." }, "refusal.playback"));
      return false;
    }
    if (!this.toolAllowed(this.tool)) {
      this.refuseTool(this.tool);
      return false;
    }
    return true;
  }

  private refuseTool(tool: ToolId): void {
    this.events.emit("refused", keyed({ code: "tool-disabled", message: `The ${tool} tool is not available in this editor.` }, "refusal.namedToolUnavailable", { tool }));
  }

  selectionAllowed(): boolean {
    return this.hostTool === null && !this.playing && (this.toolAllowed("select") || this.toolAllowed("move"));
  }

  /**
   * After a policy or document change: a current tool the policy no longer
   * allows is replaced by its first allowed tool, or Hand (navigation only)
   * when the allowlist is empty.
   */
  enforceToolPolicy(): void {
    this.heldTool = null;
    if (this.toolAllowed(this.tool)) return;
    const first = (this.doc.host?.policy.tools ?? []).find((t) => this.toolAllowed(t as ToolId));
    this.cancelStroke();
    this.commitFloating();
    this.tool = (first as ToolId | undefined) ?? "hand";
    this.events.emit("state", "tool");
    this.events.emit("overlay", undefined);
  }

  canPaint(): boolean {
    if (this.hostTool !== null) return false;
    const r = this.paintRefusal();
    if (r && "code" in r) this.events.emit("refused", r);
    else if (r) this.events.emit("notice", { ...r, tone: "info" });
    return !r;
  }

  /**
   * Why a cel (the active one by default) can't be painted now, or null. Reports nothing:
   * a `Refusal` comes from playback, a preview display or policy; a bare message means a locked or hidden layer.
   */
  paintRefusal(layerId = this.activeLayerId, frameId = this.activeFrameId): Refusal | ({ message: string } & Keyed) | null {
    if (this.playing) return keyed({ code: "playback", message: "Pause playback to edit." }, "refusal.playback");
    // The host's own reason is the host's words; only the editor's sentence is in the catalogs.
    if (this.displayReadOnly) return { code: "display-read-only", message: this.displayReadOnly };
    if (this.displayReadOnly !== null) return keyed({ code: "display-read-only", message: "This view is a preview. Switch to the source artwork to draw." }, "refusal.preview");
    const refusal = this.doc.writeRefusal(layerId, frameId);
    if (refusal) return refusal;
    const layer = this.doc.layer(layerId)!;
    if (layer.locked) return keyed({ message: `“${layer.name}” is locked. Unlock it in Layers to draw.` }, "notice.layerLocked", { name: layer.name });
    return layer.visible ? null : keyed({ message: `“${layer.name}” is hidden. Show it to draw.` }, "notice.layerHidden", { name: layer.name });
  }

  pointerDown(p: PointerInput): void {
    if (this.stroking) return;
    // One gate for every route into a built-in tool (pointer, keyboard Enter, pen eraser end):
    // never while a host tool owns the canvas, during playback, or for a tool the policy disallows.
    if (!this.builtInInputAllowed()) return;
    const x = this.rasterPixelX(Math.floor(p.x));
    const y = Math.floor(p.y);
    this.start = { x, y };
    this.last = { x, y };
    this.lastShapeInput = null; // a new gesture never previews toward the last one's end point
    const chosen = p.button === 2 ? this.secondary : this.primary;
    // A fully transparent color paints as the eraser does: it leaves empty pixels (0), never an
    // invisible pixel that still carries the color's red, green and blue.
    const erasing = chosen >>> 24 === 0;
    this.strokeColor = erasing ? TRANSPARENT : chosen;
    this.paintRefused = false;
    switch (this.tool) {
      case "pencil":
      case "eraser": {
        if (!this.canPaint()) return;
        this.commitFloating();
        this.edit = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, this.tool === "pencil" && !erasing ? "Draw" : "Erase");
        if (this.tipSize >= 8 && !this.mirroring && !this.doc.host && !this.selection) this.edit._prepareStroke();
        this.ink.clear();
        this.stroking = true;
        if (!this.previewPaint(this.edit, () => this.paintSample(x, y))) {
          this.cancelStroke();
          return;
        }
        break;
      }
      case "shape": {
        if (!this.canPaint()) return;
        this.commitFloating();
        const label = { line: "Line", rect: "Rectangle", ellipse: "Ellipse" }[this.settings.shapeKind];
        this.edit = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, label);
        this.stroking = true;
        if (!this.previewPaint(this.edit, () => this.drawShape(x, y, p))) {
          this.cancelStroke();
          return;
        }
        break;
      }
      case "fill": {
        if (!this.canPaint()) return;
        this.commitFloating();
        const edit = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, erasing ? "Erase" : "Fill");
        if (this.previewPaint(edit, () => this.fill(edit, x, y, p))) edit.commit();
        else edit.cancel();
        break;
      }
      case "picker":
        this.pickSecondary = p.button === 2;
        this.pick(x, y, this.pickSecondary);
        this.stroking = true;
        break;
      case "select": {
        if (this.floating && this.selection?.contains(x, y)) {
          this.dragOffset = { x: x - this.floating.x, y: y - this.floating.y };
          this.stroking = true;
          break;
        }
        this.commitFloating();
        if (this.settings.selectMode === "wand") {
          this.setSelection(Selection.wand(this.readCel(), x, y, p.shift));
          break;
        }
        this.stroking = true;
        this.marqueeFrom = { sel: this.selection };
        this.setSelection(Selection.rect(this.doc.width, this.doc.height, rectFromPoints(x, y, x, y)));
        break;
      }
      case "move": {
        if (!this.canPaint()) return;
        if (this.doc.host && !this.floating && !this.selection) {
          this.beginCelMove(x, y);
          break;
        }
        if (!this.floating) this.lift();
        if (!this.floating) return;
        this.dragOffset = { x: x - this.floating.x, y: y - this.floating.y };
        this.stroking = true;
        break;
      }
      case "hand":
        break;
    }
    this.events.emit("state", "stroke");
  }

  pointerMove(p: PointerInput): void {
    this.setHover(p);
    if (!this.stroking || !this.start || !this.last || (this.paintRefused && this.tool !== "shape")) return;
    const x = this.rasterPixelX(Math.floor(p.x));
    const y = Math.floor(p.y);
    switch (this.tool) {
      case "pencil":
      case "eraser": {
        if (x === this.last.x && y === this.last.y) return;
        const from = this.last;
        this.previewPaint(this.edit!, () => this.paintSample(x, y, from));
        break;
      }
      case "shape":
        this.lastShapeInput = p;
        this.previewShape(p);
        break;
      case "picker":
        this.pick(x, y, this.pickSecondary);
        break;
      case "select":
        if (this.dragOffset && this.floating) this.moveFloating(x - this.dragOffset.x, y - this.dragOffset.y);
        else this.setSelection(Selection.rect(this.doc.width, this.doc.height, rectFromPoints(this.start.x, this.start.y, x, y)), false);
        break;
      case "move":
        if (this.celMove) this.previewCelMove(x - this.celMove.sx, y - this.celMove.sy);
        else if (this.dragOffset && this.floating) this.moveFloating(x - this.dragOffset.x, y - this.dragOffset.y);
        break;
    }
    this.last = { x, y };
  }

  pointerUp(p?: PointerInput): void {
    if (!this.stroking) return;
    this.marqueeFrom = null;
    // A click (no drag) with the rectangle select tool clears the selection
    // instead of leaving an invisible 1x1 selection that blocks painting.
    if (this.tool === "select" && !this.dragOffset && this.settings.selectMode === "rect" && this.start && this.last &&
        this.start.x === this.last.x && this.start.y === this.last.y) {
      this.stroking = false;
      this.start = null;
      this.setSelection(null);
      return;
    }
    // Shapes commit exactly what the release position and modifiers describe.
    if (this.tool === "shape" && p) this.previewShape(p);
    if (p && (this.tool === "move" || this.tool === "select") && (this.dragOffset || this.celMove) &&
        (this.rasterPixelX(Math.floor(p.x)) !== this.last?.x || Math.floor(p.y) !== this.last?.y)) {
      this.pointerMove(p);
    }
    this.stroking = false;
    if (this.celMove) this.finishCelMove();
    if ((this.tool === "pencil" || this.tool === "eraser" || this.tool === "shape") && this.edit) {
      this.edit.commit();
      this.edit = null;
    }
    this.dragOffset = null;
    this.start = null;
    if (this.releasePending) this.releaseTool();
    this.events.emit("state", "stroke");
  }

  private lastShapeInput: PointerInput | null = null;

  /**
   * The active cel for reading. A cel that was never drawn on is not allocated
   * (that would use memory outside the undo history): an empty buffer stands in.
   */
  private readCel(): PixelBuffer {
    return this.doc.peekCel(this.activeLayerId, this.activeFrameId) ?? new PixelBuffer(this.doc.width, this.doc.height);
  }

  /** Re-draws an in-progress shape when Shift/Alt change without pointer movement. */
  updateModifiers(mods: { shift: boolean; alt: boolean }): void {
    if (!this.stroking || this.tool !== "shape" || !this.edit || !this.start) return;
    const p = this.lastShapeInput ?? { x: this.rasterPixelX(this.start.x) + 0.5, y: this.start.y + 0.5, button: 0, shift: false, alt: false, ctrl: false };
    this.lastShapeInput = { ...p, ...mods };
    this.previewShape(this.lastShapeInput);
  }

  private previewShape(p: PointerInput): void {
    const edit = this.edit;
    if (!edit) return;
    this.previewPaint(edit, () => {
      edit.restore();
      this.drawShape(this.rasterPixelX(Math.floor(p.x)), Math.floor(p.y), p);
    });
  }

  private previewPaint(edit: CelEdit, update: () => void): boolean {
    try {
      const refusal = edit.previewPaint(update);
      if (!refusal) {
        this.paintRefused = false;
        return true;
      }
      // Keep earlier accepted pixels. Shapes can try again at another endpoint.
      const firstRefusal = !this.paintRefused;
      this.paintRefused = true;
      if (firstRefusal) this.events.emit("refused", refusal);
      return false;
    } catch (err) {
      edit.cancel();
      if (edit === this.edit) this.cancelStroke();
      throw err;
    }
  }

  private fill(edit: CelEdit, x: number, y: number, p: PointerInput): void {
    const selection = this.selection;
    const bounds = selection?.rectangular ? selection.bounds : undefined;
    const mask = bounds ? null : selection?.mask;
    for (const [fx, fy] of this.mirrored(x, y)) {
      const rect = floodFill(edit.buffer, fx, fy, this.strokeColor, {
        global: this.settings.fillGlobal || p.shift,
        bounds,
        mask,
      });
      if (!rect) continue;
      // Transparency lock: transparent pixels stay transparent.
      if (this.alphaLocked) {
        const w = edit.buffer.width;
        for (let yy = rect.y; yy < rect.y + rect.h; yy++) {
          for (let xx = rect.x; xx < rect.x + rect.w; xx++) {
            const j = yy * w + xx;
            if (edit.original[j]! >>> 24 === 0) edit.buffer.data[j] = edit.original[j]!;
          }
        }
      }
      edit.touch(rect);
    }
  }

  /** Abandon an in-progress stroke (Escape, pointer cancel). */
  cancelStroke(): void {
    if (this.celMove) {
      for (const e of this.celMove.edits) e.cancel();
      this.celMove = null;
    }
    // While pixels are floating (a move, a nudge under any tool, a paste) the open edit is theirs,
    // not a stroke's: it is settled by commitFloating or cancelFloating, never here.
    if (this.edit && !this.floating) {
      this.edit.cancel();
      this.edit = null;
    }
    const was = this.stroking;
    // A marquee that never finished (a two-finger tap's first finger) leaves the selection as it was, not a 1 × 1 box.
    const from = this.marqueeFrom;
    this.marqueeFrom = null;
    if (was && from && this.tool === "select") this.setSelection(from.sel, false);
    this.stroking = false;
    this.dragOffset = null;
    this.start = null;
    if (this.releasePending) this.releaseTool();
    if (was) this.events.emit("state", "stroke");
  }

  private paintSample(x: number, y: number, from?: { x: number; y: number }): void {
    const e = this.edit!;
    const { data, width, height } = e.buffer;
    const rows = this.brushRows();
    const pencil = this.tool === "pencil";
    const color = pencil ? this.strokeColor : TRANSPARENT;
    const locked = this.paintLocked;
    const solid = !locked && !this.selection && !this.mirroring;
    // Combining wide stamps pays for longer moves. Keep short moves direct
    // and honor a host's write boundary at every stamp.
    if (from && solid && rows.length > 1 && !this.doc.host &&
        Math.max(Math.abs(x - from.x), Math.abs(y - from.y)) >= 8) {
      this.sweep(e, rows, color, from, x, y);
      return;
    }
    let last: [number, number] | undefined = from && [from.x, from.y];
    const stamp = (cx: number, cy: number) => {
      if (pencil) {
        const next: [number, number] = [cx, cy];
        if (last && this.previous && this.settings.pixelPerfect && rows.length === 1 && isLCorner(this.previous, last, next)) {
          // Keep contributions from revisits and overlapping mirror images.
          for (const j of this.destinations(last[0], last[1], locked)) {
            const n = (this.ink.get(j) ?? 1) - 1;
            if (n > 0) this.ink.set(j, n);
            else {
              this.ink.delete(j);
              data[j] = e.original[j]!;
              e.touch({ x: j % width, y: Math.floor(j / width), w: 1, h: 1 });
            }
          }
        } else this.previous = last;
        last = next;
      }
      let minX = width, minY = height, maxX = -1, maxY = -1;
      if (solid && Number.isInteger(cx) && Number.isInteger(cy)) {
        stampRows(rows, cx, cy, width, height, (row, a, b) => {
          if (rows.length === 1) {
            const j = row * width + a;
            data[j] = color;
            if (pencil) this.ink.set(j, (this.ink.get(j) ?? 0) + 1);
          } else data.fill(color, row * width + a, row * width + b);
          minX = Math.min(minX, a);
          maxX = Math.max(maxX, b - 1);
          minY = Math.min(minY, row);
          maxY = row;
        });
      } else {
        const plot = this.symmetricPlot((px, py) => {
          if (!e.buffer.inBounds(px, py) || this.selectionBlocks(px, py, locked)) return;
          data[py * width + px] = color;
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        });
        for (const [dy, left, right] of rows) for (let dx = left; dx < right; dx++) plot(cx + dx, cy + dy);
        if (rows.length === 1 && pencil) {
          for (const j of this.destinations(cx, cy, locked)) this.ink.set(j, (this.ink.get(j) ?? 0) + 1);
        }
      }
      if (maxX >= minX) e.touch({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
    };
    if (!from) return stamp(x, y);
    let first = true;
    line(from.x, from.y, x, y, (px, py) => {
      if (!first) stamp(px, py);
      first = false;
    });
  }

  /** A Bresenham segment visits adjacent columns and moves monotonically in y.
   * Each tip row includes its center, so the covered pixels on any given row
   * form one span. Zero as the exclusive end means the row is empty. */
  private sweep(e: CelEdit, rows: BrushRow[], color: Color, from: { x: number; y: number }, x: number, y: number): void {
    const { data, width, height } = e.buffer;
    if (!this.spans || this.spans.length < 2 * height) this.spans = new Uint16Array(2 * height);
    const spans = this.spans;
    spans.fill(0);
    let top = height, bottom = -1;
    let start: number | undefined, lastX = from.x, lastY = from.y;
    const extend = (row: number, a: number, b: number) => {
      const i = row * 2;
      if (!spans[i + 1] || a < spans[i]!) spans[i] = a;
      if (b > spans[i + 1]!) spans[i + 1] = b;
      top = Math.min(top, row);
      bottom = Math.max(bottom, row);
    };
    const flush = () => {
      if (start !== undefined) stampRows(rows, Math.min(start, lastX), lastY, width, height, extend, Math.max(start, lastX));
    };
    line(from.x, from.y, x, y, (cx, cy) => {
      if (cx === from.x && cy === from.y) return;
      if (cy !== lastY) {
        flush();
        start = undefined;
      }
      start ??= cx;
      if (cx === x && cy === y) this.previous = [lastX, lastY];
      lastX = cx;
      lastY = cy;
    });
    flush();
    for (let row = top; row <= bottom; row++) {
      const i = row * 2, a = spans[i]!, b = spans[i + 1]!;
      if (!b) continue;
      data.fill(color, row * width + a, row * width + b);
      e.touch({ x: a, y: row, w: b - a, h: 1 });
    }
  }

  /** Distinct in-bounds, unmasked destination indices of a 1px stamp at (x, y), with symmetry. */
  private destinations(x: number, y: number, locked: boolean): Set<number> {
    const e = this.edit!;
    const out = new Set<number>();
    for (const [mx, my] of this.mirrored(x, y)) {
      if (e.buffer.inBounds(mx, my) && !this.selectionBlocks(mx, my, locked)) out.add(my * e.buffer.width + mx);
    }
    return out;
  }

  /** True where painting is not allowed: outside the selection, or a transparent pixel of a transparency-locked layer. */
  private selectionBlocks(x: number, y: number, locked: boolean): boolean {
    if (this.selection && !this.selection.contains(x, y)) return true;
    const e = this.edit;
    return locked && !!e && e.original[y * e.buffer.width + x]! >>> 24 === 0;
  }

  private get paintLocked(): boolean {
    return this.tool !== "eraser" && this.alphaLocked;
  }

  private get alphaLocked(): boolean {
    return !!this.doc.layer(this.activeLayerId)?.alphaLocked;
  }

  /** The point plus its mirror images under the current symmetry settings. */
  mirrored(x: number, y: number): Array<[number, number]> {
    if (!this.mirroring) return [[x, y]];
    const pts: Array<[number, number]> = [];
    this.symmetricPlot((px, py) => pts.push([px, py]))(x, y);
    return pts;
  }

  /** Mirror a whole raster operation without building a point list for each pixel. */
  private symmetricPlot(plot: (x: number, y: number) => void): (x: number, y: number) => void {
    const { mirrorX, mirrorY } = this.settings;
    if (!mirrorX && !mirrorY) return plot;
    const right = this.doc.width - 1, bottom = this.doc.height - 1;
    return (x, y) => {
      plot(x, y);
      if (mirrorX) plot(right - x, y);
      if (mirrorY) plot(x, bottom - y);
      if (mirrorX && mirrorY) plot(right - x, bottom - y);
    };
  }

  private get mirroring(): boolean {
    return this.settings.mirrorX || this.settings.mirrorY;
  }


  private drawShape(x: number, y: number, p: PointerInput): void {
    const e = this.edit;
    if (!e || !this.start) return;
    let { x: x0, y: y0 } = this.start;
    let x1 = x;
    let y1 = y;
    const kind = this.settings.shapeKind;
    if (p.shift) {
      if (kind === "line") [x1, y1] = snapLine(x0, y0, x1, y1);
      else {
        const d = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        x1 = x0 + Math.sign(x1 - x0 || 1) * d;
        y1 = y0 + Math.sign(y1 - y0 || 1) * d;
      }
    }
    if (p.alt && kind !== "line") {
      // Draw from centre.
      const dx = x1 - x0;
      const dy = y1 - y0;
      x0 -= dx;
      y0 -= dy;
    }
    const color = this.strokeColor;
    const { data, width: w, height } = e.buffer;
    const locked = this.paintLocked;
    const r = rectFromPoints(x0, y0, x1, y1);
    const mx = w - r.x - r.w, my = height - r.y - r.h;
    // Symmetry maps a solid rectangle to solid rectangles. Clip once per
    // image, then fill whole spans. Keep the usual touch and host checks.
    if (kind === "rect" && this.settings.shapeFilled && !locked && !this.selection &&
        Number.isInteger(x0) && Number.isInteger(y0) && Number.isInteger(x1) && Number.isInteger(y1)) {
      const fill = (x: number, y: number) => {
        const left = Math.max(0, x), right = Math.min(w, x + r.w);
        if (right <= left) return;
        const end = Math.min(height, y + r.h);
        for (let row = Math.max(0, y); row < end; row++) data.fill(color, row * w + left, row * w + right);
      };
      fill(r.x, r.y);
      if (this.settings.mirrorX) fill(mx, r.y);
      if (this.settings.mirrorY) {
        fill(r.x, my);
        if (this.settings.mirrorX) fill(mx, my);
      }
    } else {
      const plot = this.symmetricPlot((px, py) => {
        if (!e.buffer.inBounds(px, py) || this.selectionBlocks(px, py, locked)) return;
        data[py * w + px] = color;
      });
      if (kind === "line") line(x0, y0, x1, y1, plot);
      else if (kind === "rect") rectangle(x0, y0, x1, y1, this.settings.shapeFilled, plot);
      else ellipse(x0, y0, x1, y1, this.settings.shapeFilled, plot);
    }
    // Keep the host proposal intact. Locally, previewPaint batches the
    // notifications but restore and history need only the reflected tiles.
    if (this.mirroring && this.doc.host) {
      e.touch({ x: 0, y: 0, w, h: height });
      return;
    }
    e.touch(r);
    if (this.settings.mirrorX) e.touch({ ...r, x: mx });
    if (this.settings.mirrorY) {
      e.touch({ ...r, y: my });
      if (this.settings.mirrorX) e.touch({ ...r, x: mx, y: my });
    }
  }

  private pickSecondary = false;
  /** Host choices use source colors for the active cel, including recolorable layers. */
  paintPalette: readonly Color[] | null = null;

  private pick(x: number, y: number, secondary: boolean): void {
    if (x < 0 || y < 0 || x >= this.doc.width || y >= this.doc.height) return;
    // A reflected display can place other cels on different axes. Sample the editable source
    // cel so that a picked color belongs to the pixel being edited.
    const c = this.displayReflection || this.paintPalette !== null
      ? (this.doc.peekCel(this.activeLayerId, this.activeFrameId)?.get(x, y) ?? 0)
      : this.doc.compositePixel(this.activeFrameId, x, y);
    // An empty pixel is not a color: picking it would turn the pencil into an invisible eraser.
    if (c >>> 24 === 0) return;
    if ((secondary ? this.secondary : this.primary) === c) return;
    if (secondary) this.setSecondary(c);
    else this.setPrimary(c);
  }

  // ------------------------------------------------------------------ whole-cel move (host sessions)

  /** The edit target plus the host's move group for it (deduplicated, existing cels only). */
  moveTargets(): CelAddress[] {
    const target = { layerId: this.activeLayerId, frameId: this.activeFrameId };
    const extra = this.doc.host?.policy.moveGroup?.(target) ?? [];
    const seen = new Set<string>();
    const out: CelAddress[] = [];
    for (const a of [target, ...extra]) {
      const k = `${a.layerId}/${a.frameId}`;
      if (seen.has(k) || !this.doc.layer(a.layerId) || !this.doc.frame(a.frameId)) continue;
      seen.add(k);
      out.push({ layerId: a.layerId, frameId: a.frameId });
    }
    return out;
  }

  private beginCelMove(x: number, y: number): void {
    const targets = this.moveTargets();
    for (const t of targets) {
      const r = this.doc.writeRefusal(t.layerId, t.frameId);
      if (r) {
        this.events.emit("refused", r);
        return;
      }
    }
    const edits = targets.filter((t) => this.doc.hasCel(t.layerId, t.frameId)).map((t) => this.doc.beginEdit(t.layerId, t.frameId, "Move"));
    this.celMove = { edits, targets, limits: this.doc.translationLimits(targets), sx: x, sy: y, dx: 0, dy: 0 };
    this.stroking = true;
  }

  /** Shows the moved cels at an offset; the original pixels stay in each edit, so dragging back loses nothing. */
  private previewCelMove(dx: number, dy: number): void {
    const m = this.celMove;
    if (!m) return;
    const { minX, maxX, minY, maxY } = m.limits;
    dx = clampInt(dx, minX, maxX);
    dy = clampInt(dy, minY, maxY);
    if (m.dx === dx && m.dy === dy) return;
    m.dx = dx;
    m.dy = dy;
    for (const e of m.edits) {
      const r = this.doc.writeBounds(e.layerId, e.frameId);
      const W = e.buffer.width;
      const d = e.buffer.data;
      const o = e.original;
      const right = r.x + r.w;
      const bottom = r.y + r.h;
      const left = Math.max(r.x, r.x + dx);
      const end = Math.min(right, right + dx);
      for (let y = r.y; y < bottom; y++) {
        const row = y * W;
        const sy = y - dy;
        if (left >= end || sy < r.y || sy >= bottom) {
          d.fill(0, row + r.x, row + right);
          continue;
        }
        const source = sy * W - dx;
        d.fill(0, row + r.x, row + left);
        d.set(o.subarray(source + left, source + end), row + left);
        d.fill(0, row + end, row + right);
      }
      e.touch(r);
    }
  }

  /** Release: put the originals back, then apply one checked translation (or nothing, if refused). */
  private finishCelMove(): void {
    const m = this.celMove;
    this.celMove = null;
    if (!m) return;
    for (const e of m.edits) e.cancel();
    if (m.dx === 0 && m.dy === 0) return;
    try {
      this.doc.translateCels(m.targets, m.dx, m.dy, { label: "Move" });
    } catch (err) {
      if (!(err instanceof EditRefusedError)) throw err; // already reported as "refused"
    }
  }

  // ------------------------------------------------------------------ selection & floating

  setSelection(sel: Selection | null, notify = true): void {
    if (sel === null) this.commitFloating();
    this.selection = sel;
    this.events.emit("overlay", undefined);
    if (notify) this.events.emit("state", "selection");
  }

  selectAll(): void {
    if (!this.selectionAllowed()) return;
    this.commitFloating();
    this.setSelection(Selection.all(this.doc.width, this.doc.height));
  }

  deselect(): void {
    this.setSelection(null);
  }

  invertSelection(): void {
    if (!this.selectionAllowed()) return;
    if (!this.selection) return this.selectAll();
    this.commitFloating();
    this.setSelection(this.selection.invert());
  }

  /** Lift the selected pixels (or the whole layer) into a floating buffer. */
  private lift(label = "Move selection"): void {
    const sel = this.selection ?? (() => {
      const bounds = this.doc.peekCel(this.activeLayerId, this.activeFrameId)?.contentBounds();
      return bounds ? Selection.rect(this.doc.width, this.doc.height, bounds) : null;
    })();
    if (!sel) return;
    this.edit = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, label);
    const buffer = sel.extract(this.edit.buffer);
    const b = sel.bounds;
    let mask: Uint8Array | null = null;
    if (!sel.rectangular) {
      // Keep a byte per cell like Selection. Normalize once, so every drag
      // position can translate the owned mask with native row copies.
      mask = new Uint8Array(b.w * b.h);
      const bits = sel.mask;
      for (let y = 0; y < b.h; y++) {
        const start = (b.y + y) * sel.width + b.x;
        mask.set(bits.subarray(start, start + b.w), y * b.w);
      }
      // The usual 0/1 mask already has the right representation. Check
      // four bytes at a time, including on a big-endian machine.
      const words = new Uint32Array(mask.buffer, 0, mask.length >>> 2);
      let i = 0;
      while (i < words.length && (words[i]! & 0xfefefefe) === 0) i++;
      for (let j = i * 4; j < mask.length; j++) if (mask[j]! > 1) mask[j] = 1;
      // A fill or other reader may have materialized a solid selection. Detect it
      // once at the lift, while still respecting mutations to the public mask.
      if (b.x >= 0 && b.y >= 0 && b.x + b.w <= sel.width && b.y + b.h <= sel.height && !mask.includes(0)) mask = null;
    }
    this.selection = sel;
    this.floating = { buffer, mask, coversBounds: coversBounds(buffer), x: b.x, y: b.y, lifted: true };
    this.syncDirty();
    this.renderFloating();
  }

  private clearLiftSource(): void {
    const e = this.edit!;
    const sel = this.floatingSource;
    if (!sel) return;
    const b = sel.bounds;
    const { width, height, data } = e.buffer;
    const bits = sel.rectangular ? null : sel.mask;
    const integerBounds = sel.width === width && Number.isInteger(b.x) && Number.isInteger(b.y) &&
      Number.isInteger(b.w) && Number.isInteger(b.h) && b.w > 0 && b.h > 0 &&
      b.x >= 0 && b.y >= 0 && b.x + b.w <= width && b.y + b.h <= height;
    const words = bits && integerBounds && b.w >= 4 ? alignedMaskWords(bits, width * height, data) : null;
    for (let y = b.y; y < b.y + b.h; y++) {
      const start = y * width + b.x;
      if (!bits) data.fill(0, start, start + b.w);
      else {
        const maskStart = y * sel.width + b.x;
        if (integerBounds) {
          const end = start + b.w;
          let src = maskStart | 0, dst = start | 0;
          while (dst < end) {
            // Clear consecutive selected cells in one native fill. Read the
            // current mask each time so an in-place mutation still takes effect.
            if (words && (src & 3) === 0 && dst + 4 <= end && words[src >>> 2] === 0x01010101) {
              const from = dst;
              do {
                src += 4;
                dst += 4;
              } while (dst + 4 <= end && words[src >>> 2] === 0x01010101);
              data.fill(0, from, dst);
            } else {
              if (bits[src]) data[dst] = 0;
              src++;
              dst++;
            }
          }
        } else {
          // A caller can supply unchecked selection bounds. Keep each index
          // relative to its original row instead of accumulating roundoff.
          for (let x = 0; x < b.w; x++) if (bits[maskStart + x]) data[start + x] = 0;
        }
      }
    }
    e.touch(b);
  }

  private floatingSource: Selection | null = null;
  private floatingDestination: Rect | null = null;
  private floatingCanonicalAlpha: boolean | undefined;
  private readonly floatingWords = new WeakMap<Uint32Array, Int32Array>();
  private implicitTransformSelection = false;

  private renderFloating(): void {
    const e = this.edit;
    const f = this.floating;
    if (!e || !f) return;
    if (f.lifted && !this.floatingSource) this.floatingSource = this.selection;
    const { buffer } = f;
    const { width, height, data } = e.buffer;
    const source = this.floatingSource;
    const cut = !this.doc.host && f.lifted && source?.rectangular ? source.bounds : null;
    const previous = this.floatingDestination;
    let dest = clipRect({ x: f.x, y: f.y, w: buffer.width, h: buffer.height }, width, height);
    if (!Number.isInteger(f.x) || !Number.isInteger(f.y)) dest = { x: 0, y: 0, w: 0, h: 0 };
    if (!previous) this.floatingCanonicalAlpha = undefined;
    if (!cut) {
      this.floatingDestination = null;
      e.restore();
      if (f.lifted) this.clearLiftSource();
    } else if (!previous) {
      // The source was never cut out, or the last preview needed the mask path.
      // Restore an existing mask preview before switching back to a rectangle.
      e.restore();
      for (let y = cut.y; y < cut.y + cut.h; y++) data.fill(0, y * width + cut.x, y * width + cut.x + cut.w);
    } else if (previous.w && previous.h) {
      restoreDestination(e, cut, previous);
    }
    // Check alpha only on the first move that can use a bulk copy over the hole.
    // The initial lift and previews that overlap intact pixels use the alpha test.
    const insideCut = dest.w > 0 && dest.h > 0 && cut && dest.x >= cut.x && dest.y >= cut.y &&
      dest.x + dest.w <= cut.x + cut.w && dest.y + dest.h <= cut.y + cut.h;
    const copy = f.coversBounds || (previous && insideCut && (this.floatingCanonicalAlpha ??= transparentWordsAreZero(buffer)));
    if (dest.w > 0 && dest.h > 0) {
      const pixels = buffer.data;
      let stamp = copy ? undefined : this.floatingWords.get(pixels);
      if (!copy && !stamp) {
        // Opaque packed RGBA fits in a small signed integer. Reading a signed
        // view avoids boxing those colors in the alpha-tested preview loop.
        stamp = new Int32Array(pixels.buffer, pixels.byteOffset, pixels.length);
        this.floatingWords.set(pixels, stamp);
      }
      for (let y = dest.y; y < dest.y + dest.h; y++) {
        const src = (y - f.y) * buffer.width + dest.x - f.x;
        const dst = y * width + dest.x;
        if (copy) data.set(pixels.subarray(src, src + dest.w), dst);
        else {
          const end = dst + dest.w;
          for (let i = src, j = dst; j < end; i++, j++) {
            const color = stamp![i]!;
            if (color >>> 24) data[j] = color;
          }
        }
      }
    }
    if (cut) {
      this.floatingDestination = dest;
      let dirty = previous ?? cut;
      if (!dirty.w || !dirty.h) dirty = dest;
      else if (dest.w && dest.h) dirty = unionRect(dirty, dest);
      if (dirty.w && dirty.h) e._recordFloating(cut, dest.w && dest.h && !insideCut ? dest : null, dirty);
    } else e.touch(dest);
    this.events.emit("overlay", undefined);
  }

  private moveFloating(x: number, y: number): void {
    const f = this.floating;
    if (!f || (f.x === x && f.y === y)) return;
    f.x = x;
    f.y = y;
    this.selection = selectionFromFloating(this.doc.width, this.doc.height, f);
    this.renderFloating();
  }

  nudge(dx: number, dy: number): void {
    if (this.stroking || !this.canPaint()) return;
    dx = this.rasterDeltaX(dx);
    if (this.doc.host && !this.floating && !this.selection) {
      // Host sessions move the whole cel (and its move group) as one checked step.
      const targets = this.moveTargets();
      const [safeDx, safeDy] = this.doc.clampNudge(targets, dx, dy);
      try {
        this.doc.translateCels(targets, safeDx, safeDy, { label: "Move" });
      } catch (err) {
        if (!(err instanceof EditRefusedError)) throw err; // already reported as "refused"
      }
      return;
    }
    const lifted = !this.floating;
    if (lifted) this.lift();
    if (this.floating) this.moveFloating(this.floating.x + dx, this.floating.y + dy);
    // Lifting changes what the options bar offers (Done instead of the selection actions).
    if (lifted && this.floating) this.events.emit("state", "selection");
  }

  /** Drop the floating pixels onto the layer as one undo step. */
  /**
   * True when, in a host session, a visible floating pixel lies outside the target cel's write
   * boundary (placing the block would clip it). Ordinary documents clip at the canvas edge as before.
   */
  get floatingOverhangs(): boolean {
    const f = this.floating;
    if (!f || !this.doc.host) return false;
    const b = this.floatingBounds();
    const { buffer } = f;
    // The first and last pixel indices bound every visible pixel.
    if (f.x >= b.x && f.y >= b.y && buffer.width - 1 + f.x < b.x + b.w &&
        buffer.height - 1 + f.y < b.y + b.h) return false;
    for (let y = 0; y < buffer.height; y++) {
      const ty = y + f.y;
      for (let x = 0; x < buffer.width; x++) {
        if (!(buffer.data[y * buffer.width + x]! >>> 24)) continue;
        const tx = x + f.x;
        if (tx < b.x || ty < b.y || tx >= b.x + b.w || ty >= b.y + b.h) return true;
      }
    }
    return false;
  }

  /** The write boundary of the cel the floating block belongs to (its open edit's own address). */
  floatingBounds(): Rect {
    return this.doc.writeBounds(this.edit?.layerId ?? this.activeLayerId, this.edit?.frameId ?? this.activeFrameId);
  }

  /** Host sessions: the floating block's visible pixels span more than its piece, so no position fits. */
  private get floatingNeverFits(): boolean {
    const f = this.floating;
    if (!f || !this.doc.host) return false;
    const b = this.floatingBounds();
    if (f.buffer.width <= b.w && f.buffer.height <= b.h) return false;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let y = 0; y < f.buffer.height; y++) for (let x = 0; x < f.buffer.width; x++) {
      if (!(f.buffer.data[y * f.buffer.width + x]! >>> 24)) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return x1 >= x0 && (x1 - x0 + 1 > b.w || y1 - y0 + 1 > b.h);
  }

  /** Says at once when a floating block can never be placed in its piece (it can only be cancelled). */
  private warnIfNeverFits(): void {
    if (this.floatingNeverFits) {
      this.events.emit("refused", keyed({ code: "clipped", message: "This is larger than the piece, so it cannot be placed here. Press Escape to cancel." }, "refusal.clipped.tooLarge"));
    }
  }

  /**
   * Places the floating block on purpose (Enter, Done). In a host session a block that would
   * clip outside its piece is refused and keeps floating, so the user can reposition or cancel it.
   * Returns whether it was placed.
   */
  placeFloating(): boolean {
    if (!this.floating) return false;
    if (this.floatingOverhangs) {
      this.events.emit("refused", keyed({ code: "clipped", message: "Part of the selection is outside this piece. Move it inside, or press Escape to cancel." }, "refusal.clipped.outside"));
      return false;
    }
    return this.commitFloating();
  }

  /**
   * Settles the floating block. Called implicitly by tool, target, frame and document changes and
   * by host commands. A block that would clip outside its piece (host sessions) is never placed
   * clipped: it is put back where it came from, so no pixel is lost.
   */
  commitFloating(): boolean {
    if (!this.floating) return true;
    if (this.floatingOverhangs) {
      this.cancelFloating();
      this.events.emit("refused", keyed({ code: "clipped", message: "The selection did not fit this piece, so it was put back." }, "refusal.clipped.putBack"));
      return false;
    }
    const edit = this.edit;
    this.edit = null;
    this.floating = null;
    this.floatingSource = null;
    this.floatingDestination = null;
    if (this.implicitTransformSelection) this.selection = null;
    this.implicitTransformSelection = false;
    edit?.commit();
    this.syncDirty();
    this.events.emit("overlay", undefined);
    this.events.emit("state", "selection");
    return !edit?.commitRefused;
  }

  cancelFloating(): void {
    if (!this.floating) return;
    this.edit?.cancel();
    this.edit = null;
    const lifted = this.floating.lifted;
    const src = this.floatingSource;
    this.floating = null;
    this.floatingSource = null;
    this.floatingDestination = null;
    this.selection = this.implicitTransformSelection ? null : lifted ? src : this.preFloatSelection;
    this.implicitTransformSelection = false;
    // Undo in the middle of a drag: the drag is over too.
    this.stroking = false;
    this.dragOffset = null;
    this.syncDirty();
    this.events.emit("overlay", undefined);
    this.events.emit("state", "selection");
  }

  /** Transforms the selection (or whole layer) in place. */
  transform(kind: "flipH" | "flipV" | "rotate"): void {
    if (this.stroking || !this.canPaint()) return;
    if (!this.selection && !this.floating && !this.toolAllowed("move")) return this.refuseTool("move");
    const wasFloating = this.floating !== null;
    if (!this.floating) {
      const wholeLayer = !this.selection;
      this.lift(kind === "flipH" ? "Flip horizontally" : kind === "flipV" ? "Flip vertically" : "Rotate");
      this.implicitTransformSelection = wholeLayer && this.floating !== null;
    }
    const f = this.floating;
    if (!f) return;
    const fn = kind === "flipH" ? flipHorizontal : kind === "flipV" ? flipVertical : rotateClockwise;
    const next = fn(f.buffer);
    if (kind === "rotate") {
      // Rotate about the centre; rounding toward zero makes four rotations
      // return the block exactly to where it started.
      f.x += Math.trunc((f.buffer.width - next.width) / 2);
      f.y += Math.trunc((f.buffer.height - next.height) / 2);
    }
    if (f.mask) {
      // Transform the byte mask without expanding it to two RGBA buffers.
      const { width, height } = f.buffer;
      const mask = new Uint8Array(f.mask.length);
      for (let y = 0; y < height; y++) {
        const start = kind === "rotate" ? height - 1 - y :
          kind === "flipH" ? (y + 1) * width - 1 : (height - 1 - y) * width;
        const step = kind === "rotate" ? height : kind === "flipH" ? -1 : 1;
        for (let x = 0, j = start; x < width; x++, j += step) mask[j] = f.mask[y * width + x]!;
      }
      f.mask = mask;
    }
    f.buffer = next;
    this.selection = selectionFromFloating(this.doc.width, this.doc.height, f);
    this.renderFloating();
    // Placing a block that hangs over the canvas edge (or, in a host session, over its piece's
    // write boundary) would cut it for good, and a paste that is still floating is not placed by
    // turning it. Both stay floating; everything else is placed at once.
    const inside = this.doc.host ? !this.floatingOverhangs : f.x >= 0 && f.y >= 0 && f.x + f.buffer.width <= this.doc.width && f.y + f.buffer.height <= this.doc.height;
    if (!wasFloating && inside) this.commitFloating();
    else {
      this.syncDirty();
      this.warnIfNeverFits();
    }
    this.events.emit("state", "selection");
  }

  deleteSelection(): void {
    if (this.stroking) return;
    if (this.floating) {
      this.floating.buffer = new PixelBuffer(this.floating.buffer.width, this.floating.buffer.height);
      this.floating.coversBounds = false;
      this.renderFloating();
      this.commitFloating();
      this.selection = null;
      this.events.emit("overlay", undefined);
      return;
    }
    if (!this.selection || !this.canPaint()) return;
    const e = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, "Delete");
    const s = this.selection;
    const { width, data } = e.buffer;
    if (s.rectangular) {
      const b = s.bounds;
      for (let y = b.y; y < b.y + b.h; y++) data.fill(0, y * width + b.x, y * width + b.x + b.w);
    } else {
      const mask = s.mask;
      for (let i = 0; i < mask.length; i++) if (mask[i]) data[i] = 0;
    }
    e.touch(s.bounds);
    e.commit();
  }

  cropToSelection(): void {
    if (!this.selection) return;
    this.commitFloating();
    // The resize change clears the selection; a refused crop keeps it.
    this.doc.crop(this.selection.bounds);
  }

  // ------------------------------------------------------------------ clipboard

  /** True once something was copied or cut in this editor (Paste then has pixels to place). */
  get hasClipboard(): boolean {
    return !!this.clipboard;
  }

  /** Copies selection (or whole layer) pixels; returns the copied buffer. */
  copy(): PixelBuffer | null {
    const cel = this.readCel();
    const bounds = this.floatingBounds();
    const buf = this.floating
      ? this.floating.buffer.clone()
      : this.selection
        ? this.selection.extract(cel)
        : new PixelBuffer(bounds.w, bounds.h, cel.read(bounds));
    // Clipboard pixels are in display order so pasting into another view preserves their orientation.
    this.clipboard = this.displayReflection ? flipHorizontal(buf) : buf;
    return this.clipboard;
  }

  /** Cuts the selected pixels. With nothing selected it does nothing (and says so): it never empties a layer by surprise. */
  cut(): PixelBuffer | null {
    if (!this.selection && !this.floating) {
      this.events.emit("notice", keyed({ message: "Select an area first, then cut it.", tone: "info" }, "notice.selectFirst"));
      return null;
    }
    const b = this.copy();
    this.deleteSelection();
    return b;
  }

  /** Pastes a buffer as a floating selection at the top-left of the view or the original spot. */
  paste(buf: PixelBuffer | null = this.clipboard, at?: { x: number; y: number }): void {
    if (this.stroking || !buf) return;
    if (!this.toolAllowed("move")) return this.refuseTool("move"); // a paste floats with the Move tool
    if (!this.doc.can("paste")) {
      try {
        this.doc.requireCapability("paste");
      } catch {
        /* reported as "refused" */
      }
      return;
    }
    if (!this.canPaint()) return;
    this.commitFloating();
    this.preFloatSelection = this.selection;
    if (this.tool !== "move" && this.tool !== "select") this.setTool("move");
    const bounds = this.floatingBounds();
    const x = at?.x ?? bounds.x + Math.max(0, Math.floor((bounds.w - buf.width) / 2));
    const y = at?.y ?? bounds.y + Math.max(0, Math.floor((bounds.h - buf.height) / 2));
    this.edit = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, "Paste");
    const sourceX = this.displayReflection ? this.rasterEdgeX(x + buf.width) : x;
    const buffer = this.displayReflection ? flipHorizontal(buf) : buf.clone();
    this.floating = { buffer, mask: null, coversBounds: coversBounds(buffer), x: sourceX, y, lifted: false };
    this.selection = selectionFromFloating(this.doc.width, this.doc.height, this.floating);
    this.renderFloating();
    this.syncDirty();
    this.warnIfNeverFits();
    this.events.emit("state", "selection");
  }

  /** Selection to restore if a paste is cancelled. */
  private preFloatSelection: Selection | null = null;

  // ------------------------------------------------------------------ history

  undo(): void {
    if (this.floating) return this.cancelFloating();
    // One key, one step: during a stroke, Undo takes back the stroke in progress and nothing else.
    if (this.stroking) return this.cancelStroke();
    this.doc.history.undo();
  }

  redo(): void {
    // Redoing under an open stroke would write the redone pixels into it: the stroke comes first.
    if (this.stroking) return;
    this.commitFloating();
    this.doc.history.redo();
  }

  // ------------------------------------------------------------------ layers & frames

  addLayer(): void {
    this.doc.requireCapability("layers");
    this.commitFloating();
    const idx = this.doc.layerIndex(this.activeLayerId) + 1;
    const l = this.doc.addLayer(undefined, idx);
    this.activeLayerId = l.id;
    this.events.emit("state", "structure");
  }

  addFrame(duplicate = true): void {
    this.doc.requireCapability("frames");
    this.commitFloating();
    const idx = this.doc.frameIndex(this.activeFrameId);
    // In a host clip the new frame follows the target's position, so editing it stays in the clip.
    const clip = this.activeClip;
    const clipPositions = clip && this.activeOccurrence !== null ? [{ clip: clip.key, occurrence: this.activeOccurrence + 1 }] : [];
    const f = this.doc.addFrame(idx, duplicate ? this.activeFrameId : undefined, { clipPositions });
    this.setActiveFrame(f.id);
  }

  destroy(): void {
    this.cancelStroke();
    this.doc.onRefusal = null;
    this.doc.history.onChange = null;
    this.doc.beforeStructuralChange = null;
    this.doc.frameStructureHook = null;
    this.unsubscribe?.();
    this.events.clear();
  }
}

/** Places a floating block's mask on the canvas as a Selection (clipped to the canvas). */
function selectionFromFloating(w: number, h: number, f: Floating): Selection | null {
  const { mask: m } = f;
  const rect = { x: f.x, y: f.y, w: f.buffer.width, h: f.buffer.height };
  if (!Number.isInteger(f.x) || !Number.isInteger(f.y)) return null;
  if (!m) return Selection.rect(w, h, rect);
  const dest = clipRect(rect, w, h);
  if (dest.w === 0 || dest.h === 0) return null;
  const mask = new Uint8Array(w * h);
  let minX = w, maxX = -1, minY = h, maxY = -1;
  for (let y = dest.y; y < dest.y + dest.h; y++) {
    const src = (y - f.y) * rect.w - f.x;
    const end = dest.x + dest.w;
    let left = dest.x;
    while (left < end && !m[src + left]) left++;
    if (left === end) continue;
    let right = end - 1;
    while (right > left && !m[src + right]) right--;
    // Bounds only depend on each row's first and last selected pixel.
    const row = y * w;
    mask.set(m.subarray(src + left, src + right + 1), row + left);
    if (left < minX) minX = left;
    if (right > maxX) maxX = right;
    if (minY === h) minY = y;
    maxY = y;
  }
  return maxX < 0 ? null : new Selection(w, h, mask, { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
}

/** Erases the previous preview. The cut is transparent; outside it the original colors remain. */
function restoreDestination(edit: CelEdit, cut: Rect, dest: Rect): void {
  const { data, width } = edit.buffer;
  const original = edit.original;
  const right = dest.x + dest.w;
  const cutLeft = Math.max(dest.x, cut.x);
  const cutRight = Math.min(right, cut.x + cut.w);
  const cutBottom = cut.y + cut.h;
  if (cutLeft === dest.x && cutRight === right && dest.w === width &&
      dest.y >= cut.y && dest.y + dest.h <= cutBottom) {
    data.fill(0, dest.y * width, (dest.y + dest.h) * width);
    return;
  }
  for (let y = dest.y; y < dest.y + dest.h; y++) {
    const row = y * width;
    const from = row + dest.x;
    const to = row + right;
    if (cutLeft >= cutRight || y < cut.y || y >= cutBottom) {
      data.set(original.subarray(from, to), from);
    } else {
      const left = row + cutLeft;
      const end = row + cutRight;
      if (from < left) data.set(original.subarray(from, left), from);
      data.fill(0, left, end);
      if (end < to) data.set(original.subarray(end, to), end);
    }
  }
}

function transparentWordsAreZero(buffer: PixelBuffer): boolean {
  const { data } = buffer;
  for (let i = 0; i < data.length; i++) {
    const color = data[i]!;
    if (color && !(color >>> 24)) return false;
  }
  return true;
}

function coversBounds(buffer: PixelBuffer): boolean {
  const { data } = buffer;
  for (let i = 0; i < data.length; i++) if (!(data[i]! >>> 24)) return false;
  return true;
}
