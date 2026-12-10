/**
 * The Main menu and the menu sections it shares: full screen, panels and host commands.
 */
import { pixifulVersion, pixifulVersionDetails } from "../index.js";
import { localeName } from "whisper-i18n";
import { LOCALES, browserLocale, resolveLocale } from "./locales.js";
import { alt, isMac, mod, shift } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import type { MenuItem } from "./menu.js";
import { ANIMATE_PANEL, QUICK_ACTIONS_PANEL, PANELS_MENU_KEY, panelLabel, type PanelRegistration } from "./panels.js";
import type { Dock } from "./dock.js";
import type { MessageKey } from "./i18n.js";
import * as FramesPanel from "./frames-panel.js";
import { AI_TOOL, lockEscape, type Placement } from "./workspace-shared.js";
import * as LazyDialogs from "./lazy-dialogs.js";
import * as Popovers from "./popovers.js";
import type { Workspace } from "./workspace.js";
import * as FileIO from "./file-io.js";
import * as Status from "./status.js";
import * as ColorsPanel from "./colors-panel.js";
import * as Zen from "./zen.js";
import * as AiTool from "./ai-tool.js";

export function openDocMenu(ws: Workspace): void {
  const ed = ws.editor;
  const doc = ed.doc;
  // The Generate tool is a press away: its code starts loading now, so it opens without a wait.
  AiTool.preloadAi(ws);
  const aiAvailable = AiTool.aiAvailable(ws);
  const extra = hostMenuItems(ws);
  const row = (show: boolean, item: MenuItem): MenuItem[] => show ? [item] : [];
  const build = `Pixiful ${ws.opts.displayVersion || pixifulVersion}`;
  const canSelect = ed.selectionAllowed();
  const selectionTools = ed.toolAllowed("select") || ed.toolAllowed("move");
  const recovery = ws.opts.recovery;
  const recoveryEntries = recovery?.list() ?? [];
  const { t } = ws;
  Popovers.menu(ws, ws.els.docBtn, [
    ...[ws.hostSaveControl?.feedback === "button" && ws.hostSaveText, ws.hostSaveControl?.detail]
      .filter((message): message is string => !!message)
      .map((note) => ({ note })),
    ...row(doc.can("replaceDocument"), { label: t("menu.new"), icon: "plus" as const, kbd: `${mod}${alt}N`, run: () => LazyDialogs.openNewDialog(ws) }),
    ...row(doc.can("replaceDocument"), { label: t("menu.open"), icon: "folder" as const, kbd: `${mod}O`, run: () => FileIO.openFromPicker(ws) }),
    { label: ws.saveLabel, icon: "save", kbd: `${mod}S`, disabled: ws.hostSaveStatus === "saving", run: () => FileIO.save(ws) },
    ...row(!!ws.opts.onSave && ws.opts.projectDownload !== false && doc.can("export"), { label: t("menu.downloadProject"), icon: "download", run: () => FileIO.downloadProject(ws) }),
    ...row(ws.canOpenExport, { label: t("menu.export"), icon: "share" as const, kbd: `${mod}${shift}E`, run: () => LazyDialogs.openExportDialog(ws) }),
    "sep",
    ...extra.filter((item) => item.section !== "app"),
    ...row(recoveryEntries.length > 0, {
      label: recovery?.labels?.title ?? t("menu.recover"),
      icon: "history",
      attention: recovery?.acknowledge && recoveryEntries.some((entry) => entry.attention && !entry.unavailable)
        ? recovery.labels?.attention ?? t("menu.recoverAttention") : undefined,
      run: () => {
        if (recovery) LazyDialogs.openRecovery(ws, recovery);
      },
    }),
    "sep",
    { label: t("menu.edit.title"), icon: "pencil", items: [
      { label: doc.history.undoLabel ? t("menu.edit.undoAction", { action: ws.historyLabel(doc.history.undoLabel) }) : t("menu.edit.undo"), icon: "undo", kbd: `${mod}Z`, disabled: !doc.history.canUndo && !ed.floating, run: () => ws.undoAnnounced() },
      { label: doc.history.redoLabel ? t("menu.edit.redoAction", { action: ws.historyLabel(doc.history.redoLabel) }) : t("menu.edit.redo"), icon: "redo", kbd: `${mod}${shift}Z`, disabled: !doc.history.canRedo, run: () => ws.redoAnnounced() },
      "sep",
      { label: t("menu.edit.cut"), icon: "cut", kbd: `${mod}X`, disabled: !ed.selection && !ed.floating, run: () => FileIO.cut(ws) },
      { label: t("menu.edit.copy"), icon: "duplicate", kbd: `${mod}C`, run: () => FileIO.copy(ws) },
      ...row(ed.toolAllowed("move"), { label: t("menu.edit.paste"), icon: "paste", kbd: `${mod}V`, run: () => FileIO.pasteFromClipboard(ws) }),
      ...row(selectionTools || !!ed.selection || !!ed.floating, { label: t("menu.edit.eraseSelection"), icon: "trash", kbd: "Delete",
        disabled: !ed.selection && !ed.floating, run: () => ed.deleteSelection() }),
      "sep",
      ...row(selectionTools, { label: t("menu.edit.selectAll"), icon: "select", kbd: `${mod}A`, disabled: !canSelect, run: () => ed.selectAll() }),
      ...row(selectionTools, { label: t("menu.edit.selectInverse"), icon: "select", kbd: `${shift}I`,
        disabled: !canSelect || !ed.selection, run: () => ed.invertSelection() }),
      ...row(selectionTools || !!ed.selection, { label: t("menu.edit.deselect"), icon: "close", kbd: `${mod}D`, disabled: !ed.selection, run: () => ed.deselect() }),
    ] },
    { label: t("menu.drawing.title"), icon: "file", items: [
      ...row(doc.can("replaceDocument"), { label: t("menu.drawing.rename"), icon: "pencil" as const, run: () => LazyDialogs.openRenameDialog(ws) }),
      ...row(doc.can("canvasSize"), { label: t("menu.drawing.canvasSize"), icon: "crop", value: `${doc.width} × ${doc.height}`, run: () => LazyDialogs.openResizeDialog(ws) }),
    ] },
    { label: t("menu.view.title"), icon: "eye", items: [
      { label: t("menu.view.zoom"), icon: "zoom", items: Status.zoomItems(ws) },
      "sep",
      { label: t("menu.view.pixelGrid"), icon: "grid", kbd: `${mod}'`, checkbox: () => ws.viewport.grid, run: () => Status.toggleGrid(ws) },
      { label: t("menu.view.rulers"), icon: "ruler", checkbox: () => ws.viewport.showRulers, run: () => {
        ws.viewport.showRulers = !ws.viewport.showRulers;
        ws.viewport.center();
        Status.renderCoords(ws);
      } },
      "sep",
      ...row(ws.opts.themeMenu === true, { label: t("menu.view.theme"), icon: "contrast", items: Status.themeItems(ws) }),
      { label: t("menu.view.canvasBackground"), icon: "image", items: Status.backgroundItems(ws) },
      "sep",
      fullscreenItems(ws).length ? { label: ws.t(Zen.SCREEN_MENU_KEY), icon: "scan", items: Zen.screenItems(ws) } : Zen.zenMenuItem(ws),
    ] },
    { label: ws.t(PANELS_MENU_KEY), icon: "panels", items: panelsMenuItems(ws, "main") },
    // The rail has the Generate tool; this is where AI is set up and turned off or back on (stays here while off).
    ...row(aiAvailable, { label: t("menu.ai.title"), icon: AI_TOOL.icon, items: [
      { label: t("menu.ai.generate"), icon: AI_TOOL.icon, kbd: AiTool.aiVisible(ws) ? AiTool.aiKey(ws) : undefined, run: () => AiTool.openAi(ws, true) },
      ...row(AiTool.aiKeyProviders(ws), { label: t("menu.ai.providers"), icon: "sliders", run: () => AiTool.openProviders(ws) }),
      "sep",
      { label: t("menu.ai.use"), icon: "global", description: t("menu.ai.useHint"), checkbox: () => !ws.aiTool.off, closeOnSelect: true, run: () => AiTool.setUseAi(ws, ws.aiTool.off) },
    ] }),
    "sep",
    ...(ws.opts.languageMenu === true ? [languageMenuItem(ws)] : []),
    { label: t("menu.help.title"), icon: "help", description: build, items: [
      { label: build, icon: "wholePixels", actionIcon: "duplicate", description: t("menu.help.copyVersion"), run: async () => {
        const hostDetails = ws.opts.hostBuildDetails?.map((line) => line.trim()).filter(Boolean) ?? [];
        const lines = ws.opts.hostBuildDetailsPosition === "before"
          ? [...hostDetails, pixifulVersionDetails]
          : [pixifulVersionDetails, ...hostDetails];
        try {
          await navigator.clipboard.writeText(lines.join("\n"));
          ws.notify(ws.t("menu.help.versionCopied"));
        } catch {
          ws.notify(ws.t("menu.help.versionCopyFailed"), "error");
        }
      } },
      ...row(!/^(www\.)?pixiful\.app$/.test(location.hostname), { label: t("menu.help.website"), icon: "website", href: "https://pixiful.app/" }),
      { label: t("menu.help.source"), icon: "github", href: "https://github.com/Shilo/pixiful" },
      "sep",
      ...extra.filter((item) => item.section === "app"),
      "sep",
      { label: t("menu.help.shortcuts"), icon: "keyboard", kbd: "?", run: () => LazyDialogs.openShortcuts(ws) },
      { label: t("menu.help.report"), icon: "bug", href: "https://github.com/Shilo/pixiful/issues/new?template=problem-report.yml" },
    ] },
  ], undefined, t("menu.main"));
}

