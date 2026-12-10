/**
 * Where the displayed pixels come from: the JS composite of the displayed frame, a host display
 * picture, or a kept playback frame; plus the onion neighbours. It owns the composite
 * `PixelBuffer`, the source of truth that every backend uploads from, and needs no DOM.
 *
 * Composites go through the caching `Compositor`. Dirty rectangles are recomposited at once; a full
 * recomposite is time-sliced into bands of rows (a share of the measured frame interval, see
 * `sliceBudget`), and the
 * backend keeps the previous picture until the new one is complete, so frames never tear. A freshly
 * opened document is revealed band by band instead.
 *
 * Idle prefetch: once the display has settled, the frames a step reaches next (the next and
 * previous positions of the active clip, or of the document, with wrap-around as `stepFrame`) are
 * composited in idle time into a cache bounded like the playback cache. A frame step then shows a
 * complete, exact composite at once, and the frame it leaves becomes a cache entry itself. Any
 * change to a cached frame drops it.
 *
 * Memory: the compositor's below-active cache (a document-sized buffer) is kept only while the
 * document is being edited: from its opening or an edit until `BELOW_KEEP_MS` pass with no edit
 * and no stroke held. After that, full recomposites (frame steps, visibility changes) skip it, and
 * the next edit rebuilds it tile by tile. A step to a prefetched frame drops it, since it holds the
 * frame left behind. The prefetch and playback caches fit a budget scaled from
 * `navigator.deviceMemory`, and the below-active cache is kept only for frames within it
 * (`cacheBudget`).
 */
import { PixelBuffer, type Rect } from "../../core/index.js";
import type { Editor } from "../../editor/editor.js";
import type { OnionLayer, RenderBackend } from "./backend.js";
/** Host-supplied picture shown instead of the default source composite. */
export interface ViewportDisplay {
    render(frameId: string): {
        width: number;
        height: number;
        data: Uint8ClampedArray | Uint8Array;
    };
}
/** Fraction of the display's frame interval a time-sliced recomposite may spend per frame. */
export declare const SLICE_SHARE = 0.6;
export declare const SLICE_MIN_MS = 3;
/**
 * The per-frame budget of a time-sliced recomposite, from recent animation-frame intervals (ms):
 * a share of the display's frame interval (the shortest recent one, since frames are requested
 * only on change and gaps span several), clamped to [SLICE_MIN_MS, RECOMPOSITE_BUDGET_MS]. About
 * 10 ms at 60 Hz and 5 ms at 120 Hz, so a fast display keeps its frame rate.
 */
export declare function sliceBudget(intervals: readonly number[]): number;
/** What an idle callback is told: how long it may still run (`IdleDeadline`). */
export interface IdleDeadlineLike {
    timeRemaining(): number;
}
/** Runs `work` once in idle time; returns a function that cancels it. */
export type IdleScheduler = (work: (deadline: IdleDeadlineLike) => void) => () => void;
/** Budget of one idle slice where the browser has no `requestIdleCallback` (Safari). */
export declare const IDLE_FALLBACK_MS = 6;
/** The most one idle prefetch slice runs, whatever the browser offers (an input may arrive). */
export declare const PREFETCH_SLICE_MS = 8;
/** A prefetch band's rows are sized to take about this long. */
export declare const PREFETCH_BAND_MS = 2;
/**
 * `requestIdleCallback`, or where there is none (Safari) a short timeout with a fixed budget.
 * Work asked for while an idle period still has time left runs in a new task of that same period
 * (input and other tasks go first), not in the next period: when nothing renders, a browser makes
 * an idle period up to 50 ms long and starts the next only after it, so one 8 ms slice per period
 * would use a sixth of the idle time (a 4K four-layer frame was not ready after 400 ms idle; now
 * it is, and the step takes 15 ms instead of 300 ms).
 */
export declare function browserIdle(): IdleScheduler;
/** Bytes of frame-sized render caches allowed per GiB of device memory (`navigator.deviceMemory`). */
export declare const CACHE_BYTES_PER_GIB: number;
/**
 * The byte budget of the prefetch and playback caches, and the largest frame the below-active
 * cache is kept for: the full 64 MiB where the device reports 8 GiB or more, or reports nothing
 * (Firefox and Safari have no `deviceMemory`), else 8 MiB per GiB: 32 MiB on a 4 GiB phone (one
 * 4K frame), 16 MiB on a 2 GiB phone (two HD frames, no 4K caches).
 */
