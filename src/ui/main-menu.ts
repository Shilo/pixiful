/**
 * The Main menu and the menu sections it shares: full screen, panels and host commands.
 */
import { pixifulVersion, pixifulVersionDetails } from "../index.js";
import { alt, isMac, mod, shift } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import type { MenuItem } from "./menu.js";
import { QUICK_ACTIONS_PANEL, PANELS_MENU_LABEL } from "./panels.js";
import { AI_TOOL, lockEscape } from "./workspace-shared.js";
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
  Popovers.menu(ws, ws.els.docBtn, [
    ...[ws.hostSaveControl?.feedback === "button" && ws.hostSaveMessage, ws.hostSaveControl?.detail]
      .filter((message): message is string => !!message)
      .map((note) => ({ note })),
    ...row(doc.can("replaceDocument"), { label: "New…", icon: "plus" as const, kbd: `${mod}${alt}N`, run: () => LazyDialogs.openNewDialog(ws) }),
    ...row(doc.can("replaceDocument"), { label: "Open…", icon: "folder" as const, kbd: `${mod}O`, run: () => FileIO.openFromPicker(ws) }),
    { label: ws.saveLabel, icon: "save", kbd: `${mod}S`, disabled: ws.hostSaveStatus === "saving", run: () => FileIO.save(ws) },
    ...row(!!ws.opts.onSave && ws.opts.projectDownload !== false && doc.can("export"), { label: "Download project file", icon: "download", run: () => FileIO.downloadProject(ws) }),
    ...row(ws.canOpenExport, { label: "Export…", icon: "share" as const, kbd: `${mod}${shift}E`, run: () => LazyDialogs.openExportDialog(ws) }),
    "sep",
    ...extra.filter((item) => item.section !== "app"),
    ...row(recoveryEntries.length > 0, {
      label: recovery?.labels?.title ?? "Recover work…",
      icon: "history",
      attention: recovery?.acknowledge && recoveryEntries.some((entry) => entry.attention && !entry.unavailable)
        ? recovery.labels?.attention ?? "Recoverable work is available." : undefined,
      run: () => {
        if (recovery) LazyDialogs.openRecovery(ws, recovery);
      },
    }),
    "sep",
    { label: "Edit", icon: "pencil", items: [
      { label: doc.history.undoLabel ? `Undo ${doc.history.undoLabel}` : "Undo", icon: "undo", kbd: `${mod}Z`, disabled: !doc.history.canUndo && !ed.floating, run: () => ws.undoAnnounced() },
      { label: doc.history.redoLabel ? `Redo ${doc.history.redoLabel}` : "Redo", icon: "redo", kbd: `${mod}${shift}Z`, disabled: !doc.history.canRedo, run: () => ws.redoAnnounced() },
      "sep",
      { label: "Cut", icon: "cut", kbd: `${mod}X`, disabled: !ed.selection && !ed.floating, run: () => FileIO.cut(ws) },
      { label: "Copy", icon: "duplicate", kbd: `${mod}C`, run: () => FileIO.copy(ws) },
      ...row(ed.toolAllowed("move"), { label: "Paste", icon: "paste", kbd: `${mod}V`, run: () => FileIO.pasteFromClipboard(ws) }),
      ...row(selectionTools || !!ed.selection || !!ed.floating, { label: "Erase selection", icon: "trash", kbd: "Delete",
        disabled: !ed.selection && !ed.floating, run: () => ed.deleteSelection() }),
      "sep",
      ...row(selectionTools, { label: "Select all", icon: "select", kbd: `${mod}A`, disabled: !canSelect, run: () => ed.selectAll() }),
      ...row(selectionTools, { label: "Select everything else", icon: "select", kbd: `${shift}I`,
        disabled: !canSelect || !ed.selection, run: () => ed.invertSelection() }),
      ...row(selectionTools || !!ed.selection, { label: "Deselect", icon: "close", kbd: `${mod}D`, disabled: !ed.selection, run: () => ed.deselect() }),
    ] },
    { label: "Drawing", icon: "file", items: [
      ...row(doc.can("replaceDocument"), { label: "Rename…", icon: "pencil" as const, run: () => LazyDialogs.openRenameDialog(ws) }),
      ...row(doc.can("canvasSize"), { label: "Canvas size…", icon: "crop", value: `${doc.width} × ${doc.height}`, run: () => LazyDialogs.openResizeDialog(ws) }),
    ] },
    { label: "View", icon: "eye", items: [
      { label: "Zoom", icon: "zoom", items: Status.zoomItems(ws) },
      "sep",
      { label: "Pixel grid", icon: "grid", kbd: `${mod}'`, checkbox: () => ws.viewport.grid, run: () => Status.toggleGrid(ws) },
      { label: "Rulers", icon: "ruler", checkbox: () => ws.viewport.showRulers, run: () => {
        ws.viewport.showRulers = !ws.viewport.showRulers;
        ws.viewport.center();
        Status.renderCoords(ws);
      } },
      "sep",
      ...row(ws.opts.themeMenu !== false, { label: "Theme", icon: "contrast", items: Status.themeItems(ws) }),
      { label: "Canvas background", icon: "image", items: Status.backgroundItems(ws) },
      "sep",
      { label: PANELS_MENU_LABEL, icon: "panels", items: panelVisibilityItems(ws, "main") },
      fullscreenItems(ws).length ? { label: Zen.SCREEN_MENU_LABEL, icon: "scan", items: Zen.screenItems(ws) } : Zen.zenMenuItem(ws),
    ] },
    ...panelMenus(ws),
    { label: "Palette", icon: "palette", items: ColorsPanel.paletteMenuItems(ws) },
    // The rail has the Generate tool; this is where AI is set up and turned off or back on (stays here while off).
    ...row(aiAvailable, { label: "AI", icon: AI_TOOL.icon, items: [
      { label: "Generate…", icon: AI_TOOL.icon, kbd: AiTool.aiVisible(ws) ? AiTool.aiKey(ws) : undefined, run: () => AiTool.openAi(ws, true) },
      ...row(AiTool.aiKeyProviders(ws), { label: "AI providers", icon: "sliders", run: () => AiTool.openProviders(ws) }),
      "sep",
      { label: "Use AI", icon: "global", description: "On this device", checkbox: () => !ws.aiTool.off, closeOnSelect: true, run: () => AiTool.setUseAi(ws, ws.aiTool.off) },
    ] }),
    "sep",
    { label: "Help", icon: "help", description: build, items: [
      { label: build, icon: "wholePixels", actionIcon: "duplicate", description: "Copy version details", run: async () => {
        const hostDetails = ws.opts.hostBuildDetails?.map((line) => line.trim()).filter(Boolean) ?? [];
        const lines = ws.opts.hostBuildDetailsPosition === "before"
          ? [...hostDetails, pixifulVersionDetails]
          : [pixifulVersionDetails, ...hostDetails];
        try {
          await navigator.clipboard.writeText(lines.join("\n"));
          ws.notify("Version details copied.");
        } catch {
          ws.notify("Could not copy version details.", "error");
        }
      } },
      ...row(!/^(www\.)?pixiful\.app$/.test(location.hostname), { label: "Pixiful.app website", icon: "website", href: "https://pixiful.app/" }),
      { label: "Source code on GitHub", icon: "github", href: "https://github.com/Shilo/pixiful" },
      "sep",
      ...extra.filter((item) => item.section === "app"),
      "sep",
      { label: "Shortcuts and gestures", icon: "keyboard", kbd: "?", run: () => LazyDialogs.openShortcuts(ws) },
      { label: "Report a problem", icon: "bug", href: "https://github.com/Shilo/pixiful/issues/new?template=problem-report.yml" },
    ] },
  ], undefined, "Main");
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
    label: on ? host?.exitLabel || "Exit full screen" : host?.enterLabel || "Enter full screen",
    icon: on ? "exitFullscreen" : "fullscreen",
    kbd: key,
    run: async () => {
      if (page) await document.exitFullscreen();
      else if (browser) ws.notify(`Press ${key} to exit full screen.`);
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
    if (!panel.available) continue;
    const { id, label, icon, defaultVisible } = panel.definition;
    // The bar that owns this menu cannot hide itself: its own button (and the
    // menu anchored to it) would disappear. The Main menu stays available.
    const self = source === "toolbar" && id === QUICK_ACTIONS_PANEL.id;
    (defaultVisible ? defaultOn : defaultOff).push({
      label,
      icon,
      checkbox: () => panel.enabled,
      disabled: self,
      description: self ? "Use View → Panels in the Main menu to hide this bar." : undefined,
      run: () => ws.togglePanel(id),
    });
  }
  return [...defaultOn, ...(defaultOn.length && defaultOff.length ? ["sep" as const] : []), ...defaultOff];
}

export function panelMenus(ws: Workspace): MenuItem[] {
  return [...ws.panels.values()].flatMap((panel): MenuItem[] => {
    const { label, icon, menu } = panel.definition;
    if (!panel.available || !menu) return [];
    return [{ label, icon, items: menu() }];
  });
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
