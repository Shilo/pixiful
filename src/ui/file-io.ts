/**
 * File operations: new, open, adopt, export, save, project download and the clipboard.
 */
import type { ExportOptions, ImageSource, SaveResult } from "../types.js";
import { PixelDocument, deserializeProject, parsePaletteText, projectToBlob, spritesheet, flattenFrame, PROJECT_EXTENSION, PROJECT_FILE_NAME, PROJECT_FILE_TYPE, PROJECT_MIME, LEGACY_PROJECT_EXTENSIONS, titleFromFileName, type Color, type PixelBuffer } from "../core/index.js";
import { ownedSnapshot } from "../core/project-owned.js";
import { decodeImage, encodePng, downloadBlob, copyImageToClipboard, pickFile, sanitizeFilename, MAX_IMPORT_BYTES } from "../io/browser.js";
import { transferFiles, transferLinks } from "../io/image-transfer.js";
import { ASEPRITE_ACCEPT, asepriteBytes, isAsepriteBlob, isAsepriteName, isAsepriteUrl, openAseprite, saveAseprite } from "../io/formats.js";
import { ANIMATE_PANEL } from "./panels.js";
import { maxExportScale } from "./workspace-shared.js";
import * as Dialogs from "./dialogs.js";
import type { Workspace } from "./workspace.js";
import * as SaveButton from "./save-button.js";
import { h, mod } from "./dom.js";
import { keyed } from "../index.js";
import { standaloneRecovery } from "./standalone-file-open.js";

export function newDocument(ws: Workspace, width: number, height: number, background?: Color): void {
  ws.editor.doc.requireCapability("replaceDocument");
  ws.openGeneration++;
  const doc = new PixelDocument({ width, height, palette: ws.editor.doc.palette, background, history: ws.historyOptions });
  ws.title = "Untitled";
  ws.setPanelEnabled(ANIMATE_PANEL.id, false, false);
  ws.framesDismissed = false;
  ws.editor.setDocument(doc);
  ws.blankCanvas = "new";
}

export async function openFromPicker(ws: Workspace): Promise<void> {
  if (!ws.allowed("replaceDocument")) return; // checked before the file chooser opens
  const current = standaloneRecovery.has(ws.root.host) ? captureTarget(ws) : undefined;
  const file = await pickFile(`image/png,image/gif,image/jpeg,image/webp,${PROJECT_EXTENSION},${LEGACY_PROJECT_EXTENSIONS.join(",")},application/json,.json,${ASEPRITE_ACCEPT}`);
  if (!file) return;
  if (current && !current()) { ws.notify(ws.t("file.openFailed"), "error"); return; }
  await openFile(ws, () => file);
}

export async function openFile(
  ws: Workspace,
  read: () => File | Promise<File>,
  native?: { onOpened(file: File): void; latest(): boolean },
): Promise<boolean | "deferred" | undefined> {
  if (ws.transientDialogs.size) return native ? "deferred" : undefined;
  if (!ws.allowed("replaceDocument")) return false;
  const current = importTarget(ws);
  const latest = () => current() && (!native || native.latest());
  const standalone = standaloneRecovery.get(ws.root.host);
  if (!native) standalone?.supersedeLaunch();
  try {
    const file = await read();
    if (!latest()) return;
    const doc = await readDocument(ws, file, latest);
    if (!doc || !latest()) return;
    if (ws.transientDialogs.size) return native ? "deferred" : undefined;
    if (standalone) {
      const asks = ws.editor.dirty;
      if (!(await Dialogs.confirmDiscard(ws, () => standalone.nativeConfirmation(ws.shownName)))) return false;
      try {
        return await replacePrepared(ws, asks ? current : latest, doc, titleFromFileName(file.name),
          () => native?.onOpened(file), undefined, asks ? undefined : native?.latest);
      } catch (error) {
        if (!ws.destroyed) ws.notify(ws.say(error), "error");
        return false;
      }
    }
    if (!(await Dialogs.confirmDiscard(ws))) return false;
    if (!current()) return;
    if (!ws.allowed("replaceDocument")) return false;
    ws.openGeneration++;
    ws.setTitle(titleFromFileName(file.name));
    setDoc(ws, doc);
    native?.onOpened(file);
    return true;
  } catch (e) {
    if (!latest()) return;
    ws.notify(e instanceof Error ? ws.say(e) : ws.t("file.openFailed"), "error");
    return false;
  }
}

