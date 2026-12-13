import { PixelBuffer, type Rect } from "./buffer.js";
import { type Color } from "./color.js";
import { type CompositeSource } from "./composite.js";
import { History, type Command, type HistoryOptions } from "./history.js";
import { type Capabilities, type CelAddress, type EditProposal, type HostSessionState } from "./session.js";
import { type Refusal } from "../index.js";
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
export type FrameStructureChange = {
    readonly kind: "insert";
    readonly frameId: string;
    readonly clipPositions: readonly ClipPlacement[];
} | {
    readonly kind: "remove";
    readonly frameId: string;
};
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
    cels?: readonly {
        readonly layerId: string;
        readonly rect: Rect;
        readonly data?: Uint32Array;
    }[];
    /** Host clip positions that show the new frame. */
    clipPositions?: readonly ClipPlacement[];
}
/** Layer blend modes (Aseprite's set). */
export type BlendMode = "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "color-dodge" | "color-burn" | "hard-light" | "soft-light" | "difference" | "exclusion" | "hue" | "saturation" | "color" | "luminosity" | "addition" | "subtract" | "divide";
export declare const BLEND_MODES: readonly BlendMode[];
/** Blends `src` onto `backdrop` with an extra opacity of 0..255. */
export type BlendFunction = (backdrop: Color, src: Color, opacity: number) => Color;
/** Installed by the lazy blend module (`core/blend.ts`); until then every layer composites as normal. */
export declare function installBlendModes(table: Readonly<Record<BlendMode, BlendFunction>>): void;
/** Loads the blend modes when a document needs them; resolves at once when it does not. */
export declare function ensureBlendModes(layers: readonly Pick<Layer, "blend">[]): Promise<void>;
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
export type DocChange = {
    type: "pixels";
    layerId: string;
    frameId: string;
    rect: Rect;
} | {
    type: "structure";
    layerProperties?: LayerPropertyChange;
} | {
    type: "palette";
} | {
    type: "resize";
} | {
    type: "draft";
    keys: string[];
};
export type Anchor = "nw" | "n" | "ne" | "w" | "c" | "e" | "sw" | "s" | "se";
export declare const MAX_SIZE = 4096;
/** Default ceiling for live pixel buffers (all allocated cels together). */
export declare const DEFAULT_MAX_LIVE_BYTES: number;
import { MemoryBudgetError } from "../index.js";
export { MemoryBudgetError };
/** What `assertBudget` can name as the operation that needs too much memory, and the catalog message of each sentence. */
declare const BUDGET_KEY: {
    readonly "This change": "error.budget.change";
    readonly "Drawing on this layer": "error.budget.draw";
    readonly "Duplicating this layer": "error.budget.duplicateLayer";
    readonly "Duplicating this frame": "error.budget.duplicateFrame";
    readonly "Resizing the canvas": "error.budget.resize";
    readonly "Writing these cels": "error.budget.write";
};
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
export declare class PixelDocument {
    width: number;
    height: number;
    layers: Layer[];
    frames: Frame[];
    palette: Color[];
    readonly history: History;
    private cels;
    private listeners;
    readonly maxLiveBytes: number;
    /** Identifies this document for its whole life; tokens and addresses are scoped to it. */
    readonly sessionId: string;
    /** @internal Host session data (keys, write boundaries, policy), or null for an ordinary document. Not part of the supported `/core` contract: use the host controller. */
    host: HostSessionState | null;
    /** Host draft records (detached, frozen values), changed only through `setDrafts`, so Undo covers them. */
    private draftRecords;
    /** The imported file this document came from, if any (kept for saving back to that format). */
    origin: DocumentOrigin | null;
    /** Called with every refused edit (after nothing was changed). */
    onRefusal: ((r: Refusal) => void) | null;
    private preflightDepth;
    /** True while a change is being checked or applied: committed reads and save acknowledgements must wait. */
    get mutating(): boolean;
    constructor(opts: NewDocumentOptions);
    subscribe(fn: (c: DocChange) => void): () => void;
    emit(change: DocChange): void;
    static key(layerId: string, frameId: string): string;
    /** Bytes held by allocated cel buffers. */
    liveBytes(): number;
    /** Refuses, before allocating anything, an operation that would exceed the live-memory budget. */
    assertBudget(extraBytes: number, what?: keyof typeof BUDGET_KEY): void;
    /**
     * The cel buffer for a layer/frame pair, created empty on first access, for writing: a snapshot
     * that still shares its memory takes its own copy first. Readers use `peekCel`.
     */
    cel(layerId: string, frameId: string): PixelBuffer;
    /**
     * An independent copy of the document (layers, frames, palette, pixels) without history, for
     * saving and exporting. With `committed`, pixels of edits still in progress (an open stroke, a
     * floating paste preview) are left out, so the copy matches the undo history exactly.
     */
    snapshot(opts?: {
        committed?: boolean;
    }): PixelDocument;
    /**
     * @internal The editor's own save paths: a `snapshot()` whose cels are copy-on-write
     * (src/core/buffer-share.ts). It shares their memory until this document writes a cel through
     * `cel()`, which copies that cel first; cels of open edits (written without `cel()`) are copied
     * now. Readers re-read `buffer.data` after every await, or take `stableBytes`. Call
     * `_releaseShared()` once nothing reads the copy any more.
     */
    _sharedSnapshot(opts?: {
        committed?: boolean;
    }): PixelDocument;
    /**
     * @internal Ends a `_sharedSnapshot()`: later writes to the document no longer copy cels for it
     * (a dropped snapshot would otherwise count until garbage collection). The copy must not be read
     * afterwards: its cels may show later writes.
     */
    _releaseShared(): void;
    /**
     * Nearest-neighbour sample of a frame (or of one layer's cel when `layerId`
     * is given) at a small size, as RGBA bytes. Reads only the sampled pixels,
     * so thumbnails of large documents cost almost nothing.
     */
    sample(frameId: string, tw: number, th: number, layerId?: string): Uint8ClampedArray<ArrayBuffer>;
    /** The cel if it has been materialised; never allocates. */
    peekCel(layerId: string, frameId: string): PixelBuffer | undefined;
    /** Composited color of one pixel of a frame (visible layers only), without allocating. */
    compositePixel(frameId: string, x: number, y: number): Color;
    hasCel(layerId: string, frameId: string): boolean;
    /** Whether the cel is allocated in committed state (a cel created by an open, uncommitted edit is not). */
    hasCommittedCel(layerId: string, frameId: string): boolean;
    layer(id: string): Layer | undefined;
    frame(id: string): Frame | undefined;
    layerIndex(id: string): number;
    frameIndex(id: string): number;
    /**
     * Composites visible layers of a frame into `out` (allocated if absent).
     * `rect` limits work to a region, used for incremental redraws.
     */
    composite(frameId: string, out?: PixelBuffer, rect?: Rect, opts?: {
        includeHidden?: boolean;
    }): PixelBuffer;
    /** @internal The cels `composite` folds for a frame, bottom to top: visible (or all) layers with pixels and opacity. */
    compositeSources(frameId: string, includeHidden?: boolean): Array<CompositeSource & {
        readonly layer: Layer;
    }>;
    /** Begin an undoable pixel edit on one cel. */
    beginEdit(layerId: string, frameId: string, label: string): CelEdit;
    /**
     * Called before any structural change (layers, frames, palette, size).
     * The editor uses it to settle in-progress pixel edits first, so history
     * always records them in the order the user made them.
     */
    beforeStructuralChange: (() => void) | null;
    /**
     * @internal Set by the editor: the clip changes that go with a frame insertion or removal, applied and
     * reverted inside the same Undo step. Called after preflight and settle, before anything changes; it
     * may throw EditRefusedError to refuse the change.
     */
    frameStructureHook: ((change: FrameStructureChange) => {
        apply(): void;
        revert(): void;
    } | null) | null;
    private openEdits;
    /** @internal */
    _trackEdit(e: CelEdit, open: boolean): void;
    private settle;
    /** Whether the host policy allows a kind of change (always true without a host session). */
    can(cap: keyof Capabilities): boolean;
    /** Throws (and reports) EditRefusedError when the policy forbids a kind of change. */
    requireCapability(cap: keyof Capabilities): void;
    /** Reports a refusal to listeners and throws it. */
    refuseWith(reason: Refusal): never;
    /** Why a cel may not be written, or null when it may. */
    writeRefusal(layerId: string, frameId: string): Refusal | null;
    /** Document-space rectangle a cel may hold pixels in (its native bounds in a host session). */
    writeBounds(layerId: string, frameId: string): Rect;
    /** Runs the host's preflight check; throws (and reports) EditRefusedError when it refuses. */
    preflight(proposal: Omit<EditProposal, "readProposed"> & {
        readProposed?: EditProposal["readProposed"];
    }): void;
    /** Checks a proposal without publishing a refusal while a preview is still staged. */
    checkPolicy(kind: "preflight" | "previewPaint", proposal: Omit<EditProposal, "readProposed"> & {
        readProposed?: EditProposal["readProposed"];
    }): Refusal | null;
    /** Native rectangle of a cel with `patch` laid over its current pixels (for preflight). */
    proposedRect(layerId: string, frameId: string, patch?: {
        r: Rect;
        after: Uint32Array;
    }): {
        x: number;
        y: number;
        width: number;
        height: number;
        data: Uint8ClampedArray;
    };
    private planReader;
    /** @internal Releases a cel buffer so the cel is unallocated again (rollback of an edit that created it). */
    _dropCel(layerId: string, frameId: string): void;
    private structural;
    addLayer(name?: string, index?: number): Layer;
    duplicateLayer(id: string): Layer | null;
    removeLayer(id: string): boolean;
    moveLayer(id: string, toIndex: number): void;
    /** Merges a layer into the one below it. */
    mergeDown(id: string): boolean;
    updateLayer(id: string, patch: Partial<Omit<Layer, "id">>, label?: string): void;
    addFrame(afterIndex?: number, duplicateFrom?: string, opts?: FrameInsertOptions): Frame;
    removeFrame(id: string, opts?: FrameChangeOptions): boolean;
    moveFrame(id: string, toIndex: number): void;
    setFrameDuration(id: string, ms: number): void;
    setPalette(colors: Color[], label?: string): void;
    /**
     * Resizes the canvas (not scaling): content stays put relative to `anchor`.
     */
    resize(width: number, height: number, anchor?: Anchor): void;
    /** Crops every cel to `rect`. */
    crop(rect: Rect): void;
    /** Copies a rectangle of a cel as straight RGBA bytes (R,G,B,A per pixel, row-major). Never allocates the cel. */
    readRect(layerId: string, frameId: string, r: Rect, opts?: {
        committed?: boolean;
    }): Uint8ClampedArray<ArrayBuffer>;
    private validateTargets;
    private requireIdle;
    private requireHistoryRoom;
    /** The common offset range that keeps every visible pixel in its native cel. */
    translationLimits(targets: readonly CelAddress[]): {
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
    };
    /** Fits a keyboard step by looking only at the strips it could push outside. */
    clampNudge(targets: readonly CelAddress[], dx: number, dy: number): [number, number];
    /**
     * Moves the whole content of one or more cels by an integer number of
     * document pixels, inside each cel's write boundary. Every member is checked
     * before anything changes: unless `allowClipping`, a visible pixel (alpha > 0)
     * that would leave its boundary refuses the entire move. Words that land
     * outside are dropped (only fully transparent ones when clipping is not
     * allowed); vacated pixels become 0,0,0,0. Layers, frames, timing and other
     * cels are untouched. Returns the recorded command, or null for a no-op.
     */
    translateCels(targets: readonly CelAddress[], dx: number, dy: number, opts?: {
        label?: string;
        origin?: "user" | "host";
        allowClipping?: boolean;
    }): Command | null;
    /**
     * Replaces rectangles of one or more cels with straight RGBA bytes, all or
     * nothing. Each write must lie inside the document and its cel's write
     * boundary; `data` must hold exactly width × height × 4 bytes.
     */
    writeCels(writes: ReadonlyArray<CelAddress & {
        x: number;
        y: number;
        width: number;
        height: number;
        data: Uint8Array | Uint8ClampedArray;
    }>, opts?: {
        label?: string;
        origin?: "user" | "host";
    }): Command | null;
    private applyPatches;
    /** A host draft record (a frozen copy), or undefined. */
    getDraft(key: string): unknown;
    draftEntries(): Array<[string, unknown]>;
    /**
     * Sets or deletes (value `undefined`) host draft records as one undoable
     * step. Values are JSON data, copied and frozen before anything changes.
     */
    setDrafts(patch: Readonly<Record<string, unknown>>, opts?: {
        label?: string;
        origin?: "user" | "host";
    }): Command | null;
    /** Groups several history entries made inside `fn` into one undo step (all or nothing). */
    batch(label: string, fn: () => void): void;
    /** Internal: used by the serializer to restore cels without history. */
    _setCel(layerId: string, frameId: string, buf: PixelBuffer): void;
    /** Internal: used by the serializer. */
    _celEntries(): IterableIterator<[string, PixelBuffer]>;
    /** Internal: replace structure wholesale (deserialisation). */
    _restore(layers: Layer[], frames: Frame[]): void;
    static newId(prefix: "l" | "f"): string;
    private uniqueLayerName;
}
/** Edge length of the square tiles that undo patches are recorded in. */
export declare const PATCH_TILE = 32;
/**
 * An in-progress, undoable pixel edit of one cel. Tools draw into `buffer`,
 * call `touch(rect)` for every area changed, and `commit()` once. Shape tools
 * call `restore()` before redrawing their preview.
 *
 * Changes are tracked as 32×32 tiles rather than one bounding box, so a thin
 * diagonal stroke across a large canvas records a few KiB, not megabytes.
 */