/**
 * Enter or exit full screen. Page full screen (Fullscreen API) can be left
 * from here; browser full screen (F11, ⌃⌘F) matches display-mode but cannot
 * be left by script, so the row names the key instead.
 */
export function fullscreenItems(ws: Workspace): MenuItem[] {
  const host = ws.hostChrome?.fullscreen;
  const mode = ws.opts.fullscreen ?? "editor";
  if (mode === false) return [];
  const target = mode === "page" ? document.documentElement : ws.root.host;
  const page = !!document.fullscreenElement;
  const browser = !page && matchMedia("(display-mode: fullscreen)").matches;
  const supported = !!document.fullscreenEnabled && typeof target.requestFullscreen === "function";
  if (!supported && !browser) return [];
  const on = page || browser;
  const key = isMac ? "⌃⌘F" : "F11";
  return [{
    label: on ? host?.exitLabel || ws.t("menu.fullscreen.exit") : host?.enterLabel || ws.t("menu.fullscreen.enter"),
    icon: on ? "exitFullscreen" : "fullscreen",
    kbd: key,
    run: async () => {
      if (page) await document.exitFullscreen();
      else if (browser) ws.notify(ws.t("menu.fullscreen.exitHint", { key }));
      else {
        await target.requestFullscreen({ navigationUI: "hide" });
        lockEscape();
      }
    },
  }];
}

