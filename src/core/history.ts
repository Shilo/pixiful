export interface Command {
  /** Assigned by History.push; identifies a revision of the document. */
  revision?: number;
  readonly label: string;
  /** Approximate bytes retained by this entry, for the memory budget. */
  readonly bytes: number;
  undo(): void;
  redo(): void;
}

export interface HistoryOptions {
  /** Maximum retained bytes across all undo entries. Oldest entries are dropped first. */
  maxBytes?: number;
  /** Hard cap on entry count. */
  maxEntries?: number;
}

/**
 * Linear undo/redo stack of reversible commands. Pixel commands store only
 * the dirty rectangle before/after, so memory scales with what was edited,
 * not with document size.
 */
export class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];
  private bytes = 0;
  private readonly maxBytes: number;
  private readonly maxEntries: number;
  /** Index into undoStack that matches the last saved state; -1 if unreachable. */
  private savedAt = 0;
  onChange: (() => void) | null = null;

  constructor(opts: HistoryOptions = {}) {
    this.maxBytes = opts.maxBytes ?? 256 * 1024 * 1024;
    this.maxEntries = opts.maxEntries ?? 2000;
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

  private nextRevision = 1;

  /** Identifies the current document state; 0 means "as opened". */
  get revision(): number {
    return this.undoStack.at(-1)?.revision ?? 0;
  }

  /** Records a command that has already been applied. */
  push(cmd: Command): void {
    cmd.revision = this.nextRevision++;
    if (this.savedAt > this.undoStack.length) this.savedAt = -1;
    for (const c of this.redoStack) this.bytes -= c.bytes;
    this.redoStack = [];
    this.undoStack.push(cmd);
    this.bytes += cmd.bytes;
    while (this.undoStack.length > 1 && (this.bytes > this.maxBytes || this.undoStack.length > this.maxEntries)) {
      const dropped = this.undoStack.shift()!;
      this.bytes -= dropped.bytes;
      this.savedAt = this.savedAt > 0 ? this.savedAt - 1 : -1;
    }
    if (this.bytes > this.maxBytes) {
      // A single change larger than the whole budget cannot be kept undoable.
      this.undoStack = [];
      this.bytes = 0;
      this.savedAt = -1;
    }
    this.onChange?.();
  }

  undo(): boolean {
    const cmd = this.undoStack.pop();
    if (!cmd) return false;
    cmd.undo();
    this.redoStack.push(cmd);
    this.onChange?.();
    return true;
  }

  redo(): boolean {
    const cmd = this.redoStack.pop();
    if (!cmd) return false;
    cmd.redo();
    this.undoStack.push(cmd);
    this.onChange?.();
    return true;
  }

  /**
   * Marks a revision as saved. Pass the `revision` captured when an async save
   * started, so edits made while it was in flight stay unsaved.
   */
  markSaved(revision = this.revision): void {
    if (revision === this.revision) this.savedAt = this.undoStack.length;
    else if (revision === 0) this.savedAt = 0;
    else {
      const i = this.undoStack.findIndex((c) => c.revision === revision);
      this.savedAt = i >= 0 ? i + 1 : -1;
    }
    this.onChange?.();
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.bytes = 0;
    this.savedAt = 0;
    this.onChange?.();
  }
}
