/**
 * Layer and frame thumbnails: what is stale, and painting it after a short debounce.
 */
import { PixelDocument } from "../core/index.js";
import { paintArtworkPreview } from "./transparency.js";
import type { Workspace } from "./workspace.js";

export function queueThumbs(ws: Workspace): void {
  if (ws.thumbsQueued) return;
  ws.thumbsQueued = true;
  setTimeout(() => {
    ws.thumbsQueued = false;
    if (!ws.destroyed) drawThumbs(ws);
  }, 50);
}

/** Thumbnail size: at most 64 px on the long side, aspect preserved. */
export function thumbSize(ws: Workspace): [number, number] {
  const { width: w, height: hh } = ws.editor.doc;
  const s = Math.min(1, 64 / Math.max(w, hh));
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(hh * s))];
}

export function markThumbs(ws: Workspace, frameId: string, layerId: string | null | undefined, rect: unknown): void {
  if (!rect || !layerId) {
    ws.staleLayerThumbs.all = true;
    ws.staleFrameThumbs.all = true;
  } else {
    const { activeClip, activeOccurrence } = ws.editor;
    const current = activeOccurrence === null ? undefined : activeClip?.occurrences[activeOccurrence];
    if (frameId === ws.editor.activeFrameId || frameId === current?.frameId || frameId === current?.alternateFrameId) {
      ws.staleLayerThumbs.ids.add(layerId);
    }
    ws.staleFrameThumbs.ids.add(frameId);
    const primary = frameId === current?.frameId
      ? undefined
      : activeClip?.occurrences.find(({ alternateFrameId }) => alternateFrameId === frameId)?.frameId;
    if (primary) ws.staleFrameThumbs.ids.add(primary);
  }
  queueThumbs(ws);
}

export function drawThumbs(ws: Workspace): void {
  const doc = ws.editor.doc;
  const { activeFrameId, activeClip, activeOccurrence } = ws.editor;
  const position = activeOccurrence === null ? undefined : activeClip?.occurrences[activeOccurrence];
  const [tw, th] = thumbSize(ws);
  const side = Math.max(doc.width, doc.height);
  ws.app.style.setProperty("--pixiful-thumb-width", `${100 * doc.width / side}%`);
  ws.app.style.setProperty("--pixiful-thumb-height", `${100 * doc.height / side}%`);
  // A panel's staleness is cleared only when that panel was actually drawn.
  if (ws.drawerOpen) {
    const st = ws.staleLayerThumbs;
    for (const c of ws.els.layerList.querySelectorAll<HTMLCanvasElement>("canvas[data-layer]")) {
      const id = c.dataset.layer!;
      if (doc.layer(id) && (st.all || st.ids.has(id))) {
        const alternate = position?.alternateFrameId;
        const frame = alternate && doc.host?.bounds.has(PixelDocument.key(id, alternate))
          ? alternate
          : position?.frameId ?? activeFrameId;
        paintArtworkPreview(c, new ImageData(doc.sample(frame, tw, th, id), tw, th), doc.width, doc.height);
      }
    }
    ws.staleLayerThumbs = { all: false, ids: new Set() };
  }
  if (ws.framesOpen && (ws.staleFrameThumbs.all || ws.staleFrameThumbs.ids.size)) {
    const st = ws.staleFrameThumbs;
    // Clip positions can share a source frame. Paint them from one sample.
    const canvasesByFrame = new Map<string, HTMLCanvasElement[]>();
    for (const canvas of ws.els.frameList.querySelectorAll<HTMLCanvasElement>("canvas[data-frame]")) {
      const id = canvas.dataset.frame!;
      if (!st.all && !st.ids.has(id)) continue;
      const canvases = canvasesByFrame.get(id);
      if (canvases) canvases.push(canvas);
      else canvasesByFrame.set(id, [canvas]);
    }
    for (const [id, canvases] of canvasesByFrame) {
      if (!doc.frame(id)) continue;
      // A host can supply artwork even for a frame without any source cels.
      const display = ws.viewport.sampleDisplay(id, tw, th);
      const image = display || doc.layers.some(layer => doc.hasCel(layer.id, id))
        ? new ImageData(display ?? doc.sample(id, tw, th), tw, th)
        : { width: tw, height: th };
      for (const canvas of canvases) paintArtworkPreview(canvas, image, doc.width, doc.height);
    }
    ws.staleFrameThumbs = { all: false, ids: new Set() };
  }
}