export function panelVisibilityItems(ws: Workspace, source: "main" | "toolbar"): MenuItem[] {
  const defaultOn: MenuItem[] = [];
  const defaultOff: MenuItem[] = [];
  for (const panel of ws.panels.values()) {
    // Document holds the Main menu: it is always shown.
    if (!panel.available || (panel.definition.kind === "toolbar" && panel.definition.hideable === false)) continue;
    const { id, icon, defaultVisible } = panel.definition;
    const label = panelLabel(ws.t, panel.definition);
    // The bar that owns this menu cannot hide itself: its own button (and the
    // menu anchored to it) would disappear. The Main menu stays available.
    const self = source === "toolbar" && id === QUICK_ACTIONS_PANEL.id;
    (defaultVisible ? defaultOn : defaultOff).push({
      label,
      icon,
      checkbox: () => panel.enabled,
      disabled: self,
      description: self ? ws.t("menu.panels.selfHint") : undefined,
      run: () => ws.togglePanel(id),
    });
  }
  return [...defaultOn, ...(defaultOn.length && defaultOff.length ? ["sep" as const] : []), ...defaultOff];
}

/**
 * The Panels menu (Main menu and Quick actions): which panels show, then each panel's own menu group,
 * the same rows holding that panel opens. A registered panel gets its group here with no more code.
 */
export function panelsMenuItems(ws: Workspace, source: "main" | "toolbar"): MenuItem[] {
  const groups = [...ws.panels.values()].flatMap((panel): MenuItem[] => {
    if (!panel.available || !panel.element) return [];
    return [{ label: panelLabel(ws.t, panel.definition), icon: panel.definition.icon, items: panelMenuItems(ws, panel) }];
  });
  return [{ note: ws.t("panels.holdHint") }, ...panelVisibilityItems(ws, source), "sep", ...groups];
}

const PLACE_KEYS: Record<Dock, { key: MessageKey; icon: IconName }> = {
  left: { key: "panels.place.left", icon: "panelLeft" },
  right: { key: "panels.place.right", icon: "panelRight" },
  top: { key: "panels.place.top", icon: "panelTop" },
  bottom: { key: "panels.place.bottom", icon: "panelBottom" },
};

/**
 * Where the panel sits and how it behaves as a window: its docks, floating over the artwork, and
 * going back to its default size. The same rows end its handle's menu and its Main submenu.
 */
