/**
 * Writes an AI result into the document as ONE undo step, through the same
 * policy-checked paths as any user edit (`writeCels` with origin "user", or a
 * `CelEdit`), so host write boundaries, `writable` and `preflight` apply.
 * See ai-providers.md §6.2. Lives in the lazy AI chunk, not in Editor.
 */
import type { Editor } from "../editor/editor.js";
import type { Refusal } from "../errors.js";
import type { AiCommitResult } from "./ai-runtime.js";
import { pixels } from "./ai-normalize.js";
import type { AiMask, AiRaster } from "./types.js";

export interface CommitTarget {
  /** Captured layer and frame (the layer may be gone for new-layer). */
  readonly layerId: string;
  readonly frameId: string;
  /** Document position of the raster's top-left pixel. */
  readonly x: number;
  readonly y: number;
  /** Undo label and layer-name base. */
  readonly label: string;
}

const NO_LAYERS = "This app doesn't allow new layers here.";
const NO_FRAMES = "This app doesn't allow new frames here.";
const EMPTY = "The result was empty inside the selection. Try another.";

/** "Generated: a red wizard hat" (first 4 words, ≤ 24 characters). */
export function generatedName(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).slice(0, 4).join(" ");
  const short = words.length > 24 ? `${words.slice(0, 23).trimEnd()}…` : words;
  return `Generated: ${short || "image"}`;
}

/** Runs `fn`, turning budget, busy and policy errors into refusals (the batch has already reverted). */
function guarded(fn: () => AiCommitResult): AiCommitResult {
  try {
    return fn();
  } catch (e) {
    const name = (e as { name?: string })?.name;
    const message = String((e as { message?: unknown })?.message ?? "");
    if (name === "MemoryBudgetError") return { ok: false, code: "memory", message };
    if (name === "HistoryBusyError") return { ok: false, code: "busy", message: "The editor is busy. Try again." };
    if (name === "EditRefusedError") {
      const reason = (e as { reason?: Refusal }).reason;
      return { ok: false, code: reason?.code === "budget" ? "memory" : "policy", message: reason?.message || message };
    }
    throw e;
  }
}

/** Commits any pending stroke and floating block as their own earlier steps. */
function settle(editor: Editor): AiCommitResult | null {
  editor.cancelStroke();
  return editor.commitFloating() ? null : { ok: false, code: "policy", message: "The moved pixels could not be placed, so nothing was added." };
}

/** Smallest rect holding a visible pixel, or null when all are transparent. */
function contentRect(r: AiRaster): { x: number; y: number; w: number; h: number } | null {
  const px = pixels(r);
  let x0 = r.width;
  let y0 = r.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < r.height; y++) {
    for (let x = 0; x < r.width; x++) {
      if (!(px[y * r.width + x]! >>> 24)) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** The part of `r` (placed at x, y) that lies inside the document and holds pixels, as a cel write. */
function writeFor(editor: Editor, r: AiRaster, x: number, y: number) {
  const doc = editor.doc;
  const c = contentRect(r);
  if (!c) return null;
  const left = Math.max(x + c.x, 0);
  const top = Math.max(y + c.y, 0);
  const right = Math.min(x + c.x + c.w, doc.width);
  const bottom = Math.min(y + c.y + c.h, doc.height);
  if (right <= left || bottom <= top) return null;
  const width = right - left;
  const height = bottom - top;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const s = ((top - y + row) * r.width + (left - x)) * 4;
    data.set(r.data.subarray(s, s + width * 4), row * width * 4);
  }
  return { x: left, y: top, width, height, data };
}

function uniqueName(editor: Editor, base: string): string {
  const names = new Set(editor.doc.layers.map((l) => l.name));
  let name = base;
  for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
  return name;
}

/** Adds a layer above the captured one (or on top when it is gone) holding the result. */
export function commitNewLayer(editor: Editor, t: CommitTarget, r: AiRaster): AiCommitResult {
  return guarded(() => {
    const pending = settle(editor);
    if (pending) return pending;
    const doc = editor.doc;
    if (!doc.can("layers")) return { ok: false, code: "policy", message: NO_LAYERS };
    if (!doc.frame(t.frameId)) return { ok: false, code: "stale", message: "The frame this result was for was deleted." };
    const w = writeFor(editor, r, t.x, t.y);
    if (!w) return { ok: false, code: "empty", message: EMPTY };
    const at = doc.layer(t.layerId) ? doc.layerIndex(t.layerId) + 1 : doc.layers.length;
    const name = uniqueName(editor, t.label);
    let layerId = "";
    doc.history.group(t.label, () => {
      layerId = doc.addLayer(name, at).id;
      doc.writeCels([{ layerId, frameId: t.frameId, ...w }], { label: t.label, origin: "user" });
    }, { origin: "user" });
    editor.activeLayerId = layerId;
    editor.events.emit("state", undefined);
    return { ok: true, layerId, frameIds: [t.frameId], label: t.label };
  });
}

/** Whether the captured cel may be painted, with the same checks as a brush stroke. */
function paintable(editor: Editor, layerId: string, frameId: string): boolean {
  if (!editor.canPaint()) return false;
  if (editor.activeLayerId === layerId && editor.activeFrameId === frameId) return true;
  const doc = editor.doc;
  const refusal = doc.writeRefusal(layerId, frameId);
  if (refusal) {
    editor.events.emit("refused", refusal);
    return false;
  }
  const layer = doc.layer(layerId)!;
  if (layer.locked || !layer.visible) {
    editor.events.emit("notice", { message: `“${layer.name}” is ${layer.locked ? "locked" : "hidden"}.`, tone: "info" });
    return false;
  }
  return true;
}

/** Why the captured cel may not be painted (the editor's own reason), or null when it may. */
function paintRefusal(editor: Editor, layerId: string, frameId: string): string | null {
  let said = "";
  const off = [editor.events.on("refused", (x) => void (said ||= x.message)), editor.events.on("notice", (x) => void (said ||= x.message))];
  const ok = paintable(editor, layerId, frameId);
  for (const f of off) f();
  return ok ? null : said || "This layer can't be changed right now.";
}

/**
 * Writes the result onto the CURRENT pixels of the captured cel, through the
 * mask when given (else over the whole raster), as one CelEdit.
 */
export function commitReplace(editor: Editor, t: CommitTarget, r: AiRaster, mask?: AiMask): AiCommitResult {
  return guarded(() => {
    const pending = settle(editor);
    if (pending) return pending;
    const doc = editor.doc;
    if (!doc.frame(t.frameId)) return { ok: false, code: "stale", message: "The frame this result was for was deleted." };
    if (!doc.layer(t.layerId)) return { ok: false, code: "stale", message: "The layer this result was for was deleted. Keep it as a new layer instead." };
    const refused = paintRefusal(editor, t.layerId, t.frameId);
    if (refused) return { ok: false, code: "policy", message: refused };
    const src = pixels(r);
    const e = doc.beginEdit(t.layerId, t.frameId, t.label);
    const dst = e.buffer.data;
    const x0 = Math.max(0, t.x);
    const y0 = Math.max(0, t.y);
    const x1 = Math.min(doc.width, t.x + r.width);
    const y1 = Math.min(doc.height, t.y + r.height);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y - t.y) * r.width + (x - t.x);
        if (!mask || mask.data[i]) dst[y * doc.width + x] = src[i]!;
      }
    }
    e.touch({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    let said = "";
    const offR = editor.events.on("refused", (x) => void (said ||= x.message));
    e.commit();
    offR();
    if (e.commitRefused) return { ok: false, code: "policy", message: said || "The app did not allow this change." };
    return { ok: true, layerId: t.layerId, frameIds: [t.frameId], label: t.label };
  });
}

