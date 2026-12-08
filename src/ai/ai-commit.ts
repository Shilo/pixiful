/**
 * Writes an AI result into the document as ONE undo step, through the same
 * policy-checked paths as any user edit (`writeCels` with origin "user", or a
 * `CelEdit`), so host write boundaries, `writable` and `preflight` apply.
 * See ai-providers.md §6.2. Lives in the lazy AI chunk, not in Editor.
 */
import type { Editor } from "../editor/editor.js";
import type { Keyed, Refusal } from "../errors.js";
import { withKey } from "./ai-error.js";
import type { AiCommitResult } from "./ai-runtime.js";
import { pixels } from "./ai-normalize.js";
import type { AiCoreRefusal, AiMask, AiRaster } from "./types.js";

export interface CommitTarget {
  /** Captured layer and frame (the layer may be gone for new-layer). */
  readonly layerId: string;
  readonly frameId: string;
  /** Document position of the raster's top-left pixel. */
  readonly x: number;
  readonly y: number;
  /** Undo label, and the layer-name base unless `name` is given. */
  readonly label: string;
  /** Layer-name base for a new layer. */
  readonly name?: string;
  /** Replace: this window is cleared first (a result of another size takes the place of all of it). */
  readonly clear?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** A new layer across these frames, one raster each (default: the captured frame). */
  readonly frames?: readonly string[];
}

/** A Keep that would change no pixel keeps nothing, so no undo step or commit claims a change (round 5). */
export const NO_CHANGES = "No changes to keep.";

/**
 * A Keep that was refused: its English words and, beside them, the catalog message that says the same
 * (group `aiCoreError`, or the key the editor's own refusal came with).
 */
function no(code: AiCoreRefusal, message: string, key?: string, vars?: Keyed["vars"]): AiCommitResult {
  return withKey({ ok: false as const, code, message }, key && (key.includes(".") ? key : `aiCoreError.${key}`), vars);
}
const noLayers = () => no("policy", "This app doesn't allow new layers here.", "noNewLayers");
const empty = () => no("empty", "The result was empty. Try again or rephrase.", "empty");
const noChanges = () => no("empty", NO_CHANGES, "noChanges");

/**
 * The first 4 words, ≤ 24 characters, cut between words (inside a word only when the first is longer)
 * with "…"; `more` also marks words left out after the fourth.
 */
function shortText(text: string, more = false): string {
  const all = text.trim().split(/\s+/).filter(Boolean);
  const words = all.slice(0, 4);
  let cut = more && all.length > 4;
  while (words.length > 1 && words.join(" ").length > 23) {
    words.pop();
    cut = true;
  }
  let out = words.join(" ");
  if (out.length > 24) {
    out = out.slice(0, 23);
    cut = true;
  }
  return cut ? `${out}…` : out;
}

/** "Generated: a red wizard hat" (first 4 words, ≤ 24 characters). */
export function generatedName(text: string): string {
  return `Generated: ${shortText(text) || "image"}`;
}

/** The undo step: the action's name, or Generate “a red wizard hat”. */
export function undoLabel(prompt: string, action?: string): string {
  const short = shortText(prompt, true);
  return action ?? (short ? `Generate “${short}”` : "Generate");
}

/**
 * Runs `fn`, turning budget, busy and policy errors into refusals (the batch has already reverted).
 * The editor's own refusal notices stay quiet meanwhile: the caller shows the returned message once.
 */
function guarded(editor: Editor, fn: () => AiCommitResult): AiCommitResult {
  const quiet = editor.quietRefusals;
  editor.quietRefusals = true;
  try {
    return fn();
  } catch (e) {
    const name = (e as { name?: string })?.name;
    const message = String((e as { message?: unknown })?.message ?? "");
    // The editor's own errors and refusals come with their catalog message (`keyed()`), which is passed on.
    const own = e as Keyed;
    if (name === "MemoryBudgetError") return no("memory", message, own.key, own.vars);
    if (name === "HistoryBusyError") return no("busy", "The editor is busy. Try again.", "editorBusy");
    if (name === "EditRefusedError") {
      const reason = (e as { reason?: Refusal }).reason;
      const said = reason?.message ? reason : own;
      return no(reason?.code === "budget" ? "memory" : "policy", reason?.message || message, said.key, said.vars);
    }
    throw e;
  } finally {
    editor.quietRefusals = quiet;
  }
}

