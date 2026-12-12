/**
 * Host controller: a narrow, supported façade over one mounted editor. Every
 * operation goes through the same document methods, policy checks and undo
 * history as the built-in UI. Loaded when the host requests a controller.
 */
import { PixelDocument, parseHex, DEFAULT_PALETTE, MAX_SIZE, type Color, type HistoryTransition } from "../core/index.js";
import { EditRefusedError, MemoryBudgetError, keyed, type Keyed, type Refusal } from "../index.js";
import { ALL_CAPABILITIES, refusedError, type CelAddress, type EditPolicy, type HostSessionState } from "../core/session.js";
import type { Editor, Clip as EditorClip } from "../editor/editor.js";
import type { Viewport, ViewportSample } from "../ui/viewport.js";
import type { HostToolEntry } from "../ui/workspace.js";
import type { ToolAlias, ToolId } from "../types.js";
import type {
  CommandResult, CommittedSnapshot, DisplaySource, DocumentPoint, ClientPoint, GestureCancelReason, GestureContext,
  HostEditorCommand, HostEditorController, HostEditorEvent, HostEditorState, HostSessionInput, HostSessionMapping,
  ParkedView, PassiveOverlay, PointerSample, SaveAcknowledgement, SnapshotToken, SourceCelCopy, ViewportInteraction,
  HostLayerInfo, HostFrameInfo, Clip, HostTool, HostChrome,
} from "./types.js";

/** What the controller needs from the workspace that hosts it. */
export interface ControllerHost {
  readonly editor: Editor;
  readonly viewport: Viewport;
  adoptDocument(doc: PixelDocument, title: string): void;
  setTool(tool: string): void;
  undoAnnounced(): void;
  redoAnnounced(): void;
  togglePlay(): void;
  stopPlay(): void;
  readonly isPlaying: boolean;
  setHostSaveControl(control: { visible: boolean; label: string | null; compactLabel: string | null; feedback?: "button"; detail?: string } | null): void;
  setHostSaveState(status: "idle" | "saving" | "saved" | "error", message?: string): void;
  setHostTools(tools: HostToolEntry[]): void;
  setHostChrome(chrome: HostChrome | null, matchesTool: () => boolean): void;
  dismissTransient?(): boolean;
  reservedKey(key: string): boolean;
  historyOptions(): { maxBytes: number };
  announce(text: string): void;
}

interface TokenInfo {
  sessionId: string;
  revision: number;
  sequence: number;
  /** Capture order (0 for tokens not issued by `capture`). */
  capture: number;
}

/** Shared across instances so a token from one editor is recognised (and refused) by another. */
const tokens = new WeakMap<object, TokenInfo>();
const parked = new WeakMap<object, { target: CelAddress; sessionId: string; view: ReturnType<Viewport["getView"]> }>();
/** Per-document save bookkeeping (survives a controller being replaced after reconnect). */
const saveState = new WeakMap<PixelDocument, { captures: number; acked: number }>();

const MAX_KEY = 256;
const MAX_CLIPS = 256;
const MAX_HOST_TOOLS = 8;
/** SVG path data: commands, numbers, separators. */
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]+$/;
const MAX_LAYERS = 256;
const MAX_FRAMES = 4096;
const findFrame = PixelDocument.prototype.frame;

function makeToken(info: TokenInfo): SnapshotToken {
  const t = Object.freeze({ sessionId: info.sessionId }) as unknown as SnapshotToken;
  tokens.set(t, info);
  return t;
}

const invalid = (message: string, address?: CelAddress): Refusal => ({ code: "invalid-input", message, ...(address ? { address } : {}) });

export class HostController implements HostEditorController {
  private listeners = new Set<(e: HostEditorEvent) => void>();
  private queue: HostEditorEvent[] = [];
  private flushing = false;
  private disposers: Array<() => void> = [];
  private overlayDisposers = new Set<() => void>();
  private overlaySeq = 0;
  private interaction: ViewportInteraction | null = null;
  private hasChrome = false;
  private display: DisplaySource | null = null;
  /** True while the controller applies a command (its pixel events are not previews). */
  private applying = false;
  private lastTarget = "";
  private disposed = false;

  constructor(private readonly host: ControllerHost) {
    const ed = host.editor;
    this.bindDocument(ed.doc);
    const on = <T>(off: T) => this.disposers.push(off as unknown as () => void);
    on(ed.events.on("document", (doc) => {
      this.cancelGesture("document");
      if (this.display?.editable) {
        host.viewport.cancelRasterGesture();
        this.display = null;
        ed.displayReadOnly = null;
        ed.displayReflection = null;
        host.viewport.setDisplay(null);
      }
      this.bindDocument(doc);
      this.emit({ type: "document", sessionId: doc.sessionId });
      this.emitTargetIfChanged();
    }));
    on(ed.events.on("pixels", ({ frameId, layerId, rect }) => {
      if (this.applying || ed.doc.history.busy || rect === null) return;
      this.emit({ type: "preview", frameId, layerId: layerId ?? null });
    }));
    on(ed.events.on("state", () => this.emitTargetIfChanged()));
    on(ed.events.on("frame", () => this.emitTargetIfChanged()));
    on(ed.events.on("display", () => {
      if (ed.playing) this.cancelGesture("playback");
      this.emit({ type: "playback", playing: ed.playing, displayFrameId: ed.displayFrameId, occurrence: ed.playOccurrence });
    }));
    let lastClip = "null|null";
    on(ed.events.on("clip", () => {
      const key = ed.activeClip?.key ?? null;
      const now = `${key}|${ed.activeOccurrence}`;
      if (now === lastClip) return;
      lastClip = now;
      this.emit({ type: "clip", key, occurrence: ed.activeOccurrence });
    }));
    on(ed.events.on("refused", (reason) => this.emit({ type: "refused", reason })));
    on(ed.events.on("saverequest", () => this.emit({ type: "save-requested" })));
    on(ed.events.on("dirty", (dirty) => this.emit({ type: "dirty", dirty })));
    on(ed.events.on("hosttool", (label) => {
      if (label === null && this.interaction) {
        this.interaction = null;
        this.host.viewport.setInteraction(null, "tool-change");
      }
      this.emit({ type: "tool", tool: ed.tool, hostTool: ed.hostTool });
    }));
    let lastTool = ed.tool;
    let lastOnion = ed.onionSkin;
    on(ed.events.on("state", () => {
      if (ed.tool !== lastTool) {
        lastTool = ed.tool;
        this.emit({ type: "tool", tool: ed.tool, hostTool: ed.hostTool });
      }
      // The user may toggle onion skin (O, the timeline button, the View menu): the host hears it.
      if (ed.onionSkin !== lastOnion) {
        lastOnion = ed.onionSkin;
        this.emit({ type: "onion-skin", on: ed.onionSkin });
      }
    }));
    const prevView = host.viewport.onViewChange;
    host.viewport.onViewChange = () => {
      prevView?.();
      this.emit({ type: "view" });
    };
    this.disposers.push(() => (host.viewport.onViewChange = prevView));
    host.viewport.onHostError = (err) => reportListenerError(err);
    if (typeof window !== "undefined") {
      const blur = () => this.cancelGesture("blur");
      window.addEventListener("blur", blur);
      this.disposers.push(() => window.removeEventListener("blur", blur));
    }
    this.lastTarget = this.targetKey();
  }

