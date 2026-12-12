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
import { Compositor } from "../../core/compositor.js";
import type { DocChange, PixelDocument } from "../../core/document.js";
import type { Editor } from "../../editor/editor.js";
import type { OnionLayer, RenderBackend } from "./backend.js";
import { unionRect } from "./plan.js";

/** Host-supplied picture shown instead of the default source composite. */
export interface ViewportDisplay {
  render(frameId: string): { width: number; height: number; data: Uint8ClampedArray | Uint8Array };
}

/** A time-sliced full recomposite: targets in order (the artwork, then onion neighbours), the next band. */
interface Recomposite {
  targets: Array<{ frameId: string; buf: PixelBuffer; split: string | null; alpha: number }>;
  t: number;
  row: number;
  /** True once it has run in a frame (an interruption after that finishes the next one at once). */
  ran: boolean;
  /** The onion neighbours are part of it (dropped when they change mid-way). */
  onion: boolean;
}

/** Fraction of the display's frame interval a time-sliced recomposite may spend per frame. */
export const SLICE_SHARE = 0.6;
export const SLICE_MIN_MS = 3;

/**
 * The per-frame budget of a time-sliced recomposite, from recent animation-frame intervals (ms):
 * a share of the display's frame interval (the shortest recent one, since frames are requested
 * only on change and gaps span several), clamped to [SLICE_MIN_MS, RECOMPOSITE_BUDGET_MS]. About
 * 10 ms at 60 Hz and 5 ms at 120 Hz, so a fast display keeps its frame rate.
 */
export function sliceBudget(intervals: readonly number[]): number {
  let shortest = Infinity;
  for (const t of intervals) if (t >= 2 && t < shortest) shortest = t;
  const frame = shortest === Infinity ? 1000 / 60 : shortest;
  return Math.min(FrameSource.RECOMPOSITE_BUDGET_MS, Math.max(SLICE_MIN_MS, frame * SLICE_SHARE));
}

/** What an idle callback is told: how long it may still run (`IdleDeadline`). */
export interface IdleDeadlineLike {
  timeRemaining(): number;
}

/** Runs `work` once in idle time; returns a function that cancels it. */
export type IdleScheduler = (work: (deadline: IdleDeadlineLike) => void) => () => void;

/** Budget of one idle slice where the browser has no `requestIdleCallback` (Safari). */
export const IDLE_FALLBACK_MS = 6;
/** The most one idle prefetch slice runs, whatever the browser offers (an input may arrive). */
export const PREFETCH_SLICE_MS = 8;
/** A prefetch band's rows are sized to take about this long. */
export const PREFETCH_BAND_MS = 2;

/**
 * `requestIdleCallback`, or where there is none (Safari) a short timeout with a fixed budget.
 * Work asked for while an idle period still has time left runs in a new task of that same period
 * (input and other tasks go first), not in the next period: when nothing renders, a browser makes
 * an idle period up to 50 ms long and starts the next only after it, so one 8 ms slice per period
 * would use a sixth of the idle time (a 4K four-layer frame was not ready after 400 ms idle; now
 * it is, and the step takes 15 ms instead of 300 ms).
 */
export function browserIdle(): IdleScheduler {
  let period: IdleDeadlineLike | null = null;
  return (work) => {
    const current = period;
    if (current && current.timeRemaining() >= 1 && typeof MessageChannel === "function") {
      const ch = new MessageChannel();
      let live = true;
      const stop = () => {
        live = false;
        ch.port1.close();
      };
      ch.port1.onmessage = () => {
        const run = live;
        stop();
        if (run) work(current);
      };
      ch.port2.postMessage(0);
      return stop;
    }
    const g = globalThis as { requestIdleCallback?: (cb: (d: IdleDeadlineLike) => void) => number; cancelIdleCallback?: (id: number) => void };
    if (typeof g.requestIdleCallback === "function") {
      const id = g.requestIdleCallback((d) => work((period = d)));
      return () => g.cancelIdleCallback?.(id);
    }
    const id = setTimeout(() => {
      const end = performance.now() + IDLE_FALLBACK_MS;
      work((period = { timeRemaining: () => Math.max(0, end - performance.now()) }));
    }, 50);
    return () => clearTimeout(id);
  };
}