export async function createDrawing(ws: Workspace, width: number, height: number, background?: Color): Promise<boolean> {
  const standalone = standaloneRecovery.get(ws.root.host);
  if (!standalone) {
    if (!(await Dialogs.confirmDiscard(ws))) return false;
    newDocument(ws, width, height, background);
    return true;
  }
  standalone.supersedeLaunch();
  const doc = new PixelDocument({ width, height, palette: ws.editor.doc.palette, background, history: ws.historyOptions });
  return replacePrepared(ws, importTarget(ws), doc, "Untitled", () => { ws.blankCanvas = "new"; });
}

export async function recoverDrawing(
  ws: Workspace,
  read: () => Promise<{ project: Blob | string; title: string; dirty: boolean }>,
  onOpened: () => void,
  prepareMount?: () => Promise<void>,
  unreadable?: () => Error,
): Promise<boolean> {
  const current = importTarget(ws);
  const saved = await read();
  if (!current()) return false;
  const doc = await readDocument(ws, { project: saved.project }, current).catch((error) => { throw unreadable?.() ?? error; });
  if (!doc || !current()) return false;
  if (saved.dirty) doc.history.markUnsaved();
  return replacePrepared(ws, current, doc, saved.title, onOpened, prepareMount);
}

function replacePrepared(
  ws: Workspace, current: () => boolean, doc: PixelDocument, title: string,
  onOpened?: () => void, prepareMount?: () => Promise<void>,
  latest?: () => boolean,
): Promise<boolean> {
  return standaloneRecovery.get(ws.root.host)!.replace({
    current,
    settle: () => {
      const settled = settleStandalone(ws, current);
      return settled && (() => settled() && (!latest || latest()));
    },
    prepareMount,
    mount: () => {
      ws.openGeneration++;
      ws.setTitle(title);
      setDoc(ws, doc);
      onOpened?.();
    },
  });
}

/** A clipping refusal must leave the floating selection available to place or cancel. */
export function settleStandalone(ws: Workspace, current = importTarget(ws)): (() => boolean) | undefined {
  const ed = ws.editor;
  if (!current() || ws.saving || ed.doc.mutating || ed.hostTool !== null || ed.playing || ed.floatingOverhangs
    || !ed.doc.can("replaceDocument")) return;
  if (!ed.commitFloating()) return;
  const settled = importTarget(ws);
  return () => settled() && !ws.saving && !ed.doc.mutating && ed.hostTool === null && !ed.playing && ed.doc.can("replaceDocument");
}

/**
 * Opens an image or project; replaces the current document. When opens
 * overlap, only the most recent request is applied.
 */
export async function open(ws: Workspace, source: ImageSource | { project: unknown }, protect = false): Promise<void> {
  ws.editor.doc.requireCapability("replaceDocument");
  const standalone = protect && standaloneRecovery.get(ws.root.host);
  if (standalone) {
    standalone.supersedeLaunch();
    const current = importTarget(ws);
    const doc = await readDocument(ws, source, current);
    if (doc && current()) await replacePrepared(ws, current, doc, ws.title);
    return;
  }
  const gen = ++ws.openGeneration;
  const current = () => !ws.destroyed && gen === ws.openGeneration;
  const doc = await readDocument(ws, source, current);
  if (doc && current()) {
    ws.editor.doc.requireCapability("replaceDocument"); // the policy may have changed while loading
    setDoc(ws, doc);
  }
}

const isProjectFile = (file: File) => file.type === PROJECT_FILE_TYPE || PROJECT_FILE_NAME.test(file.name) || /\.json$/i.test(file.name);