  // ================================================================ lifecycle

  get active(): boolean {
    return !this.disposed;
  }

  private live(): void {
    if (this.disposed) throw new DOMException("This editor was removed. Get a new controller with `await editor.getController()`.", "InvalidStateError");
  }

  /** Called when the workspace is torn down. Idempotent. */
  dispose(): void {
    if (this.disposed) return;
    this.cancelGesture("teardown");
    this.host.setHostSaveState("idle");
    if (this.hostToolsSet) this.host.setHostTools([]);
    if (this.hasChrome) this.host.setHostChrome(null, () => false);
    this.interaction = null;
    for (const d of [...this.overlayDisposers]) d();
    this.overlayDisposers.clear();
    const ed = this.host.editor;
    ed.displayReadOnly = null;
    ed.displayReflection = null;
    const doc = ed.doc;
    if (doc.history.onTransition === this.onTransition) doc.history.onTransition = null;
    for (const d of this.disposers) d();
    this.disposers = [];
    this.disposed = true;
    // The final event is delivered synchronously, then every subscription ends.
    const listeners = [...this.listeners];
    this.listeners.clear();
    this.queue = [];
    for (const l of listeners) {
      try {
        l({ type: "disposed" });
      } catch (err) {
        reportListenerError(err);
      }
    }
  }

  private bindDocument(doc: PixelDocument): void {
    doc.history.onTransition = this.onTransition;
    if (!saveState.has(doc)) saveState.set(doc, { captures: 0, acked: 0 });
  }

  private onTransition = (t: HistoryTransition): void => {
    const doc = this.host.editor.doc;
    const origin = t.kind === "push" ? (t.command.origin ?? "user") : t.kind;
    if (this.display) this.host.viewport.invalidate(null);
    this.emit({
      type: "commit",
      origin,
      label: t.command.label,
      changes: (t.command.changes ?? []).map((c) => ({ ...c })),
      token: this.token(),
      sequence: doc.history.sequence,
      dirty: this.host.editor.dirty,
    });
  };

  load(input: HostSessionInput): HostSessionMapping {
    this.live();
    const ed = this.host.editor;
    if (this.applying || ed.doc.mutating) {
      throw refusedError({ code: "busy", message: "load() cannot run while a change is being checked or applied." });
    }
    const fail = (r: Refusal): never => {
      throw refusedError(r);
    };
    if (!input || typeof input !== "object") fail(invalid("Pass a session description."));
    const { width, height } = input;
    if (![width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= MAX_SIZE)) fail(invalid(`Width and height must be whole numbers from 1 to ${MAX_SIZE}.`));
    const checkKeys = (list: unknown, what: string, max: number): string[] => {
      if (!Array.isArray(list) || list.length < 1) fail(invalid(`Give at least one ${what}.`));
      const arr = list as Array<{ key?: unknown }>;
      if (arr.length > max) fail(invalid(`At most ${max} ${what}s.`));
      const keys = arr.map((l) => l?.key);
      const seen = new Set<string>();
      for (const k of keys) {
        if (typeof k !== "string" || k.length < 1 || k.length > MAX_KEY) fail(invalid(`Every ${what} needs a key of 1 to ${MAX_KEY} characters.`));
        if (seen.has(k as string)) fail({ code: "duplicate-address", message: `The ${what} key "${String(k)}" is used twice.` });
        seen.add(k as string);
      }
      return keys as string[];
    };
    const layerKeys = checkKeys(input.layers, "layer", MAX_LAYERS);
    const frameKeys = checkKeys(input.frames, "frame", MAX_FRAMES);
    const layers = input.layers.map((l) => {
      if (l.opacity !== undefined && !(typeof l.opacity === "number" && l.opacity >= 0 && l.opacity <= 1)) fail(invalid(`Layer "${l.key}" opacity must be from 0 to 1.`));
      return { id: PixelDocument.newId("l"), name: typeof l.name === "string" && l.name ? l.name.slice(0, 200) : l.key, visible: l.visible !== false, locked: false, opacity: l.opacity ?? 1 };
    });
    const frames = input.frames.map((f) => {
      const d = f.duration ?? 100;
      if (!Number.isInteger(d) || d < 10 || d > 10000) fail(invalid(`Frame "${f.key}" duration must be a whole number of milliseconds from 10 to 10000.`));
      return { id: PixelDocument.newId("f"), duration: d };
    });
    const layerId = new Map(layerKeys.map((k, i) => [k, layers[i]!.id]));
    const frameId = new Map(frameKeys.map((k, i) => [k, frames[i]!.id]));
    const cels = input.cels ?? [];
    if (!Array.isArray(cels)) fail(invalid("`cels` must be an array."));
    const seenCels = new Set<string>();
    for (const c of cels) {
      const lid = layerId.get(c?.layer);
      const fid = frameId.get(c?.frame);
      if (!lid || !fid) fail({ code: "unknown-address", message: `Cel ${String(c?.layer)} / ${String(c?.frame)} names an unknown layer or frame key.` });
      const address = { layerId: lid!, frameId: fid! };
      const k = `${lid}/${fid}`;
      if (seenCels.has(k)) fail({ code: "duplicate-address", message: `Cel ${c.layer} / ${c.frame} is given twice.`, address });
      seenCels.add(k);
      const x = c.x ?? 0;
      const y = c.y ?? 0;
      if (![x, y, c.width, c.height].every((n) => Number.isInteger(n)) || c.width < 1 || c.height < 1) fail(invalid(`Cel ${c.layer} / ${c.frame} needs whole-number x, y, width and height.`, address));
      if (x < 0 || y < 0 || x + c.width > width || y + c.height > height) fail({ code: "out-of-bounds", message: `Cel ${c.layer} / ${c.frame} does not fit in the ${width}×${height} document.`, address });
      if (c.data !== undefined && (!(c.data instanceof Uint8Array || c.data instanceof Uint8ClampedArray) || c.data.length !== c.width * c.height * 4)) {
        fail(invalid(`Cel ${c.layer} / ${c.frame} data must be ${c.width * c.height * 4} bytes of RGBA.`, address));
      }
    }
    let palette: Color[] = ed.doc.palette;
    if (input.palette !== undefined) {
      if (!Array.isArray(input.palette)) fail(invalid("`palette` must be an array of hex colors."));
      palette = input.palette.map((h) => {
        const c = parseHex(h);
        if (c === null) fail(invalid(`"${String(h)}" is not a hex color.`));
        return c!;
      });
      if (!palette.length) palette = DEFAULT_PALETTE;
    }
    const withData = cels.filter((c) => c.data).length;
    const doc = new PixelDocument({ width, height, palette, history: this.host.historyOptions() });
    if (withData * width * height * 4 > doc.maxLiveBytes) {
      fail({ code: "budget", message: new MemoryBudgetError(`These cels need more than the ${Math.round(doc.maxLiveBytes / 1048576)} MB pixel budget.`).message });
    }
    if (input.target && (!layerId.has(input.target.layer) || !frameId.has(input.target.frame))) fail({ code: "unknown-address", message: "The initial target names an unknown layer or frame key." });
    doc._restore(layers, frames);
    const bounds = new Map<string, { x: number; y: number; w: number; h: number }>();
    for (const c of cels) {
      const lid = layerId.get(c.layer)!;
      const fid = frameId.get(c.frame)!;
      const r = { x: c.x ?? 0, y: c.y ?? 0, w: c.width, h: c.height };
      bounds.set(PixelDocument.key(lid, fid), r);
      if (c.data) {
        const buf = doc.cel(lid, fid);
        const bytes = new Uint8Array(c.width * c.height * 4);
        bytes.set(c.data);
        buf.write(r, new Uint32Array(bytes.buffer));
      }
    }
    const state: HostSessionState = {
      layerKeys: new Map(layerKeys.map((k) => [layerId.get(k)!, k])),
      frameKeys: new Map(frameKeys.map((k) => [frameId.get(k)!, k])),
      bounds,
      policy: input.policy ?? {},
      ackSequence: 0,
    };
    doc.host = state;
    if (input.drafts) {
      try {
        doc.setDrafts(input.drafts, { label: "Load" });
      } catch (err) {
        if (err instanceof EditRefusedError) fail(err.reason);
        throw err;
      }
    }
    doc.history.clear();
    this.cancelGesture("document");
    this.host.stopPlay();
    this.host.adoptDocument(doc, typeof input.title === "string" ? input.title : "Untitled");
    this.host.setHostSaveState("idle"); // a pending save of the previous session never disables this one
    if (input.target) {
      ed.setActiveLayer(layerId.get(input.target.layer)!);
      ed.setActiveFrame(frameId.get(input.target.frame)!);
    }
    this.lastTarget = this.targetKey();
    ed.enforceToolPolicy();
    return this.mapping();
  }

