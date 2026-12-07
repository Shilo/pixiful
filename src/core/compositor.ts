/**
 * A caching compositor for display. It produces exactly the bytes of
 * `PixelDocument.composite` (test/unit/compositor.test.ts checks this against
 * the frozen reference), and remembers two things between calls so redraws
 * of large documents read less:
 *
 * - **Tile summaries.** For each cel, whether each 64 × 64 tile is empty,
 *   fully opaque or mixed. Empty tiles are skipped, and an opaque tile of a
 *   normal layer at full opacity hides every layer below it in that tile. A frame with one visible
 *   layer needs neither and is composited directly.
 * - **The composite below the active layer.** While the user paints on one
 *   layer, the layers under it do not change, so their composite is kept per
 *   tile and redraws fold only the active layer and the layers above it. A
 *   tile that is not current is filled when a call covers all of it; calls
 *   that cover part of it composite that part directly until those parts add
 *   up to a tile (then filling it costs no more than they did), so a thin
 *   stroke over a cache just rebuilt does not composite whole tiles.
 *
 * Both are invalidated by the document's own change events, precisely: a
 * pixel change marks the tiles it touched, a visibility, opacity or order
 * change is caught by comparing the layer stack, and any other structural
 * change drops everything. Like the viewport, it therefore assumes cel pixels
 * change only through the document's editing API (which emits events); export
 * and other one-off reads should keep using `PixelDocument.composite`.
 */
import { PixelBuffer, clipRect, type Rect } from "./buffer.js";
import { compositeInto, compositeOnto, type CompositeSource } from "./composite.js";
import type { DocChange, PixelDocument } from "./document.js";

type Sources = ReturnType<PixelDocument["compositeSources"]>;

/** Tile edge in pixels. */
export const COMPOSITOR_TILE = 64;

const UNKNOWN = 0, EMPTY = 1, OPAQUE = 2, MIXED = 3;

/** Per-tile content of one cel buffer. */
class Summary {
  readonly state: Uint8Array;
  constructor(readonly tilesX: number, tilesY: number) {
    this.state = new Uint8Array(tilesX * tilesY);
  }
}

interface Below {
  frameId: string;
  /** The sources folded into `pixels`, for comparing the stack on each call. */
  sources: CompositeSource[];
  layerIds: Set<string>;
  pixels: Uint32Array;
  /** 1 where the tile of `pixels` is current. */
  valid: Uint8Array;
  /** Pixels composited directly in each tile that is not current, since it last became so. */
  spent: Uint32Array;
}

export class Compositor {
  private summaries = new WeakMap<Uint32Array, Summary>();
  private below: Below | null = null;
  private readonly unsubscribe: () => void;
  private width: number;
  private height: number;

  constructor(readonly doc: PixelDocument) {
    this.width = doc.width;
    this.height = doc.height;
    this.unsubscribe = doc.subscribe((c) => this.onChange(c));
  }

  /** Stops listening to the document and frees the caches. */
  dispose(): void {
    this.unsubscribe();
    this.reset();
  }

  /** Forgets every cached summary and composite. */
  reset(): void {
    this.summaries = new WeakMap();
    this.below = null;
  }

  /**
   * Frees the below-active composite (a 4K one is 33 MB), for a hidden page; the next call with an
   * active layer rebuilds it tile by tile. The tile summaries (1 byte per tile per cel) stay.
   */
  releaseBelow(): void {
    this.below = null;
  }

  /** True while a below-active composite is held (diagnostics and tests). */
  get holdsBelow(): boolean {
    return this.below !== null;
  }

  private onChange(c: DocChange): void {
    if (c.type === "pixels") this.invalidate(c.layerId, c.frameId, c.rect);
    // Appearance changes (visibility, opacity) leave pixels alone; the layer stack comparison catches them.
    else if (c.type === "structure" && c.layerProperties) return;
    else if (c.type === "structure" || c.type === "resize") this.reset();
  }

