/**
 * Standalone app: the same <pixiful-editor> a host app embeds, full-window,
 * with local recovery (IndexedDB) and file-based save.
 */
import { definePixelEditor, type PixelEditorElement, type SaveResult } from "../src/index.js";
import { standaloneToastLanes, Toast, TOAST_STYLES } from "../src/ui/toast.js";
import { LEGACY_PROJECT_EXTENSIONS, PROJECT_EXTENSION, PROJECT_FILE_NAME, PROJECT_FILE_TYPE, titleFromFileName } from "../src/core/project-file.js";
import { clearAutosave, loadAutosave, loadPrevious, moveToPrevious, RecoveryConflict, storeAutosave, swapWithPrevious, type Autosave, type KnownRecord, type RecordInfo } from "./autosave.js";
import { storeRecovery } from "./recovery-writer.js";
import { applyUpdateBeforeStart, startOfflineApp } from "./pwa.js";

type SaveFileHandle = { createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }>; name: string };
type SavePicker = (opts: unknown) => Promise<SaveFileHandle>;
type InstallPrompt = Event & { prompt(): Promise<void> };
type LaunchQueue = { setConsumer(consumer: (params: { files: ReadonlyArray<FileSystemFileHandle> }) => void): void };
declare global {
  interface Window {
    /** The browser's install offer, kept by the inline script in index.html. */
    pixifulInstall?: InstallPrompt;
    /** Files opened with the installed app (File Handling API). */
    launchQueue?: LaunchQueue;
  }
}

const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const needsFileSave = (record: Autosave) => record.needsFileSave ?? record.seq > 0;

/** Everything tied to one document: its file handle and its recovery identity. */
let session = { id: newId(), handle: null as SaveFileHandle | null, pendingHandle: null as Promise<SaveFileHandle | null> | null };

type FileFormat = "pixiful" | "aseprite";
const isAsepriteFile = (name: string) => /\.(aseprite|ase)$/i.test(name);

function fileName(title: string, format: FileFormat): string {
  return `${title.replace(/[\\/:*?"<>|]+/g, "-") || "untitled"}${format === "aseprite" ? ".aseprite" : PROJECT_EXTENSION}`;
}

// The current extension comes first (pickers add it to a typed name); older .pxproj files can still be chosen and overwritten.
const PROJECT_TYPE = { description: "Pixiful project", accept: { [PROJECT_FILE_TYPE]: [PROJECT_EXTENSION, ...LEGACY_PROJECT_EXTENSIONS] } };
const ASEPRITE_TYPE = { description: "Aseprite sprite", accept: { "application/x-aseprite": [".aseprite", ".ase"] } };

/** Inputs that mean the person has started using this launch (an update reload could now interrupt them). */
const INPUTS = ["pointerdown", "keydown", "wheel", "touchstart", "drop", "paste"] as const;

const THEME_KEY = "pixiful-theme";

/** Starts with the theme last picked in View → Theme (Match system at first) and keeps the browser bar in step. */
function rememberTheme(el: HTMLElement): void {
  const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  const media = metas.map((meta) => meta.media);
  const colors = { dark: "#161618", light: "#ececf0" };
  const apply = () => {
    const theme = el.getAttribute("theme");
    const fixed = theme === "light" || theme === "dark" ? theme : null;
    metas.forEach((meta, i) => {
      meta.media = fixed ? "all" : media[i]!;
      if (fixed) meta.content = colors[fixed];
      else meta.content = /light/.test(media[i]!) ? colors.light : colors.dark;
    });
    document.documentElement.style.colorScheme = fixed ?? "";
  };
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(THEME_KEY);
  } catch {
    /* storage blocked: Match system */
  }
  el.setAttribute("theme", stored === "light" || stored === "dark" ? stored : "auto");
  apply();
  new MutationObserver(() => {
    apply();
    try {
      localStorage.setItem(THEME_KEY, el.getAttribute("theme") ?? "auto");
    } catch {
      /* not remembered */
    }
  }).observe(el, { attributes: true, attributeFilter: ["theme"] });
}