  mapping(): HostSessionMapping {
    this.live();
    const doc = this.host.editor.doc;
    // Own properties for every key (Object.fromEntries never touches the prototype, even for "__proto__").
    const layers: Record<string, string> = Object.fromEntries([...(doc.host?.layerKeys ?? [])].filter(([id]) => doc.layer(id)).map(([id, k]) => [k, id]));
    const frames: Record<string, string> = Object.fromEntries([...(doc.host?.frameKeys ?? [])].filter(([id]) => doc.frame(id)).map(([id, k]) => [k, id]));
    return Object.freeze({ sessionId: doc.sessionId, layers: Object.freeze(layers), frames: Object.freeze(frames) });
  }

  setPolicy(policy: EditPolicy | null): void {
    this.live();
    const doc = this.host.editor.doc;
    if (policy !== null && typeof policy !== "object") throw new TypeError("Pass a policy object or null.");
    if (!doc.host) doc.host = { layerKeys: new Map(), frameKeys: new Map(), bounds: new Map(), policy: {}, ackSequence: 0 };
    doc.host.policy = policy ?? {};
    // A tool the policy no longer allows is replaced by the first allowed one (Hand when none).
    const ed = this.host.editor;
    ed.enforceToolPolicy();
    ed.events.emit("state", undefined);
  }

  // ================================================================ state & events

  private token(): SnapshotToken {
    const doc = this.host.editor.doc;
    return makeToken({ sessionId: doc.sessionId, revision: doc.history.revision, sequence: doc.history.sequence, capture: 0 });
  }

  private targetKey(): string {
    const ed = this.host.editor;
    return `${ed.doc.sessionId}|${ed.activeLayerId}/${ed.activeFrameId}`;
  }

  private emitTargetIfChanged(): void {
    const k = this.targetKey();
    if (k === this.lastTarget) return;
    this.lastTarget = k;
    this.cancelGesture("target-change");
    const ed = this.host.editor;
    const target = { layerId: ed.activeLayerId, frameId: ed.activeFrameId };
    if (this.display?.editable) {
      this.host.viewport.cancelRasterGesture();
      this.updateDisplayEdit();
      this.host.viewport.invalidate(null);
    }
    this.emit({ type: "target", target });
  }

  getState(): HostEditorState {
    this.live();
    const ed = this.host.editor;
    const doc = ed.doc;
    const h = doc.history;
    const caps = { ...ALL_CAPABILITIES };
    for (const k of Object.keys(caps) as Array<keyof typeof caps>) caps[k] = doc.can(k);
    return Object.freeze({
      sessionId: doc.sessionId,
      width: doc.width,
      height: doc.height,
      layers: Object.freeze(doc.layers.map((l) => this.layerInfo(doc, l))),
      frames: Object.freeze(doc.frames.map((f) => this.frameInfo(doc, f))),
      target: Object.freeze({ layerId: ed.activeLayerId, frameId: ed.activeFrameId }),
      displayFrameId: ed.displayFrameId,
      playing: ed.playing,
      tool: ed.tool,
      selectedTool: ed.selectedTool,
      hostTool: ed.hostTool,
      presentation: this.display ? "display" : "source",
      capabilities: Object.freeze(caps),
      dirty: ed.dirty,
      canUndo: h.canUndo,
      canRedo: h.canRedo,
      undoLabel: h.undoLabel,
      redoLabel: h.redoLabel,
      token: this.token(),
      sequence: h.sequence,
      zoom: this.host.viewport.cssZoom,
      onionSkin: ed.onionSkin,
      clips: ed.clips,
      activeClip: ed.activeClip?.key ?? null,
      activeOccurrence: ed.activeOccurrence,
      displayOccurrence: ed.playOccurrence,
    } satisfies HostEditorState);
  }

  private layerInfo(doc: PixelDocument, l: PixelDocument["layers"][number]): HostLayerInfo {
    return Object.freeze({ id: l.id, key: doc.host?.layerKeys.get(l.id) ?? null, name: l.name, visible: l.visible, opacity: l.opacity, locked: l.locked });
  }

  private frameInfo(doc: PixelDocument, f: PixelDocument["frames"][number]): HostFrameInfo {
    return Object.freeze({ id: f.id, key: doc.host?.frameKeys.get(f.id) ?? null, duration: f.duration });
  }

