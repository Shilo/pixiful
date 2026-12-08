/**
 * File operations: new, open, adopt, export, save, project download and the clipboard.
 */
import type { ExportOptions, ImageSource, SaveResult } from "../types.js";
import { PixelDocument, deserializeProject, parsePaletteText, projectToBlob, spritesheet, flattenFrame, PROJECT_EXTENSION, PROJECT_FILE_NAME, PROJECT_FILE_TYPE, PROJECT_MIME, LEGACY_PROJECT_EXTENSIONS, titleFromFileName, type Color } from "../core/index.js";
import { ownedSnapshot } from "../core/project-owned.js";
import { decodeImage, encodePng, downloadBlob, copyImageToClipboard, imageFromClipboardEvent, pickFile, sanitizeFilename } from "../io/browser.js";
import { ASEPRITE_ACCEPT, asepriteBytes, isAsepriteBlob, isAsepriteName, isAsepriteUrl, openAseprite, saveAseprite } from "../io/formats.js";
import { ANIMATE_PANEL } from "./panels.js";
import { maxExportScale } from "./workspace-shared.js";
import * as Dialogs from "./dialogs.js";
import type { Workspace } from "./workspace.js";
import * as HostTools from "./host-tools.js";
import { mod } from "./dom.js";

export function newDocument(ws: Workspace, width: number, height: number, background?: Color): void {
  ws.editor.doc.requireCapability("replaceDocument");
  ws.openGeneration++;
  const doc = new PixelDocument({ width, height, palette: ws.editor.doc.palette, background, history: ws.historyOptions });
  ws.title = "Untitled";
  ws.setPanelEnabled(ANIMATE_PANEL.id, false, false);
  ws.framesDismissed = false;
  ws.editor.setDocument(doc);
}

export async function openFromPicker(ws: Workspace): Promise<void> {
  if (!ws.allowed("replaceDocument")) return; // checked before the file chooser opens
  const file = await pickFile(`image/png,image/gif,image/jpeg,image/webp,${PROJECT_EXTENSION},${LEGACY_PROJECT_EXTENSIONS.join(",")},application/json,.json,${ASEPRITE_ACCEPT}`);
  if (file) await openFile(ws, file);
}

export async function openFile(ws: Workspace, file: File): Promise<void> {
  if (!ws.editor.doc.can("replaceDocument")) {
    try {
      ws.editor.doc.requireCapability("replaceDocument");
    } catch {
      /* shown as a notice through the refusal event */
    }
    return;
  }
  if (!(await Dialogs.confirmDiscard(ws))) return;
  try {
    await open(ws, file);
    ws.title = titleFromFileName(file.name);
    ws.queueRender();
  } catch (e) {
    ws.notify(e instanceof Error ? e.message : "This file could not be opened.", "error");
  }
}

/**
 * Opens an image or project; replaces the current document. When opens
 * overlap, only the most recent request is applied.
 */
export async function open(ws: Workspace, source: ImageSource | { project: unknown }): Promise<void> {
  ws.editor.doc.requireCapability("replaceDocument");
  const gen = ++ws.openGeneration;
  const apply = (doc: PixelDocument) => {
    if (gen !== ws.openGeneration) return; // superseded by a newer open or a host load
    ws.editor.doc.requireCapability("replaceDocument"); // the policy may have changed while loading
    setDoc(ws, doc);
  };
  const history = ws.historyOptions;
  if (source && typeof source === "object" && "project" in source) {
    const p = source.project;
    apply(await deserializeProject(typeof p === "string" ? p : p instanceof Blob ? await p.text() : (p as never), { history }));
    return;
  }
  if (source instanceof Blob && (source.type === PROJECT_MIME || source.type === PROJECT_FILE_TYPE || (source instanceof File && (PROJECT_FILE_NAME.test(source.name) || /\.json$/i.test(source.name))))) {
    apply(await deserializeProject(await source.text(), { history }));
    return;
  }
  // A blob: or data: URL names no file type: its bytes tell.
  if ((typeof source === "string" || source instanceof URL) && /^(blob|data):/i.test(String(source))) {
    const blob = await fetch(String(source)).then((r) => r.blob(), () => null);
    if (blob && (await isAsepriteBlob(blob))) source = blob;
  }
  // Aseprite sprites keep their layers, frames and timing; the codec loads only for them.
  if ((source instanceof File && isAsepriteName(source.name)) || (source instanceof Blob && await isAsepriteBlob(source)) || ((typeof source === "string" || source instanceof URL) && isAsepriteUrl(source))) {
    const bytes = await asepriteBytes(source as Blob | string | URL);
    if (gen !== ws.openGeneration) return;
    apply(await openAseprite(bytes, { history }));
    return;
  }
  const buf = await decodeImage(source as ImageSource);
  if (gen !== ws.openGeneration) return;
  const doc = new PixelDocument({ width: buf.width, height: buf.height, palette: ws.editor.doc.palette, history });
  doc.layers[0]!.name = "Image";
  doc.cel(doc.layers[0]!.id, doc.frames[0]!.id).data.set(buf.data);
  apply(doc);
}

