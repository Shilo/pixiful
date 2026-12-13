/**
 * Standalone app: the same <pixiful-editor> a host app embeds, full-window,
 * with local recovery (IndexedDB) and file-based save.
 */
import { definePixelEditor, type PixelEditorElement, type RecoveryProvider } from "../src/index.js";
import { standaloneToastLanes, Toast, TOAST_STYLES } from "../src/ui/toast.js";
import { mod } from "../src/ui/platform.js";

/** Named in the update notice when a backup fails. */
const saveShortcut = `${mod}S`;
import { standaloneFileOpen, standaloneRecovery, standaloneWorkspace, type StandaloneSaveFormat } from "../src/ui/standalone-file-open.js";
import { standaloneRecoveryChooser } from "../src/ui/standalone-recovery-chooser.js";
import { LEGACY_PROJECT_EXTENSIONS, PROJECT_EXTENSION, PROJECT_FILE_NAME, PROJECT_FILE_TYPE } from "../src/core/project-file.js";
import { acknowledgeCleanBackup, clearThrough, discardDraft, hasDraft, listDrafts, readDraft, recoveryId, RecoveryConflict, retireBackup, retireRedundantBackup, writeBackup, type Draft, type DraftRecord } from "./recovery-store.js";
import { heldDrafts, holdDraft, type Release } from "./recovery-locks.js";
import { adoptDraft, DRAWING_POINTER, readStartup, RecoverySession, setPointer, type SaveFileHandle, UPDATE_POINTER } from "./recovery-session.js";
import { importLegacy, storeRecovery } from "./recovery-writer.js";
import { applyUpdateBeforeStart, recentUpdateReload, startOfflineApp } from "./pwa.js";
import { i18n, pickLanguage, startLanguage, t } from "./i18n.js";

type SavePicker = (opts: unknown) => Promise<SaveFileHandle>;
type InstallPrompt = Event & { prompt(): Promise<void> };
type LaunchQueue = { setConsumer(consumer: (params: { files: ReadonlyArray<FileSystemFileHandle> }) => void | Promise<void>): void };
declare global {
  interface Window {
    /** The browser's install offer, kept by the inline script in index.html. */
    pixifulInstall?: InstallPrompt;
    /** Files opened with the installed app (File Handling API). */
    launchQueue?: LaunchQueue;
  }
}

const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;

const isAsepriteFile = (name: string) => /\.(aseprite|ase)$/i.test(name);

function fileName(title: string, format: StandaloneSaveFormat): string {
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

/**
 * The revision last recorded for each drawing, kept in localStorage when it is available. Each drawing has
 * its own key, so tabs recording different drawings never overwrite each other.
 */
function rememberedRevisions(prefix: string) {
  const revisions = new Map<string, string>();
  const attempt = (run: () => void) => {
    try { run(); } catch { /* blocked or full: this page still remembers */ }
  };
  /** Take in what other tabs recorded. Revisions this page recorded and storage lacks stay. */
  const load = () => attempt(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const id = key?.startsWith(prefix) ? localStorage.getItem(key) : null;
      if (key && id) revisions.set(key.slice(prefix.length), id);
    }
  });
  load();
  return {
    load,
    get: (docId: string) => revisions.get(docId),
    set(changes: ReadonlyMap<string, string>) {
      for (const [docId, id] of changes) {
        if (revisions.get(docId) === id) continue;
        revisions.set(docId, id);
        attempt(() => localStorage.setItem(prefix + docId, id));
      }
    },
    /** Forget drawings that no longer have a record in any tab. */
    keep(live: ReadonlySet<string>) {
      for (const docId of [...revisions.keys()]) {
        if (live.has(docId)) continue;
        revisions.delete(docId);
        attempt(() => localStorage.removeItem(prefix + docId));
      }
    },
  };
}