/** Bytes of frame-sized render caches allowed per GiB of device memory (`navigator.deviceMemory`). */
export const CACHE_BYTES_PER_GIB = 8 * 1024 * 1024;

/**
 * The byte budget of the prefetch and playback caches, and the largest frame the below-active
 * cache is kept for: the full 64 MiB where the device reports 8 GiB or more, or reports nothing
 * (Firefox and Safari have no `deviceMemory`), else 8 MiB per GiB: 32 MiB on a 4 GiB phone (one
 * 4K frame), 16 MiB on a 2 GiB phone (two HD frames, no 4K caches).
 */
export function cacheBudget(deviceMemory: number | undefined): number {
  if (!(typeof deviceMemory === "number" && deviceMemory > 0)) return FrameSource.PLAY_CACHE_BYTES;
  return Math.min(FrameSource.PLAY_CACHE_BYTES, deviceMemory * CACHE_BYTES_PER_GIB);
}

/** Runs `fn` after `ms`; returns a function that cancels it. */
export type Timer = (fn: () => void, ms: number) => () => void;

export interface FrameSourceOptions {
  /** `navigator.deviceMemory` (GiB) by default; sizes the caches (`cacheBudget`). */
  deviceMemory?: number;
  /** Schedules the release of the below-active cache (setTimeout by default). */
  later?: Timer;
}

/** A frame being composited for the prefetch cache, band by band. */
interface AheadJob {
  frameId: string;
  buf: PixelBuffer;
  row: number;
}

/** What changed in the artwork with an update: nothing, one document rectangle, or all of it. */
export type ArtChange = Rect | "all" | null;

export class FrameSource {
  /** The 1× composite of the displayed frame (straight RGBA). */
  comp = new PixelBuffer(1, 1);
  private dirtyAll = true;
  private dirtyRect: Rect | null = null;
  /** Host presentation: when set, the canvas shows this picture instead of the source composite. */
  private display: ViewportDisplay | null = null;
  /** During playback: onion skin is suppressed and composited frames are kept (bounded). */
  private kept: Set<string> | null = null;
  static readonly PLAY_CACHE_BYTES = 64 * 1024 * 1024;
  /** The backend holds the current onion neighbours (false: rebuild before the next frame that shows them). */
  private onionValid = false;
  /** The backend holds onion layers this source sent (freed once the onion skin is not wanted). */
  private onionSent = false;
  /** The backend holds the current composite (false after `setArt`, a context loss or a new backend). */
  private bound = false;
  /** Composites the shown frame, caching what lets redraws of large documents read less. */
  private compositor: Compositor;
  /** A full recomposite in progress (see continueRecomposite). */
  private recomposite: Recomposite | null = null;
  /** True until the backend first shows a complete picture of this document. */
  private compFresh = true;
  /** Time a full recomposite may take per animation frame before it continues in the next. */
  /** The most a recomposite may take per animation frame before it continues in the next. */
  static readonly RECOMPOSITE_BUDGET_MS = 12;
  /** Recent animation-frame intervals (ms) and the last frame time, for `sliceBudget`. */
  private intervals: number[] = [];
  private lastFrame = 0;
  static readonly RECOMPOSITE_BAND = 64;
  onHostError: ((err: unknown) => void) | null = null;
  /** Idle prefetch: complete composites of the frames a step reaches next, by frame id. */
  private ahead = new Map<string, PixelBuffer>();
  private aheadJob: AheadJob | null = null;
  private cancelIdle: (() => void) | null = null;
  /** Measured cost of compositing one row aside (ms), to size prefetch bands. */
  private msPerRow = 0;
  /** False while the editor is suspended or off screen: no idle prefetch. */
  private prefetchOn = true;
  /** Counts the document changes that can change a composite (pixels, structure, size). */
  private docVersion = 0;
  /**
   * The frame `comp` holds completely, and the document version it is current for: it becomes the
   * cache entry of the frame a step leaves. Null while a recomposite runs, and for a host picture or
   * a playback frame.
   */
  private compFrame: string | null = null;
  private compVersion = -1;
  private unwatch: (() => void) | null = null;
  /** How long the below-active cache outlives the last edit, or the opening of the document (ms). */
  static readonly BELOW_KEEP_MS = 5000;
  /** Bytes the prefetch and playback caches may hold, and the largest frame kept below the active layer. */
  readonly budget: number;
  /** Time until which full recomposites keep the below-active cache (an edit or an opening was recent). */
  private belowUntil = -Infinity;
  private cancelBelowRelease: (() => void) | null = null;
  private readonly later: Timer;

