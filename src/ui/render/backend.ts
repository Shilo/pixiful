/**
 * The render backend seam. A backend draws the pixel layer (see `FramePlan`); the vector overlays
 * (floating overhang, selection ants, mirror axes, host overlays, cursor, rulers) are one shared
 * Canvas 2D pass on the top `.stage canvas`, which stays the input, focus and `role="application"`
 * element whatever the backend.
 *
 * - `canvas2d` draws the pixel layer on that same top canvas (one opaque canvas, DOM unchanged).
 * - A GPU backend (later: `webgl2`, `webgpu`) owns a second canvas inserted after the top one under
 *   `.stage`, with `pointer-events: none`, `aria-hidden` and a lower z-index; the top canvas then
 *   becomes a transparent vector layer that the façade clears each frame.
 *
 * The JS composite (`FrameSource`) stays the source of truth for every pixel: a backend only
 * receives straight-alpha RGBA bytes and never sends any back, so a lost context is rebuilt by
 * re-uploading everything.
 */
import type { Rect } from "../../core/index.js";
import type { FramePlan } from "./plan.js";

export type BackendKind = "canvas2d" | "webgl2" | "webgpu";
/** What a host or test asks for; `auto` picks the best backend this page supports. */
export type RendererPreference = "auto" | BackendKind;

export const RENDERER_PREFERENCES: readonly RendererPreference[] = ["auto", "canvas2d", "webgl2", "webgpu"];

/** One onion neighbour: the composited frame (straight RGBA, document size) and its opacity. */
export interface OnionLayer {
  bytes: Uint8ClampedArray;
  alpha: number;
}

/**
 * Optional per-layer data for GPU compositing of large documents (not used yet): the frame source
 * can describe the displayed frame as layers so a backend may composite them itself.
 */
export interface LayerStack {
  width: number;
  height: number;
  layers: ReadonlyArray<{ id: string; bytes: Uint8ClampedArray; opacity: number; blend: string; visible: boolean }>;
}

export interface RenderBackend {
  readonly kind: BackendKind;
  /**
   * True when the backend draws on the top canvas itself, so the vector pass draws over its pixels
   * in the same context. False when it owns a canvas under the top one.
   */
  readonly sharesTopCanvas: boolean;
  /** Called by the backend when it loses its context (drawing is a no-op until `restored`). */
  onLost: (() => void) | null;
  /** Called by the backend once it can draw again; the façade re-uploads everything. */
  onRestored: (() => void) | null;
  /** Sizes the drawing surface in device px. A synchronous `drawPixels` must follow in the same task. */
  resize(width: number, height: number): void;
  /**
   * Binds the artwork: `bytes` is the full straight-alpha RGBA composite (document size) that later
   * uploads read from. Drops any previous artwork and kept frames.
   */
  setArt(bytes: Uint8ClampedArray, width: number, height: number): void;
  /** Uploads the bound composite: the whole of it (null) or one dirty rectangle. */
  uploadArt(rect: Rect | null): void;
  /** Onion neighbours drawn under the artwork, in order; null clears them. */
  setOnion(layers: readonly OnionLayer[] | null): void;
  /** Playback cache: keeps the uploaded artwork under `id`. Returns false when it cannot. */
  keepFrame?(id: string): boolean;
  /** Playback cache: shows a kept frame as the artwork. Returns false when `id` is not kept. */
  showFrame?(id: string): boolean;
  /** Playback cache: drops every kept frame. */
  dropFrames?(): void;
  /**
   * Draws the pixel layer for this plan with the artwork and onion as last uploaded. Called every
   * frame on the shared canvas; a backend with its own canvas may skip a frame whose plan and
   * uploads are unchanged. A backend may cache whatever the plan's values leave unchanged.
   */
  drawPixels(plan: FramePlan): void;
  /** The context the shared vector pass draws on (the top canvas). */
  vectorContext(): CanvasRenderingContext2D;
  destroy(): void;
}

export interface BackendHost {
  /** The top `.stage canvas`: input, focus, `data-view`, and the vector layer. */
  canvas: HTMLCanvasElement;
  stage: HTMLElement;
}

/** Backends built into this version. GPU backends join this list (and `AUTO_CHAIN`) when they land. */
export const AVAILABLE_BACKENDS: readonly BackendKind[] = ["canvas2d"];
/** What `auto` tries, best first. Canvas 2D is the last resort and always works. */
const AUTO_CHAIN: readonly BackendKind[] = ["webgpu", "webgl2", "canvas2d"];

/**
 * The fallback chain for a preference: the preferred backend, then what `auto` would try after it,
 * ending with `canvas2d`, limited to the `available` backends (which a caller may further narrow
 * with feature probes). The façade creates the first one that succeeds.
 */
export function backendChain(preference: RendererPreference = "auto", available: readonly BackendKind[] = AVAILABLE_BACKENDS): BackendKind[] {
  const start = preference === "auto" ? 0 : Math.max(0, AUTO_CHAIN.indexOf(preference));
  const chain = AUTO_CHAIN.slice(start).filter((k) => available.includes(k));
  return chain.length ? chain : ["canvas2d"];
}

/** The backend to create for a preference: the first of its chain. */
export function chooseBackend(preference: RendererPreference = "auto", available: readonly BackendKind[] = AVAILABLE_BACKENDS): BackendKind {
  return backendChain(preference, available)[0]!;
}

/** Reads a renderer preference from a string (option, attribute or `?pixiful-renderer=`); unknown values mean `auto`. */
export function parseRenderer(value: string | null | undefined): RendererPreference | undefined {
  return RENDERER_PREFERENCES.includes(value as RendererPreference) ? (value as RendererPreference) : undefined;
}

/** The page-wide test and support override `?pixiful-renderer=canvas2d`, when present and valid. */
export function rendererOverride(search: string | undefined): RendererPreference | undefined {
  if (!search) return;
  try {
    return parseRenderer(new URLSearchParams(search).get("pixiful-renderer"));
  } catch {
    return;
  }
}