async function start(): Promise<void> {
  // A build downloaded during an earlier visit is applied before anything opens, so it costs nothing.
  if (await applyUpdateBeforeStart()) return;
  const toastSheet = new CSSStyleSheet();
  toastSheet.replaceSync(TOAST_STYLES);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, toastSheet];
  let touched = false;
  const touch = (event: Event) => {
    if (event.isTrusted) touched = true;
  };
  for (const type of INPUTS) window.addEventListener(type, touch, { capture: true, passive: true });
  definePixelEditor();
  const el = document.createElement("pixiful-editor") as PixelEditorElement;
  rememberTheme(el);
  el.setAttribute("safe-area", "");
  const saved = await loadAutosave().catch(() => null);
  /** The record this tab last stored or loaded: what the next write expects to find. */
  let lastStored: KnownRecord | null = saved;
  if (saved) session.id = saved.docId;
  /** The drawing replaced when another one was started or opened (offered in the Document menu). */
  let previous: RecordInfo | null = await loadPrevious().catch(() => null);
  /** Bumped by every change of `previous`, so a slower read never replaces a newer value. */
  let previousGen = 0;
  const refreshPrevious = async () => {
    const gen = ++previousGen;
    const record = await loadPrevious().catch(() => null);
    if (gen === previousGen) previous = record;
  };
  /**
   * The previous record with its project. An autosave that moved a drawing there reports it without
   * the project (reading it back after every write cost a full read), so it is read when needed; a
   * record that changed meanwhile is not returned.
   */
  const fullPrevious = async (info: RecordInfo): Promise<Autosave | null> => {
    if (info.project !== undefined) return info as Autosave;
    const record = await loadPrevious();
    if (!record || recoveryId(record) !== recoveryId(info) || record.title !== info.title) return null;
    if (previous === info) previous = record;
    return record;
  };

  // ---------------------------------------------------------------- recovery writer
  let timer = 0;
  let writing: Promise<void> | null = null;
  let movingPrevious: Promise<void> | undefined;
  let queued = false;
  let recoveryOk = true;
  /** Counts edits; recovery records and saves are tagged with it. */
  let editSeq = saved?.seq ?? 0; // continue the recovered record's sequence
  /** Everything one save needs, captured when it starts (the document may be replaced meanwhile). */
  type SaveContext = { session: typeof session; seq: number; format: FileFormat };
  let saveCtx: SaveContext | null = null;
  /** An update is backing up or reloading: the recovery record must stay exactly as confirmed. */
  let updateLock = false;
  let recovering = false;
  const writeRecovery = async () => {
    while (movingPrevious) await movingPrevious;
    // An update backup stores the latest edits itself; a second write meanwhile would expect the same
    // record and fail one of them as a conflict. unlock() schedules any edits the backup did not keep.
    if (recovering || updateLock) return;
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
        if (lastStored?.docId === id && lastStored.seq === seq) return;
        // The Blob goes to the recovery worker as it is: the page never builds the project text.
        const project = await el.getProject();
        if (id !== session.id) return; // document replaced meanwhile: stale write
        const record = { docId: id, title: el.info?.title ?? "Untitled", project, savedAt: Date.now(), seq, needsFileSave: true };
        const moved = await storeRecovery(record, lastStored);
        if (id === session.id) lastStored = record;
        // Storing may have moved another drawing into "previous": the write says which, so nothing is read back.
        if (moved) {
          previousGen++;
          previous = moved;
        }
        else if (moved === undefined) void refreshPrevious();
        if (!recoveryOk) el.dispatchEvent(new CustomEvent("recovery", { detail: { ok: true } }));
        recoveryOk = true;
        if (id === session.id) showRecoveryConflict(false);
      } catch (error) {
        if (id !== session.id) return;
        if (error instanceof RecoveryConflict) showRecoveryConflict(true);
        else {
          if (recoveryOk) alertRecovery();
          recoveryOk = false;
        }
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
  const recoveryAlert = new Toast(document.createElement("div"));
  recoveryAlert.element.setAttribute("role", "alert");
  recoveryAlert.element.dataset.tone = "error";
  const recoveryToast = new Toast(document.createElement("div"));
  const showMessage = (text: string) => {
    recoveryAlert.element.textContent = text;
    recoveryAlert.show(8000);
  };
  const recoveryStatus = document.createElement("div");
  recoveryStatus.className = "recovery-warning";
  recoveryStatus.setAttribute("role", "status");
  recoveryStatus.setAttribute("aria-atomic", "true");
  recoveryStatus.append(recoveryToast.element);
  const feedback = document.querySelector<HTMLElement>(".standalone-feedback")!;
  feedback.append(recoveryAlert.element, recoveryStatus);
  standaloneToastLanes.set(el, feedback);
  let peerConflict = false;
  const showRecoveryConflict = (active: boolean) => {
    if (peerConflict === active) return;
    peerConflict = active;
    if (active) {
      recoveryToast.element.textContent = "Another tab changed the recovery copy. Save your drawing to a project file, then reload Pixiful to resume local recovery.";
      recoveryToast.show();
    } else recoveryToast.hide();
  };
  const alertRecovery = () => showMessage("Local recovery is unavailable in this browser. Save your work with ⌘S / Ctrl+S.");
  const recoveryId = (record: RecordInfo) => JSON.stringify([record.docId, record.seq, record.savedAt]);
  let unreadableRecovery: string | undefined;

  // ---------------------------------------------------------------- save
  // A drawing opened from Aseprite saves back to Aseprite; the file chosen decides the format.
  const saveToDisk = async (result: SaveResult, s: typeof session, format: FileFormat): Promise<void> => {
    const name = fileName(result.title, format);
    if (picker) {
      // The picker was requested synchronously in onSaveStart, inside the click.
      const handle = s.handle ?? (await s.pendingHandle);
      s.pendingHandle = null;
      if (!handle) throw new Error("Save cancelled");
      s.handle = handle;
      // Encoded before the file is opened for writing, so a failure leaves the file as it was.
      const blob = isAsepriteFile(handle.name) ? await result.aseprite() : result.project;
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
      return;
    }
    const blob = format === "aseprite" ? await result.aseprite() : result.project;
    const url = URL.createObjectURL(blob);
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
    fullscreen: "page", // keep app notices visible; phones and tablets have no F11
    onSaveStart: () => {
      // The snapshot about to be saved includes at least these edits, of this session.
      const format = el.info?.format ?? "pixiful";
      saveCtx = { session, seq: editSeq, format };
      if (picker && !session.handle && !session.pendingHandle) {
        session.pendingHandle = picker({
          suggestedName: fileName(el.info?.title ?? "Untitled", format),
          types: format === "aseprite" ? [ASEPRITE_TYPE, PROJECT_TYPE] : [PROJECT_TYPE, ASEPRITE_TYPE],
        }).catch(() => null);
      }
    },
    onSave: async (result) => {
      const ctx = saveCtx ?? { session, seq: editSeq, format: el.info?.format ?? "pixiful" };
      saveCtx = null;
      await saveToDisk(result, ctx.session, ctx.format);
      if (ctx.session === session && editSeq === ctx.seq) showRecoveryConflict(false);
      // A save finishing during an update keeps the backup the reload will restore.
      if (!updateLock) await clearAutosave(ctx.session.id, ctx.seq, lastStored).catch(() => {});
      // Edits made during the save keep their recovery record fresh.
      if (ctx.session === session && editSeq > ctx.seq) schedule();
    },
    onChange: () => {
      editSeq++;
      schedule();
    },
    recovery: {
      list: () => previous ? [{
        id: recoveryId(previous),
        title: previous.title.trim() || "Untitled",
        savedAt: previous.savedAt,
        unavailable: recoveryId(previous) === unreadableRecovery ? "This recovery copy could not be read." : undefined,
      }] : [],
      description: "Recovering replaces the drawing on the canvas. You can switch back until you start or open another drawing.",
      preview: async (id, signal) => {
        const info = previous;
        if (!info || recoveryId(info) !== id) return null;
        const record = await fullPrevious(info);
        if (!record) return null;
        const [{ deserializeProject }, { scaleNearest }, { encodePng }] = await Promise.all([
          import("../src/core/project.js"), import("../src/core/selection.js"), import("../src/io/browser.js"),
        ]);
        signal.throwIfAborted();
        const project = await deserializeProject(record.project);
        signal.throwIfAborted();
        if (previous !== record) return null;
        const pixels = project.composite(project.frames[0]!.id);
        const scale = Math.min(1, 192 / Math.max(pixels.width, pixels.height));
        const png = await encodePng(scale === 1 ? pixels : scaleNearest(pixels,
          Math.max(1, Math.round(pixels.width * scale)), Math.max(1, Math.round(pixels.height * scale))));
        return { png, width: pixels.width, height: pixels.height };
      },
      blocked: () => updateLock || recovering ? "Wait for the current operation to finish." : undefined,
      recover: (id) => recoverPrevious(id),
    },
    // AI: the Generate tool shows at start-up once a key was checked here before (a non-secret flag).
    // Provider code and the key store load only when AI is first used.
    ai: {
      ready: (() => {
        try {
          return localStorage.getItem("pixiful:ai:ready") === "1";
        } catch {
          return false;
        }
      })(),
      load: async () => {
        const [{ pixelLab, openAi, gemini }, { appAiStorage }] = await Promise.all([import("../src/ai/index.js"), import("./ai-storage.js")]);
        return { providers: [pixelLab(), openAi(), gemini()], storage: appAiStorage };
      },
    },
    documentMenuItems: () => [
      ...(window.pixifulInstall ? [{ label: "Install Pixiful…", icon: "download" as const, section: "app" as const, run: () => install() }] : []),
    ],
  };
  const install = async (): Promise<void> => {
    const offer = window.pixifulInstall;
    window.pixifulInstall = undefined; // the browser's offer works once
    await offer?.prompt();
  };
  const recoverPrevious = async (id: string): Promise<void> => {
    const info = previous;
    if (recovering || updateLock) throw new Error("Wait for the current operation to finish.");
    if (!info || recoveryId(info) !== id)
      throw new Error("The recovery copy has changed. Choose a record again.");
    recovering = true;
    clearTimeout(timer);
    let restored = false;
    try {
      while (movingPrevious) await movingPrevious;
      await writing;
      const expected = await fullPrevious(info).catch(() => null);
      if (!expected) throw new Error("The recovery copy has changed. Choose a record again.");
      const active = session;
      const seq = editSeq;
      const stillCurrent = () => session === active && editSeq === seq && !updateLock;
      // Check the saved project before changing IndexedDB or the canvas.
      const { deserializeProject } = await import("../src/core/project.js");
      try {
        await deserializeProject(expected.project);
      } catch {
        unreadableRecovery = id;
        throw new Error("Pixiful kept the recovery copy and left your drawing unchanged.");
      }
      const project = await (await el.getProject()).text();
      const rec = await swapWithPrevious(expected, {
        docId: active.id, seq, title: el.info?.title ?? "Untitled", project, savedAt: Date.now(), needsFileSave: el.dirty,
      }, lastStored, stillCurrent);
      if (rec === "peer-change") {
        throw new Error(el.dirty
          ? "The current recovery copy has changed in another tab. Save your drawing to a project file before reloading Pixiful."
          : "The current recovery copy has changed in another tab. Reload Pixiful to see the latest work.");
      }
      if (!rec) throw new Error("The recovery copy or current drawing has changed. Try again.");
      await el.loadProject(rec.project);
      el.setAttribute("name", rec.title);
      // Continue its own recovery record after documentchange initializes a new session.
      session = { id: rec.docId, handle: null, pendingHandle: null };
      lastStored = rec;
      editSeq = rec.seq;
      if (needsFileSave(rec)) el.markUnsaved();
      restored = true;
      const recovered = rec.title.trim() ? `Recovered “${rec.title}”.` : "Recovered your previous drawing.";
      showRecoveryConflict(false);
      recoveryToast.element.textContent = `${recovered} Use Recover work to switch back.`;
      recoveryToast.show(8000);
    } finally {
      await refreshPrevious();
      recovering = false;
      if (!restored && el.dirty) schedule();
    }
  };
  // Leaving the page (switching apps on a phone, another tab, closing or freezing it) stores pending
  // edits now instead of after the debounce, which a hidden or frozen page may never reach. The
  // write starts and the page goes on: nothing here waits for it.
  const flush = () => {
    clearTimeout(timer);
    void writeRecovery(); // returns at once when the stored record is current
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
    // Another tab can replace "previous" while this one is in the background; autosaves report only
    // what they moved themselves, so the Document menu reads it again when the tab is back.
    else void refreshPrevious();
  });
  window.addEventListener("focus", () => void refreshPrevious());
  window.addEventListener("pagehide", flush);
  document.addEventListener("freeze", flush);
  // The app owns the page landmark; embedders own theirs.
  const main = document.createElement("main");
  main.style.display = "contents";
  main.append(el);
  document.body.prepend(main);
  const restored = await el.ready.then(() => saved, () => null);
  if (restored && needsFileSave(restored)) el.markUnsaved();
  // A new or opened document is a new session: never save B over A's file.
  // (Subscribed after the initial load, so restoring recovery keeps its identity.)
  el.addEventListener("documentchange", () => {
    touched = true;
    const { id } = session;
    const seq = editSeq;
    session = { id: newId(), handle: null, pendingHandle: null };
    showRecoveryConflict(false);
    lastStored = null;
    editSeq = 0;
    if (recovering) return;
    const move = Promise.all([movingPrevious, writing]).then(async () => {
      await moveToPrevious(id, seq);
      await refreshPrevious();
    }).catch(() => { if (recoveryOk) alertRecovery(); recoveryOk = false; });
    movingPrevious = move;
    void move.then(() => { if (movingPrevious === move) movingPrevious = undefined; });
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
  // Files opened with the installed app ("Open with Pixiful", or dropped on its icon).
  window.launchQueue?.setConsumer(async ({ files }) => {
    const handle = files[0];
    if (!handle) return;
    try {
      const file = await handle.getFile();
      await el.open(file); // the replaced drawing stays recoverable (Document menu)
      el.setAttribute("name", titleFromFileName(file.name));
      // Save writes back to a project or Aseprite file opened this way (after documentchange started the new session).
      if (PROJECT_FILE_NAME.test(file.name) || isAsepriteFile(file.name)) setTimeout(() => (session.handle = handle as unknown as SaveFileHandle));
    } catch {
      showMessage(`Pixiful couldn’t open “${handle.name}”.`);
    }
  });
  void startOfflineApp({
    untouched: () => !touched,
    // Applying an update reloads the page. The drawing is stored even when it was saved to a file,
    // so it reopens on the canvas, and the reload happens only once the stored copy reads back intact.
    backup: async () => {
      // Stop input first: no edit can land between the snapshot and the reload.
      el.inert = true;
      updateLock = true;
      const retry = "Save your work (Ctrl+S), then update.";
      clearTimeout(timer);
      while (movingPrevious) await movingPrevious;
      while (writing) await writing;
      try {
        const id = session.id;
        const seq = editSeq;
        const project = await (await el.getProject()).text();
        if (id !== session.id || seq !== editSeq) return { ok: false, reason: "The drawing changed during the backup. Try again." };
        const record = { docId: id, title: el.info?.title ?? "Untitled", project, savedAt: Date.now(), seq, needsFileSave: el.dirty };
        await storeAutosave(record, lastStored);
        lastStored = record;
        // Read it back: only a record that matches byte for byte counts as a backup.
        const stored = await loadAutosave();
        const intact = stored?.docId === id && stored.seq === seq && stored.project === project &&
          stored.needsFileSave === record.needsFileSave;
        return intact ? { ok: true } : { ok: false, reason: `Couldn’t confirm a backup of your drawing. ${retry}` };
      } catch {
        return { ok: false, reason: `Couldn’t back up your drawing. ${retry}` };
      }
    },
    unlock: () => {
      el.inert = false;
      updateLock = false;
      if (el.dirty) schedule();
    },
    release: () => {
      releasing = true;
    },
  });
}

void start();