export function panelWindowItems(ws: Workspace, panel: PanelRegistration): MenuItem[] {
  const { id, surface } = panel.definition;
  if (!panel.element) return [];
  const docks = ws.panelDocks(panel);
  const place: MenuItem[] = (["left", "right", "top", "bottom"] as const)
    .filter((dock) => docks.length > 1 && docks.includes(dock))
    .map((dock) => ({ label: ws.t(PLACE_KEYS[dock].key), icon: PLACE_KEYS[dock].icon, checked: ws.panelDock(panel) === dock, run: () => ws.setPanelDock(id, dock) }));
  const behave: MenuItem[] = [
    { label: ws.t("panels.floatOverArtwork"), icon: "image", checkbox: () => panel.overlay, run: () => ws.setPanelOverlay(id, !panel.overlay) },
    ...(surface?.sized?.() ? [{ label: ws.t("panels.resetSize"), icon: "fit" as const, run: () => surface.resetSize?.() }] : []),
    // Document holds the Main menu, so it stays.
    ...(panel.definition.kind === "toolbar" && panel.definition.hideable === false ? [] : [{
      label: ws.t("panels.hide", { panel: panelLabel(ws.t, panel.definition) }), icon: "eyeOff" as const, run: () => ws.togglePanel(id),
    }]),
  ];
  return [...place, ...(place.length ? ["sep" as const] : []), ...behave];
}

/** A panel's commands, then its window rows. `overflowOnly` leaves out what its visible buttons offer. */
export function panelMenuItems(ws: Workspace, panel: PanelRegistration, overflowOnly = false): MenuItem[] {
  const own = panel.definition.menu?.(overflowOnly) ?? [];
  const window = panelWindowItems(ws, panel);
  return [...own, ...(own.length && window.length ? ["sep" as const] : []), ...window];
}

/**
 * A panel's menu, from holding it, a secondary click or its window handle: anchored to the panel (or
 * the handle) and opening toward the artwork.
 */
export function openPanelMenu(ws: Workspace, panel: PanelRegistration, anchor: HTMLElement): void {
  const items = panelMenuItems(ws, panel, true);
  // Layout closes it when the bar's width changes which frame commands it needs (layout.ts).
  if (panel.definition.id === ANIMATE_PANEL.id) ws.openFrameMenuLabels = FramesPanel.frameMenuLabels(ws);
  Popovers.menu(ws, anchor, items, menuPlacement(ws, panel), ws.t("panels.handle", { panel: panelLabel(ws.t, panel.definition) }));
}

/** A panel's menu opens toward the artwork: beside a column, above a bottom row, below a top one. */
export function menuPlacement(ws: Workspace, panel: PanelRegistration): Placement {
  const el = panel.element;
  const definition = panel.definition;
  const column = el?.dataset.orient ? el.dataset.orient === "vertical" : panel.vertical;
  return column ? "beside" : ws.panelDock(panel) === "bottom" || (definition.kind === "toolbar" && el?.getBoundingClientRect().top! > ws.app.getBoundingClientRect().height / 2) ? "above" : "below";
}

/** Host rows are refreshed each time the main menu opens. */
export function hostMenuItems(ws: Workspace): Array<{ label: string; icon: IconName; run: () => void | Promise<void>; disabled?: boolean; section?: "app" }> {
  try {
    return (ws.opts.documentMenuItems?.() ?? []).map((item) => ({ ...item, label: String(item.label), icon: item.icon ?? "more", run: () => item.run() }));
  } catch (err) {
    ws.callHost(() => { throw err; });
    return [];
  }
}

/**
 * The Language row sits at the root so someone in a language they cannot read still finds it: by its
 * icon, by the English word beside the translated one, and by the current language's own name.
 */
function languageMenuItem(ws: Workspace): MenuItem {
  const word = ws.t("language.menu");
  const english = "Language";
  return {
    label: word === english ? word : `${word} · ${english}`,
    icon: "language",
    value: localeName(ws.locale),
    items: languageItems(ws),
  };
}

/**
 * The language picker (`languageMenu`): Automatic, which names the browser's language, then the editor's
 * languages by their English names. Each is written in its own language, with its name in the language
 * of the moment beside it. A pick is reported to the host (`localechange`), which keeps it; the editor stores nothing.
 */
export function languageItems(ws: Workspace): MenuItem[] {
  const chosen = ws.localeChoice === null ? null : resolveLocale(ws.localeChoice);
  const pick = (choice: string | null) => async () => {
    if (await ws.setLocale(choice)) ws.announce(ws.t("language.changed", { language: localeName(ws.locale) }));
  };
  const languages = LOCALES.map((id) => ({ id, english: localeName(id, "en") }))
    .sort((a, b) => a.english.localeCompare(b.english, "en"));
  return [
    { label: ws.t("language.automatic", { language: localeName(browserLocale()) }), icon: "website", checked: chosen === null, run: pick(null) },
    "sep",
    ...languages.map(({ id }): MenuItem => {
      const own = localeName(id);
      const here = localeName(id, ws.locale);
      return { label: own, lang: id, icon: "language", value: here === own ? undefined : here, checked: chosen === id, run: pick(id) };
    }),
  ];
}
