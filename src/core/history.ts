import { refusedError } from "./session.js";
import { keyed } from "../index.js";

/** What one history entry changed, for committed-change feeds. */
export type ChangeSummary =
  | { kind: "pixels"; layerId: string; frameId: string; rect: { x: number; y: number; w: number; h: number } }
  | { kind: "structure" }
  | { kind: "palette" }
  | { kind: "draft"; keys: string[] };

export interface Command {
  /** Assigned by History.push; identifies the document content after this command. */
  revision?: number;
  readonly label: string;
  /** Approximate bytes retained by this entry, for the memory budget. */
  readonly bytes: number;
  /** Where the change came from (default "user"). */
  origin?: "user" | "host";
  /** What the command changed; reported by the committed-change feed. */
  changes?: ChangeSummary[];
  undo(): void;
  redo(): void;
}

export interface HistoryOptions {
  /** Maximum retained bytes across all undo entries. Oldest entries are dropped first. */
  maxBytes?: number;
  /** Hard cap on entry count. */
  maxEntries?: number;
}

/** A completed history transition: a new command, an undo or a redo. */
export interface HistoryTransition {
  kind: "push" | "undo" | "redo";
  command: Command;
}

/** Thrown when history is changed while an undo, redo or grouped commit is still evaluating. */
export class HistoryBusyError extends Error {
  override name = "HistoryBusyError";
  constructor() {
    super("The editor is still applying a change. Try again after it finishes.");
    keyed(this, "refusal.busy");
  }
}

/** Revision numbers are unique across every History in this realm, so no two states share one. */
let revisionCounter = 0;
const nextRevision = () => ++revisionCounter;

/**
 * Linear undo/redo stack of reversible commands. Pixel commands store only
 * the dirty rectangle before/after, so memory scales with what was edited,
 * not with document size.
 *
 * Revision identity: every committed state has a revision number that is never
 * reused for different content. Undo returns to an earlier state's revision;
 * branching, trimming, clearing or an oversized command all produce new ones.
 */
