/** What one history entry changed, for committed-change feeds. */
export type ChangeSummary = {
    kind: "pixels";
    layerId: string;
    frameId: string;
    rect: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
} | {
    kind: "structure";
} | {
    kind: "palette";
} | {
    kind: "draft";
    keys: string[];
};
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
export declare class HistoryBusyError extends Error {
    name: string;
    constructor();
}
/**
 * Linear undo/redo stack of reversible commands. Pixel commands store only
 * the dirty rectangle before/after, so memory scales with what was edited,
 * not with document size.
 *
 * Revision identity: every committed state has a revision number that is never
 * reused for different content. Undo returns to an earlier state's revision;
 * branching, trimming, clearing or an oversized command all produce new ones.
 */
export declare class History {
    private undoStack;
    private redoStack;
    private bytes;
    private readonly maxBytes;
    private readonly maxEntries;
    /** Position (number of undo entries) that matches the last saved state; -1 if unreachable. */
    private savedAt;
    /** Revision of the state at the bottom of the undo stack. */
    private baseRevision;
    /** Open group (see `group`); pushes are collected instead of recorded. */
    private recording;
    private evaluating;
    /** Monotonic count of completed transitions (push, undo, redo). */
    sequence: number;
    onChange: (() => void) | null;
    /** Called after each completed transition, once the stack and document are consistent. */
    onTransition: ((t: HistoryTransition) => void) | null;
    constructor(opts?: HistoryOptions);
    get canUndo(): boolean;
    get canRedo(): boolean;
    get undoLabel(): string | null;
    get redoLabel(): string | null;
    get retainedBytes(): number;
    get size(): number;
    get dirty(): boolean;
    /** True while an undo, redo or group is being applied. */
    get busy(): boolean;
    /** True while an undo or redo is being applied (a group may still record nested pushes). */
    get stepping(): boolean;
    get limitBytes(): number;
    /** Identifies the current document content; 0 means "as opened" (until history is trimmed or cleared). */
    get revision(): number;
    /** Records a command that has already been applied. */
    push(cmd: Command): void;
    /**
     * Applies `fn` and records every command it pushes as one undo step. All or
     * nothing: if `fn` throws, what it applied is reverted and nothing is recorded.
     */
    group(label: string, fn: () => void, opts?: {
        origin?: "user" | "host";
    }): Command | null;
    /**
     * Applies a command before moving the cursor. If applying throws, the
     * command is re-applied in the other direction (best effort), the cursor
     * stays where it was, and the error is rethrown.
     */
    private step;
    undo(): boolean;
    redo(): boolean;
    /** Position in the timeline (undo-stack length) of a revision, or -1 when it is no longer reachable. */
    private positionOf;
    /** True when `revision` is the current state or reachable by undo/redo. */
    isReachable(revision: number): boolean;
    /**
     * Marks a revision as saved. Pass the `revision` captured when an async save
     * started, so edits made while it was in flight stay unsaved.
     */
    markSaved(revision?: number): void;
    /** A recovered snapshot has no saved revision in its new undo history. */
    markUnsaved(): void;
    clear(): void;
}
