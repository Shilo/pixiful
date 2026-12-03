/**
 * Standalone app: the same <pixiful-editor> a host app embeds, full-window,
 * with local recovery (IndexedDB) and file-based save.
 */
import { definePixelEditor, type PixelEditorElement, type SaveResult } from "../src/index.js";
import { clearAutosave, loadAutosave, loadPrevious, storeAutosave, swapWithPrevious, type Autosave } from "./autosave.js";
import { appVersion, startOfflineApp } from "./pwa.js";

type SaveFileHandle = { createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }>; name: string };
type SavePicker = (opts: unknown) => Promise<SaveFileHandle>;

const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Everything tied to one document: its file handle and its recovery identity. */
let session = { id: newId(), handle: null as SaveFileHandle | null, pendingHandle: null as Promise<SaveFileHandle | null> | null };

function fileName(title: string): string {
  return `${title.replace(/[\\/:*?"<>|]+/g, "-") || "untitled"}.pxproj`;
}

async function start(): Promise<void> {
  definePixelEditor();
  const el = document.createElement("pixiful-editor") as PixelEditorElement;
  el.setAttribute("theme", "auto");
  el.setAttribute("safe-area", "");
  const saved = await loadAutosave().catch(() => null);
  if (saved) session.id = saved.docId;
  /** The drawing replaced when another one was started or opened (offered in the Document menu). */
  let previous: Autosave | null = await loadPrevious().catch(() => null);
  const refreshPrevious = async () => {
    previous = await loadPrevious().catch(() => null);
  };

  // ---------------------------------------------------------------- recovery writer
  let timer = 0;
  let writing: Promise<void> | null = null;
  let queued = false;
  let recoveryOk = true;
  /** Counts edits; recovery records and saves are tagged with it. */
  let editSeq = saved?.seq ?? 0; // continue the recovered record's sequence
  /** Everything one save needs, captured when it starts (the document may be replaced meanwhile). */
  type SaveContext = { session: typeof session; seq: number };
  let saveCtx: SaveContext | null = null;
  /** An update is backing up or reloading: the recovery record must stay exactly as confirmed. */
  let updateLock = false;
  const writeRecovery = async () => {
    if (writing) {
      queued = true;
      return writing;
    }
    const id = session.id;
    writing = (async () => {
      // Yield first: a write that ends without awaiting (nothing dirty yet, e.g. right after New) would
      // otherwise run its finally before this assignment, leave `writing` set to a settled promise and
      // queue every later write forever, so recovery silently stopped for the rest of the session.
      await null;
      try {
        if (!el.dirty) return;
        const seq = editSeq;
        const project = await (await el.getProject()).text();
        if (id !== session.id) return; // document replaced meanwhile: stale write
        await storeAutosave({ docId: id, title: el.info?.title ?? "Untitled", project, savedAt: Date.now(), seq });
        void refreshPrevious(); // storing may have moved another drawing into "previous"
        if (!recoveryOk) el.dispatchEvent(new CustomEvent("recovery", { detail: { ok: true } }));
        recoveryOk = true;
      } catch {
        if (recoveryOk) alertRecovery();
        recoveryOk = false;
      } finally {
        writing = null;
        if (queued) {
          queued = false;
          void writeRecovery();
        }
      }
    })();
    return writing;
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void writeRecovery(), 250);
  };
  const alertRecovery = () => {
    const bar = document.createElement("div");
    bar.className = "recovery-warning";
    bar.setAttribute("role", "alert");
    bar.textContent = "Local recovery is unavailable in this browser. Save your work with ⌘S / Ctrl+S.";
    document.body.append(bar);
    setTimeout(() => bar.remove(), 8000);
  };

  // ---------------------------------------------------------------- save
  const saveToDisk = async (result: SaveResult, s: typeof session): Promise<void> => {
    const name = fileName(result.title);
    if (picker) {
      // The picker was requested synchronously in onSaveStart, inside the click.
      const handle = s.handle ?? (await s.pendingHandle);
      s.pendingHandle = null;
      if (!handle) throw new Error("Save cancelled");
      s.handle = handle;
      const w = await handle.createWritable();
      await w.write(result.project);
      await w.close();
      return;
    }
    const url = URL.createObjectURL(result.project);
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  el.options = {
    title: saved?.title ?? "Untitled",
    project: saved?.project,
    saveLabel: "Save project", // a file you can open again later; Export makes the picture
    saveButton: false, // recovery protects work; ⌘S / the Document menu save; Export is the primary action
    projectDownload: false, // Save already writes the project file
    onSaveStart: () => {
      // The snapshot about to be saved includes at least these edits, of this session.
      saveCtx = { session, seq: editSeq };
      if (picker && !session.handle && !session.pendingHandle) {
        session.pendingHandle = picker({
          suggestedName: fileName(el.info?.title ?? "Untitled"),
          types: [{ description: "Pixiful project", accept: { "application/json": [".pxproj"] } }],
        }).catch(() => null);
      }
    },
    onSave: async (result) => {
      const ctx = saveCtx ?? { session, seq: editSeq };
      saveCtx = null;
      await saveToDisk(result, ctx.session);
      // A save finishing during an update keeps the backup the reload will restore.
      if (!updateLock) await clearAutosave(ctx.session.id, ctx.seq).catch(() => {});
      // Edits made during the save keep their recovery record fresh.
      if (ctx.session === session && editSeq > ctx.seq) schedule();
    },
    onChange: () => {
      editSeq++;
      schedule();
    },
    // "Recover the previous drawing": swaps it with the current one, so it can be swapped back the same way.
    documentMenuItems: () => [
      ...(previous ? [{ label: `Recover previous drawing (“${previous.title}”)`, run: () => recoverPrevious() }] : []),
      { label: `Pixiful ${appVersion}`, disabled: true, run: () => {} },
    ],
  };
  const recoverPrevious = async (): Promise<void> => {
    clearTimeout(timer);
    await writeRecovery(); // the current drawing's latest edits are safe in recovery first
    const rec = await swapWithPrevious();
    if (!rec) return;
    await el.loadProject(rec.project);
    el.setAttribute("name", rec.title);
    // Continue the recovered drawing's own recovery record (set after documentchange gave a new id).
    session = { id: rec.docId, handle: null, pendingHandle: null };
    editSeq = rec.seq;
    await refreshPrevious();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void writeRecovery();
  });
  // The app owns the page landmark; embedders own theirs.
  const main = document.createElement("main");
  main.style.display = "contents";
  main.append(el);
  document.body.prepend(main);
  await el.ready.catch(() => {});
  // A new or opened document is a new session: never save B over A's file.
  // (Subscribed after the initial load, so restoring recovery keeps its identity.)
  el.addEventListener("documentchange", () => {
    session = { id: newId(), handle: null, pendingHandle: null };
    editSeq = 0;
    schedule();
  });
  // The browser tab names the drawing (and marks unsaved work), like a document window.
  const syncTabTitle = () => {
    const title = el.info?.title ?? "Untitled";
    document.title = `${el.dirty ? "• " : ""}${title} · Pixiful`;
  };
  for (const type of ["documentchange", "dirtychange"]) el.addEventListener(type, () => setTimeout(syncTabTitle));
  el.addEventListener("pixiful-title", syncTabTitle);
  syncTabTitle();
  document.body.classList.add("ready");
  el.focus();
  let releasing = false;
  window.addEventListener("beforeunload", (e) => {
    if (el.dirty && !releasing) e.preventDefault();
  });
  void startOfflineApp({
    // Applying an update reloads the page. The drawing is stored even when it was saved to a file,
    // so it reopens on the canvas, and the reload happens only once the stored copy reads back intact.
    backup: async () => {
      // Stop input first: no edit can land between the snapshot and the reload.
      el.inert = true;
      updateLock = true;
      const retry = "Save your work (Ctrl+S), then update.";
      clearTimeout(timer);
      while (writing) await writing;
      try {
        const id = session.id;
        const seq = editSeq;
        const project = await (await el.getProject()).text();
        if (id !== session.id || seq !== editSeq) return { ok: false, reason: "The drawing changed during the backup. Try again." };
        await storeAutosave({ docId: id, title: el.info?.title ?? "Untitled", project, savedAt: Date.now(), seq });
        // Read it back: only a record that matches byte for byte counts as a backup.
        const stored = await loadAutosave();
        const intact = stored?.docId === id && stored.seq === seq && stored.project === project;
        return intact ? { ok: true } : { ok: false, reason: `Couldn’t confirm a backup of your drawing. ${retry}` };
      } catch {
        return { ok: false, reason: `Couldn’t back up your drawing. ${retry}` };
      }
    },
    unlock: () => {
      el.inert = false;
      updateLock = false;
    },
    release: () => {
      releasing = true;
    },
  });
}

void start();