/**
 * Commits an ordered frame sequence in one undo step. `into` = the captured
 * frame ids to overwrite (action input "frames"); otherwise new frames are
 * inserted after the captured frame, each a copy of it with the result in the
 * captured layer. Inside the mask only, when one is given.
 */
export function commitFrames(editor: Editor, t: CommitTarget, rasters: readonly AiRaster[], opts: { into?: readonly string[]; mask?: AiMask } = {}): AiCommitResult {
  return guarded(() => {
    const pending = settle(editor);
    if (pending) return pending;
    const doc = editor.doc;
    if (!rasters.length) return { ok: false, code: "empty", message: EMPTY };
    if (!doc.layer(t.layerId)) return { ok: false, code: "stale", message: "The layer this result was for was deleted." };
    if (opts.into ? opts.into.some((id) => !doc.frame(id)) : !doc.frame(t.frameId)) {
      return { ok: false, code: "stale", message: "A frame this result was for was deleted." };
    }
    if (!opts.into && !doc.can("frames")) return { ok: false, code: "policy", message: NO_FRAMES };
    // The result is painted into the captured layer, so a locked or hidden layer refuses it like a brush.
    const refused = paintRefusal(editor, t.layerId, t.frameId);
    if (refused) return { ok: false, code: "policy", message: refused };
    const r0 = rasters[0]!;
    const x = Math.max(0, t.x);
    const y = Math.max(0, t.y);
    const width = Math.min(doc.width, t.x + r0.width) - x;
    const height = Math.min(doc.height, t.y + r0.height) - y;
    const rect = { x, y, w: width, h: height };
    const write = (frameId: string, r: AiRaster) => {
      const cur = new Uint32Array(doc.readRect(t.layerId, frameId, rect, { committed: true }).buffer);
      const src = pixels(r);
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          const i = (y + row - t.y) * r.width + (x + col - t.x);
          if (!opts.mask || opts.mask.data[i]) cur[row * width + col] = src[i]!;
        }
      }
      return { layerId: t.layerId, frameId, x, y, width, height, data: new Uint8ClampedArray(cur.buffer) };
    };
    let frameIds: string[] = [];
    if (opts.into) {
      frameIds = opts.into.slice(0, rasters.length);
      doc.writeCels(frameIds.map((id, i) => write(id, rasters[i]!)), { label: t.label, origin: "user" });
    } else {
      const at = doc.frameIndex(t.frameId);
      doc.history.group(t.label, () => {
        frameIds = rasters.map((_, i) => doc.addFrame(at + i, t.frameId).id);
        doc.writeCels(frameIds.map((id, i) => write(id, rasters[i]!)), { label: t.label, origin: "user" });
      }, { origin: "user" });
      editor.setActiveFrame(frameIds[0]!);
    }
    editor.events.emit("state", undefined);
    return { ok: true, layerId: t.layerId, frameIds, label: t.label };
  });
}