/** Commits any pending stroke and floating block as their own earlier steps. */
function settle(editor: Editor): AiCommitResult | null {
  editor.cancelStroke();
  return editor.commitFloating() ? null : no("policy", "The moved pixels could not be placed, so nothing was added.", "notPlaced");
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

/**
 * Adds a layer above `t.layerId` (or on top when it is gone) holding the result, in the captured
 * frame or, with `t.frames`, one raster per frame.
 */
export function commitNewLayer(editor: Editor, t: CommitTarget, r: AiRaster | readonly AiRaster[]): AiCommitResult {
  return guarded(editor, () => {
    const pending = settle(editor);
    if (pending) return pending;
    const doc = editor.doc;
    if (!doc.can("layers")) return noLayers();
    const frames = t.frames ?? [t.frameId];
    if (frames.some((f) => !doc.frame(f))) return no("stale", "The frame this result was for was deleted.", "frameGone");
    const list = "data" in r ? [r] : r;
    const writes = frames.flatMap((frameId, i) => {
      const w = list[i] && writeFor(editor, list[i], t.x, t.y);
      return w ? [{ frameId, ...w }] : [];
    });
    if (!writes.length) return empty();
    const at = doc.layer(t.layerId) ? doc.layerIndex(t.layerId) + 1 : doc.layers.length;
    const name = uniqueName(editor, t.name ?? t.label);
    let layerId = "";
    doc.history.group(t.label, () => {
      layerId = doc.addLayer(name, at).id;
      doc.writeCels(writes.map((w) => ({ layerId, ...w })), { label: t.label, origin: "user" });
    }, { origin: "user" });
    editor.activeLayerId = layerId;
    editor.events.emit("state", undefined);
    return { ok: true, layerId, frameIds: writes.map((w) => w.frameId), label: t.label };
  });
}

/**
 * Why the CAPTURED cel may not be painted (a brush stroke's checks, for that cel rather than
 * the active one), or null. Emits nothing, so the caller reports the reason exactly once.
 */
function paintRefusal(editor: Editor, layerId: string, frameId: string): AiCommitResult | null {
  const r: (Keyed & { message: string }) | null | undefined = editor.paintRefusal(layerId, frameId);
  return r?.message ? no("policy", r.message, r.key, r.vars) : null;
}

/**
 * Writes the result onto the CURRENT pixels of the captured cel, through the
 * mask when given (else over the whole raster), as one CelEdit.
 */
export function commitReplace(editor: Editor, t: CommitTarget, r: AiRaster, mask?: AiMask): AiCommitResult {
  return guarded(editor, () => {
    const pending = settle(editor);
    if (pending) return pending;
    const doc = editor.doc;
    if (!doc.frame(t.frameId)) return no("stale", "The frame this result was for was deleted.", "frameGone");
    if (!doc.layer(t.layerId)) return no("stale", "The layer this result was for was deleted. Keep it as a new layer instead.", "layerGoneKeepNew");
    const refused = paintRefusal(editor, t.layerId, t.frameId);
    if (refused) return refused;
    const src = pixels(r);
    const e = doc.beginEdit(t.layerId, t.frameId, t.label);
    const dst = e.buffer.data;
    let x0 = Math.max(0, t.x);
    let y0 = Math.max(0, t.y);
    let x1 = Math.min(doc.width, t.x + r.width);
    let y1 = Math.min(doc.height, t.y + r.height);
    const c = t.clear;
    if (c) {
      for (let y = Math.max(0, c.y); y < Math.min(doc.height, c.y + c.height); y++) dst.fill(0, y * doc.width + Math.max(0, c.x), y * doc.width + Math.min(doc.width, c.x + c.width));
    }
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y - t.y) * r.width + (x - t.x);
        if (!mask || mask.data[i]) dst[y * doc.width + x] = src[i]!;
      }
    }
    if (c) {
      x0 = Math.max(0, Math.min(x0, c.x));
      y0 = Math.max(0, Math.min(y0, c.y));
      x1 = Math.min(doc.width, Math.max(x1, c.x + c.width));
      y1 = Math.min(doc.height, Math.max(y1, c.y + c.height));
    }
    e.touch({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    let said: (Keyed & { message: string }) | undefined;
    const offR = editor.events.on("refused", (x) => void (said ??= x.message ? x : undefined));
    const changed = e.commit();
    offR();
    if (e.commitRefused) return said ? no("policy", said.message, said.key, said.vars) : no("policy", "The app did not allow this change.", "appRefused");
    if (!changed) return noChanges();
    return { ok: true, layerId: t.layerId, frameIds: [t.frameId], label: t.label };
  });
}