async function readDocument(ws: Workspace, source: ImageSource | { project: unknown }, current: () => boolean): Promise<PixelDocument | undefined> {
  const history = ws.historyOptions;
  if (source && typeof source === "object" && "project" in source) {
    const p = source.project;
    return deserializeProject(typeof p === "string" ? p : p instanceof Blob ? await p.text() : (p as never), { history });
  }
  if (source instanceof Blob && (source.type === PROJECT_MIME || source.type === PROJECT_FILE_TYPE || (source instanceof File && isProjectFile(source)))) {
    return deserializeProject(await source.text(), { history });
  }
  // A blob: or data: URL names no file type: its bytes tell.
  if ((typeof source === "string" || source instanceof URL) && /^(blob|data):/i.test(String(source))) {
    const blob = await fetch(String(source)).then((r) => r.blob(), () => null);
    if (blob && (await isAsepriteBlob(blob))) source = blob;
  }
  // Aseprite sprites keep their layers, frames and timing; the codec loads only for them.
  if ((source instanceof File && isAsepriteName(source.name)) || (source instanceof Blob && await isAsepriteBlob(source)) || ((typeof source === "string" || source instanceof URL) && isAsepriteUrl(source))) {
    const bytes = await asepriteBytes(source as Blob | string | URL);
    if (current()) return openAseprite(bytes, { history });
    return undefined;
  }
  const buf = await decodeImage(source as ImageSource);
  if (current()) return imageDocument(ws, buf);
  return undefined;
}

function imageDocument(ws: Workspace, buf: PixelBuffer): PixelDocument {
  const doc = new PixelDocument({ width: buf.width, height: buf.height, palette: ws.editor.doc.palette, history: ws.historyOptions });
  doc.layers[0]!.name = "Image";
  // Every decoder returns owned storage, including the copy of a caller's ImageData.
  doc.assertBudget(buf.data.byteLength, "Drawing on this layer");
  doc._setCel(doc.layers[0]!.id, doc.frames[0]!.id, buf);
  return doc;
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
  if (!colors.length) return ws.notify(ws.t("file.paletteEmpty"), "error");
  ws.editor.doc.setPalette(colors, "Load palette");
  ws.notify(ws.t("file.paletteLoaded", { count: colors.length }));
}