/** Re-attaches a document kept across an element disconnect. */
export function adoptDocument(ws: Workspace, doc: PixelDocument, title: string): void {
  ws.openGeneration++; // any open still loading must not replace this document
  ws.title = title;
  setDoc(ws, doc);
}

export function setDoc(ws: Workspace, doc: PixelDocument): void {
  ws.setPanelEnabled(ANIMATE_PANEL.id, false, false);
  ws.framesDismissed = false;
  ws.editor.setDocument(doc);
}

export async function loadPalette(ws: Workspace): Promise<void> {
  if (!ws.allowed("palette")) return; // checked before the file chooser opens
  const file = await pickFile(".hex,.gpl,.txt,text/plain");
  if (!file) return;
  const colors = parsePaletteText(await file.text());
  if (!colors.length) return ws.notify("That file has no colors we can read. Try a .hex or .gpl palette file.", "error");
  ws.editor.doc.setPalette(colors, "Load palette");
  ws.notify(`Loaded ${colors.length} colors`);
}

export async function exportImage(ws: Workspace, opts: ExportOptions = {}, source?: PixelDocument, frameId?: string): Promise<Blob> {
  // Reads the committed document: a floating paste is neither placed nor included.
  const doc = source ?? ws.editor.doc;
  // Validate before allocating anything.
  const format = opts.format ?? "png";
  if (format === "aseprite") {
    if ((opts.scale ?? 1) !== 1 || opts.frame !== undefined || opts.columns !== undefined) throw new RangeError("An Aseprite file keeps every frame at its own size: scale, frame and columns do not apply.");
    // A frozen copy: encoding awaits compression while the user may keep drawing.
    return source ? saveAseprite(source) : withSnapshot(ws, saveAseprite);
  }
  if (format !== "png" && format !== "gif" && format !== "spritesheet") throw new TypeError(`Unknown export format "${String(format)}". Use "png", "gif", "spritesheet" or "aseprite".`);
  const rawScale = opts.scale ?? 1;
  if (!Number.isInteger(rawScale) || rawScale < 1) throw new RangeError("Export scale must be a whole number of 1 or more.");
  if (opts.columns !== undefined && (!Number.isInteger(opts.columns) || opts.columns < 1 || opts.columns > doc.frames.length)) {
    throw new RangeError(`Sprite sheet columns must be a whole number from 1 to ${doc.frames.length}.`);
  }
  if (opts.frame !== undefined && (!Number.isInteger(opts.frame) || opts.frame < 0 || opts.frame >= doc.frames.length)) {
    throw new RangeError(`Frame must be a whole number from 0 to ${doc.frames.length - 1}.`);
  }
  const scale = rawScale;
  const max = maxExportScale(doc, format, opts.columns);
  if (scale > max) throw new RangeError(`That export would be too large for the browser. The largest scale for this ${format === "gif" ? "animation" : "image"} is ${max}×.`);
  if (format === "gif") {
    // Loaded on first GIF export only: keeps the encoder and its worker out of the editor chunk.
    const { encodeDocumentGif } = await import("../io/gif-encode.js");
    return encodeDocumentGif(doc, scale, opts.signal);
  }
  if (format === "spritesheet") return encodePng(spritesheet(doc, { scale, columns: opts.columns }).image);
  const frame = opts.frame !== undefined ? doc.frames[opts.frame] : doc.frame(frameId ?? ws.editor.activeFrameId);
  if (!frame) throw new RangeError("No such frame");
  return encodePng(flattenFrame(doc, frame.id, scale));
}

export async function projectBlob(ws: Workspace, source?: PixelDocument): Promise<Blob> {
  // Serialises a frozen copy, so autosave and host reads never place a
  // floating paste and never mix revisions while compression awaits.
  return source ? projectToBlob(source) : withSnapshot(ws, projectToBlob);
}

/**
 * Runs one encoder on a copy-on-write snapshot of the committed document and releases it when the
 * encoder is done: a dropped snapshot would otherwise make the next write to each cel copy it.
 */
async function withSnapshot<T>(ws: Workspace, encode: (snap: PixelDocument) => Promise<T>): Promise<T> {
  const snap = ownedSnapshot(ws.editor.doc._sharedSnapshot({ committed: true }));
  try {
    return await encode(snap);
  } finally {
    snap._releaseShared();
  }
}

export async function downloadProject(ws: Workspace): Promise<void> {
  if (!ws.allowed("export")) return;
  ws.editor.commitFloating();
  const doc = ws.editor.doc;
  const revision = doc.history.revision;
  downloadBlob(await projectBlob(ws), `${sanitizeFilename(ws.title)}${PROJECT_EXTENSION}`);
  // A project file never holds host draft records or keys, so it never marks a host session saved.
  if (!ws.opts.onSave && !doc.host && ws.editor.doc === doc) ws.editor.markSaved(revision);
}

/**
 * Builds the save payload from one frozen copy of the document, so every
 * format describes the same revision even if the user keeps drawing.
 */