export class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];
  private bytes = 0;
  private readonly maxBytes: number;
  private readonly maxEntries: number;
  /** Position (number of undo entries) that matches the last saved state; -1 if unreachable. */
  private savedAt = 0;
  /** Revision of the state at the bottom of the undo stack. */
  private baseRevision: number;
  /** Open group (see `group`); pushes are collected instead of recorded. */
  private recording: Command[] | null = null;
  private evaluating = false;
  /** Monotonic count of completed transitions (push, undo, redo). */
  sequence = 0;
  onChange: (() => void) | null = null;
  /** Called after each completed transition, once the stack and document are consistent. */
  onTransition: ((t: HistoryTransition) => void) | null = null;

  constructor(opts: HistoryOptions = {}) {
    this.maxBytes = opts.maxBytes ?? 256 * 1024 * 1024;
    this.maxEntries = opts.maxEntries ?? 2000;
    this.baseRevision = 0;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }
  get undoLabel(): string | null {
    return this.undoStack.at(-1)?.label ?? null;
  }
  get redoLabel(): string | null {
    return this.redoStack.at(-1)?.label ?? null;
  }
  get retainedBytes(): number {
    return this.bytes;
  }
  get size(): number {
    return this.undoStack.length;
  }
  get dirty(): boolean {
    return this.savedAt !== this.undoStack.length;
  }
  /** True while an undo, redo or group is being applied. */
  get busy(): boolean {
    return this.evaluating || this.recording !== null;
  }
  /** True while an undo or redo is being applied (a group may still record nested pushes). */
  get stepping(): boolean {
    return this.evaluating;
  }
  get limitBytes(): number {
    return this.maxBytes;
  }

  /** Identifies the current document content; 0 means "as opened" (until history is trimmed or cleared). */
  get revision(): number {
    return this.undoStack.at(-1)?.revision ?? this.baseRevision;
  }

  /** Records a command that has already been applied. */
  push(cmd: Command): void {
    if (this.recording) {
      this.recording.push(cmd);
      return;
    }
    if (this.evaluating) throw new HistoryBusyError();
    cmd.revision = nextRevision();
    if (this.savedAt > this.undoStack.length) this.savedAt = -1;
    for (const c of this.redoStack) this.bytes -= c.bytes;
    this.redoStack = [];
    this.undoStack.push(cmd);
    this.bytes += cmd.bytes;
    while (this.undoStack.length > 1 && (this.bytes > this.maxBytes || this.undoStack.length > this.maxEntries)) {
      const dropped = this.undoStack.shift()!;
      this.bytes -= dropped.bytes;
      this.baseRevision = dropped.revision!;
      this.savedAt = this.savedAt > 0 ? this.savedAt - 1 : -1;
    }
    if (this.bytes > this.maxBytes) {
      // A single change larger than the whole budget cannot be kept undoable.
      this.undoStack = [];
      this.bytes = 0;
      this.baseRevision = cmd.revision;
      this.savedAt = -1;
    }
    this.sequence++;
    // The committed-change feed records the transition before any observer runs,
    // so an observer that throws or re-enters Undo cannot drop or reorder it.
    this.onTransition?.({ kind: "push", command: cmd });
    this.onChange?.();
  }

  /**
   * Applies `fn` and records every command it pushes as one undo step. All or
   * nothing: if `fn` throws, what it applied is reverted and nothing is recorded.
   */
  group(label: string, fn: () => void, opts: { origin?: "user" | "host" } = {}): Command | null {
    if (this.busy) throw new HistoryBusyError();
    const recorded: Command[] = [];
    this.recording = recorded;
    try {
      fn();
    } catch (err) {
      this.recording = null;
      for (let i = recorded.length - 1; i >= 0; i--) recorded[i]!.undo();
      throw err;
    }
    this.recording = null;
    if (!recorded.length) return null;
    const total = recorded.reduce((n, c) => n + c.bytes, 0);
    if (total > this.maxBytes) {
      // Kept, it would discard the whole Undo history: refuse it instead, unchanged.
      for (let i = recorded.length - 1; i >= 0; i--) recorded[i]!.undo();
      throw refusedError(keyed({ code: "budget", message: "This change is too large to keep undoable. Change fewer or smaller cels at once." }, "refusal.tooLargeToUndo"));
    }
    const cmd: Command = {
      label,
      origin: opts.origin ?? recorded[0]!.origin,
      bytes: recorded.reduce((n, c) => n + c.bytes, 0),
      changes: recorded.flatMap((c) => c.changes ?? []),
      undo: () => {
        for (let i = recorded.length - 1; i >= 0; i--) recorded[i]!.undo();
      },
      redo: () => {
        for (const c of recorded) c.redo();
      },
    };
    this.push(cmd);
    return cmd;
  }

  /**
   * Applies a command before moving the cursor. If applying throws, the
   * command is re-applied in the other direction (best effort), the cursor
   * stays where it was, and the error is rethrown.
   */
  private step(from: Command[], to: Command[], kind: "undo" | "redo"): boolean {
    if (this.busy) throw new HistoryBusyError();
    const cmd = from.at(-1);
    if (!cmd) return false;
    this.evaluating = true;
    try {
      if (kind === "undo") cmd.undo();
      else cmd.redo();
    } catch (err) {
      try {
        if (kind === "undo") cmd.redo();
        else cmd.undo();
      } catch {
        /* the original error is the useful one */
      }
      this.evaluating = false;
      throw err;
    }
    this.evaluating = false;
    from.pop();
    to.push(cmd);
    this.sequence++;
    this.onTransition?.({ kind, command: cmd });
    this.onChange?.();
    return true;
  }

  undo(): boolean {
    return this.step(this.undoStack, this.redoStack, "undo");
  }

  redo(): boolean {
    return this.step(this.redoStack, this.undoStack, "redo");
  }

  /** Position in the timeline (undo-stack length) of a revision, or -1 when it is no longer reachable. */
  private positionOf(revision: number): number {
    if (revision === this.baseRevision) return 0;
    const i = this.undoStack.findIndex((c) => c.revision === revision);
    if (i >= 0) return i + 1;
    const j = this.redoStack.findIndex((c) => c.revision === revision);
    if (j >= 0) return this.undoStack.length + (this.redoStack.length - j);
    return -1;
  }

  /** True when `revision` is the current state or reachable by undo/redo. */
  isReachable(revision: number): boolean {
    return this.positionOf(revision) >= 0;
  }

  /**
   * Marks a revision as saved. Pass the `revision` captured when an async save
   * started, so edits made while it was in flight stay unsaved.
   */
  markSaved(revision = this.revision): void {
    this.savedAt = this.positionOf(revision);
    this.onChange?.();
  }

  /** A recovered snapshot has no saved revision in its new undo history. */
  markUnsaved(): void {
    this.savedAt = -1;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.bytes = 0;
    this.savedAt = 0;
    // The content may differ from the previous base: give it a fresh identity.
    this.baseRevision = nextRevision();
    this.onChange?.();
  }
}