  /**
   * Listeners receive events in order, in a microtask after the operation that
   * caused them has finished, so the state they read is consistent. A
   * listener that throws is reported (reportError) and the others still run.
   */
  subscribe(listener: (event: HostEditorEvent) => void): () => void {
    this.live();
    if (typeof listener !== "function") throw new TypeError("subscribe() needs a function.");
    // Wrap so the same function can be subscribed twice and each disposer removes its own entry.
    const entry = (e: HostEditorEvent) => listener(e);
    this.listeners.add(entry);
    return () => void this.listeners.delete(entry);
  }

  private emit(e: HostEditorEvent): void {
    if (this.disposed || !this.listeners.size) return;
    this.queue.push(e);
    if (this.flushing) return;
    this.flushing = true;
    queueMicrotask(() => {
      this.flushing = false;
      const batch = this.queue;
      this.queue = [];
      for (const ev of batch) {
        for (const l of [...this.listeners]) {
          try {
            l(ev);
          } catch (err) {
            reportListenerError(err);
          }
        }
      }
    });
  }

  setTarget(address: CelAddress): void {
    this.live();
    const ed = this.host.editor;
    if (!address || !ed.doc.layer(address.layerId) || !ed.doc.frame(address.frameId)) {
      throw refusedError({ code: "unknown-address", message: "That layer or frame is not in the current document.", ...(address ? { address } : {}) });
    }
    this.cancelGesture("target-change");
    this.host.viewport.cancelRasterGesture();
    ed.setActiveFrame(address.frameId);
    ed.setActiveLayer(address.layerId);
  }

  setTool(tool: ToolId | ToolAlias): void {
    this.live();
    const base = tool === "line" || tool === "rect" || tool === "ellipse" ? "shape" : tool === "wand" ? "select" : tool;
    if (typeof tool === "string" && !this.host.editor.toolAllowed(base as ToolId)) {
      throw refusedError(keyed({ code: "tool-disabled", message: `The ${tool} tool is not available in this editor.` }, "refusal.namedToolUnavailable", { tool }));
    }
    this.host.setTool(tool);
  }

  // ================================================================ source I/O

  readCel(address: CelAddress): SourceCelCopy | undefined {
    this.live();
    this.requireSettled("readCel()");
    return this.readSourceCel(address, true);
  }

  readDisplayCel(address: CelAddress): SourceCelCopy | undefined {
    this.live();
    return this.readSourceCel(address, false);
  }

  private readSourceCel(address: CelAddress, committed: boolean): SourceCelCopy | undefined {
    const doc = this.host.editor.doc;
    if (!address || !doc.layer(address.layerId) || !doc.frame(address.frameId)) return undefined;
    return this.copyCel(doc, address.layerId, address.frameId, committed);
  }

  private copyCel(doc: PixelDocument, layerId: string, frameId: string, committed = true): SourceCelCopy {
    const r = doc.writeBounds(layerId, frameId);
    const data = doc.readRect(layerId, frameId, r, { committed });
    const allocated = committed ? doc.hasCommittedCel(layerId, frameId) : doc.hasCel(layerId, frameId);
    let any = false;
    for (let i = 0; i < data.length && !any; i++) if (data[i] !== 0) any = true;
    const refusal = doc.writeRefusal(layerId, frameId);
    return Object.freeze({
      address: Object.freeze({ layerId, frameId }),
      layerKey: doc.host?.layerKeys.get(layerId) ?? null,
      frameKey: doc.host?.frameKeys.get(frameId) ?? null,
      x: r.x,
      y: r.y,
      width: r.w,
      height: r.h,
      data,
      status: any ? "content" : allocated ? "transparent" : "unallocated",
      writable: !refusal,
      ...(refusal ? { protectedReason: refusal.message } : {}),
    } satisfies SourceCelCopy);
  }

  getDraft(key: string): unknown {
    this.live();
    return this.host.editor.doc.getDraft(key);
  }

  execute(command: HostEditorCommand, expected?: SnapshotToken): CommandResult {
    this.live();
    const ed = this.host.editor;
    const doc = ed.doc;
    const refusal = (reason: Refusal): CommandResult => {
      this.emit({ type: "refused", reason });
      return Object.freeze({ ok: false as const, reason });
    };
    if (this.applying || doc.mutating) return refusal(keyed({ code: "busy", message: "The editor is still applying a change. Try again after it finishes." }, "refusal.busy"));
    if (!command || typeof command !== "object") return refusal(invalid("Pass a command object."));
    // A user gesture in progress is settled first so history stays in the order things happened.
    this.cancelGesture("tool-change");
    ed.cancelStroke();
    ed.commitFloating();
    // The expected state is checked at the mutation boundary, after settling (which can itself commit).
    if (expected !== undefined) {
      const info = tokens.get(expected as object);
      if (!info || info.sessionId !== doc.sessionId) return refusal({ code: "stale", message: "That token belongs to another document." });
      if (info.revision !== doc.history.revision) return refusal({ code: "stale", message: "The document changed since that token was taken." });
    }
    if (this.applying || doc.mutating) return refusal(keyed({ code: "busy", message: "The editor is still applying a change. Try again after it finishes." }, "refusal.busy"));
    // Settling runs host callbacks; if they replaced the document, this command was meant for the old one.
    if (ed.doc !== doc) return refusal({ code: "stale", message: "The document was replaced before this command could apply." });
    const before = doc.history.sequence;
    this.applying = true;
    ed.quietRefusals = true;
    const prevRefusal = doc.onRefusal;
    doc.onRefusal = null; // reported through this result instead
    try {
      if (command.type === "transaction") {
        if (typeof command.label !== "string" || !command.label) return refusal(invalid("A transaction needs a label."));
        if (!Array.isArray(command.commands)) return refusal(invalid("A transaction needs a list of commands."));
        doc.history.group(command.label, () => {
          for (const c of command.commands) {
            if ((c as { type: string }).type === "transaction") throw refusedError(invalid("Transactions cannot be nested."));
            this.applyOne(doc, c, command.label);
          }
        }, { origin: "host" });
      } else this.applyOne(doc, command);
    } catch (err) {
      if (err instanceof EditRefusedError) return refusal(err.reason);
      if (err instanceof MemoryBudgetError) {
        const { key, vars } = err as Keyed;
        return refusal(key ? keyed({ code: "budget", message: err.message }, key, vars) : { code: "budget", message: err.message });
      }
      throw err;
    } finally {
      this.applying = false;
      ed.quietRefusals = false;
      doc.onRefusal = prevRefusal;
    }
    return Object.freeze({ ok: true as const, changed: doc.history.sequence !== before, token: this.token(), sequence: doc.history.sequence });
  }

