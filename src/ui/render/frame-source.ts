/**
 * Where the displayed pixels come from: the JS composite of the displayed frame (only dirty
 * rectangles are recomposited), a host display picture, or a kept playback frame; plus the onion
 * neighbours. It owns the composite `PixelBuffer`, the source of truth that every backend uploads
 * from, and needs no DOM.
 */
import { PixelBuffer, type Rect } from "../../core/index.js";
import type { Editor } from "../../editor/editor.js";
import type { LayerStack, OnionLayer, RenderBackend } from "./backend.js";
import { unionRect } from "./plan.js";

/** Host-supplied picture shown instead of the default source composite. */
export interface ViewportDisplay {
  render(frameId: string): { width: number; height: number; data: Uint8ClampedArray | Uint8Array };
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
  onHostError: ((err: unknown) => void) | null = null;

  constructor(private readonly editor: Editor) {}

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

  dropOnion(): void {
    this.onionValid = false;
  }

  /** The backend lost its pixels (context loss, new backend): rebind and upload everything. */
  rebind(): void {
    this.bound = false;
    this.onionValid = false;
    this.kept?.clear();
    this.dirtyAll = true;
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

  /** Reallocates the composite at the document size (a new document); everything is dirty. */
  alloc(backend: RenderBackend | null): void {
    const { width, height } = this.editor.doc;
    this.comp = new PixelBuffer(width, height);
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
   * Brings the backend's artwork up to date: a host picture, a kept playback frame, a full
   * recomposite, or the dirty rectangle only. Returns what changed (in document px).
   */
  update(backend: RenderBackend): ArtChange {
    const doc = this.editor.doc;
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
      this.onionValid = false;
      return "all";
    }
    let change: ArtChange = null;
    if (this.dirtyAll) {
      const id = this.editor.displayFrameId;
      if (!(this.kept?.has(id) && backend.showFrame?.(id))) {
        doc.composite(id, this.comp);
        backend.uploadArt(null);
        const k = this.kept;
        if (k && !k.has(id) && (k.size + 1) * doc.width * doc.height * 4 <= FrameSource.PLAY_CACHE_BYTES && backend.keepFrame?.(id)) k.add(id);
      }
      this.onionValid = false;
      change = "all";
    } else if (this.dirtyRect) {
      const r = this.dirtyRect;
      doc.composite(this.editor.displayFrameId, this.comp, r);
      backend.uploadArt(r);
      change = r;
    }
    this.dirtyAll = false;
    this.dirtyRect = null;
    return change;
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
    if (!this.onionWanted || this.onionValid) return false;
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
    return this.editor.onionNeighbours().map(([id, alpha]) => ({ bytes: doc.composite(id).bytes(), alpha }));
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