export declare class CelEdit {
    private readonly doc;
    readonly layerId: string;
    readonly frameId: string;
    readonly label: string;
    readonly buffer: PixelBuffer;
    private readonly before;
    private readonly tilesX;
    private tiles;
    private stroke?;
    private bounds;
    private stagedPaint;
    private done;
    private rejected;
    /** Write boundary when smaller than the cel (host sessions); pixels outside it are kept. */
    private readonly limit;
    /** Where the edit came from, for the committed-change feed. */
    origin: "user" | "host";
    /** True when this edit allocated the cel (it was never drawn before). */
    readonly createdCel: boolean;
    constructor(doc: PixelDocument, layerId: string, frameId: string, label: string);
    get dirtyRect(): Rect | null;
    get commitRefused(): boolean;
    /** Read-only view of the cel as it was when the edit began. */
    get original(): Uint32Array<ArrayBuffer>;
    touch(rect: Rect): void;
    /** @internal Records the live footprint of an unrestricted floating preview. The previous
     * destination has already been restored by the caller and is dirty for display only. */
    _recordFloating(source: Rect, overhang: Rect | null, dirty: Rect): void;
    /** @internal Prepare undo during wide freehand strokes. Only previewPaint flushes a sample. */
    _prepareStroke(): void;
    private trackRect;
    private emitPixels;
    private prepareTiles;
    /**
     * Applies an input sample while withholding pixel events until the host accepts it. Either way
     * the sample sends one pixel event, for the union of what it touched: a fast move stamps many
     * times, and each event runs every document listener.
     */
    previewPaint(update: () => void): Refusal | null;
    private pixelProposal;
    private tileRect;
    /** Puts the cel back to its pre-edit state wherever it was touched. */
    restore(): void;
    /** Records the edit. Returns false (and records nothing) when no pixel changed. */
    commit(): boolean;
    /** Abandons the edit, restoring the cel. */
    cancel(): void;
    /** An edit that created its cel and changed nothing leaves the cel unallocated, as it found it. */
    private releaseIfFresh;
}