  constructor(
    private readonly editor: Editor,
    private readonly now: () => number = () => performance.now(),
    private readonly idle: IdleScheduler = browserIdle(),
    opts: FrameSourceOptions = {},
  ) {
    this.compositor = new Compositor(editor.doc);
    this.watch(editor.doc);
    this.budget = cacheBudget("deviceMemory" in opts ? opts.deviceMemory : (globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory);
    this.later = opts.later ?? ((fn, ms) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    });
  }

  /** Follows the document's changes: each drops the prefetched frames it affects. */
  private watch(doc: PixelDocument): void {
    this.unwatch?.();
    this.unwatch = doc.subscribe((c) => this.onDocChange(c));
  }

  private onDocChange(c: DocChange): void {
    if (c.type === "palette" || c.type === "draft") return;
    this.docVersion++;
    if (c.type === "pixels") {
      this.ahead.delete(c.frameId);
      if (this.aheadJob?.frameId === c.frameId) this.aheadJob = null;
    } else this.dropAhead();
  }

  /** Drops every prefetched frame and the one in progress. */
  private dropAhead(): void {
    this.ahead.clear();
    this.aheadJob = null;
    this.cancelIdle?.();
    this.cancelIdle = null;
  }

  /** The prefetched frames (diagnostics and tests). */
  get prefetched(): string[] {
    return [...this.ahead.keys()];
  }

  /** True while idle prefetch work is scheduled (diagnostics and tests). */
  get prefetching(): boolean {
    return this.cancelIdle !== null;
  }

  /** Allows idle prefetch (shown) or stops it and frees what it holds (suspended, off screen). */
  setPrefetch(on: boolean): void {
    this.prefetchOn = on;
    if (on) this.schedulePrefetch();
    else this.dropAhead();
  }

  /**
   * Frees the large render caches (hidden page): the compositor's below-active composite, the
   * prefetched frames and the onion of a recomposite in progress. Each is rebuilt when next needed;
   * the displayed composite stays, since a new backend is drawn from it.
   */
  releaseCaches(): void {
    this.releaseBelow();
    this.dropAhead();
    this.dropOnion();
  }

  /**
   * Frees the below-active cache and forgets the last edit, so full recomposites stop rebuilding it,
   * including the remaining bands of one in flight (its split was chosen when it started, and no
   * timer would release what they rebuilt).
   */
  private releaseBelow(): void {
    this.compositor.releaseBelow();
    if (this.recomposite) this.recomposite.targets[0]!.split = null;
    this.belowUntil = -Infinity;
    this.cancelBelowRelease?.();
    this.cancelBelowRelease = null;
  }

  /** Keeps the below-active cache for `BELOW_KEEP_MS` more: an edit, or a document the user may start editing. */
  private keepBelow(): void {
    this.belowUntil = this.now() + FrameSource.BELOW_KEEP_MS;
    this.armBelowRelease();
  }

  /** Releases the below-active cache once no edit used it for `BELOW_KEEP_MS`; a stroke in progress keeps it. */
  private armBelowRelease(): void {
    if (this.cancelBelowRelease) return;
    this.cancelBelowRelease = this.later(() => {
      this.cancelBelowRelease = null;
      if (this.editor.stroking) this.belowUntil = Math.max(this.belowUntil, this.now() + FrameSource.BELOW_KEEP_MS);
      if (this.now() < this.belowUntil) this.armBelowRelease();
      else this.releaseBelow();
    }, Math.max(1, this.belowUntil - this.now()));
  }