export async function exportImage(ws: Workspace, opts: ExportOptions = {}, source?: PixelDocument, frameId?: string): Promise<Blob> {
  // Reads the committed document: a floating paste is neither placed nor included.
  const doc = source ?? ws.editor.doc;
  // Validate before allocating anything.
  const format = opts.format ?? "png";
  if (format === "aseprite") {
    if ((opts.scale ?? 1) !== 1 || opts.frame !== undefined || opts.columns !== undefined) throw new RangeError("An Aseprite file keeps every frame at its own size: scale, frame and columns do not apply.");
    // A frozen copy: encoding awaits compression while the user may keep drawing.
    return source ? saveAseprite(source) : withSnapshot(ws.editor.doc, saveAseprite);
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
  if (scale > max) {
    throw keyed(new RangeError(`That export would be too large for the browser. The largest scale for this ${format === "gif" ? "animation" : "image"} is ${max}×.`),
      format === "gif" ? "file.exportTooLarge.animation" : "file.exportTooLarge.image", { max });
  }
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
  return source ? projectToBlob(source) : withSnapshot(ws.editor.doc, projectToBlob);
}

/**
 * Runs one encoder on a copy-on-write snapshot of the committed document and releases it when the
 * encoder is done: a dropped snapshot would otherwise make the next write to each cel copy it.
 */
async function withSnapshot<T>(doc: PixelDocument, encode: (snap: PixelDocument) => Promise<T>): Promise<T> {
  const snap = ownedSnapshot(doc._sharedSnapshot({ committed: true }));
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
  // A coordinated save also updates the host or recovery session.
  if (!ws.opts.onSave && !doc.host && !standaloneRecovery.has(ws.root.host) && ws.editor.doc === doc) ws.editor.markSaved(revision);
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
  const snap = ownedSnapshot(doc._sharedSnapshot({ committed: true }));
  const frameId = ws.editor.activeFrameId;
  const title = ws.title;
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
    title,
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
      ws.announce(ws.t("file.alreadySaving"));
      return false;
    }
    // A floating block that would clip is never saved clipped, nor silently put back: the user
    // places or cancels it first.
    if (ws.editor.floatingOverhangs) {
      ws.editor.events.emit("refused", keyed({ code: "clipped", message: "Place the selection inside the piece, or press Escape to cancel it, then save." }, "file.saveClipped"));
      return false;
    }
    if (!ws.editor.commitFloating()) return false;
    ws.editor.events.emit("saverequest", undefined);
    return false;
  }
  const standalone = standaloneRecovery.get(ws.root.host);
  if (standalone) {
    const blocked = standalone.saveBlocked();
    if (blocked) { ws.notify(blocked); return false; }
    if (ws.editor.floatingOverhangs) { ws.notify(ws.t("file.saveClipped")); return false; }
    if (!ws.editor.commitFloating()) return false;
  }
  // Embedded hosts can open a native picker inside the user's gesture.
  if (!standalone) ws.opts.onSaveStart?.();
  const onSave = ws.opts.onSave;
  if (!standalone && !onSave) {
    await downloadProject(ws);
    return true;
  }
  ws.saving = true;
  SaveButton.renderSaveButton(ws);
  try {
    if (standalone) {
      const { doc } = ws.editor;
      const revision = doc.history.revision;
      const title = ws.title;
      // Start the picker in this gesture and freeze the committed revision before awaiting it.
      const destination = standalone.startSave(title);
      const { target, blob } = await withSnapshot(doc, async (snap) => {
        const target = await destination;
        if (target instanceof Error) throw target;
        const blob = await (target.format === "aseprite" ? saveAseprite(snap) : projectToBlob(snap));
        return { target, blob };
      });
      await target.write(blob);
      if (ws.editor.doc === doc && ws.title === title) ws.editor.markSaved(revision);
    } else if (onSave) {
      const { result, revision, doc } = await buildSaveResult(ws);
      await onSave.call(ws.opts, result);
      if (ws.editor.doc === doc) ws.editor.markSaved(revision);
    }
    ws.notify(ws.t("file.saved"));
    return true;
  } catch (e) {
    ws.notify(ws.t("file.saveFailed", { reason: ws.say(e) }), "error");
    return false;
  } finally {
    ws.saving = false;
    SaveButton.renderSaveButton(ws);
    standalone?.saveFinished();
  }
}

export async function copy(ws: Workspace): Promise<void> {
  const buf = ws.editor.copy();
  if (buf) {
    // The editor clipboard is ready now. A delayed system write must not replace a newer notice.
    const { doc, activeFrameId, floating, selection } = ws.editor;
    ws.notify(floating ? ws.t("file.copied.floating") : selection ? ws.t("file.copied.selection")
      : doc.frames.length > 1 ? ws.t("file.copied.layerFrame", { number: doc.frameIndex(activeFrameId) + 1 }) : ws.t("file.copied.layer"));
    await copyImageToClipboard(buf);
  }
}

export async function cut(ws: Workspace): Promise<void> {
  const buf = ws.editor.cut();
  if (buf) await copyImageToClipboard(buf);
}

export async function onPaste(ws: Workspace, ev: ClipboardEvent): Promise<void> {
  const t = ev.composedPath()[0] as HTMLElement | undefined;
  if (ev.defaultPrevented || ws.transientDialogs.size || t?.matches("input, textarea, select") || t?.isContentEditable) return;
  const files = transferFiles(ev.clipboardData);
  if (!files.length && !ws.editor.hasClipboard) return;
  ev.preventDefault();
  ev.stopPropagation();
  if (files.length) await importFiles(ws, files, false);
  else ws.editor.paste();
}

/**
 * Edit → Paste: reads an image from the system clipboard where the browser allows it, else pastes
 * the editor's own clipboard (what ⌘/Ctrl+V does when the clipboard holds no image).
 */