  /** Marks the tiles of one cel that `rect` touches as changed. */
  invalidate(layerId: string, frameId: string, rect: Rect): void {
    const r = clipRect(rect, this.width, this.height);
    if (r.w < 1 || r.h < 1) return;
    const T = COMPOSITOR_TILE;
    const tx0 = Math.floor(r.x / T), ty0 = Math.floor(r.y / T);
    const tx1 = Math.floor((r.x + r.w - 1) / T), ty1 = Math.floor((r.y + r.h - 1) / T);
    const data = this.doc.peekCel(layerId, frameId)?.data;
    const summary = data && this.summaries.get(data);
    const below = this.below?.frameId === frameId && this.below.layerIds.has(layerId) ? this.below : null;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (summary) summary.state[ty * summary.tilesX + tx] = UNKNOWN;
        if (below) {
          const t = ty * this.tilesX() + tx;
          below.valid[t] = 0;
          below.spent[t] = 0;
        }
      }
    }
  }

  private tilesX(): number {
    return Math.ceil(this.width / COMPOSITOR_TILE);
  }

  /** The state of one tile of a cel, computed on first use. */
  private tileState(data: Uint32Array, t: number, tr: Rect): number {
    let s = this.summaries.get(data);
    if (!s) {
      s = new Summary(this.tilesX(), Math.ceil(this.height / COMPOSITOR_TILE));
      this.summaries.set(data, s);
    }
    let v = s.state[t]!;
    if (v === UNKNOWN) {
      v = scanTile(data, this.width, tr);
      s.state[t] = v;
    }
    return v;
  }

  /**
   * Composites the visible layers of a frame into `out` over `rect` (the whole
   * frame when absent), exactly as `doc.composite(frameId, out, rect)` does.
   * With `activeLayerId`, the composite of the layers below that layer is kept
   * for the next call; pass null while frames change quickly (playback), where
   * keeping it would only cost a copy.
   */
  composite(frameId: string, out: PixelBuffer, rect?: Rect, activeLayerId: string | null = null): PixelBuffer {
    return this.run(frameId, out, rect, activeLayerId, false);
  }

  /**
   * Composites like `composite` with no active layer, but leaves the below-active composite as it
   * is: for work on other frames (idle prefetch of the neighbors) that must not throw away the
   * cache the strokes on the shown frame use.
   */
  compositeAside(frameId: string, out: PixelBuffer, rect?: Rect): PixelBuffer {
    return this.run(frameId, out, rect, null, true);
  }

  private run(frameId: string, out: PixelBuffer, rect: Rect | undefined, activeLayerId: string | null, aside: boolean): PixelBuffer {
    const doc = this.doc;
    if (doc.width !== this.width || doc.height !== this.height) {
      this.width = doc.width;
      this.height = doc.height;
      this.reset();
    }
    const W = this.width, H = this.height, T = COMPOSITOR_TILE;
    const r = rect ? clipRect(rect, W, H) : { x: 0, y: 0, w: W, h: H };
    if (r.w < 1 || r.h < 1) return out;
    const sources = doc.compositeSources(frameId);
    if (sources.length <= 1) {
      // One layer (an opened image): no layer to hide or cache, so the tile summaries would only
      // cost a pass over its pixels (about 15 ms for a 4K image on a phone). No below-active cache.
      if (!aside) this.below = null;
      compositeInto(out.data, W, r, sources);
      return out;
    }
    const split = this.splitAt(sources, activeLayerId);
    // Nothing below the active layer, or playback (no active layer): free the cache (a 4K one is 33 MB).
    if (split === 0 && !aside) this.below = null;
    const below = split > 0 ? this.belowFor(frameId, sources.slice(0, split)) : null;
    const tilesX = this.tilesX();
    const dst = out.data;
    const tileSources: CompositeSource[] = [];
    const tx0 = Math.floor(r.x / T), ty0 = Math.floor(r.y / T);
    const tx1 = Math.floor((r.x + r.w - 1) / T), ty1 = Math.floor((r.y + r.h - 1) / T);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = ty * tilesX + tx;
        const full = { x: tx * T, y: ty * T, w: Math.min(T, W - tx * T), h: Math.min(T, H - ty * T) };
        const x0 = Math.max(full.x, r.x), y0 = Math.max(full.y, r.y);
        const part = { x: x0, y: y0, w: Math.min(full.x + full.w, r.x + r.w) - x0, h: Math.min(full.y + full.h, r.y + r.h) - y0 };
        // The topmost layer that covers this tile with opaque pixels hides everything under it.
        let start = 0;
        for (let i = sources.length - 1; i > 0; i--) {
          const s = sources[i]!;
          if (!s.blend && s.opacity >= 1 && this.tileState(s.data, t, full) === OPAQUE) {
            start = i;
            break;
          }
        }
        if (below && start < split) {
          if (!below.valid[t]) {
            const size = part.w * part.h, area = full.w * full.h;
            if (size < area && below.spent[t]! + size < area) {
              // Part of a tile: compositing it directly costs less than filling the tile, until
              // such parts add up to a tile.
              below.spent[t]! += size;
              this.nonEmpty(sources, start, sources.length, t, full, tileSources);
              compositeInto(dst, W, part, tileSources);
              continue;
            }
            this.nonEmpty(sources, start, split, t, full, tileSources);
            compositeInto(below.pixels, W, full, tileSources);
            below.valid[t] = 1;
          }
          for (let y = part.y; y < part.y + part.h; y++) {
            const i = y * W + part.x;
            dst.set(below.pixels.subarray(i, i + part.w), i);
          }
          this.nonEmpty(sources, split, sources.length, t, full, tileSources);
          compositeOnto(dst, W, part, tileSources);
        } else {
          this.nonEmpty(sources, start, sources.length, t, full, tileSources);
          compositeInto(dst, W, part, tileSources);
        }
      }
    }
    return out;
  }

  /** Index of the first source at or above the active layer (0 when there is none, or nothing below it). */
  private splitAt(sources: Sources, activeLayerId: string | null): number {
    if (activeLayerId === null) return 0;
    const active = this.doc.layerIndex(activeLayerId);
    if (active < 0) return 0;
    const layers = this.doc.layers;
    let i = 0;
    while (i < sources.length && layers.indexOf(sources[i]!.layer) < active) i++;
    return i;
  }

  /** The below-active cache for these sources, emptied when the frame or the stack under the active layer changed. */
  private belowFor(frameId: string, sources: Sources): Below {
    const b = this.below;
    const same = b && b.frameId === frameId && b.pixels.length === this.width * this.height && b.sources.length === sources.length &&
      b.sources.every((s, i) => s.data === sources[i]!.data && s.opacity === sources[i]!.opacity && s.blend === sources[i]!.blend);
    if (b && same) return b;
    const tiles = this.tilesX() * Math.ceil(this.height / COMPOSITOR_TILE);
    const pixels = b && b.pixels.length === this.width * this.height ? b.pixels : new Uint32Array(this.width * this.height);
    this.below = { frameId, sources: sources.map(({ data, opacity, blend }) => ({ data, opacity, blend })), layerIds: new Set(sources.map((s) => s.layer.id)), pixels, valid: new Uint8Array(tiles), spent: new Uint32Array(tiles) };
    return this.below;
  }

  /** Collects sources[from, to) that have pixels in tile t into `out`. */
  private nonEmpty(sources: readonly CompositeSource[], from: number, to: number, t: number, full: Rect, out: CompositeSource[]): void {
    out.length = 0;
    for (let i = from; i < to; i++) if (this.tileState(sources[i]!.data, t, full) !== EMPTY) out.push(sources[i]!);
  }
}

/** EMPTY, OPAQUE or MIXED for one tile of a cel. */
function scanTile(data: Uint32Array, w: number, r: Rect): number {
  let any = 0, alpha = 255;
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let i = y * w + r.x, end = i + r.w; i < end; i++) {
      const s = data[i]!;
      any |= s;
      alpha &= s >>> 24;
    }
    if (any !== 0 && alpha !== 255) return MIXED;
  }
  return any === 0 ? EMPTY : alpha === 255 ? OPAQUE : MIXED;
}