  /** True while the compositor holds a below-active composite (diagnostics and tests). */
  get holdsBelow(): boolean {
    return this.compositor.holdsBelow;
  }

  /** Records an animation frame's timestamp (the frame interval sizes recomposite slices). */
  noteFrame(now: number): void {
    if (this.lastFrame) {
      this.intervals.push(now - this.lastFrame);
      if (this.intervals.length > 16) this.intervals.shift();
    }
    this.lastFrame = now;
  }

  /** True while a time-sliced recomposite still needs frames. */
  get busy(): boolean {
    return this.recomposite !== null;
  }

  get playing(): boolean {
    return this.kept !== null;
  }

  /** Playback mode: hides the onion skin and keeps each composited frame until any edit. */
  setPlaying(on: boolean, backend: RenderBackend | null): void {
    if (on === this.playing) return;
    backend?.dropFrames?.();
    // The playback cache takes the memory the prefetched frames held.
    if (on) this.dropAhead();
    this.compFrame = null;
    this.kept = on ? new Set() : null;
    this.onionValid = false;
    this.invalidate(null);
  }

  /** Drops kept playback frames (any pixel or history change). */
  clearKept(backend: RenderBackend | null): void {
    if (!this.kept?.size) return;
    this.kept.clear();
    backend?.dropFrames?.();
  }

  /**
   * The onion neighbours changed (a clip change, an edit of another frame): rebuild only them.
   * A recomposite in progress drops its onion part; the onion is rebuilt once it completes.
   */
  dropOnion(): void {
    this.onionValid = false;
    const job = this.recomposite;
    if (job?.onion) {
      job.onion = false;
      job.targets.length = 1;
      if (job.t >= 1) {
        job.t = 1;
        job.row = 0;
      }
    }
  }

  /** The backend lost its pixels (context loss, new backend): rebind and upload everything. */
  rebind(): void {
    this.bound = false;
    this.onionValid = false;
    this.kept?.clear();
    this.dirtyAll = true;
    // The backend shows nothing now: reveal the recomposite band by band.
    this.compFresh = true;
  }

  /**
   * A new backend takes over from one that was showing (a GPU backend ready, or a loss): it gets
   * the composite as it is, whole, with no recomposite and no band-by-band reveal.
   */
  adopt(backend: RenderBackend): void {
    this.bind(backend);
    this.onionValid = false;
    this.kept?.clear();
    // A recomposite that keeps the old picture on screen has half-written the composite: finish
    // it now (it uploads the whole picture and its onion) rather than show a torn frame. A fresh
    // document's reveal shows its bands anyway, so it just continues.
    if (this.recomposite && !this.compFresh) this.continueRecomposite(backend, Infinity);
    else backend.uploadArt(null);
  }

  /** Unions a document rectangle into the pending update; null marks everything. */
  invalidate(rect: Rect | null): void {
    if (!rect) this.dirtyAll = true;
    else if (!this.dirtyAll) this.dirtyRect = unionRect(this.dirtyRect, rect);
  }

  get pending(): boolean {
    return this.dirtyAll || this.dirtyRect !== null;
  }

  setDisplay(display: ViewportDisplay | null, backend: RenderBackend | null): void {
    this.display = display;
    if (display) this.dropAhead();
    this.compFrame = null;
    this.clearKept(backend);
    this.invalidate(null);
  }

  get hasDisplay(): boolean {
    return this.display !== null;
  }