export async function buildSaveResult(ws: Workspace): Promise<{ result: SaveResult; revision: number; doc: PixelDocument }> {
  ws.editor.commitFloating();
  const doc = ws.editor.doc;
  const revision = doc.history.revision;
  // Committed pixels only: a stroke still in progress is not part of `revision`, so it must not be in the file.
  // Copy-on-write; kept (not released) while the result's gif() and aseprite() may still read it.
  const snap = ownedSnapshot(ws.editor.doc._sharedSnapshot({ committed: true }));
  const frameId = ws.editor.activeFrameId;
  const [png, project] = await Promise.all([exportImage(ws, { format: "png" }, snap, frameId), projectBlob(ws, snap)]);
  const result: SaveResult = {
    png,
    project,
    // Encoded only if the host asks for it.
    gif: snap.frames.length > 1 ? () => exportImage(ws, { format: "gif" }, snap) : null,
    aseprite: () => exportImage(ws, { format: "aseprite" }, snap),
    width: snap.width,
    height: snap.height,
    frames: snap.frames.length,
    layers: snap.layers.length,
    title: ws.title,
  };
  return { result, revision, doc };
}

export async function save(ws: Workspace): Promise<boolean> {
  if (ws.saving) return false;
  if (ws.editor.doc.host) {
    // Host session: the host owns saving. Settle a floating paste at this gesture boundary,
    // then ask the host (controller event "save-requested"); nothing is downloaded or marked saved here.
    // While the host reports a save in progress, a second request is not sent.
    if (ws.hostSaveStatus === "saving") {
      ws.announce("Already saving");
      return false;
    }
    // A floating block that would clip is never saved clipped, nor silently put back: the user
    // places or cancels it first.
    if (ws.editor.floatingOverhangs) {
      ws.editor.events.emit("refused", { code: "clipped", message: "Place the selection inside the piece, or press Escape to cancel it, then save." });
      return false;
    }
    if (!ws.editor.commitFloating()) return false;
    ws.editor.events.emit("saverequest", undefined);
    return false;
  }
  // Synchronous, inside the user's gesture: lets a host open a native save
  // picker before transient user activation expires.
  ws.opts.onSaveStart?.();
  if (!ws.opts.onSave) {
    await downloadProject(ws);
    return true;
  }
  ws.saving = true;
  const btn = ws.els.saveBtn;
  if (btn) {
    btn.disabled = true;
    ws.els.saveText.textContent = "Saving…";
    ws.els.saveCompactText.hidden = true;
    btn.setAttribute("aria-label", "Saving…");
  }
  try {
    const { result, revision, doc } = await buildSaveResult(ws);
    await ws.opts.onSave(result);
    // Only the saved document's saved revision becomes clean.
    if (ws.editor.doc === doc) ws.editor.markSaved(revision);
    ws.notify("Saved");
    return true;
  } catch (e) {
    ws.notify(`Could not save. Try again. ${e instanceof Error ? e.message : String(e)}`, "error");
    return false;
  } finally {
    ws.saving = false;
    HostTools.renderSaveButton(ws);
  }
}

export async function copy(ws: Workspace): Promise<void> {
  const buf = ws.editor.copy();
  if (buf) {
    // The editor clipboard is ready now. A delayed system write must not replace a newer notice.
    const { doc, activeFrameId, floating, selection } = ws.editor;
    ws.notify(floating ? "Copied floating pixels" : selection ? "Copied selection"
      : doc.frames.length > 1 ? `Copied layer, frame ${doc.frameIndex(activeFrameId) + 1}` : "Copied layer");
    await copyImageToClipboard(buf);
  }
}

export async function cut(ws: Workspace): Promise<void> {
  const buf = ws.editor.cut();
  if (buf) await copyImageToClipboard(buf);
}

export async function onPaste(ws: Workspace, ev: ClipboardEvent): Promise<void> {
  const t = ev.composedPath()[0] as HTMLElement | undefined;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
  ev.preventDefault();
  await pasteImage(ws, imageFromClipboardEvent(ev));
}

/**
 * Edit → Paste: reads an image from the system clipboard where the browser allows it, else pastes
 * the editor's own clipboard (what ⌘/Ctrl+V does when the clipboard holds no image).
 */
export async function pasteFromClipboard(ws: Workspace): Promise<void> {
  let image: Blob | null = null;
  let denied = false;
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => t.startsWith("image/"));
      if (type) {
        image = await item.getType(type);
        break;
      }
    }
  } catch {
    denied = true;
  }
  if (!image && !ws.editor.hasClipboard) {
    ws.notify(denied ? `Press ${mod}V to paste.` : "The clipboard has no image to paste.");
    return;
  }
  await pasteImage(ws, image);
}

async function pasteImage(ws: Workspace, file: Blob | null): Promise<void> {
  try {
    if (file) {
      const buf = await decodeImage(file);
      ws.editor.paste(buf, ws.editor.doc.host ? undefined : { x: 0, y: 0 });
      if (buf.width > ws.editor.doc.width || buf.height > ws.editor.doc.height) {
        ws.notify(`The ${buf.width} × ${buf.height} image extends past the canvas. Placing it trims the edges.`);
      }
    } else {
      ws.editor.paste();
    }
  } catch (e) {
    ws.notify(e instanceof Error ? e.message : "Could not paste.", "error");
  }
}
