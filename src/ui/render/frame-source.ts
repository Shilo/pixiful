/**
 * Where the displayed pixels come from: the JS composite of the displayed frame, a host display
 * picture, or a kept playback frame; plus the onion neighbours. It owns the composite
 * `PixelBuffer`, the source of truth that every backend uploads from, and needs no DOM.
 *
 * Composites go through the caching `Compositor`. Dirty rectangles are recomposited at once; a full
 * recomposite is time-sliced into bands of rows (about RECOMPOSITE_BUDGET_MS per frame), and the
 * backend keeps the previous picture until the new one is complete, so frames never tear. A freshly
 * opened document is revealed band by band instead.
 */
import { PixelBuffer, type Rect } from "../../core/index.js";
import { Compositor } from "../../core/compositor.js";
import type { Editor } from "../../editor/editor.js";
import type { LayerStack, OnionLayer, RenderBackend } from "./backend.js";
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
  /** The backend holds the current composite (false after `setArt`, a context loss or a new backend). */
  private bound = false;
  /** Composites the shown frame, caching what lets redraws of large documents read less. */
  private compositor: Compositor;
  /** A full recomposite in progress (see continueRecomposite). */
  private recomposite: Recomposite | null = null;
  /** True until the backend first shows a complete picture of this document. */
  private compFresh = true;
  /** Time a full recomposite may take per animation frame before it continues in the next. */
  static readonly RECOMPOSITE_BUDGET_MS = 12;
  static readonly RECOMPOSITE_BAND = 64;
  onHostError: ((err: unknown) => void) | null = null;

  constructor(private readonly editor: Editor, private readonly now: () => number = () => performance.now()) {
    this.compositor = new Compositor(editor.doc);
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
    this.dirtyAll = true;
  }

  /** Reallocates the composite at the document size (a new document); everything is dirty. */
  alloc(backend: RenderBackend | null): void {
    this.syncDoc();
    const { width, height } = this.editor.doc;
    this.comp = new PixelBuffer(width, height);
    this.compFresh = true;
    this.recomposite = null;
    this.bound = false;
    this.onionValid = false;
    this.dirtyAll = true;
    this.dirtyRect = null;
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
    let budget = FrameSource.RECOMPOSITE_BUDGET_MS;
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
          if (!k.has(id) && (k.size + 1) * doc.width * doc.height * 4 <= FrameSource.PLAY_CACHE_BYTES && backend.keepFrame?.(id)) k.add(id);
        }
        this.compFresh = false;
        change = "all";
      } else this.recomposite = this.job(id);
      this.onionValid = false;
      this.dirtyAll = false;
    }
    if (this.dirtyRect) {
      // Rows a recomposite has not reached yet are redone by it anyway, so the rect is composited now.
      const r = this.dirtyRect;
      this.compositor.composite(this.editor.displayFrameId, this.comp, r, this.split());
      backend.uploadArt(r);
      if (change !== "all") change = r;
    }
    this.dirtyRect = null;
    if (this.recomposite) {
      const band = this.continueRecomposite(backend, budget);
      if (band === "all") change = "all";
      else if (band && change !== "all") change = change ? unionRect(change, band) : band;
    }
    return change;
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
    const band = FrameSource.RECOMPOSITE_BAND;
    const artStart = job.t === 0 ? job.row : H;
    const deadline = this.now() + budget;
    while (job.t < job.targets.length) {
      const tg = job.targets[job.t]!;
      this.compositor.composite(tg.frameId, tg.buf, { x: 0, y: job.row, w: W, h: Math.min(band, H - job.row) }, tg.split);
      job.row += band;
      if (job.row >= H) {
        job.t++;
        job.row = 0;
      }
      if (this.now() >= deadline) break;
    }
    job.ran = true;
    if (job.t >= job.targets.length) {
      this.recomposite = null;
      this.compFresh = false;
      backend.uploadArt(null);
      if (job.onion) {
        backend.setOnion(job.targets.slice(1).map((tg) => ({ bytes: tg.buf.bytes(), alpha: tg.alpha })));
        this.onionValid = true;
      }
      return "all";
    }
    const artEnd = job.t === 0 ? job.row : H;
    if (!this.compFresh || artEnd <= artStart) return null;
    const rows = { x: 0, y: artStart, w: W, h: artEnd - artStart };
    backend.uploadArt(rows);
    return rows;
  }

  /** The layer the compositor keeps the layers below of: the active one, except during playback. */
  private split(): string | null {
    return this.kept ? null : this.editor.activeLayerId;
  }

  dispose(): void {
    this.compositor.dispose();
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
    if (!this.onionWanted || this.onionValid || this.recomposite) return false;
    backend.setOnion(this.onionLayers());
    this.onionValid = true;
    return true;
  }

  /**
   * The neighbours: the clip's previous and next positions when the host set clips
   * (editor.onionNeighbours), faint enough that a ghost is never taken for real pixels.
   */
  onionLayers(): OnionLayer[] {
    const doc = this.editor.doc;
    return this.editor.onionNeighbours().map(([id, alpha]) => ({ bytes: this.compositor.composite(id, new PixelBuffer(doc.width, doc.height)).bytes(), alpha }));
  }

  /**
   * The displayed frame as separate layers, for a backend that composites on the GPU (large
   * documents). Unused by `canvas2d`; null while a host picture or onion-only state applies.
   */
  layerStack(): LayerStack | null {
    if (this.display) return null;
    const ed = this.editor;
    const doc = ed.doc;
    const frameId = ed.displayFrameId;
    return {
      width: doc.width,
      height: doc.height,
      layers: doc.layers.map((l) => ({
        id: l.id,
        bytes: doc.cel(l.id, frameId).bytes(),
        opacity: l.opacity,
        blend: l.blend ?? "normal",
        visible: l.visible,
      })),
    };
  }
}