/**
 * Commits an ordered frame sequence in one undo step. `into` = the captured
 * frame ids to overwrite (action input "frames"); otherwise new frames are
 * appended after the last frame (never interleaved into an animation), or with
 * `after` inserted right after the captured frame (insert "between"), each a
 * copy of the captured frame (`blank`: empty, when the result already shows the
 * whole picture) with the result in the captured layer. Inside the mask only,
 * when one is given.
 */
export function commitFrames(editor: Editor, t: CommitTarget, rasters: readonly AiRaster[], opts: { into?: readonly string[]; after?: boolean; mask?: AiMask; blank?: boolean } = {}): AiCommitResult {
  return guarded(editor, () => {
    const pending = settle(editor);
    if (pending) return pending;
    const doc = editor.doc;
    if (!rasters.length) return empty();
    if (!doc.layer(t.layerId)) return no("stale", "The layer this result was for was deleted.", "layerGone");
    if (opts.into ? opts.into.some((id) => !doc.frame(id)) : !doc.frame(t.frameId)) {
      return no("stale", "A frame this result was for was deleted.", "aFrameGone");
    }
    if (!opts.into && !doc.can("frames")) return no("policy", "This app doesn't allow new frames here.", "noNewFrames");
    // The result is painted into the captured layer, so a locked or hidden layer refuses it like a brush.
    const refused = paintRefusal(editor, t.layerId, t.frameId);
    if (refused) return refused;
    const r0 = rasters[0]!;
    const x = Math.max(0, t.x);
    const y = Math.max(0, t.y);
    const width = Math.min(doc.width, t.x + r0.width) - x;
    const height = Math.min(doc.height, t.y + r0.height) - y;
    const rect = { x, y, w: width, h: height };
    const write = (frameId: string, r: AiRaster) => {
      const cur = new Uint32Array(doc.readRect(t.layerId, frameId, rect, { committed: true }).buffer);
      const src = pixels(r);
      let changed = false;
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          const i = (y + row - t.y) * r.width + (x + col - t.x);
          if ((!opts.mask || opts.mask.data[i]) && cur[row * width + col] !== src[i]) cur[row * width + col] = src[i]!, changed = true;
        }
      }
      return { changed, cel: { layerId: t.layerId, frameId, x, y, width, height, data: new Uint8ClampedArray(cur.buffer) } };
    };
    let frameIds: string[] = [];
    if (opts.into) {
      // Only the frames whose pixels change are written and reported.
      const writes = opts.into.slice(0, rasters.length).map((id, i) => write(id, rasters[i]!)).filter((w) => w.changed);
      if (!writes.length) return noChanges();
      frameIds = writes.map((w) => w.cel.frameId);
      doc.writeCels(writes.map((w) => w.cel), { label: t.label, origin: "user" });
    } else {
      const at = opts.after ? doc.frameIndex(t.frameId) : doc.frames.length - 1;
      doc.history.group(t.label, () => {
        frameIds = rasters.map((_, i) => doc.addFrame(at + i, opts.blank ? undefined : t.frameId).id);
        doc.writeCels(frameIds.map((id, i) => write(id, rasters[i]!).cel), { label: t.label, origin: "user" });
      }, { origin: "user" });
      editor.setActiveFrame(frameIds[0]!);
    }
    editor.events.emit("state", undefined);
    return { ok: true, layerId: t.layerId, frameIds, label: t.label };
  });
}