  private applyOne(doc: PixelDocument, c: Exclude<HostEditorCommand, { type: "transaction" }>, groupLabel?: string): void {
    switch (c?.type) {
      case "translate":
        doc.translateCels(c.cels, c.dx, c.dy, { label: c.label ?? groupLabel ?? "Move", origin: "host" });
        return;
      case "write":
        doc.writeCels(c.cels, { label: c.label ?? groupLabel ?? "Replace pixels", origin: "host" });
        return;
      case "draft":
        if (typeof c.label !== "string" || !c.label) throw refusedError(invalid("A draft command needs a label (it names the Undo step)."));
        doc.setDrafts(c.set, { label: c.label, origin: "host" });
        return;
      case "insert-frame":
        this.insertFrame(doc, c, groupLabel);
        return;
      case "delete-frame": {
        if (typeof c.frameId !== "string" || !doc.frame(c.frameId)) throw refusedError({ code: "unknown-address", message: `Frame "${String(c.frameId)}" is not in the current document.` });
        if (doc.frames.length <= 1) throw refusedError(invalid("The last frame cannot be deleted."));
        doc.removeFrame(c.frameId, { origin: "host", label: c.label ?? groupLabel ?? "Delete frame" });
        return;
      }
      default:
        throw refusedError(invalid(`Unknown command type "${String((c as { type?: unknown })?.type)}".`));
    }
  }

  /** `insert-frame`: validated in full before the document changes. Clip positions are checked by the editor. */
  private insertFrame(doc: PixelDocument, c: Extract<HostEditorCommand, { type: "insert-frame" }>, groupLabel?: string): void {
    const fail = (r: Refusal): never => {
      throw refusedError(r);
    };
    if (!Number.isInteger(c.index) || c.index < 0 || c.index > doc.frames.length) fail(invalid(`A frame can be inserted at index 0 to ${doc.frames.length}.`));
    if (doc.frames.length >= MAX_FRAMES) fail(invalid(`At most ${MAX_FRAMES} frames.`));
    if (c.key !== undefined) {
      if (typeof c.key !== "string" || c.key.length < 1 || c.key.length > MAX_KEY) fail(invalid(`A frame key has 1 to ${MAX_KEY} characters.`));
      if (!doc.host) fail(invalid("Frame keys need a host session: call load() first."));
      for (const [id, k] of doc.host!.frameKeys) if (k === c.key && doc.frame(id)) fail({ code: "duplicate-address", message: `The frame key "${c.key}" is already used.` });
    }
    if (c.duration !== undefined && (!Number.isInteger(c.duration) || c.duration < 10 || c.duration > 10000)) fail(invalid("A frame duration is a whole number of milliseconds from 10 to 10000."));
    if (c.cels !== undefined && !Array.isArray(c.cels)) fail(invalid("`cels` must be an array."));
    if (c.clipPositions !== undefined && !Array.isArray(c.clipPositions)) fail(invalid("`clipPositions` must be an array."));
    const seen = new Set<string>();
    const cels = (c.cels ?? []).map((cel) => {
      if (!cel || typeof cel !== "object" || typeof cel.layerId !== "string" || !doc.layer(cel.layerId)) fail({ code: "unknown-address", message: `Layer "${String(cel?.layerId)}" is not in the current document.` });
      if (seen.has(cel.layerId)) fail({ code: "duplicate-address", message: `Layer "${cel.layerId}" is given twice.` });
      seen.add(cel.layerId);
      const x = cel.x ?? 0;
      const y = cel.y ?? 0;
      if (![x, y, cel.width, cel.height].every((n) => Number.isInteger(n)) || cel.width < 1 || cel.height < 1) fail(invalid(`The cel for layer "${cel.layerId}" needs whole-number x, y, width and height.`));
      if (x < 0 || y < 0 || x + cel.width > doc.width || y + cel.height > doc.height) fail({ code: "out-of-bounds", message: `The cel for layer "${cel.layerId}" does not fit in the ${doc.width}×${doc.height} document.` });
      let data: Uint32Array | undefined;
      if (cel.data !== undefined) {
        if (!(cel.data instanceof Uint8Array || cel.data instanceof Uint8ClampedArray) || cel.data.length !== cel.width * cel.height * 4) fail(invalid(`The cel for layer "${cel.layerId}" needs ${cel.width * cel.height * 4} bytes of RGBA.`));
        const bytes = new Uint8Array(cel.data!.length);
        bytes.set(cel.data!);
        data = new Uint32Array(bytes.buffer);
      }
      return { layerId: cel.layerId, rect: { x, y, w: cel.width, h: cel.height }, ...(data ? { data } : {}) };
    });
    const frame = doc.addFrame(c.index - 1, undefined, {
      origin: "host",
      label: c.label ?? groupLabel ?? "Add frame",
      ...(c.duration !== undefined ? { duration: c.duration } : {}),
      cels,
      clipPositions: (c.clipPositions ?? []).map((p) => ({ clip: p?.clip, occurrence: p?.occurrence })),
    });
    if (c.key !== undefined) doc.host!.frameKeys.set(frame.id, c.key);
  }

  /** Committed reads wait for an in-flight change (a preflight check reads `proposal.readProposed` instead). */
  private requireSettled(what: string): void {
    const doc = this.host.editor.doc;
    if (this.applying || doc.mutating) {
      throw refusedError({ code: "busy", message: `${what} cannot run while a change is being checked or applied. Use proposal.readProposed() inside preflight, or call it after the change settles.` });
    }
  }

  undo(): CommandResult {
    return this.step("undo");
  }

  redo(): CommandResult {
    return this.step("redo");
  }

  private step(kind: "undo" | "redo"): CommandResult {
    this.live();
    const doc = this.host.editor.doc;
    if (doc.mutating || this.applying) {
      const reason: Refusal = keyed({ code: "busy", message: "The editor is still applying a change. Try again after it finishes." }, "refusal.busy");
      return Object.freeze({ ok: false as const, reason });
    }
    // The shared rule: a live gesture or stroke is cancelled first (reason "undo"); only when nothing
    // is live does Undo reach history. `changed` reports whether history moved.
    const before = doc.history.sequence;
    if (kind === "undo") this.host.undoAnnounced();
    else this.host.redoAnnounced();
    return Object.freeze({ ok: true as const, changed: doc.history.sequence !== before, token: this.token(), sequence: doc.history.sequence });
  }

  // ================================================================ save

  capture(): CommittedSnapshot {
    this.live();
    const doc = this.host.editor.doc;
    this.requireSettled("capture()");
    const ss = saveState.get(doc)!;
    ss.captures++;
    const token = makeToken({ sessionId: doc.sessionId, revision: doc.history.revision, sequence: doc.history.sequence, capture: ss.captures });
    const cels: SourceCelCopy[] = [];
    for (const l of doc.layers) {
      for (const f of doc.frames) {
        if (!doc.hasCommittedCel(l.id, f.id) && !doc.host?.bounds.has(PixelDocument.key(l.id, f.id))) continue;
        cels.push(this.copyCel(doc, l.id, f.id));
      }
    }
    const drafts: Record<string, unknown> = Object.fromEntries(doc.draftEntries());
    return Object.freeze({
      token,
      sessionId: doc.sessionId,
      sequence: doc.history.sequence,
      width: doc.width,
      height: doc.height,
      layers: Object.freeze(doc.layers.map((l) => this.layerInfo(doc, l))),
      frames: Object.freeze(doc.frames.map((f) => this.frameInfo(doc, f))),
      cels: Object.freeze(cels),
      drafts: Object.freeze(drafts),
    });
  }