async function start(): Promise<void> {
  type Launch = { handle: FileSystemFileHandle; request: number };
  let queuedLaunch: Launch | undefined;
  let deliver: ((launch: Launch) => Promise<void>) | undefined;
  let launchRequest = 0;
  window.launchQueue?.setConsumer(({ files }) => {
    if (!files[0]) return;
    queuedLaunch = { handle: files[0], request: ++launchRequest };
    if (deliver) return deliverQueued();
  });
  const canStartQuietly = () => !queuedLaunch && !matchMedia("(display-mode: standalone)").matches;
  if (await applyUpdateBeforeStart(canStartQuietly)) return;

  const pickedLocale = await startLanguage();
  const boot = document.querySelector(".boot");
  if (boot) boot.textContent = t("boot");
  const toastSheet = new CSSStyleSheet();
  toastSheet.replaceSync(TOAST_STYLES);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, toastSheet];
  let touched = false;
  const touch = (event: Event) => { if (event.isTrusted) touched = true; };
  for (const type of INPUTS) window.addEventListener(type, touch, { capture: true, passive: true });

  definePixelEditor();
  const el = document.createElement("pixiful-editor") as PixelEditorElement;
  rememberTheme(el);
  el.setAttribute("safe-area", "");
  const startup = await readStartup();
  let legacyHandoff = !startup.record && !startup.missed && recentUpdateReload();
  let mountedCleanBackup: string | undefined;
  let session = startup.session ?? new RecoverySession();
  let timer = 0;
  let transitioning = false;
  let transitionDone: Promise<void> | undefined;
  let recovering = false;
  let updating = false;
  let releasing = false;
  let openingFiles = 0;

  const recoveryAlert = new Toast(document.createElement("div"));
  recoveryAlert.element.setAttribute("role", "alert");
  recoveryAlert.element.dataset.tone = "error";
  const recoveryToast = new Toast(document.createElement("div"));
  const status = document.createElement("div");
  status.className = "recovery-warning";
  status.setAttribute("role", "status");
  status.setAttribute("aria-atomic", "true");
  status.append(recoveryToast.element);
  const feedback = document.querySelector<HTMLElement>(".standalone-feedback")!;
  feedback.append(recoveryAlert.element, status);
  standaloneToastLanes.set(el, feedback);
  const showMessage = (text: string) => {
    recoveryAlert.render({ message: text });
    recoveryAlert.show(8000);
  };
  let recoveryOk = true;
  const warn = (error: unknown) => {
    if (recoveryOk) showMessage(t(error instanceof RecoveryConflict ? "recovery.conflict" : "recovery.unavailable"));
    recoveryOk = false;
  };
  const pointer = (draft?: Draft) => {
    try { setPointer(DRAWING_POINTER, draft); }
    catch { /* the draft remains available in Recover work */ }
  };

  let channel: BroadcastChannel | undefined;
  try { channel = new BroadcastChannel("pixiful-recovery"); } catch { /* focus refreshes the list */ }
  let drafts: Draft[] = [];
  let held: Set<string> | undefined;
  let refreshGeneration = 0;
  // Which revision of each drawing was viewed in Recover work, and which one a notice already announced.
  // Both outlive the page, so a notice names a revision once rather than on every launch.
  const seen = rememberedRevisions("pixiful:recovery-seen:");
  const noticed = rememberedRevisions("pixiful:recovery-noticed:");
  const unreadable = new Set<string>();
  const departures = new Map<string, "leaving" | "left">();
  const entryId = (info: Draft) => info.docId + ":" + info.writeId;
  /** Every stored revision, from the last refresh. */
  let revisions = new Set<string>();
  /** A dirty update backup whose ordinary draft still holds the exact revision it copied. */
  const hasSource = (info: Draft) => !!info.source && revisions.has(info.source.docId + ":" + info.source.writeId);
  const visibleDraft = (info: Draft) => info.docId !== session.authority.docId && info.docId !== mountedCleanBackup;
  const find = (id: string) => drafts.find((info) => visibleDraft(info) && entryId(info) === id);
  const refresh = async () => {
    const generation = ++refreshGeneration;
    const completed = [...departures].filter(([, state]) => state === "left");
    try {
      const [records, locks] = await Promise.all([listDrafts(), heldDrafts()]);
      if (generation !== refreshGeneration) return;
      revisions = new Set(records.map(entryId));
      for (const info of records) {
        if (info.kind === "backup" && !info.legacy && (info.reservedUntil ?? Infinity) <= Date.now() && !locks?.has(info.docId)
          && (info.needsFileSave ? hasSource(info) : info.resumed)) {
          // Past its reload, a backup the ordinary draft duplicates, or a clean one already reopened, is
          // redundant. A prior page may have closed before its own cleanup ran. It stays listed until the
          // transaction confirms it is redundant.
          void retireRedundantBackup(info).then((retired) => { if (retired) changed(); }, warn);
        }
      }
      drafts = records.filter(visibleDraft);
      held = locks;
      seen.load();
      noticed.load();
      // Enable actions once a refresh started after release has installed fresh metadata and lock state.
      for (const [id] of completed) departures.delete(id);
      // Every tab's drawings count as live, including the one this page has mounted.
      const liveIds = new Set(records.map((draft) => draft.docId));
      seen.keep(liveIds);
      noticed.keep(liveIds);
      standaloneWorkspace.get(el)?.refreshRecovery();
    } catch (error) { warn(error); }
  };
  const announce = () => channel?.postMessage("changed");
  const changed = () => {
    announce();
    void refresh();
  };
  if (channel) channel.onmessage = () => void refresh();

  // Old builds cannot notify us. Scan after first paint and after a later return to the app.
  let lastLegacyScan = -Infinity;
  let scanningLegacy = false;
  const scheduleLegacy = (opening = false) => {
    if (scanningLegacy || !opening && performance.now() - lastLegacyScan < 30_000) return;
    scanningLegacy = true;
    const scan = () => {
      const announceLegacy = legacyHandoff && recentUpdateReload();
      void importLegacy().then(async () => {
        legacyHandoff = false;
        if (announceLegacy && (await listDrafts()).some((draft) => draft.legacy && Date.now() - draft.savedAt < 120_000)) {
          showMessage(t("recovery.resumeFailed"));
        }
        changed();
      }).catch(() => {
        // Migration errors leave the legacy database available for a later scan.
      }).finally(() => {
        scanningLegacy = false;
        lastLegacyScan = performance.now();
      });
    };
    if (typeof requestIdleCallback === "function") requestIdleCallback(scan, { timeout: 2000 });
    else setTimeout(scan, 100);
  };

  const committedDirty = () => standaloneWorkspace.get(el)?.committedDirty() ?? false;
  const capture = async (target: RecoverySession, current: () => boolean): Promise<DraftRecord | undefined> => {
    const info = el.info;
    const seq = target.seq;
    const needsFileSave = committedDirty();
    const project = await el.getProject();
    if (target !== session || seq !== target.seq || !current()) return;
    return { docId: target.authority.docId, writeId: recoveryId(), seq, kind: "drawing",
      title: info?.title ?? "Untitled", width: info?.width, height: info?.height, savedAt: Date.now(), project, needsFileSave };
  };
  const persist = async (target: RecoverySession, record: DraftRecord, durability: IDBTransactionDurability) => {
    await target.register();
    const draft = await storeRecovery(target.authority, record, durability);
    if (draft.seq > target.cleanThrough) target.draft = draft;
    if (session === target && target.draft === draft) pointer(draft);
    recoveryOk = true;
    announce();
  };
  const clear = async (target: RecoverySession, seq: number) => {
    await target.register();
    await clearThrough(target.authority, seq);
    target.cleanThrough = Math.max(seq, target.cleanThrough);
    if (target.draft && target.draft.seq <= seq) target.draft = undefined;
    if (session === target && !target.draft) pointer();
    recoveryOk = true;
    announce();
  };
  const writeRecovery = async (durability: "default" | "strict" = "default") => {
    if (transitioning || updating) return;
    const target = session;
    if (target.writing) {
      if (target.queuedRecovery !== "strict") target.queuedRecovery = durability;
      return target.writing;
    }
    const work = Promise.resolve().then(async () => {
      if (target !== session || transitioning || updating) return;
      if (!committedDirty()) {
        if (target.draft && !target.saving) await clear(target, target.seq);
        return;
      }
      if (target.draft?.seq === target.seq || target.cleanThrough >= target.seq) return;
      const record = await capture(target, () => true);
      if (record) await persist(target, record, durability);
    }).catch((error) => {
      if (target === session && !(error instanceof RecoveryConflict && !committedDirty())) warn(error);
    }).finally(() => {
      target.writing = undefined;
      const queued = target.queuedRecovery;
      target.queuedRecovery = undefined;
      if (!queued || target !== session || transitioning || updating) return;
      // Background timers can stall. Drain a lifecycle flush as soon as the in-flight write settles.
      if (queued === "strict") flush();
      else schedule();
    });
    target.writing = work;
    return work;
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void writeRecovery(), 250);
  };
  const flush = () => {
    clearTimeout(timer);
    void writeRecovery("strict");
  };

  let finishSave: (() => void) | undefined;
  const busy = () => new Error(t("recovery.busy"));
  const stale = () => new Error(t("recovery.changed"));
  standaloneRecovery.set(el, {
    replace: async (transition) => {
      while (transitionDone) await transitionDone;
      if (updating || session.saving) throw busy();
      if (!transition.current()) throw stale();
      transitioning = true;
      let finish!: () => void;
      transitionDone = new Promise<void>((resolve) => { finish = resolve; });
      const active = session;
      const inert = el.inert;
      clearTimeout(timer);
      try {
        const current = transition.settle();
        if (!current) throw new Error(t("recovery.finishEdit"));
        el.inert = true;
        await active.writing;
        if (!current() || active !== session) throw stale();
        if (el.dirty && active.draft?.seq !== active.seq) {
          const record = await capture(active, current).catch(() => { throw new Error(t("recovery.checkpointFailed")); });
          if (!record) throw stale();
          try { await persist(active, record, "strict"); }
          catch { throw new Error(t("recovery.checkpointFailed")); }
        } else if (!el.dirty && active.draft) {
          try { await clear(active, active.seq); }
          catch { throw new Error(t("recovery.checkpointFailed")); }
        }
        await transition.prepareMount?.();
        if (!current() || active !== session) throw stale();
        transition.mount();
        return true;
      } finally {
        el.inert = inert;
        transitioning = false;
        transitionDone = undefined;
        finish();
        schedule();
        deliverQueued();
      }
    },
    saveBlocked: () => transitioning || recovering || updating ? t("recovery.busy") : undefined,
    startSave: async (title) => {
      const active = session;
      const originalFormat = el.info?.format ?? "pixiful";
      const pendingHandle = active.handle ? Promise.resolve(active.handle) : picker
        ? picker({ suggestedName: fileName(title, originalFormat),
          types: originalFormat === "aseprite" ? [asepriteType(), projectType()] : [projectType(), asepriteType()] }).catch(() => null)
        : Promise.resolve(null);
      let finish!: () => void;
      active.saving = new Promise<void>((resolve) => { finish = resolve; });
      finishSave = () => { active.saving = undefined; finish(); };
      const seq = active.seq;
      const handle = await pendingHandle;
      if (!handle && picker) return new Error(t("save.cancelled"));
      const format = handle ? (isAsepriteFile(handle.name) ? "aseprite" : "pixiful") : originalFormat;
      return {
        format,
        write: async (blob) => {
          if (handle) {
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            active.handle = handle;
          } else {
            const url = URL.createObjectURL(blob);
            Object.assign(document.createElement("a"), { href: url, download: fileName(title, format) }).click();
            setTimeout(() => URL.revokeObjectURL(url), 30_000);
          }
          try { await clear(active, seq); }
          catch { showMessage(t("recovery.cleanupFailed")); }
        },
      };
    },
    saveFinished: () => {
      finishSave?.();
      finishSave = undefined;
      schedule();
      deliverQueued();
    },
    // Let the action awaiting confirmation enter its replacement before delivering another file.
    dialogsClosed: () => { if (queuedLaunch) setTimeout(deliverQueued); },
    supersedeLaunch: () => { launchRequest++; queuedLaunch = undefined; },
    nativeConfirmation: (title) => ({
      heading: t("recovery.openTitle"), body: t("recovery.openBody", { title }), accept: t("recovery.openConfirm"),
    }),
  });

  const copyNeeded = (info: Draft) => info.kind === "backup" || info.copyOnly || !held || held.has(info.docId);
  const discardBlocked = (info: Draft) => departures.has(info.docId) || info.copyOnly || !held || held.has(info.docId)
    ? t("recovery.discardBlocked") : (info.reservedUntil ?? 0) > Date.now() ? t("recovery.backupReserved") : undefined;
  const recover = async (id: string) => {
    if (updating || recovering || transitioning || session.saving) throw busy();
    const info = find(id);
    if (!info) throw stale();
    if (departures.has(info.docId)) throw busy();
    standaloneRecovery.get(el)?.supersedeLaunch();
    const copy = copyNeeded(info);
    let incoming: RecoverySession | undefined;
    let source: DraftRecord | undefined;
    let installed = false;
    recovering = true;
    try {
      const result = await standaloneWorkspace.get(el)!.recover(async () => {
        if (!copy) {
          const lease = await holdDraft(info.docId);
          if (!lease) throw new Error(t("recovery.openElsewhere"));
          try { incoming = await adoptDraft(info, lease); }
          finally { if (!incoming) lease(); }
          if (!incoming) throw stale();
        }
        source = await readDraft(info);
        if (!source) throw stale();
        return { project: source.project, title: source.title, dirty: true };
      }, () => {
        session = incoming!;
        installed = true;
        pointer(session.draft);
      }, copy ? async () => {
        incoming = new RecoverySession();
        const record = source!;
        await persist(incoming, { ...record, kind: "drawing", needsFileSave: true, seq: incoming.seq,
          docId: incoming.authority.docId, writeId: recoveryId(), savedAt: Date.now(),
          source: undefined, copyOnly: undefined, reservedUntil: undefined, legacy: undefined, resumed: undefined }, "strict");
      } : undefined, () => {
        unreadable.add(id);
        return new Error(t("recovery.unreadable"));
      });
      if (!result) throw stale();
      recoveryToast.render({ message: t("recovery.recoveredNamed", { title: info.title || "Untitled" }) });
      recoveryToast.show(8000);
    } finally {
      if (!installed && incoming) {
        if (copy && incoming.draft) await clear(incoming, incoming.seq).catch(warn);
        await incoming.leave().catch(warn);
      }
      recovering = false;
      changed();
      deliverQueued();
    }
  };
  const discard = async (id: string) => {
    const info = find(id);
    if (!info || info.docId === session.authority.docId) throw stale();
    if (updating || recovering || transitioning || session.saving || departures.has(info.docId)) throw busy();
    const lease = await holdDraft(info.docId);
    if (!lease) throw new Error(t("recovery.discardBlocked"));
    try {
      if (!(await discardDraft(info))) throw stale();
      recoveryOk = true;
    } finally { lease(); changed(); }
  };
  const provider: RecoveryProvider = {
    list: () => drafts.filter(visibleDraft).map((info) => {
      const id = entryId(info);
      const departing = departures.has(info.docId);
      const details = [
        info.kind === "backup" ? t("recovery.backup") : undefined,
        !departing && (info.copyOnly || !held ? t("recovery.copyOnly") : held.has(info.docId) ? t("recovery.openElsewhere") : undefined),
        info.width && info.height ? info.width + " × " + info.height : undefined,
      ].filter(Boolean).join(" · ");
      // Attention is for unsaved work nobody has open. A clean backup holds none, a dirty one is usually a
      // copy of its ordinary draft, and a drawing open in another window is still being edited there.
      const unsaved = info.kind === "backup" ? info.needsFileSave && !hasSource(info) : true;
      const attention = unsaved && !held?.has(info.docId) && seen.get(info.docId) !== id;
      return { id, title: info.title, savedAt: info.savedAt, details, attention, quiet: noticed.get(info.docId) === id,
        unavailable: departing ? t("recovery.busy") : unreadable.has(id) ? t("recovery.unreadable") : undefined };
    }),
    acknowledge: (ids) => {
      const viewed = new Map<string, string>();
      for (const id of ids) {
        const info = find(id);
        if (info) viewed.set(info.docId, id);
      }
      seen.set(viewed);
    },
    announced: (ids) => {
      const shown = new Map<string, string>();
      for (const id of ids) {
        const info = find(id);
        if (info) shown.set(info.docId, id);
      }
      noticed.set(shown);
    },
    description: () => t("recovery.description"),
    locale: () => i18n.getLocale(),
    preview: async (id, signal) => {
      const info = find(id);
      if (!info) return null;
      const record = await readDraft(info);
      signal.throwIfAborted();
      if (!record) return null;
      const [{ deserializeProject }, { recoveryPreview }, { encodePng }] = await Promise.all([
        import("../src/core/project.js"), import("./recovery-preview.js"), import("../src/io/browser.js"),
      ]);
      const project = await deserializeProject(typeof record.project === "string" ? record.project : await record.project.text());
      signal.throwIfAborted();
      const png = await encodePng(recoveryPreview(project));
      return { png, width: project.width, height: project.height };
    },
    blocked: () => updating || recovering || transitioning || session.saving ? t("recovery.busy") : undefined,
    recover,
    discard,
  };
  standaloneRecoveryChooser.set(provider, {
    copyLabel: (id) => { const info = find(id); return info && !departures.has(info.docId) && copyNeeded(info) ? t("recovery.openCopy") : undefined; },
    discardBlocked: (id) => { const info = find(id); return info ? discardBlocked(info) : undefined; },
    refresh: (opening) => { void refresh(); if (opening) scheduleLegacy(true); },
  });

  el.options = {
    title: startup.record?.title ?? "Untitled",
    project: startup.record?.project,
    saveLabel: () => t("save.label"),
    locale: pickedLocale,
    languageMenu: true,
    onLocaleChange: (_locale, choice) => pickLanguage(choice),
    themeMenu: true,
    fullscreen: "page",
    onChange: () => { session.seq++; schedule(); },
    recovery: provider,
    ai: {
      load: async () => {
        const [{ pixelLab, openAi, gemini }, { appAiStorage }] = await Promise.all([import("../src/ai/index.js"), import("./ai-storage.js")]);
        return { providers: [pixelLab(), openAi(), gemini()], storage: appAiStorage };
      },
    },
    documentMenuItems: () => [
      ...(window.pixifulInstall ? [{ label: t("install"), icon: "download" as const, section: "app" as const, run: async () => {
        const offer = window.pixifulInstall;
        window.pixifulInstall = undefined;
        await offer?.prompt();
      } }] : []),
    ],
  };
  const main = document.createElement("main");
  main.style.display = "contents";
  main.append(el);
  document.body.prepend(main);
  const restored = await el.ready.then(() => startup.record, () => undefined);
  if (restored?.needsFileSave) el.markUnsaved();
  if (startup.backup) {
    const { release, record } = startup.backup;
    const revision = { docId: record.docId, writeId: record.writeId };
    const retire = () => retireBackup(revision).then(changed, warn).finally(release);
    if (!restored) release();
    // Dirty restoration already has the exact ordinary draft. Keep the clean backup during the
    // handoff so a tab with a duplicated pointer can still explicitly open a copy.
    else if (restored.needsFileSave) await retire();
    else {
      mountedCleanBackup = revision.docId;
      await acknowledgeCleanBackup(revision).catch(warn);
      setTimeout(() => void retire(), Math.max(0, (record.reservedUntil ?? 0) - Date.now()));
    }
  }
  if (!restored && startup.session) {
    void startup.session.leave().catch(warn);
    session = new RecoverySession();
  }
  try { setPointer(UPDATE_POINTER, undefined); } catch { /* the chooser still lists the backup */ }
  pointer(restored ? session.draft : undefined);
  if (startup.missed || startup.record && !restored) showMessage(t("recovery.resumeFailed"));

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
    else { void refresh(); scheduleLegacy(); }
  });
  window.addEventListener("focus", () => { void refresh(); scheduleLegacy(); });
  window.addEventListener("pagehide", flush);
  document.addEventListener("freeze", flush);
  el.addEventListener("documentchange", () => {
    touched = true;
    const outgoing = session;
    session = new RecoverySession();
    pointer();
    const { docId } = outgoing.authority;
    if (outgoing.draft) {
      // The checkpoint already committed. Make it available to the next menu before asynchronous release.
      refreshGeneration++;
      drafts = [outgoing.draft, ...drafts.filter((draft) => draft.docId !== docId)].sort((a, b) => b.savedAt - a.savedAt);
      departures.set(docId, "leaving");
    }
    void outgoing.leave().catch(warn).finally(() => {
      if (departures.has(docId)) departures.set(docId, "left");
      changed();
    });
    schedule();
  });
  i18n.subscribe(() => { if (boot) boot.textContent = t("boot"); });
  const syncTabTitle = () => {
    const title = el.info?.title ?? "Untitled";
    document.title = (el.dirty ? "• " : "") + title + " · Pixiful";
  };
  for (const type of ["documentchange", "dirtychange"]) el.addEventListener(type, () => setTimeout(syncTabTitle));
  el.addEventListener("pixiful-title", syncTabTitle);
  syncTabTitle();
  document.body.classList.add("ready");
  el.focus();
  void refresh();
  scheduleLegacy();
  window.addEventListener("beforeunload", (event) => { if (el.dirty && !releasing) event.preventDefault(); });

  const openLaunch = async (launch: Launch) => {
    const { handle, request } = launch;
    touched = true;
    openingFiles++;
    const latest = () => request === launchRequest;
    try {
      const result = await standaloneFileOpen.get(el)?.(async () => {
        try { return await handle.getFile(); }
        catch { throw new Error(t("openFailed", { name: handle.name })); }
      }, (file) => {
        if (PROJECT_FILE_NAME.test(file.name) || isAsepriteFile(file.name)) session.handle = handle;
      }, latest);
      if (latest() && result === "deferred") queuedLaunch = launch;
      else if (latest() && result === undefined) showMessage(t("openFailed", { name: handle.name }));
    } finally { openingFiles--; deliverQueued(); }
  };
  deliver = openLaunch;
  function deliverQueued(): Promise<void> | undefined {
    if (updating || transitioning || recovering || session.saving || standaloneWorkspace.get(el)?.dialogsOpen()) return;
    const launch = queuedLaunch;
    queuedLaunch = undefined;
    if (launch) return deliver?.(launch);
  }
  deliverQueued();

  let attempt: { current: () => boolean; target: RecoverySession; seq: number; backup?: Draft; release?: Release; blank?: boolean } | undefined;
  /** A launch that started blank and has seen no input or document change has nothing to back up. */
  const untouchedBlank = () => !touched && !startup.record && !session.draft && !committedDirty();
  void startOfflineApp({
    untouched: () => !touched && canStartQuietly(),
    backup: async () => {
      if (openingFiles || queuedLaunch || transitioning || recovering || session.saving) return { ok: false, reason: t("recovery.busy") };
      updating = true;
      if (!attempt) {
        const current = standaloneWorkspace.get(el)?.settleForUpdate();
        if (!current) return { ok: false, reason: t("recovery.finishEdit") };
        attempt = { current, target: session, seq: session.seq, blank: untouchedBlank() };
      }
      const state = attempt;
      el.inert = true;
      clearTimeout(timer);
      const current = () => state.current() && state.target === session && state.seq === session.seq && !queuedLaunch;
      try {
        if (state.blank) {
          // Reload into a blank canvas again, without leaving a record a closed tab could orphan.
          if (!current() || !untouchedBlank()) return { ok: false, reason: t("update.changedDuringBackup") };
        } else if (!state.backup) {
          await state.target.writing;
          const record = await capture(state.target, current);
          if (!record) return { ok: false, reason: queuedLaunch ? t("recovery.busy") : t("update.changedDuringBackup") };
          const text = typeof record.project === "string" ? record.project : await record.project.text();
          if (!current()) return { ok: false, reason: t("update.changedDuringBackup") };
          if (record.needsFileSave) {
            // Commit the exact verified bytes as an ordinary draft before relying on that draft
            // to outlive the update checkpoint. A new sequence orders this explicit checkpoint.
            state.seq = ++state.target.seq;
            await persist(state.target, { ...record, project: text, seq: state.seq }, "strict");
          }
          if (!record.needsFileSave && state.target.draft) await clear(state.target, state.seq);
          const source = record.needsFileSave ? state.target.draft : undefined;
          if (record.needsFileSave && !source) return { ok: false, reason: t("update.backupUnconfirmed", { shortcut: saveShortcut }) };
          const docId = recoveryId();
          state.release = await holdDraft(docId);
          const revision = await writeBackup({ ...record, project: text, seq: state.seq, kind: "backup",
            source: source && { docId: source.docId, writeId: source.writeId },
            docId, writeId: recoveryId(), reservedUntil: Date.now() + 120_000 });
          state.backup = revision;
          const stored = await readDraft(revision);
          if (!stored || stored.project !== text || stored.title !== revision.title || stored.needsFileSave !== revision.needsFileSave) {
            return { ok: false, reason: t("update.backupUnconfirmed", { shortcut: saveShortcut }) };
          }
        } else if (!(await hasDraft(state.backup))) {
          return { ok: false, reason: t("update.backupUnconfirmed", { shortcut: saveShortcut }) };
        }
        if (!current()) return { ok: false, reason: queuedLaunch ? t("recovery.busy") : t("update.changedDuringBackup") };
        return { ok: true };
      } catch {
        return { ok: false, reason: t("update.backupFailed", { shortcut: saveShortcut }) };
      }
    },
    readyToReload: () => {
      if (queuedLaunch || !(attempt?.backup || attempt?.blank) || attempt.target !== session || attempt.seq !== session.seq
        || !attempt.current()) {
        return { ok: false, reason: t("recovery.busy") };
      }
      if (attempt.blank && !untouchedBlank()) return { ok: false, reason: t("update.changedDuringBackup") };
      try { setPointer(UPDATE_POINTER, attempt.backup); return { ok: true }; }
      catch { return { ok: false, reason: t("update.backupUnconfirmed", { shortcut: saveShortcut }) }; }
    },
    unlock: () => {
      if (updating) el.inert = false;
      updating = false;
      const cancelled = attempt;
      attempt = undefined;
      if (cancelled?.backup) void retireBackup(cancelled.backup).then(changed, warn).finally(cancelled.release);
      else cancelled?.release?.();
      schedule();
      deliverQueued();
    },
    release: () => { releasing = true; },
  });
}

void start();