  /** Samples the same displayed composite used by the canvas for the filmstrip. */
  sampleDisplay(frameId: string, width: number, height: number): Uint8ClampedArray<ArrayBuffer> | undefined {
    const picture = this.displayPicture(frameId);
    if (!picture) return;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      const sy = Math.floor(((y + 0.5) * picture.height) / height);
      for (let x = 0; x < width; x++) {
        const sx = Math.floor(((x + 0.5) * picture.width) / width);
        const from = (sy * picture.width + sx) * 4;
        const to = (y * width + x) * 4;
        for (let channel = 0; channel < 4; channel++) pixels[to + channel] = picture.data[from + channel]!;
      }
    }
    return pixels;
  }

  private displayPicture(frameId: string): ReturnType<ViewportDisplay["render"]> | undefined {
    if (!this.display) return;
    const { width, height } = this.editor.doc;
    try {
      const picture = this.display.render(frameId);
      if (picture.width !== width || picture.height !== height || picture.data.length !== width * height * 4) {
        throw new RangeError(`The display picture must be ${width}×${height} RGBA (${width * height * 4} bytes).`);
      }
      return picture;
    } catch (error) {
      this.onHostError?.(error);
    }
  }

  /** A new document gets a new compositor; everything is dirty. */
  private syncDoc(): void {
    const doc = this.editor.doc;
    if (this.compositor.doc === doc) return;
    this.compositor.dispose();
    this.compositor = new Compositor(doc);
    this.watch(doc);
    this.dropAhead();
    this.dirtyAll = true;
    this.keepBelow();
  }

  /** Reallocates the composite at the document size (a new document); everything is dirty. */
  alloc(backend: RenderBackend | null): void {
    this.syncDoc();
    const { width, height } = this.editor.doc;
    this.comp = new PixelBuffer(width, height);
    this.compFresh = true;
    this.compFrame = null;
    this.dropAhead();
    this.recomposite = null;
    this.bound = false;
    this.onionValid = false;
    this.dirtyAll = true;
    this.dirtyRect = null;
    this.keepBelow();
    if (backend) this.bind(backend);
  }

  private bind(backend: RenderBackend): void {
    backend.setArt(this.comp.bytes(), this.comp.width, this.comp.height);
    this.bound = true;
  }

  /**
   * Brings the backend's artwork up to date: a host picture, a kept playback frame, the dirty
   * rectangle, and the next bands of a full recomposite. Returns what changed on screen (in
   * document px); call again in the next frame while `busy`.
   */
  update(backend: RenderBackend): ArtChange {
    const doc = this.editor.doc;
    this.syncDoc();
    if (this.comp.width !== doc.width || this.comp.height !== doc.height) this.alloc(backend);
    if (!this.bound) {
      this.bind(backend);
      this.dirtyAll = true;
    }
    const picture = this.dirtyAll && this.displayPicture(this.editor.displayFrameId);
    if (picture) {
      this.comp.bytes().set(picture.data);
      backend.uploadArt(null);
      this.dirtyAll = false;
      this.dirtyRect = null;
      this.recomposite = null;
      // A complete picture is on screen: a later recomposite keeps it until its own is complete.
      this.compFresh = false;
      this.onionValid = false;
      return "all";
    }
    let change: ArtChange = null;
    let budget = sliceBudget(this.intervals);
    if (this.dirtyAll) {
      const id = this.editor.displayFrameId;
      const k = this.kept;
      // A recomposite interrupted after it already ran for a frame (frames stepped faster than
      // they composite) would restart forever and the screen would never change: finish the
      // next one in this frame instead, like playback does.
      if (this.recomposite?.ran) budget = Infinity;
      this.recomposite = null;
      if (k) {
        if (!(k.has(id) && backend.showFrame?.(id))) {
          // Playback composites whole frames: a frame spread over several would never finish.
          this.compositor.composite(id, this.comp, undefined, null);
          backend.uploadArt(null);
          if (!k.has(id) && (k.size + 1) * doc.width * doc.height * 4 <= this.budget && backend.keepFrame?.(id)) k.add(id);
        }
        this.compFresh = false;
        change = "all";
        this.onionValid = false;
      } else if (this.takeAhead(id, backend)) change = "all";
      else {
        this.recomposite = this.job(id);
        this.compFrame = null;
        this.onionValid = false;
      }
      this.dirtyAll = false;
    }
    if (this.dirtyRect) {
      // Rows a recomposite has not reached yet are redone by it anyway, so the rect is composited now.
      const r = this.dirtyRect;
      this.compositor.composite(this.editor.displayFrameId, this.comp, r, this.editSplit());
      backend.uploadArt(r);
      if (change !== "all") change = r;
    }
    this.dirtyRect = null;
    if (this.recomposite) {
      const band = this.continueRecomposite(backend, budget);
      if (band === "all") change = "all";
      else if (band && change !== "all") change = change ? unionRect(change, band) : band;
    }
    if (!this.recomposite && this.compFrame !== null && this.compFrame === this.editor.displayFrameId) {
      // Nothing is pending: the composite is current for every change so far.
      this.compVersion = this.docVersion;
      this.schedulePrefetch();
    }
    return change;
  }

  /**
   * A frame step to a prefetched frame: its composite becomes the shown one at once (no
   * recomposite), and the composite it replaces is kept as the frame left behind, when it is
   * complete and current. With the onion skin on, the neighbors must be cached too, so artwork and
   * onion change together; otherwise the step recomposites as usual.
   */
  private takeAhead(id: string, backend: RenderBackend): boolean {
    const buf = this.ahead.get(id);
    if (!buf || buf.width !== this.comp.width || buf.height !== this.comp.height) return false;
    const left = this.compFrame !== null && this.compFrame !== id && this.compVersion === this.docVersion && !this.dirtyRect ? this.compFrame : null;
    let onion: OnionLayer[] | null = null;
    if (this.onionWanted) {
      onion = [];
      for (const [frameId, alpha] of this.editor.onionNeighbours()) {
        const cached = frameId === left ? this.comp : this.ahead.get(frameId);
        if (!cached) return false;
        onion.push({ bytes: cached.bytes(), alpha });
      }
    }
    this.ahead.delete(id);
    if (left !== null && (this.ahead.size + 1) * this.frameBytes() <= this.budget) this.ahead.set(left, this.comp);
    // The below-active cache holds the frame left behind: the next edit builds it for this one.
    this.releaseBelow();
    this.comp = buf;
    this.bind(backend);
    backend.uploadArt(null);
    if (onion) backend.setOnion(onion);
    this.onionValid = onion !== null;
    this.onionSent ||= onion !== null;
    this.compFresh = false;
    this.compFrame = id;
    return true;
  }

  private frameBytes(): number {
    return this.comp.width * this.comp.height * 4;
  }

  /**
   * The frames a step can use, in whole groups, nearest first: the next position of the active clip
   * (or of the document), wrapping like `Editor.stepFrame`, then the previous one. With the onion
   * skin on, a group also holds that frame's onion neighbours (`Editor.onionNeighbours`, which do not
   * wrap) other than the shown frame, which the step keeps: a step uses its frame only with all of
   * them (`takeAhead`). Only groups that fit the cache with the others are prefetched, since a partial
   * group would be composited for nothing.
   */
  private prefetchTargets(): string[] {
    const ed = this.editor;
    const doc = ed.doc;
    const cur = ed.displayFrameId;
    // A settled redraw needs at most six positions, even on a very long timeline.
    const positions = ed.clips ? ed.activeClip?.occurrences : undefined;
    if (ed.clips && !positions?.length) return [];
    const i = positions ? ed.activeOccurrence : doc.frameIndex(cur);
    if (i === null || i < 0) return [];
    const n = positions ? positions.length : doc.frames.length;
    if (!positions && n < 2) return [];
    const at = (j: number) => positions ? positions[j]?.frameId : doc.frames[j]?.id;
    const max = Math.floor(this.budget / this.frameBytes());
    const out: string[] = [];
    for (const d of [1, -1]) {
      const j = (((i + d) % n) + n) % n;
      const target = at(j);
      if (!target || target === cur || out.includes(target)) continue;
      const group = this.onionWanted ? [target, at(j - 1), at(j + 1)] : [target];
      const add = group.filter((id, k): id is string => !!id && id !== cur && !!doc.frame(id) && !out.includes(id) && group.indexOf(id) === k);
      // The step's own frame must be there; without it the group is of no use.
      if (!add.includes(target) || out.length + add.length > max) continue;
      out.push(...add);
    }
    return out;
  }

  /** True when the shown composite is complete and current, and nothing else needs the time. */
  private settled(): boolean {
    return this.prefetchOn && !this.recomposite && !this.pending && !this.kept && !this.display && !this.editor.stroking &&
      this.compFrame !== null && this.compFrame === this.editor.displayFrameId && this.compVersion === this.docVersion;
  }

  /** Schedules idle prefetch once the display has settled (a no-op while scheduled or not settled). */
  private schedulePrefetch(): void {
    if (this.cancelIdle || !this.settled()) return;
    // Nothing left to composite: no idle callback per drawn frame.
    if (!this.aheadJob && this.prefetchTargets().every((t) => this.ahead.has(t))) return;
    this.cancelIdle = this.idle((deadline) => {
      this.cancelIdle = null;
      this.prefetchSlice(deadline);
    });
  }

  /**
   * One idle slice of prefetch: drops cached frames a step no longer reaches, then composites the
   * nearest missing target in bands sized from the measured cost per row, until the idle time (at
   * most `PREFETCH_SLICE_MS`) is spent. Uses `compositeAside`, so the below-active cache of the
   * shown frame stays. Continues in the next idle period until every target is cached.
   */
  private prefetchSlice(deadline: IdleDeadlineLike): void {
    if (!this.settled()) return; // the next settled update schedules it again
    const targets = this.prefetchTargets();
    for (const id of this.ahead.keys()) if (!targets.includes(id)) this.ahead.delete(id);
    if (this.aheadJob && !targets.includes(this.aheadJob.frameId)) this.aheadJob = null;
    const { width: W, height: H } = this.comp;
    const start = this.now();
    for (;;) {
      let job = this.aheadJob;
      if (!job) {
        const id = targets.find((t) => !this.ahead.has(t));
        if (!id || (this.ahead.size + 1) * this.frameBytes() > this.budget) return;
        job = this.aheadJob = { frameId: id, buf: new PixelBuffer(W, H), row: 0 };
      }
      const rows = Math.max(1, Math.min(FrameSource.RECOMPOSITE_BAND, H - job.row, this.msPerRow > 0 ? Math.floor(PREFETCH_BAND_MS / this.msPerRow) : 8));
      const t0 = this.now();
      this.compositor.compositeAside(job.frameId, job.buf, { x: 0, y: job.row, w: W, h: rows });
      const t1 = this.now();
      this.msPerRow = this.msPerRow > 0 ? this.msPerRow * 0.7 + ((t1 - t0) / rows) * 0.3 : (t1 - t0) / rows;
      job.row += rows;
      if (job.row >= H) {
        this.ahead.set(job.frameId, job.buf);
        this.aheadJob = null;
      }
      if (t1 - start >= PREFETCH_SLICE_MS || deadline.timeRemaining() < 1) break;
    }
    this.schedulePrefetch();
  }

  /**
   * A full recomposite of a frame: its artwork first, then (when the onion skin shows) its onion
   * neighbours, so the backend swaps artwork and onion together when the job completes.
   */
  private job(frameId: string): Recomposite {
    const doc = this.editor.doc;
    const targets: Recomposite["targets"] = [{ frameId, buf: this.comp, split: this.split(), alpha: 1 }];
    if (this.onionWanted) {
      for (const [id, alpha] of this.editor.onionNeighbours()) targets.push({ frameId: id, buf: new PixelBuffer(doc.width, doc.height), split: null, alpha });
    }
    return { targets, t: 0, row: 0, ran: false, onion: targets.length > 1 };
  }

  /**
   * Advances a full recomposite by bands of rows until about `budget` ms is spent, so
   * recompositing a large many-layer document never blocks input for longer than one band. The
   * backend gets the whole picture (and its onion) when it is complete, or the new bands of a
   * fresh document's artwork.
   */
  private continueRecomposite(backend: RenderBackend, budget: number): ArtChange {
    const job = this.recomposite!;
    const { width: W, height: H } = this.comp;
    const bandRows = FrameSource.RECOMPOSITE_BAND;
    const artStart = job.t === 0 ? job.row : H;
    const deadline = this.now() + budget;
    while (job.t < job.targets.length) {
      const tg = job.targets[job.t]!;
      const rows = { x: 0, y: job.row, w: W, h: Math.min(bandRows, H - job.row) };
      // The onion neighbors are other frames: they leave the below-active cache of the shown one alone.
      if (job.t === 0) this.compositor.composite(tg.frameId, tg.buf, rows, tg.split);
      else this.compositor.compositeAside(tg.frameId, tg.buf, rows);
      job.row += bandRows;
      if (job.row >= H) {
        job.t++;
        job.row = 0;
      }
      if (this.now() >= deadline) break;
    }
    job.ran = true;
    if (job.t >= job.targets.length) {
      this.recomposite = null;
      // A fresh document's reveal uploaded the bands of earlier frames already: only this frame's
      // rows are new (a 4K picture uploaded twice cost about 10 ms of main thread on a phone).
      if (!this.compFresh || artStart === 0) backend.uploadArt(null);
      else if (artStart < H) backend.uploadArt({ x: 0, y: artStart, w: W, h: H - artStart });
      this.compFresh = false;
      this.compFrame = job.targets[0]!.frameId;
      if (job.onion) {
        backend.setOnion(job.targets.slice(1).map((tg) => ({ bytes: tg.buf.bytes(), alpha: tg.alpha })));
        this.onionValid = this.onionSent = true;
      }
      return "all";
    }
    const artEnd = job.t === 0 ? job.row : H;
    if (!this.compFresh || artEnd <= artStart) return null;
    const rows = { x: 0, y: artStart, w: W, h: artEnd - artStart };
    backend.uploadArt(rows);
    return rows;
  }

  /**
   * The layer a full recomposite keeps the layers below of: the active one while an edit or the
   * opening was recent (`keepBelow`), else none, which frees the below-active cache. Never during
   * playback.
   */
  private split(): string | null {
    return this.now() < this.belowUntil ? this.belowSplit() : null;
  }

  /**
   * The layer an edit's dirty rectangle keeps the layers below of. The edit keeps the below-active
   * cache for `BELOW_KEEP_MS` more: until then, full recomposites keep it current too.
   */
  private editSplit(): string | null {
    const split = this.belowSplit();
    if (split !== null) this.keepBelow();
    return split;
  }

  /** The active layer, unless playing or the frame is larger than the cache budget. */
  private belowSplit(): string | null {
    return this.kept || this.frameBytes() > this.budget ? null : this.editor.activeLayerId;
  }

  dispose(): void {
    this.releaseBelow();
    this.compositor.dispose();
    this.unwatch?.();
    this.unwatch = null;
    this.prefetchOn = false;
    this.dropAhead();
    this.recomposite = null;
  }

  /** True when the onion skin shows under this frame. */
  get onionWanted(): boolean {
    const ed = this.editor;
    return ed.onionSkin && ed.doc.frames.length >= 2 && !this.kept && !this.display;
  }

  /**
   * Sends the onion neighbours to the backend when they are wanted and stale. Returns true when
   * the backend's onion changed.
   */
  updateOnion(backend: RenderBackend): boolean {
    // While a recomposite runs, the screen keeps the previous artwork and its onion together.
    if (this.recomposite) return false;
    if (!this.onionWanted) {
      // Off (or playing, or a host picture): the layers go (two document-sized textures on a GPU),
      // and frames edited meanwhile are not tracked, so turning it back on rebuilds them.
      this.onionValid = false;
      if (!this.onionSent) return false;
      backend.setOnion(null);
      this.onionSent = false;
      return true;
    }
    if (this.onionValid) return false;
    backend.setOnion(this.onionLayers());
    this.onionValid = this.onionSent = true;
    return true;
  }

  /**
   * The neighbours: the clip's previous and next positions when the host set clips
   * (editor.onionNeighbours), faint enough that a ghost is never taken for real pixels.
   */
  onionLayers(): OnionLayer[] {
    const doc = this.editor.doc;
    return this.editor.onionNeighbours().map(([id, alpha]) => ({ bytes: (this.ahead.get(id) ?? this.compositor.compositeAside(id, new PixelBuffer(doc.width, doc.height))).bytes(), alpha }));
  }
}