  acknowledgeSaved(token: SnapshotToken): SaveAcknowledgement {
    this.live();
    const ed = this.host.editor;
    const doc = ed.doc;
    const info = tokens.get(token as object);
    if (!info) return Object.freeze({ status: "invalid" as const, dirty: ed.dirty });
    if (info.sessionId !== doc.sessionId) return Object.freeze({ status: "stale-session" as const, dirty: ed.dirty });
    // Never move the saved checkpoint while a change is half applied; acknowledge again once it settles.
    if (this.applying || doc.mutating) return Object.freeze({ status: "busy" as const, dirty: ed.dirty });
    const ss = saveState.get(doc)!;
    const order = info.capture || 0;
    if (order < ss.acked) return Object.freeze({ status: "superseded" as const, dirty: ed.dirty });
    ss.acked = order;
    // An unreachable revision (trimmed away, or replaced by a branch) leaves the document dirty.
    doc.history.markSaved(info.revision);
    // A successful acknowledgement ends a pending "saving" state (a host need not also call setSaveState).
    this.host.setHostSaveState("idle");
    this.emit({ type: "saved", token, dirty: ed.dirty });
    return Object.freeze({ status: "saved" as const, dirty: ed.dirty });
  }

  sameState(a: SnapshotToken, b: SnapshotToken): boolean {
    const x = tokens.get(a as object);
    const y = tokens.get(b as object);
    return !!x && !!y && x.sessionId === y.sessionId && x.revision === y.revision;
  }

  // ================================================================ presentation & playback

  setDisplay(source: DisplaySource | null): void {
    this.live();
    if (source !== null && (typeof source !== "object" || typeof source.render !== "function")) throw new TypeError("A display source needs a render(frameId) function.");
    if (source?.editable !== undefined && typeof source.editable !== "function") throw new TypeError("Display editable must be a function.");
    const ed = this.host.editor;
    this.cancelGesture("tool-change");
    this.host.viewport.cancelRasterGesture();
    ed.commitFloating();
    this.display = source;
    this.updateDisplayEdit();
    this.host.viewport.setDisplay(source ? { render: (frameId) => source.render(frameId) } : null);
    ed.events.emit("state", undefined);
  }

  private updateDisplayEdit(): void {
    const ed = this.host.editor;
    const source = this.display;
    ed.displayReadOnly = source ? (source.readOnlyMessage ?? "") : null;
    ed.displayReflection = null;
    if (!source?.editable) return;

    const target = { layerId: ed.activeLayerId, frameId: ed.activeFrameId };
    try {
      const edit = source.editable(Object.freeze(target));
      if (!edit) return;
      const reflectX = edit.reflectX;
      if (reflectX !== undefined) {
        const bounds = ed.doc.writeBounds(target.layerId, target.frameId);
        if (reflectX.x !== bounds.x || reflectX.width !== bounds.w) {
          throw new RangeError("Editable display reflection must match the active cel's native x and width.");
        }
        ed.displayReflection = { x: reflectX.x, width: reflectX.width };
      }
      ed.displayReadOnly = null;
    } catch (err) {
      reportListenerError(err);
    }
  }

  invalidateDisplay(): void {
    this.live();
    this.host.viewport.invalidate(null);
  }

  play(): void {
    this.live();
    if (!this.host.isPlaying) this.host.togglePlay();
  }

  pause(): void {
    this.live();
    this.host.stopPlay();
  }

  setHostChrome(chrome: HostChrome | null): void {
    this.live();
    for (const controls of [chrome?.controls, chrome?.timelineControls, chrome?.toolOptions?.controls]) {
      if (!controls) continue;
      const ids = new Set<string>();
      for (const control of controls) {
        if (!control.id || ids.has(control.id)) throw new TypeError("Host chrome controls need unique, non-empty ids within their group.");
        ids.add(control.id);
        if (control.kind === "select" && new Set(control.options.map((option) => option.value)).size !== control.options.length) {
          throw new TypeError("Host chrome select options need unique values.");
        }
      }
    }
    this.hasChrome = chrome !== null;
    const tool = chrome?.toolOptions?.tool;
    this.host.setHostChrome(chrome, () => {
      const { editor } = this.host;
      if (typeof tool === "string") return editor.hostTool === null && editor.tool === tool;
      return this.interaction !== null && (tool === undefined || this.interaction === tool);
    });
  }

  dismissTransient(): boolean {
    this.live();
    return this.host.dismissTransient?.() ?? false;
  }

  setSaveControl(control: { visible?: boolean; label?: string; compactLabel?: string; feedback?: "button"; detail?: string } | null): void {
    this.live();
    if (control === null) return this.host.setHostSaveControl(null); // back to the `onSave` default
    if (typeof control !== "object") throw new TypeError("setSaveControl() takes { visible, label, compactLabel } or null.");
    if (control.visible !== undefined && typeof control.visible !== "boolean") throw new TypeError("visible must be true or false.");
    for (const field of ["label", "compactLabel"] as const) {
      const label = control[field];
      const limit = field === "label" ? 160 : 40;
      if (label !== undefined && (typeof label !== "string" || !label.trim() || label.length > limit)) {
        throw new TypeError(`${field} must be 1 to ${limit} characters.`);
      }
    }
    if (control.feedback !== undefined && control.feedback !== "button") throw new TypeError('feedback must be "button".');
    if (control.detail !== undefined && typeof control.detail !== "string") throw new TypeError("detail must be a string.");
    this.host.setHostSaveControl({
      feedback: control.feedback,
      detail: control.detail,
      visible: control.visible ?? true,
      label: control.label ?? null,
      compactLabel: control.compactLabel ?? null,
    });
  }

  setSaveState(state: { status: "idle" | "saving" | "saved" | "error"; message?: string }): void {
    this.live();
    const ok = ["idle", "saving", "saved", "error"];
    if (!state || !ok.includes(state.status)) throw new TypeError('status must be "idle", "saving", "saved" or "error".');
    if (state.message !== undefined && typeof state.message !== "string") throw new TypeError("message must be a string.");
    this.host.setHostSaveState(state.status, state.message);
  }

  setOnionSkin(on: boolean): void {
    this.live();
    if (typeof on !== "boolean") throw new TypeError("setOnionSkin() takes true or false.");
    this.host.editor.setOnionSkin(on);
  }

  // ================================================================ clips