export declare function cacheBudget(deviceMemory: number | undefined): number;
/** Runs `fn` after `ms`; returns a function that cancels it. */
export type Timer = (fn: () => void, ms: number) => () => void;
export interface FrameSourceOptions {
    /** `navigator.deviceMemory` (GiB) by default; sizes the caches (`cacheBudget`). */
    deviceMemory?: number;
    /** Schedules the release of the below-active cache (setTimeout by default). */
    later?: Timer;
}
/** What changed in the artwork with an update: nothing, one document rectangle, or all of it. */
export type ArtChange = Rect | "all" | null;
export declare class FrameSource {
    private readonly editor;
    private readonly now;
    private readonly idle;
    /** The 1× composite of the displayed frame (straight RGBA). */
    comp: PixelBuffer;
    private dirtyAll;
    private dirtyRect;
    /** Host presentation: when set, the canvas shows this picture instead of the source composite. */
    private display;
    /** During playback: onion skin is suppressed and composited frames are kept (bounded). */
    private kept;
    static readonly PLAY_CACHE_BYTES: number;
    /** The backend holds the current onion neighbours (false: rebuild before the next frame that shows them). */
    private onionValid;
    /** The backend holds onion layers this source sent (freed once the onion skin is not wanted). */
    private onionSent;
    /** The backend holds the current composite (false after `setArt`, a context loss or a new backend). */
    private bound;
    /** Composites the shown frame, caching what lets redraws of large documents read less. */
    private compositor;
    /** A full recomposite in progress (see continueRecomposite). */
    private recomposite;
    /** True until the backend first shows a complete picture of this document. */
    private compFresh;
    /** Time a full recomposite may take per animation frame before it continues in the next. */
    /** The most a recomposite may take per animation frame before it continues in the next. */
    static readonly RECOMPOSITE_BUDGET_MS = 12;
    /** Recent animation-frame intervals (ms) and the last frame time, for `sliceBudget`. */
    private intervals;
    private lastFrame;
    static readonly RECOMPOSITE_BAND = 64;
    onHostError: ((err: unknown) => void) | null;
    /** Idle prefetch: complete composites of the frames a step reaches next, by frame id. */
    private ahead;
    private aheadJob;
    private cancelIdle;
    /** Measured cost of compositing one row aside (ms), to size prefetch bands. */
    private msPerRow;
    /** False while the editor is suspended or off screen: no idle prefetch. */
    private prefetchOn;
    /** Counts the document changes that can change a composite (pixels, structure, size). */
    private docVersion;
    /**
     * The frame `comp` holds completely, and the document version it is current for: it becomes the
     * cache entry of the frame a step leaves. Null while a recomposite runs, and for a host picture or
     * a playback frame.
     */
    private compFrame;
    private compVersion;
    private unwatch;
    /** How long the below-active cache outlives the last edit, or the opening of the document (ms). */
    static readonly BELOW_KEEP_MS = 5000;
    /** Bytes the prefetch and playback caches may hold, and the largest frame kept below the active layer. */
    readonly budget: number;
    /** Time until which full recomposites keep the below-active cache (an edit or an opening was recent). */
    private belowUntil;
    private cancelBelowRelease;
    private readonly later;
    constructor(editor: Editor, now?: () => number, idle?: IdleScheduler, opts?: FrameSourceOptions);
    /** Follows the document's changes: each drops the prefetched frames it affects. */
    private watch;
    private onDocChange;
    /** Drops every prefetched frame and the one in progress. */
    private dropAhead;
    /** The prefetched frames (diagnostics and tests). */
    get prefetched(): string[];
    /** True while idle prefetch work is scheduled (diagnostics and tests). */
    get prefetching(): boolean;
    /** Allows idle prefetch (shown) or stops it and frees what it holds (suspended, off screen). */
    setPrefetch(on: boolean): void;
    /**
     * Frees the large render caches (hidden page): the compositor's below-active composite, the
     * prefetched frames and the onion of a recomposite in progress. Each is rebuilt when next needed;
     * the displayed composite stays, since a new backend is drawn from it.
     */
    releaseCaches(): void;
    /**
     * Frees the below-active cache and forgets the last edit, so full recomposites stop rebuilding it,
     * including the remaining bands of one in flight (its split was chosen when it started, and no
     * timer would release what they rebuilt).
     */
    private releaseBelow;
    /** Keeps the below-active cache for `BELOW_KEEP_MS` more: an edit, or a document the user may start editing. */
    private keepBelow;
    /** Releases the below-active cache once no edit used it for `BELOW_KEEP_MS`; a stroke in progress keeps it. */
    private armBelowRelease;
    /** True while the compositor holds a below-active composite (diagnostics and tests). */
    get holdsBelow(): boolean;
    /** Records an animation frame's timestamp (the frame interval sizes recomposite slices). */
    noteFrame(now: number): void;
    /** True while a time-sliced recomposite still needs frames. */
    get busy(): boolean;
    get playing(): boolean;
    /** Playback mode: hides the onion skin and keeps each composited frame until any edit. */
    setPlaying(on: boolean, backend: RenderBackend | null): void;
    /** Drops kept playback frames (any pixel or history change). */
    clearKept(backend: RenderBackend | null): void;
    /**
     * The onion neighbours changed (a clip change, an edit of another frame): rebuild only them.
     * A recomposite in progress drops its onion part; the onion is rebuilt once it completes.
     */
    dropOnion(): void;
    /** The backend lost its pixels (context loss, new backend): rebind and upload everything. */
    rebind(): void;
    /**
     * A new backend takes over from one that was showing (a GPU backend ready, or a loss): it gets
     * the composite as it is, whole, with no recomposite and no band-by-band reveal.
     */
    adopt(backend: RenderBackend): void;
    /** Unions a document rectangle into the pending update; null marks everything. */
    invalidate(rect: Rect | null): void;
    get pending(): boolean;
    setDisplay(display: ViewportDisplay | null, backend: RenderBackend | null): void;
    get hasDisplay(): boolean;
    /** Samples the same displayed composite used by the canvas for the filmstrip. */
    sampleDisplay(frameId: string, width: number, height: number): Uint8ClampedArray<ArrayBuffer> | undefined;
    private displayPicture;
    /** A new document gets a new compositor; everything is dirty. */
    private syncDoc;
    /** Reallocates the composite at the document size (a new document); everything is dirty. */
    alloc(backend: RenderBackend | null): void;
    private bind;
    /**
     * Brings the backend's artwork up to date: a host picture, a kept playback frame, the dirty
     * rectangle, and the next bands of a full recomposite. Returns what changed on screen (in
     * document px); call again in the next frame while `busy`.
     */
    update(backend: RenderBackend): ArtChange;
    /**
     * A frame step to a prefetched frame: its composite becomes the shown one at once (no
     * recomposite), and the composite it replaces is kept as the frame left behind, when it is
     * complete and current. With the onion skin on, the neighbors must be cached too, so artwork and
     * onion change together; otherwise the step recomposites as usual.
     */
    private takeAhead;
    private frameBytes;
    /**
     * The frames a step can use, in whole groups, nearest first: the next position of the active clip
     * (or of the document), wrapping like `Editor.stepFrame`, then the previous one. With the onion
     * skin on, a group also holds that frame's onion neighbours (`Editor.onionNeighbours`, which do not
     * wrap) other than the shown frame, which the step keeps: a step uses its frame only with all of
     * them (`takeAhead`). Only groups that fit the cache with the others are prefetched, since a partial
     * group would be composited for nothing.
     */
    private prefetchTargets;
    /** True when the shown composite is complete and current, and nothing else needs the time. */
    private settled;
    /** Schedules idle prefetch once the display has settled (a no-op while scheduled or not settled). */
    private schedulePrefetch;
    /**
     * One idle slice of prefetch: drops cached frames a step no longer reaches, then composites the
     * nearest missing target in bands sized from the measured cost per row, until the idle time (at
     * most `PREFETCH_SLICE_MS`) is spent. Uses `compositeAside`, so the below-active cache of the
     * shown frame stays. Continues in the next idle period until every target is cached.
     */
    private prefetchSlice;
    /**
     * A full recomposite of a frame: its artwork first, then (when the onion skin shows) its onion
     * neighbours, so the backend swaps artwork and onion together when the job completes.
     */
    private job;
    /**
     * Advances a full recomposite by bands of rows until about `budget` ms is spent, so
     * recompositing a large many-layer document never blocks input for longer than one band. The
     * backend gets the whole picture (and its onion) when it is complete, or the new bands of a
     * fresh document's artwork.
     */
    private continueRecomposite;
    /**
     * The layer a full recomposite keeps the layers below of: the active one while an edit or the
     * opening was recent (`keepBelow`), else none, which frees the below-active cache. Never during
     * playback.
     */
    private split;
    /**
     * The layer an edit's dirty rectangle keeps the layers below of. The edit keeps the below-active
     * cache for `BELOW_KEEP_MS` more: until then, full recomposites keep it current too.
     */
    private editSplit;
    /** The active layer, unless playing or the frame is larger than the cache budget. */
    private belowSplit;
    dispose(): void;
    /** True when the onion skin shows under this frame. */
    get onionWanted(): boolean;
    /**
     * Sends the onion neighbours to the backend when they are wanted and stale. Returns true when
     * the backend's onion changed.
     */
    updateOnion(backend: RenderBackend): boolean;
    /**
     * The neighbours: the clip's previous and next positions when the host set clips
     * (editor.onionNeighbours), faint enough that a ghost is never taken for real pixels.
     */
    onionLayers(): OnionLayer[];
}