export async function pasteFromClipboard(ws: Workspace): Promise<void> {
  const current = importTarget(ws);
  let image: Blob | undefined;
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
  if (!current() || ws.transientDialogs.size) return;
  if (!image && !ws.editor.hasClipboard) {
    ws.notify(denied ? ws.t("file.pastePress", { shortcut: `${mod}V` }) : ws.t("file.pasteEmpty"));
    return;
  }
  if (image) await importImage(ws, image, "", false, current);
  else ws.editor.paste();
}

export async function onDrop(ws: Workspace, transfer: DataTransfer): Promise<void> {
  if (ws.transientDialogs.size) return;
  const files = transferFiles(transfer);
  if (files.length) return importFiles(ws, files, true);
  const data = transferLinks(transfer);
  const current = importTarget(ws);
  const generation = ws.transferGeneration;
  try {
    const { droppedImageUrls, hasDroppedImageLink, droppedImageName, fetchDroppedImage } = await import("../io/discord-drop.js");
    if (!current()) return;
    const urls = droppedImageUrls(data);
    if (!urls.length) {
      if (hasDroppedImageLink(data)) ws.notify(ws.t("file.dropLinkFailed"), "error");
      return;
    }
    const url = urls.length === 1 ? urls[0] : await chooseImport(ws, urls, droppedImageName);
    if (!url || !current()) return;
    const abort = new AbortController();
    ws.dropDownload = abort;
    const timeout = setTimeout(() => abort.abort(), 30_000);
    const file = await fetchDroppedImage(url, abort.signal, MAX_IMPORT_BYTES).finally(() => {
      clearTimeout(timeout);
      if (ws.dropDownload === abort) ws.dropDownload = null;
    });
    if (current()) await importImage(ws, file, droppedImageName(url), true, current);
    else if (generation === ws.transferGeneration && !ws.destroyed && !abort.signal.aborted) {
      ws.notify(ws.t("file.dropDrawingChanged"));
    }
  } catch (e) {
    if (current()) ws.notify(e && typeof e === "object" && "key" in e ? ws.say(e) : ws.t("file.dropLinkFailed"), "error");
  }
}

function importTarget(ws: Workspace): () => boolean {
  ws.dropDownload?.abort();
  ws.transferGeneration++;
  return captureTarget(ws);
}

function captureTarget(ws: Workspace): () => boolean {
  const ed = ws.editor;
  const generation = ws.transferGeneration;
  const openGeneration = ws.openGeneration;
  const { doc, activeLayerId, activeFrameId, floating } = ed;
  const { revision } = doc.history;
  const title = ws.title;
  const x = floating?.x;
  const y = floating?.y;
  // Never apply a slow clipboard read, download or decode to a different edit target.
  return () => !ws.destroyed && generation === ws.transferGeneration && openGeneration === ws.openGeneration && doc === ed.doc
    && revision === doc.history.revision && floating === ed.floating && x === floating?.x && y === floating?.y && title === ws.title
    && activeLayerId === ed.activeLayerId && activeFrameId === ed.activeFrameId && !ed.stroking;
}

const isNativeFile = (file: File) => isProjectFile(file) || isAsepriteName(file.name);
const isImageFile = (file: File) => file.type.startsWith("image/") || /\.(png|gif|jpe?g|webp|avif|bmp|ico)$/i.test(file.name);

async function importFiles(ws: Workspace, files: File[], dropped: boolean): Promise<void> {
  const supported = files.filter((file) => isImageFile(file) || isNativeFile(file));
  if (!supported.length) {
    ws.notify(ws.t("error.image.unreadable"), "error");
    return;
  }
  const current = importTarget(ws);
  const file = files.length === 1 ? supported[0] : await chooseImport(ws, supported, (file) => file.name);
  if (!file || !current()) return;
  if (isNativeFile(file)) await openFile(ws, () => file);
  else await importImage(ws, file, !dropped && /^image\.png$/i.test(file.name) ? "" : file.name, dropped, current);
}