  setClips(clips: readonly Clip[] | null): void {
    this.live();
    const ed = this.host.editor;
    const original = ed.doc;
    const sequence = original.history.sequence;
    let index: Set<string> | undefined;
    const checkFrame = (key: string, i: number, id: string, alternate: boolean, count: number) => {
      const doc = ed.doc;
      if (typeof id === "string") {
        if (count >= 32 && doc.frames.length >= 64 && !doc.mutating && doc.frame === findFrame &&
            doc === original && doc.history.sequence === sequence) {
          index ??= new Set(doc.frames.map((f) => f.id));
          if (index.has(id)) return;
        } else if (doc.frame(id)) return;
      }
      const field = alternate ? "alternateFrameId" : `frame "${id}"`;
      throw refusedError({ code: "unknown-address", message: `Clip "${key}" position ${i + 1}: ${field} is not in the current document.` });
    };
    let copy: readonly EditorClip[] | null = null;
    if (clips !== null) {
      if (!Array.isArray(clips)) throw refusedError(invalid("setClips() takes an array of clips or null."));
      const length = clips.length;
      if (length > MAX_CLIPS) throw refusedError(invalid(`At most ${MAX_CLIPS} clips.`));
      const keys = new Set<string>();
      copy = Object.freeze(Array.from({ length }, (_, ci): EditorClip => {
        const clip = clips[ci];
        const where = `Clip ${ci + 1}`;
        if (!clip || typeof clip !== "object") throw refusedError(invalid(`${where} is not an object.`));
        const { key, name, occurrences } = clip;
        if (typeof key !== "string" || !key || key.length > MAX_KEY) throw refusedError(invalid(`${where} needs a key of 1 to ${MAX_KEY} characters.`));
        if (keys.has(key)) throw refusedError(invalid(`Two clips have the key "${key}".`));
        keys.add(key);
        if (typeof name !== "string" || name.length > 200) throw refusedError(invalid(`Clip "${key}" needs a name of at most 200 characters.`));
        const count = Array.isArray(occurrences) ? occurrences.length : 0;
        if (!count) throw refusedError(invalid(`Clip "${key}" has no frames.`));
        if (count > MAX_FRAMES) throw refusedError(invalid(`Clip "${key}" has more than ${MAX_FRAMES} positions.`));
        const at = (i: number) => `Clip "${key}" position ${i + 1}`;
        return Object.freeze({
          key,
          name,
          occurrences: Object.freeze(Array.from({ length: count }, (_, oi) => {
            const o = occurrences[oi];
            if (!o || typeof o !== "object") throw refusedError(invalid(`${at(oi)} needs a frameId.`));
            const { frameId } = o;
            if (typeof frameId !== "string") throw refusedError(invalid(`${at(oi)} needs a frameId.`));
            checkFrame(key, oi, frameId, false, count);
            const { alternateFrameId } = o;
            if (alternateFrameId !== undefined) checkFrame(key, oi, alternateFrameId, true, count);
            const { duration } = o;
            if (duration !== undefined && (!Number.isFinite(duration) || duration < 1 || duration > 65_535)) throw refusedError(invalid(`${at(oi)}: duration must be 1 to 65535 milliseconds.`));
            const { label } = o;
            if (label !== undefined && (typeof label !== "string" || label.length > 40)) throw refusedError(invalid(`${at(oi)}: label must be at most 40 characters.`));
            return Object.freeze({
              frameId,
              ...(alternateFrameId !== undefined ? { alternateFrameId } : {}),
              ...(duration !== undefined ? { duration: Math.round(duration) } : {}),
              ...(label !== undefined ? { label } : {}),
            });
          })),
        });
      }));
      this.live();
    }
    // Preserve fail-fast field order. Recheck frozen positions only when a later
    // host getter could have invalidated an earlier address.
    if (copy && (ed.doc !== original || original.history.sequence !== sequence || original.mutating)) {
      for (const clip of copy) {
        for (let i = 0; i < clip.occurrences.length; i++) {
          const { frameId, alternateFrameId } = clip.occurrences[i]!;
          checkFrame(clip.key, i, frameId, false, clip.occurrences.length);
          if (alternateFrameId !== undefined) checkFrame(clip.key, i, alternateFrameId, true, clip.occurrences.length);
        }
      }
    }
    this.host.stopPlay();
    ed.setClips(copy);
  }

  setActiveClip(key: string | null, occurrence?: number): void {
    this.live();
    const ed = this.host.editor;
    if (key === null) {
      this.host.stopPlay();
      ed.setActiveClip(null);
      return;
    }
    if (!ed.clips) throw refusedError(invalid("No clips are set: call setClips() first."));
    const clip = ed.clips.find((c) => c.key === key);
    if (!clip) throw refusedError(invalid(`There is no clip "${String(key)}".`));
    if (occurrence !== undefined && (!Number.isInteger(occurrence) || occurrence < 0 || occurrence >= clip.occurrences.length)) {
      throw refusedError(invalid(`Clip "${key}" has positions 0 to ${clip.occurrences.length - 1}.`));
    }
    this.host.stopPlay();
    ed.cancelStroke();
    ed.setActiveClip(clip, occurrence);
  }

  // ================================================================ host tools

  setHostTools(tools: readonly HostTool[]): void {
    this.live();
    if (!Array.isArray(tools)) throw new TypeError("setHostTools() takes an array of { button, interaction }.");
    if (tools.length > MAX_HOST_TOOLS) throw new TypeError(`At most ${MAX_HOST_TOOLS} host tools.`);
    const keys = new Set<string>();
    const entries = tools.map((tool, n): HostToolEntry => {
      const b = tool?.button;
      const interaction = tool?.interaction;
      if (!b || typeof b !== "object") throw new TypeError(`Host tool ${n + 1} needs a button.`);
      if (typeof b.label !== "string" || !b.label.trim() || b.label.length > 40) throw new TypeError(`Host tool ${n + 1}: label must be 1 to 40 characters.`);
      if (!Array.isArray(b.icon) || !b.icon.length || b.icon.length > 16 || !(b.icon as unknown[]).every((d) => typeof d === "string" && d.length <= 4096 && PATH_DATA.test(d))) {
        throw new TypeError(`Host tool "${b.label}": icon must be 1 to 16 SVG path data strings.`);
      }
      if (b.about !== undefined && (typeof b.about !== "string" || b.about.length > 120)) throw new TypeError(`Host tool "${b.label}": about must be at most 120 characters.`);
      if (!interaction || typeof interaction.begin !== "function" || typeof interaction.label !== "string" || !interaction.label.trim()) {
        throw new TypeError(`Host tool "${b.label}" needs an interaction with a label and a begin() function.`);
      }
      let key: string | null = null;
      if (b.key !== undefined) {
        if (typeof b.key !== "string" || !/^[a-z]$/i.test(b.key)) throw new TypeError(`Host tool "${b.label}": key must be one letter.`);
        const k = b.key.toUpperCase();
        if (this.host.reservedKey(k)) throw refusedError(invalid(`The ${k} key is one of the editor's own shortcuts.`));
        if (keys.has(k)) throw refusedError(invalid(`Two host tools use the ${k} key.`));
        keys.add(k);
        key = k;
      }
      return {
        label: b.label,
        icon: Object.freeze([...b.icon]),
        key,
        about: b.about ?? null,
        select: () => {
          if (this.disposed || (this.interaction === interaction && this.host.editor.hostTool !== null)) return;
          this.setInteraction(interaction);
        },
        active: () => !this.disposed && this.interaction === interaction && this.host.editor.hostTool !== null,
      };
    });
    this.hostToolsSet = entries.length > 0;
    this.host.setHostTools(entries);
  }

