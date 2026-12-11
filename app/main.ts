/**
 * Standalone app: the same <pixiful-editor> a host app embeds, full-window,
 * with local recovery (IndexedDB) and file-based save.
 */
import { definePixelEditor, type PixelEditorElement, type SaveResult } from "../src/index.js";
import { standaloneToastLanes, Toast, TOAST_STYLES } from "../src/ui/toast.js";
import { standaloneFileOpen } from "../src/ui/standalone-file-open.js";
import { LEGACY_PROJECT_EXTENSIONS, PROJECT_EXTENSION, PROJECT_FILE_NAME, PROJECT_FILE_TYPE } from "../src/core/project-file.js";
import { clearAutosave, loadAutosave, loadPrevious, moveToPrevious, RecoveryConflict, recordInfo, storeAutosave, swapWithPrevious, type Autosave, type KnownRecord, type RecordInfo } from "./autosave.js";
import { loadPreviousInfo, storeRecovery } from "./recovery-writer.js";
import { applyUpdateBeforeStart, startOfflineApp } from "./pwa.js";
import { i18n, pickLanguage, startLanguage, t } from "./i18n.js";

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
const projectType = () => ({ description: t("save.projectType"), accept: { [PROJECT_FILE_TYPE]: [PROJECT_EXTENSION, ...LEGACY_PROJECT_EXTENSIONS] } });
const asepriteType = () => ({ description: t("save.asepriteType"), accept: { "application/x-aseprite": [".aseprite", ".ase"] } });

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
  // The app's words, and the language picked earlier (undefined: the editor follows the browser, as the app just did).
  const pickedLocale = await startLanguage();
  const boot = document.querySelector(".boot");
  if (boot) boot.textContent = t("boot");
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
  let previous: RecordInfo | null = await loadPrevious().then((record) => record && recordInfo(record), () => null);
  /** The exact revision shown in the open recovery dialog, released when the dialog closes. */
  let previousPreview: { id: string; read: Promise<Autosave | null> } | null = null;
  /** Bumped by every change of `previous`, so a slower read never replaces a newer value. */
  let previousGen = 0;
  const rememberPrevious = (record: RecordInfo) => {
    previousGen++;
    previous = record;
  };
  const refreshPrevious = async () => {
    const gen = ++previousGen;
    const record = await loadPreviousInfo().catch(() => null);
    if (gen === previousGen) previous = record;
  };
  /**
   * The previous record with its project. An autosave that moved a drawing there reports it without
   * the project (reading it back after every write cost a full read), so it is read when needed; a
   * record that changed meanwhile is not returned.
   */
  const fullPrevious = async (info: RecordInfo): Promise<Autosave | null> => {
    const record = await loadPrevious();
    if (!record || recoveryId(record) !== recoveryId(info) || record.title !== info.title || record.needsFileSave !== info.needsFileSave) return null;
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
        if (moved) rememberPrevious(moved);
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
      recoveryToast.element.textContent = t("recovery.conflict");
      recoveryToast.show();
    } else recoveryToast.hide();
  };
  const alertRecovery = () => showMessage(t("recovery.unavailable"));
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
      if (!handle) throw new Error(t("save.cancelled"));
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
    saveLabel: () => t("save.label"), // a file you can open again later; Export makes the picture
    locale: pickedLocale,
    languageMenu: true, // the app is its own host: it offers the picker and remembers the pick
    // A pick in the language menu: the page follows it, keeps it for the next visit, and has its own words ready before the editor reads them again.
    onLocaleChange: (_locale, choice) => pickLanguage(choice),
    projectDownload: false, // Save already writes the project file
    themeMenu: true, // the app has no theme setting of its own
    fullscreen: "page", // keep app notices visible; phones and tablets have no F11
    onSaveStart: () => {
      // The snapshot about to be saved includes at least these edits, of this session.
      const format = el.info?.format ?? "pixiful";
      saveCtx = { session, seq: editSeq, format };
      if (picker && !session.handle && !session.pendingHandle) {
        session.pendingHandle = picker({
          suggestedName: fileName(el.info?.title ?? "Untitled", format),
          types: format === "aseprite" ? [asepriteType(), projectType()] : [projectType(), asepriteType()],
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
        unavailable: recoveryId(previous) === unreadableRecovery ? t("recovery.unreadable") : undefined,
      }] : [],
      description: () => t("recovery.description"),
      locale: () => i18n.getLocale(),
      preview: async (id, signal) => {
        const info = previous;
        if (!info || recoveryId(info) !== id) return null;
        signal.throwIfAborted();
        const preview = { id, read: fullPrevious(info) };
        previousPreview = preview;
        signal.addEventListener("abort", () => {
          if (previousPreview === preview) previousPreview = null;
        }, { once: true });
        const record = await preview.read;
        if (!record) return null;
        const [{ deserializeProject }, { scaleNearest }, { encodePng }] = await Promise.all([
          import("../src/core/project.js"), import("../src/core/selection.js"), import("../src/io/browser.js"),
        ]);
        signal.throwIfAborted();
        const project = await deserializeProject(record.project);
        signal.throwIfAborted();
        if (!previous || recoveryId(previous) !== id || previous.title !== info.title) return null;
        const pixels = project.composite(project.frames[0]!.id);
        const scale = Math.min(1, 192 / Math.max(pixels.width, pixels.height));
        const png = await encodePng(scale === 1 ? pixels : scaleNearest(pixels,
          Math.max(1, Math.round(pixels.width * scale)), Math.max(1, Math.round(pixels.height * scale))));
        return { png, width: pixels.width, height: pixels.height };
      },
      blocked: () => updateLock || recovering ? t("recovery.busy") : undefined,
      recover: (id) => recoverPrevious(id),
    },
    // AI: the Generate tool shows from the start; provider code and the key store load only when it is first used.
    ai: {
      load: async () => {
        const [{ pixelLab, openAi, gemini }, { appAiStorage }] = await Promise.all([import("../src/ai/index.js"), import("./ai-storage.js")]);
        return { providers: [pixelLab(), openAi(), gemini()], storage: appAiStorage };
      },
    },
    documentMenuItems: () => [
      ...(window.pixifulInstall ? [{ label: t("install"), icon: "download" as const, section: "app" as const, run: () => install() }] : []),
    ],
  };
  const install = async (): Promise<void> => {
    const offer = window.pixifulInstall;
    window.pixifulInstall = undefined; // the browser's offer works once
    await offer?.prompt();
  };
  const recoverPrevious = async (id: string): Promise<void> => {
    const info = previous;
    if (recovering || updateLock) throw new Error(t("recovery.busy"));
    if (!info || recoveryId(info) !== id)
      throw new Error(t("recovery.changed"));
    const preview = previousPreview?.id === id ? previousPreview : null;
    recovering = true;
    clearTimeout(timer);
    let restored = false;
    try {
      while (movingPrevious) await movingPrevious;
      await writing;
      const expected = await (preview ? preview.read.catch(() => fullPrevious(info)) : fullPrevious(info)).catch(() => null);
      if (!expected) throw new Error(t("recovery.changed"));
      const active = session;
      const seq = editSeq;
      const stillCurrent = () => session === active && editSeq === seq && !updateLock;
      // Check the saved project before changing IndexedDB or the canvas.
      const { deserializeProject } = await import("../src/core/project.js");
      try {
        await deserializeProject(expected.project);
      } catch {
        unreadableRecovery = id;
        throw new Error(t("recovery.kept"));
      }
      const project = await (await el.getProject()).text();
      const current: Autosave = {
        docId: active.id, seq, title: el.info?.title ?? "Untitled", project, savedAt: Date.now(), needsFileSave: el.dirty,
      };
      const rec = await swapWithPrevious(expected, current, lastStored, stillCurrent);
      if (rec === "peer-change") {
        throw new Error(t(el.dirty ? "recovery.peerChangedUnsaved" : "recovery.peerChangedSaved"));
      }
      if (!rec) throw new Error(t("recovery.changedRetry"));
      rememberPrevious(recordInfo(current));
      await el.loadProject(rec.project);
      el.setAttribute("name", rec.title);
      // Continue its own recovery record after documentchange initializes a new session.
      session = { id: rec.docId, handle: null, pendingHandle: null };
      lastStored = rec;
      editSeq = rec.seq;
      if (needsFileSave(rec)) el.markUnsaved();
      restored = true;
      showRecoveryConflict(false);
      recoveryToast.element.textContent = rec.title.trim() ? t("recovery.recoveredNamed", { title: rec.title }) : t("recovery.recovered");
      recoveryToast.show(8000);
    } finally {
      recovering = false;
      if (!restored) {
        if (el.dirty) schedule();
        void refreshPrevious();
      }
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
      const moved = await moveToPrevious(id, seq);
      if (moved) rememberPrevious(moved);
      else void refreshPrevious();
    }).catch(() => { if (recoveryOk) alertRecovery(); recoveryOk = false; });
    movingPrevious = move;
    void move.then(() => { if (movingPrevious === move) movingPrevious = undefined; });
    schedule();
  });
  // The conflict warning stays up for as long as it applies: say it in the language of the moment.
  i18n.subscribe(() => {
    if (boot) boot.textContent = t("boot");
    if (peerConflict) recoveryToast.element.textContent = t("recovery.conflict");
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
  let launchRequest = 0;
  let openingFiles = 0;
  let queuedLaunch: FileSystemFileHandle | undefined;
  const openLaunch = async (handle: FileSystemFileHandle) => {
    touched = true;
    if (updateLock) {
      queuedLaunch = handle;
      return;
    }
    const request = ++launchRequest;
    openingFiles++;
    try {
      const result = await standaloneFileOpen.get(el)?.(async () => {
        try { return await handle.getFile(); }
        catch { throw new Error(t("openFailed", { name: handle.name })); }
      }, (file) => {
        // documentchange has created the session for this file. Bind it before yielding.
        if (PROJECT_FILE_NAME.test(file.name) || isAsepriteFile(file.name)) session.handle = handle;
      });
      if (request === launchRequest && result === undefined) showMessage(t("openFailed", { name: handle.name }));
    } finally {
      openingFiles--;
    }
  };
  window.launchQueue?.setConsumer(async ({ files }) => {
    if (files[0]) await openLaunch(files[0]);
  });
  void startOfflineApp({
    untouched: () => !touched,
    // Applying an update reloads the page. The drawing is stored even when it was saved to a file,
    // so it reopens on the canvas, and the reload happens only once the stored copy reads back intact.
    backup: async () => {
      if (openingFiles || queuedLaunch) return { ok: false, reason: t("recovery.busy") };
      // Stop input first: no edit can land between the snapshot and the reload.
      el.inert = true;
      updateLock = true;
      clearTimeout(timer);
      while (movingPrevious) await movingPrevious;
      while (writing) await writing;
      try {
        const id = session.id;
        const seq = editSeq;
        const project = await (await el.getProject()).text();
        if (id !== session.id || seq !== editSeq) return { ok: false, reason: t("update.changedDuringBackup") };
        const record = { docId: id, title: el.info?.title ?? "Untitled", project, savedAt: Date.now(), seq, needsFileSave: el.dirty };
        await storeAutosave(record, lastStored);
        lastStored = record;
        // Read it back: only a record that matches byte for byte counts as a backup.
        const stored = await loadAutosave();
        if (queuedLaunch) return { ok: false, reason: t("recovery.busy") };
        const intact = stored?.docId === id && stored.seq === seq && stored.project === project &&
          stored.needsFileSave === record.needsFileSave;
        return intact ? { ok: true } : { ok: false, reason: t("update.backupUnconfirmed") };
      } catch {
        return { ok: false, reason: t("update.backupFailed") };
      }
    },
    unlock: () => {
      el.inert = false;
      updateLock = false;
      if (el.dirty) schedule();
      const launch = queuedLaunch;
      queuedLaunch = undefined;
      if (launch) void openLaunch(launch);
    },
    release: () => {
      releasing = true;
    },
  });
}

void start();