function chooseImport<T>(ws: Workspace, items: T[], name: (item: T) => string): Promise<T | undefined> {
  return new Promise((resolve) => {
    let choice: T | undefined;
    const select = h("select", { "aria-label": ws.l("file.importChoose") },
      ...items.map((item, index) => h("option", { value: index }, name(item) || ws.l("file.importImage"))));
    Dialogs.dialog(ws, ws.l("file.importChoose"), h("div", {}, h("p", {}, ws.l("file.importOne")), select), [
      { label: ws.l("dialog.cancel"), run: () => {} },
      { label: ws.l("file.importContinue"), primary: true, run: () => { choice = items[select.selectedIndex]; } },
    ], { focus: () => select, onClose: () => resolve(choice) });
  });
}

async function importImage(ws: Workspace, file: Blob, name: string, dropped: boolean, current: () => boolean): Promise<void> {
  try {
    const buf = await decodeImage(file);
    if (!current() || ws.transientDialogs.size) return;
    const ed = ws.editor;
    // While a host tool or playback owns the canvas, use the editor's paste refusal.
    if (ed.hostTool !== null) return;
    if (ed.playing && !dropped) return ed.paste(buf);
    const canOpen = !ed.doc.host && ed.doc.can("replaceDocument");
    const canPaste = ed.doc.can("paste");
    const oversized = buf.width > ed.doc.width || buf.height > ed.doc.height;
    const openImage = () => {
      if (!current() || !ws.allowed("replaceDocument")) return;
      const doc = imageDocument(ws, buf);
      if (ws.standaloneFeedback) doc.history.markUnsaved();
      const title = name ? titleFromFileName(name) : "Untitled";
      const standalone = standaloneRecovery.get(ws.root.host);
      if (standalone) {
        standalone.supersedeLaunch();
        return replacePrepared(ws, current, doc, title);
      }
      ws.openGeneration++;
      ws.setTitle(title);
      setDoc(ws, doc);
    };
    const paste = () => {
      if (current()) ed.paste(buf);
    };
    // A fitting paste respects the size chosen in New. An empty, untouched canvas
    // can open the image directly when the alternative would be an import dialog.
    const requiresChoice = oversized || dropped || !canPaste;
    if (canOpen && ws.canAutoOpenImage(requiresChoice)) { await openImage(); return; }
    if (canOpen && requiresChoice) {
      let placing = false;
      const discardsDrawing = ed.dirty && !standaloneRecovery.has(ws.root.host);
      const replace = discardsDrawing
        ? ws.l("file.importDiscard", { title: ws.shownName })
        : ws.l("file.importReplace");
      const size = oversized ? h("p", {}, ws.l("file.importTooBig", { width: buf.width, height: buf.height })) : null;
      Dialogs.dialog(ws, ws.l("file.importImage"), h("div", {}, size, h("p", {}, replace)), [
        { label: ws.l("dialog.cancel"), run: () => {} },
        ...(!oversized && canPaste ? [{ label: ws.l("file.importPaste"), primary: true, run: () => {
          const previous = ed.floating;
          paste();
          placing = !!ed.floating && ed.floating !== previous;
        } }] : []),
        { label: ws.l("file.importOpen"), danger: discardsDrawing, run: openImage },
      ], {
        focus: (dialog) => dialog.querySelector(".primary") ?? dialog.querySelector("button"),
        onClose: () => {
          if (placing) queueMicrotask(() => ws.els.canvas.focus({ preventScroll: true }));
        },
      });
      return;
    }
    if (oversized && !ed.doc.host && canPaste) {
      ws.notify(ws.t("file.importTooBig", { width: buf.width, height: buf.height }), "error");
      return;
    }
    paste(); // Host sessions retain their own write boundaries and clipping rules.
  } catch (e) {
    if (current()) ws.notify(e instanceof Error ? ws.say(e) : ws.t(dropped ? "file.openFailed" : "file.pasteFailed"), "error");
  }
}