  private hostToolsSet = false;

  // ================================================================ viewport

  documentToClient(p: DocumentPoint): ClientPoint {
    this.live();
    return Object.freeze(this.host.viewport.toClient(p.x, p.y));
  }

  clientToDocument(p: ClientPoint): DocumentPoint {
    this.live();
    return Object.freeze(this.host.viewport.toDoc(p.x, p.y));
  }

  fit(): void {
    this.live();
    this.host.viewport.fit();
  }

  saveView(): ParkedView {
    this.live();
    const ed = this.host.editor;
    const v = Object.freeze({ target: Object.freeze({ layerId: ed.activeLayerId, frameId: ed.activeFrameId }), sessionId: ed.doc.sessionId });
    parked.set(v, { target: v.target, sessionId: v.sessionId, view: this.host.viewport.getView() });
    return v;
  }

  restoreView(view: ParkedView): void {
    this.live();
    const p = parked.get(view as object);
    if (!p) throw new TypeError("Pass a value returned by saveView().");
    if (p.sessionId !== this.host.editor.doc.sessionId) throw refusedError({ code: "stale", message: "That view belongs to another document." });
    this.setTarget(p.target);
    this.host.viewport.setView(p.view);
  }

  addOverlay(overlay: PassiveOverlay, options: { order?: number } = {}): () => void {
    this.live();
    if (!overlay || typeof overlay.render !== "function") throw new TypeError("An overlay needs a render(context) function.");
    const order = options.order ?? 0;
    if (!Number.isFinite(order)) throw new RangeError("Overlay order must be a finite number.");
    const vp = this.host.viewport;
    const ed = this.host.editor;
    const off = vp.addOverlay({
      order,
      seq: this.overlaySeq++,
      render: (f) => {
        const toCanvas = (p: DocumentPoint) => ({ x: f.panX + p.x * f.zoom, y: f.panY + p.y * f.zoom });
        overlay.render({
          ctx: f.ctx,
          dpr: f.dpr,
          scale: f.zoom,
          width: f.width,
          height: f.height,
          displayFrameId: ed.displayFrameId,
          target: { layerId: ed.activeLayerId, frameId: ed.activeFrameId },
          playing: ed.playing,
          documentToCanvas: toCanvas,
          documentToClient: (p) => vp.toClient(p.x, p.y),
        });
      },
    });
    let done = false;
    const dispose = () => {
      if (done) return;
      done = true;
      off();
      this.overlayDisposers.delete(dispose);
    };
    this.overlayDisposers.add(dispose);
    return dispose;
  }

  invalidateOverlays(): void {
    this.live();
    this.host.viewport.request();
  }

  setInteraction(interaction: ViewportInteraction | null): void {
    this.live();
    const ed = this.host.editor;
    if (interaction === null) {
      if (!this.interaction) return;
      this.interaction = null;
      this.host.viewport.setInteraction(null, "tool-change");
      ed.setHostTool(null);
      return;
    }
    if (!interaction || typeof interaction.begin !== "function" || typeof interaction.label !== "string" || !interaction.label.trim()) {
      throw new TypeError("An interaction needs a label and a begin(sample, context) function.");
    }
    ed.cancelStroke();
    this.interaction = interaction;
    const ctx = () => this.gestureContext();
    const wrap = (s: ViewportSample): PointerSample => toSample(s);
    this.host.viewport.setInteraction({
      cursor: interaction.cursor,
      begin: (s) => {
        const g = interaction.begin(wrap(s), ctx());
        if (!g) return undefined;
        return {
          update: (samples) => g.update(samples.map(wrap)),
          commit: (sample) => g.commit(wrap(sample)),
          cancel: (reason) => {
            g.cancel(reason as GestureCancelReason);
            this.emit({ type: "cancelled", reason: reason as GestureCancelReason });
          },
        };
      },
      hover: interaction.hover ? (s) => interaction.hover!(s ? wrap(s) : null, ctx()) : undefined,
    });
    // Another interaction with the same label changes no editor state: still redraw, so the rail shows which is active.
    if (ed.hostTool === interaction.label) ed.events.emit("state", undefined);
    else ed.setHostTool(interaction.label);
    this.host.announce(interaction.label);
  }

  /** Keys for the active host tool (the workspace asks before its own shortcuts). */
  handleKey(ev: KeyboardEvent): boolean {
    if (this.disposed) return false;
    if (ev.key === "Escape" && this.host.viewport.gestureActive) {
      this.cancelGesture("escape");
      return true;
    }
    const i = this.interaction;
    if (!i?.keydown || this.host.editor.hostTool === null) return false;
    try {
      return i.keydown(ev, this.gestureContext()) === true;
    } catch (err) {
      reportListenerError(err);
      return true;
    }
  }

  private gestureContext(): GestureContext {
    const ed = this.host.editor;
    const vp = this.host.viewport;
    return Object.freeze({
      target: Object.freeze({ layerId: ed.activeLayerId, frameId: ed.activeFrameId }),
      displayFrameId: ed.displayFrameId,
      zoom: vp.cssZoom,
      documentToClient: (p: DocumentPoint) => vp.toClient(p.x, p.y),
      clientToDocument: (p: ClientPoint) => vp.toDoc(p.x, p.y),
      execute: (c: HostEditorCommand, expected?: SnapshotToken) => this.execute(c, expected),
    });
  }

  private cancelGesture(reason: GestureCancelReason): void {
    this.host.viewport.cancelHostGesture(reason);
  }
}

function toSample(s: ViewportSample): PointerSample {
  return Object.freeze({
    document: Object.freeze({ x: s.documentX, y: s.documentY }),
    client: Object.freeze({ x: s.clientX, y: s.clientY }),
    pointerId: s.pointerId,
    pointerType: s.pointerType,
    button: s.button,
    buttons: s.buttons,
    pressure: s.pressure,
    shiftKey: s.shiftKey,
    altKey: s.altKey,
    ctrlKey: s.ctrlKey,
    metaKey: s.metaKey,
    timeStamp: s.timeStamp,
  });
}

function reportListenerError(err: unknown): void {
  if (typeof reportError === "function") reportError(err);
  else console.error(err);
}
