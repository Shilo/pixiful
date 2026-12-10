/**
 * The editor workspace: builds the shadow-DOM UI around an Editor and a
 * Viewport, wires shortcuts, and implements the host-facing operations
 * (open, export, save) used by the custom element and the JS API.
 */
import type { DocumentInfo, ExportOptions, ImageSource, PixelEditorOptions, SaveResult, ToolOptions } from "../types.js";
import { PixelDocument, parseHex, toHex, DEFAULT_PALETTE, type Color, type Layer } from "../core/index.js";
import { Editor, type ToolId } from "../editor/editor.js";
import { read, refreshLive, type Live, type Text } from "./dom.js";
import { createI18n, historyKey, labelKey, loadAiWords, resolveLocale, usesAiWords, type I18n, type MessageKey, type T, type Vars } from "./i18n.js";
import { localeName } from "whisper-i18n";
import type { Keyed } from "../errors.js";
import { alt, clear, dropdownButton, h, mod, setAttr, setData, setProp, setStyle, setText, setTip, shift, tip, toggleAttr, toggleClass } from "./dom.js";
import { ALL_PARTS, Part, partsForChange } from "./render-plan.js";
import type { HostChrome } from "../host/types.js";
import { HostChromeControls } from "./host-chrome.js";
import { icon, type IconName } from "./icons.js";
import { ANIMATE_PANEL, CLOSE_BAR, endBar, LAYERS_PANEL, QUICK_ACTIONS_PANEL, PANELS_MENU_KEY, TOOLBARS, PanelRegistration, type BarSurface, type PanelDefinition, type PanelSurface, type WorkspacePanel } from "./panels.js";
import { bindHandleDrag, createPanelWindow, lazyHandleDrag, writePanelPrefs } from "./panel-window.js";
import { bindPanelHold } from "./panel-hold.js";
import type { MenuItem } from "./menu.js";
import { createPanelAction } from "./panel-action.js";
import { standaloneToastLanes, Toast } from "./toast.js";
import { dock, type Dock } from "./dock.js";
import { Viewport } from "./viewport.js";
import { KeyedList } from "./keyed.js";
import type { HostController } from "../host/controller.js";
import { EditRefusedError } from "../index.js";
import { refusedError } from "../core/session.js";
import { TOOLS, AI_TOOL, HAND_TOOL_KEY, type HostToolEntry, type FrameTile, sharedSheet, adoptStyles, roving, maxExportScale, zoomLabel, defaultExportScale, canvasLabel } from "./workspace-shared.js";
import * as LazyDialogs from "./lazy-dialogs.js";
import * as RecoveryAttention from "./recovery-attention.js";
import * as Popovers from "./popovers.js";
import * as MainMenu from "./main-menu.js";
import * as FileIO from "./file-io.js";
import * as Keyboard from "./keyboard.js";
import * as Tooltips from "./tooltips.js";
import * as Status from "./status.js";
import * as OptionsBar from "./tool-options.js";
import * as ColorsPanel from "./colors-panel.js";
import * as LayersPanel from "./layers-panel.js";
import * as FramesPanel from "./frames-panel.js";
import * as Thumbnails from "./thumbnails.js";
import * as Layout from "./layout.js";
import * as HostTools from "./host-tools.js";
import * as Zen from "./zen.js";
import * as AiTool from "./ai-tool.js";
import { watchPageLeave } from "./page-leave.js";
export { defaultExportScale, maxExportScale, zoomLabel, type HostToolEntry } from "./workspace-shared.js";

/**
 * The workspace state and its composition root. Its members are internal to src/ui: the UI modules
 * split out of this file (layout, panels, dialogs, file operations and so on) read and call them.
 * The public surface is the custom element and the host controller.
 */
export class Workspace {
  readonly editor: Editor;
  readonly viewport: Viewport;
  readonly root: ShadowRoot;
  title: string;
  opts: PixelEditorOptions;
  app!: HTMLDivElement;
  els = {} as {
    docBtn: HTMLButtonElement;
    recoveryBadge: HTMLSpanElement;
    recoveryNotice: HTMLDivElement;
    docName: HTMLSpanElement;
    dirtyDot: HTMLSpanElement;
    undo: HTMLButtonElement;
    redo: HTMLButtonElement;
    options: HTMLDivElement;
    nativeOptions: HTMLDivElement;
    hostOptions: HTMLDivElement;
    saveGlyph: HTMLSpanElement;
    saveIndicator: HTMLSpanElement;
    closeBar: HTMLDivElement | null;
    hostControls: HTMLDivElement;
    timelineControls: HTMLDivElement;
    toolbarFit: HTMLButtonElement;
    hostStatus: HTMLDivElement;
    feedback: HTMLDivElement;
    hostStatusLive: HTMLDivElement;
    zoom: HTMLButtonElement;
    zoomLabel: HTMLSpanElement;
    paletteZoom: HTMLButtonElement;
    paletteZoomLabel: HTMLSpanElement;
    fit: HTMLButtonElement;
    panelsBtn: HTMLButtonElement;
    saveBtn: HTMLButtonElement | null;
    rail: HTMLElement;
    exportBtn: HTMLButtonElement;
    palette: HTMLElement;
    quick: HTMLDivElement;
    quickOptions: HTMLButtonElement;
    zoomBar: HTMLDivElement;
    toolOptionsTrigger: HTMLButtonElement;
    tip: HTMLDivElement;
    overflow: HTMLElement;
    well: HTMLButtonElement;
    wellA: HTMLSpanElement;
    wellB: HTMLSpanElement;
    stage: HTMLElement;
    canvas: HTMLCanvasElement;
    notice: HTMLDivElement;
    drawer: HTMLElement;
    layerList: HTMLUListElement;
    layerProps: HTMLDivElement;
    frames: HTMLElement;
    frameList: HTMLDivElement;
    clipName: HTMLSpanElement;
    prevFrame: HTMLButtonElement;
    nextFrame: HTMLButtonElement;
    frameDuration: HTMLInputElement;
    playBtn: HTMLButtonElement;
    onionBtn: HTMLButtonElement;
    coords: HTMLSpanElement;
    exitMinimalZen: HTMLButtonElement;
    zenBtn: HTMLButtonElement;
    zenHandles: HTMLButtonElement[];
    startHint: HTMLDivElement;
    optionsMore: HTMLButtonElement;
    live: HTMLDivElement;
  };
  readonly panels = new Map<string, PanelRegistration>();
  panelActions!: ReturnType<Workspace["createPanelActions"]>;
  readonly dockablePanels: Array<{ panel: PanelRegistration; surface: PanelSurface; chip: HTMLButtonElement }> = [];
  readonly overflowRestores: Array<() => void> = [];
  panelPopover: { panel: PanelRegistration; size: string } | null = null;
  drawerTouched = false;
  drawerInitialFit = false;
  get drawerOpen(): boolean { return this.panelVisible(LAYERS_PANEL.id); }
  get framesOpen(): boolean { return this.panelVisible(ANIMATE_PANEL.id); }
  get timelineAvailable(): boolean {
    return this.editor.clips === null || this.editor.activeClip !== null;
  }
  playing = 0;
  readonly noticeToast = new Toast(h("div", { class: "notice", "aria-hidden": "true" }), () => Layout.layoutFeedback(this));
  readonly recoveryToast = new Toast(h("div", { class: "recovery-notice" }), () => Layout.layoutFeedback(this));
  readonly hostToast = new Toast(h("div", { class: "host-status", "aria-hidden": "true" }), () => Layout.layoutFeedback(this));
  readonly standaloneFeedback: HTMLElement | undefined;
  popover: HTMLElement | null = null;
  /** The control the open popover belongs to. */
  popoverAnchor: HTMLElement | null = null;
  popoverCleanup: (() => void) | null = null;
  popoverKeepOpen: (() => boolean) | undefined;
  restoreParentPopover: (() => void) | null = null;
  saving = false;
  disposers: Array<() => void> = [];
  renderQueued = false;
  thumbsQueued = false;
  /** The Generate (AI) tool (ai-tool.ts). */
  readonly aiTool = new AiTool.AiToolState();
  /** The Generate tool is the current tool. */
  get aiOn(): boolean { return this.aiTool.on; }

  /** This editor's language: an instance of its own (see i18n.ts). */
  readonly i18n: I18n;
  /** The message in the editor's language, now. For text written on every render. */
  readonly t: T;
  /** The message as text that follows the language, for `h()`: chrome that is built once. */
  readonly l = (key: MessageKey, vars?: Vars): Live => () => this.t(key, vars);
  /** The language asked for (the `locale` option, `setLocale()`, the language menu), or null: follow the browser. */
  localeChoice: string | null;
  private localeRequest = 0;

  constructor(root: ShadowRoot, opts: PixelEditorOptions, panels: readonly PanelDefinition[] = [], i18n: I18n = createI18n()) {
    this.root = root;
    this.opts = opts;
    this.i18n = i18n;
    this.t = i18n.t;
    this.localeChoice = opts.locale ?? null;
    this.title = opts.title ?? "Untitled";
    this.standaloneFeedback = standaloneToastLanes.get(root.host);
    const doc = new PixelDocument({
      width: opts.width ?? 32,
      height: opts.height ?? 32,
      palette: opts.palette?.map(parseHex).filter((c): c is Color => c !== null) ?? DEFAULT_PALETTE,
      history: { maxBytes: (opts.historyLimitMB ?? 128) * 1024 * 1024 },
    });
    this.editor = new Editor(doc);
    this.build(panels);
    this.viewport = new Viewport(this.editor, this.els.canvas, this.els.stage, { renderer: this.opts.renderer, contextKey: root });
    this.viewport.onViewChange = () => Status.renderStatus(this);
    // Keep the artwork clear of whatever floating chrome is actually on screen.
    this.viewport.getRoom = () => Layout.measureRoom(this);
    this.layoutChrome();
    this.viewport.fit();
    Layout.observeChrome(this);
    const feedbackResize = new ResizeObserver(() => Layout.layoutFeedback(this));
    feedbackResize.observe(this.els.feedback);
    if (this.standaloneFeedback) {
      feedbackResize.observe(this.standaloneFeedback);
      // A message can change width while the surrounding stack stays the same size.
      const feedbackContent = new MutationObserver(() => Layout.layoutFeedback(this));
      feedbackContent.observe(this.standaloneFeedback, {
        subtree: true, childList: true, characterData: true, attributeFilter: ["hidden"],
      });
      this.disposers.push(() => feedbackContent.disconnect());
    }
    this.disposers.push(() => feedbackResize.disconnect());
    this.bind();
    AiTool.initAi(this);
    this.render();
    // Only a change of language rewrites what is on screen. Words added to the language already shown (the AI
    // tool's, fetched while the Main menu is open) are for parts that are not built yet, and must not close a menu.
    let shown = this.locale;
    this.disposers.push(this.i18n.subscribe(() => {
      if (shown === this.locale) return;
      shown = this.locale;
      this.relocalize();
    }));
    // The catalog asked for at mount could not be fetched: the editor is in English, and says why.
    const wanted = resolveLocale(this.localeChoice);
    if (wanted !== this.locale) this.languageFailed(wanted);
    LazyDialogs.prefetchRareDialogs();
  }

  // ================================================================== build

  build(panels: readonly PanelDefinition[]): void {
    const style = adoptStyles(this.root);
    const e = this.els;
    const iconBtn = (name: IconName, label: Text, tipText: Text, onclick?: () => void, extra: Record<string, string> = {}) =>
      h("button", { type: "button", class: "icon", "aria-label": label, "data-tip": tipText, html: icon(name), onclick, ...extra });
    const actions = this.panelActions = this.createPanelActions();
    const { t, l } = this;
    // A tooltip that follows the language: its name and its line are messages, its shortcut is not.
    const liveTip = (name: MessageKey, key?: string, about?: MessageKey): Live => () => tip(t(name), key, about && t(about));

    // Leading group: the document and its history.
    e.docName = h("span", { class: "name" }, this.shownName);
    e.dirtyDot = h("span", { class: "dot", hidden: true });
    e.recoveryBadge = h("span", { class: "recovery-badge", hidden: true, "aria-hidden": "true" });
    e.docBtn = dropdownButton({ class: "doc-btn", "aria-haspopup": "menu", "data-tip": liveTip("chrome.mainMenu.name", undefined, "chrome.mainMenu.about") },
      h("span", { class: "file-menu-glyph", html: icon("menu") }), e.recoveryBadge, e.docName, e.dirtyDot);
    // render() writes these two tooltips (they name the step), so they are not followed here.
    e.undo = iconBtn("undo", l("chrome.undo"), tip(t("chrome.undo"), `${mod}Z`), () => this.undoAnnounced());
    e.redo = iconBtn("redo", l("chrome.redo"), tip(t("chrome.redo"), `${mod}${shift}Z`), () => this.redoAnnounced());
    // Undo and Redo join the bar with the first edit: before it there is nothing to undo.
    e.undo.classList.add("hist");
    e.redo.classList.add("hist");
    // One toggle enters and leaves zen mode. It sits next to the Main menu, which zen mode
    // keeps too, so a top peek bringing back Undo and Redo never moves it.
    // Screen: the same menu as View → Screen (zen mode, full screen). It stays in zen mode, so full
    // screen is reachable there too. Where zen mode is the only choice it toggles zen mode itself.
    // Its name and tooltip are written on every render (Zen.syncScreenButton).
    e.zenBtn = iconBtn("scan", t(Zen.SCREEN_MENU_KEY), tip(t(Zen.SCREEN_MENU_KEY), undefined, t("zen.screenAbout")), undefined, { class: "icon zen-btn", "aria-haspopup": "menu" });
    Popovers.bindPopoverButton(this, e.zenBtn, () => {
      if (MainMenu.fullscreenItems(this).length) Popovers.menu(this, e.zenBtn, Zen.screenItems(this), "below");
      else this.setZenMode(!this.zenMode);
    });
    const lead = h("div", { class: "float bar lead", role: "toolbar", "aria-label": l("chrome.document") }, e.docBtn, e.zenBtn, h("span", { class: "sep hist" }), e.undo, e.redo);

    // Active tool and its main option. Each layout uses the same options trigger.
    const toolOptionsButton = (className: string) => {
      const button = dropdownButton({ class: `${className} tool-options-trigger`, "aria-haspopup": "dialog", "aria-label": l("panels.options") },
        h("span", { class: "tool-glyph" }));
      Popovers.bindPopoverButton(this, button, () => OptionsBar.openOptionsPopover(this, button));
      return button;
    };
    e.nativeOptions = h("div", { class: "native-options" });
    e.hostOptions = h("div", { class: "host-options-inline", hidden: true });
    this.hostOptionControls = new HostChromeControls(e.hostOptions);
    e.toolOptionsTrigger = toolOptionsButton("icon");
    e.options = h("div", { class: "float bar ctx", role: "toolbar", "aria-label": l("panels.options") }, e.toolOptionsTrigger, e.nativeOptions, e.hostOptions);
    e.optionsMore = toolOptionsButton("float options-more");

    // Quick actions: panel shortcuts, Export, a host's Fit, and Save, the primary action.
    e.panelsBtn = iconBtn("more", l(PANELS_MENU_KEY), liveTip(PANELS_MENU_KEY, undefined, "panels.menuAbout"), undefined, { "aria-haspopup": "menu" });
    Popovers.bindPopoverButton(this, e.panelsBtn, () => Popovers.menu(this, e.panelsBtn, MainMenu.panelsMenuItems(this, "toolbar"), "below"));
    e.exportBtn = iconBtn("share", l("chrome.export.name"), liveTip("chrome.export.name", `${mod}${shift}E`, this.opts.imageDownload ? "chrome.export.aboutDownload" : "chrome.export.about"), () => LazyDialogs.openExportDialog(this), { class: "icon export-btn" });
    // Save keeps its place right of Export. Its label is the accessible name and tooltip; the
    // indicator replaces the glyph while a save is pending, saved or failed.
    e.saveGlyph = h("span", { class: "save-glyph", "aria-hidden": "true", html: icon("save") });
    e.saveIndicator = h("span", { class: "save-indicator", hidden: true, "aria-hidden": "true" });
    e.saveBtn = h("button", { type: "button", class: "icon primary save-btn", hidden: true, onclick: () => void FileIO.save(this) }, e.saveGlyph, e.saveIndicator);
    // When space is tight, panel shortcuts yield to the shared Panels menu.
    e.redo.classList.add("opt2");
    // A host may name this button (HostChrome.fitLabel): its words are shown as given.
    const fitLabel = () => this.hostChrome?.fitLabel || t("chrome.fit");
    e.toolbarFit = iconBtn("fit", fitLabel, () => tip(fitLabel().replaceAll("|", "/"), "0"), () => this.viewport.fit(), { class: "icon toolbar-fit" });
    e.toolbarFit.hidden = true;
    const quickActions = h("div", { class: "float bar quick-actions", role: "toolbar", "aria-label": l(QUICK_ACTIONS_PANEL.labelKey) }, e.panelsBtn, h("span", { class: "sep" }), e.exportBtn, e.toolbarFit, e.saveBtn);
    // Close sits alone in an end bar right of Quick actions, apart from Save, so it is hard to hit by mistake.
    const closeLabel = () => (this.opts.closeLabel === undefined ? t("chrome.close.label") : read(this.opts.closeLabel));
    e.closeBar = this.opts.onClose
      ? endBar(CLOSE_BAR, iconBtn("close", closeLabel, () => closeLabel().replaceAll("|", "/"), () => void LazyDialogs.requestClose(this), { class: "icon close-btn" }))
      : null;

    e.hostControls = h("div", { class: "float bar host-controls", hidden: true });
    this.hostControls = new HostChromeControls(e.hostControls);
    e.hostStatus = this.hostToast.element;
    e.hostStatusLive = h("div", { class: "sr-only", role: "status", "aria-atomic": "true" });

    // Tool rail.
    e.rail = h("div", { class: "float rail", role: "toolbar", "aria-label": l("panels.tools"), "aria-orientation": "vertical" });
    // Generate (AI) is last; render() shows it once AI is ready. Its code loads on first use.
    for (const tool of AiTool.aiOption(this) ? [...TOOLS, AI_TOOL] : TOOLS) {
      if (tool.id === "shape") e.rail.append(h("span", { class: "rule", role: "separator" }));
      e.rail.append(
        h("button", {
          type: "button",
          "data-tool": tool.id,
          "aria-label": l(tool.nameKey),
          "aria-pressed": "false",
          // Generate's shortcut can be taken by a host tool: the tooltip names the one that works now.
          "data-tip": () => tip(t(tool.nameKey), tool === AI_TOOL ? AiTool.aiKey(this) : tool.key, t(tool.aboutKey)),
          html: icon(tool.icon),
          onclick: (ev: Event) => {
            // Narrowest hosts show only the current tool: pressing it opens the full set.
            if (this.app.classList.contains("tools-collapsed") && AiTool.isTool(this, tool.id)) return OptionsBar.toggleToolsPopover(this, ev.currentTarget as HTMLElement);
            AiTool.pickTool(this, tool.id);
          },
        }),
      );
    }

    // Palette bar: the current color and the palette's swatches, always in reach.
    e.wellB = h("span", { class: "b checks" });
    e.wellA = h("span", { class: "a checks" });
    e.well = h("button", { type: "button", class: "well", "aria-label": l("chrome.colors.label"), "aria-haspopup": "dialog", "data-tip": () => tip(t("chrome.colors.label"), t("chrome.colors.swap", { key: "X" }), t("chrome.colors.about")) }, e.wellB, e.wellA);
    Popovers.bindPopoverButton(this, e.well, () => LazyDialogs.openColors(this, "primary"));
    e.quick = h("div", { class: "quick", role: "listbox", "aria-label": l("chrome.colors.palette"), "aria-orientation": "horizontal" });
    roving(e.quick, ".swatch");
    // A mouse wheel moves along the strip.
    e.quick.addEventListener("wheel", (ev) => {
      if (e.quick.scrollWidth <= e.quick.clientWidth || Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
      ev.preventDefault();
      e.quick.scrollLeft += ev.deltaY;
    }, { passive: false });
    e.quick.addEventListener("scroll", () => Layout.syncQuickFade(this), { passive: true });
    e.quickOptions = toolOptionsButton("icon quick-options");
    e.palette = h("div", { class: "float palette", role: "toolbar", "aria-label": l("panels.colors") }, e.well, e.quick, e.quickOptions);

    // Stage
    e.canvas = h("canvas", { tabindex: 0, "aria-label": () => canvasLabel(t, this.editor.doc.width, this.editor.doc.height), role: "application", "aria-roledescription": l("chrome.canvas.role") });
    e.notice = this.noticeToast.element;
    // The first-run cue: a full line under the paper, or two words on it when there is no room below.
    e.startHint = h("div", { class: "start-hint", "aria-hidden": "true" },
      h("span", { class: "long" }, l((this.opts.chrome ?? "full") !== "full" ? "chrome.startHint.minimal"
        : matchMedia("(pointer: coarse)").matches ? "chrome.startHint.touch"
        : "chrome.startHint.pointer")),
      h("span", { class: "short" }, l("chrome.startHint.short")));
    e.stage = h("main", { class: "stage" }, e.canvas, e.startHint, h("div", { class: "drop" }, l("chrome.drop")));

    // Zoom
    const zoomButton = (className: string, label: HTMLSpanElement) => dropdownButton({
      class: className,
      "aria-haspopup": "menu",
      "data-tip": liveTip("chrome.zoom.name", undefined, "chrome.zoom.about"),
    }, label);
    e.zoomLabel = h("span", { class: "zoom-value" });
    e.zoom = zoomButton("zoom-btn", e.zoomLabel);
    e.paletteZoomLabel = h("span", { class: "zoom-value" });
    e.paletteZoom = zoomButton("palette-zoom", e.paletteZoomLabel);
    e.paletteZoom.hidden = true;
    e.palette.append(e.paletteZoom);
    e.coords = h("span", { class: "coords", "aria-label": l("chrome.pointerPosition"), hidden: true });
    const zoombar = e.zoomBar = h(
      "div",
      { class: "float zoombar", role: "toolbar", "aria-label": l("chrome.view") },
      // Fit leads the bar so its appearance grows the right-anchored bar leftward
      // without shifting the zoom buttons.
      (e.fit = iconBtn("fit", l("chrome.fit"), liveTip("chrome.fit", "0"), () => this.viewport.fit())),
      e.coords,
      iconBtn("minus", l("chrome.zoom.out"), liveTip("chrome.zoom.out", "−"), () => this.viewport.zoomStep(-1)),
      e.zoom,
      iconBtn("plus", l("chrome.zoom.in"), liveTip("chrome.zoom.in", "+"), () => this.viewport.zoomStep(1)),
    );
    e.fit.classList.add("zoom-fit");
    e.fit.hidden = true; // appears once the view has been zoomed or moved

    // Layers panel
    e.layerList = h("ul", { class: "layer-list", "aria-label": l(LAYERS_PANEL.labelKey) });
    e.layerProps = h("div", { class: "layer-props" });
    // Its handle (registerPanel) opens the Layers menu and moves the panel; New layer stays a button.
    const drawer = createPanelWindow(t, {
      id: "layers-panel",
      panel: LAYERS_PANEL.id,
      label: l(LAYERS_PANEL.labelKey),
      actions: [actions.newLayer.button],
      content: [e.layerList, e.layerProps],
      minimumHeight: () => layersMinimumHeight(),
    });
    e.drawer = drawer.element;
    const layersMinimumHeight = () => e.drawer.querySelector("header")!.offsetHeight
      + Math.max(40, e.layerList.querySelector<HTMLElement>(".layer")?.offsetHeight ?? 0);

    // Timeline
    // The timeline renames the button while it plays (frames-panel.ts): a change of language keeps that name.
    e.playBtn = iconBtn("play", () => t(this.playing ? "frames.pause" : "frames.play"), liveTip("frames.play", "Enter"), () => FramesPanel.togglePlay(this));
    e.onionBtn = actions.onion.button;
    e.onionBtn.setAttribute("aria-pressed", "false");
    e.frameList = h("div", { class: "frame-list", role: "listbox", "aria-label": l("panels.frames"), "aria-orientation": "horizontal" });
    e.frameDuration = h("input", { type: "number", min: 10, max: 10000, step: 10, "aria-label": l("panels.frameDuration"), "data-tip": liveTip("panels.frameTime", undefined, "panels.frameTimeAbout") });
    e.frameDuration.addEventListener("change", () => {
      const id = this.editor.activeFrameId;
      this.attempt(() => FramesPanel.setFrameDuration(this, id, e.frameDuration.value));
      e.frameDuration.value = String(this.editor.doc.frame(id)?.duration ?? "");
    });
    // Renders skip the value while it has focus: show the active frame's duration on the way out.
    e.frameDuration.addEventListener("blur", () => this.queueRender(Part.frames));
    const wide = <T extends HTMLElement>(el: T) => (el.classList.add("wide-only"), el);
    e.prevFrame = actions.previousFrame.button;
    e.nextFrame = actions.nextFrame.button;
    // The active host clip's name (controller.setClips); hidden without clips.
    e.clipName = h("span", { class: "clip-name", hidden: true });
    e.timelineControls = h("div", { class: "timeline-context", hidden: true });
    this.timelineControls = new HostChromeControls(e.timelineControls);
    e.frames = h(
      "section",
      { class: "float timeline", "aria-label": l(ANIMATE_PANEL.labelKey), hidden: true },
      wide(e.prevFrame),
      e.playBtn,
      wide(e.nextFrame),
      wide(e.onionBtn),
      wide(h("span", { class: "sep" })),
      wide(e.clipName),
      e.timelineControls,
      e.frameList,
      actions.newFrame.button,
      wide(actions.duplicateFrame.button),
      wide(actions.deleteFrame.button),
      wide(h("span", { class: "sep", "data-requires": "timing" })),
      wide(h("label", { class: "ms", "data-requires": "timing" }, h("span", { class: "sr-only" }, l("panels.duration")), e.frameDuration, "ms")),
    );

    e.exitMinimalZen = h("button", { type: "button", class: "float exit-zen", hidden: true, onclick: () => this.setZenMode(false) }, l("zen.exit"));
    e.zenHandles = Zen.buildZenHandles(this);
    e.live = h("div", { class: "sr-only", role: "status", "aria-live": "polite", "aria-atomic": "true" });
    e.tip = h("div", { class: "tip", "aria-hidden": "true", hidden: true });
    e.overflow = h("div", { class: "float dock-overflow", role: "region", "aria-label": l("chrome.workspaceControls"), tabindex: 0, hidden: true });
    // Toolbars come first in reading/tab order; the stage sits underneath them visually.
    e.recoveryNotice = this.recoveryToast.element;
    e.feedback = h("div", { class: "feedback toast-lane" }, e.hostStatus, e.notice, e.recoveryNotice);
    this.app = h("div", { class: "app", lang: this.locale, "data-chrome": this.opts.chrome ?? "full" }, lead, e.hostControls, quickActions, ...(e.closeBar ? [e.closeBar] : []), e.options, e.optionsMore, e.rail, e.palette, e.stage, zoombar, e.overflow, e.feedback, e.exitMinimalZen, ...e.zenHandles, e.live, e.hostStatusLive, e.tip);
    // Each bar's own menu group: what holding it, a secondary click and Main menu › Panels show above where it goes.
    const bars: Record<(typeof TOOLBARS)[number]["id"], { bar: BarSurface; menu?: () => MenuItem[] }> = {
      document: { bar: { element: lead } },
      tools: { bar: { element: e.rail, vertical: true } },
      options: { bar: { element: e.options } },
      colors: { bar: { element: e.palette }, menu: () => [
        { label: t("chrome.colors.label"), icon: "palette", run: () => LazyDialogs.openColors(this, "primary") },
        "sep",
        ...ColorsPanel.paletteMenuItems(this),
      ] },
      zoom: { bar: { element: zoombar }, menu: () => Status.zoomItems(this) },
      [QUICK_ACTIONS_PANEL.id]: { bar: { element: quickActions }, menu: () => MainMenu.panelVisibilityItems(this, "toolbar") },
    };
    for (const toolbar of TOOLBARS) this.registerPanel({ ...toolbar, ...bars[toolbar.id] });
    this.registerPanel({
      ...LAYERS_PANEL,
      kind: "side",
      surface: {
        ...drawer,
        minimumHeight: layersMinimumHeight,
        focusTarget: () => e.layerList.querySelector(".layer.selected .layer-select"),
      },
      changed: (open, user) => {
        if (user) this.drawerTouched = true;
        if (open) {
          // Thumbnails are not painted while the panel is closed: paint them all now.
          this.staleLayerThumbs.all = true;
          Thumbnails.queueThumbs(this);
          LayersPanel.renderLayers(this);
          LayersPanel.fitLayerPanelOnce(this);
          LayersPanel.queueLayerReveal(this);
        }
      },
      menu: (overflowOnly) => LayersPanel.layersPanelItems(this, overflowOnly),
    });
    this.registerPanel({
      ...ANIMATE_PANEL,
      kind: "animate",
      available: () => this.timelineAvailable,
      present: (open) => FramesPanel.presentTimeline(this, open),
      canUseLauncher: () => !!e.timelineControls.hidden,
      changed: (open, user) => {
        if (!open && user) this.framesDismissed = true;
        if (open) {
          this.staleFrameThumbs.all = true;
          Thumbnails.queueThumbs(this);
          FramesPanel.renderFrames(this);
        } else FramesPanel.stopPlay(this);
      },
      surface: {
        element: e.frames,
        focusTarget: () => e.frameList.querySelector(".frame-current"),
        // The handle leads the bar, before the transport, with a divider after it.
        attachHandle: (handle) => e.frames.prepend(handle, h("span", { class: "sep handle-sep" })),
      },
      menu: (overflowOnly) => FramesPanel.animatePanelItems(this, overflowOnly),
    });
    for (const definition of panels) this.registerPanel({ ...definition, kind: "side" });
    this.root.append(style, this.app);
  }

  registerPanel(definition: WorkspacePanel): void {
    const { id, surface } = definition;
    if (this.panels.has(id)) throw new Error(`Panel is already registered: ${id}`);
    const panel = new PanelRegistration(definition, () => this.togglePanel(id), this.t);
    this.panels.set(id, panel);
    if (panel.shortcut) this.els.panelsBtn.before(panel.shortcut);
    // On the workspace only: in a launcher, the overflow dock or zen mode it has no edge to leave.
    // The drag itself is rare, so its code loads on the first press (panel-drag.ts).
    const drag = () => lazyHandleDrag(
      () => this.canMovePanel(panel),
      () => import("./panel-drag.js").then((m) => m.panelDrag(this, panel, {
        bounds: () => Layout.chromeBounds(this),
        closePopovers: () => { while (this.popover) Popovers.closePopover(this); },
        refit: () => Layout.refitChrome(this),
      })),
    );
    const element = panel.element;
    if (element) {
      // Every panel: hold it for its menu, or hold and move it to another edge (panel-hold.ts).
      bindPanelHold(element, {
        canMove: () => this.canMovePanel(panel),
        drag: drag(),
        // Tooltips already step aside at the press (tooltips.ts).
        lift: () => { while (this.popover) Popovers.closePopover(this); },
        openMenu: () => MainMenu.openPanelMenu(this, panel, element),
      });
      element.toggleAttribute("data-artwork-overlay", panel.overlay);
    }
    if (panel.handle) {
      // A window's handle: a click opens its menu, a drag moves it at once (the drag binding first: it
      // swallows the click that ends a drag before the menu sees it).
      const handle = panel.handle;
      bindHandleDrag(handle, drag());
      Popovers.bindPopoverButton(this, handle, () => MainMenu.openPanelMenu(this, panel, handle));
    }
    if (surface && panel.chip) {
      const chip = panel.chip;
      surface.element.classList.add("float");
      surface.element.toggleAttribute("data-artwork-overlay", panel.overlay);
      this.els.zoomBar.before(surface.element, chip);
      this.dockablePanels.push({ panel, surface, chip });
      Popovers.bindPopoverButton(this, chip, () => Layout.openPanelChip(this, panel, surface, chip));
    }
    panel.sync(this.app, this.timelineCollapsed);
  }

  fittedChromeKey = "";
  /** A chrome change arrived mid-stroke or mid-gesture: refit once it ends (the next render). */
  refitPending = false;
  /** A panel is being dragged or is settling into its dock: the artwork refits once it rests (panel-drag.ts). */
  panelMoving = false;
  /** Runs before every refit of the artwork to the chrome (the AI bar measures its room there). */
  beforeRefit: (() => void) | null = null;
  /** Asks for a coalesced chrome frame (layout, then refit); set by Layout.observeChrome. */
  requestChromeFrame: () => void = () => {};

  layoutChrome(reconsiderLauncher = false): void {
    return Layout.layoutChrome(this, reconsiderLauncher);
  }

  lastCompact: boolean | null = null;

  get timelineShown(): boolean {
    return !this.timelineCollapsed && this.timelineAvailable && this.framesOpen;
  }

  /** Re-places the open popover (host resize, rotation, chrome changes). */
  repositionPopover: (() => void) | null = null;

  // ================================================================== zen mode (zen.ts)

  readonly zen = new Zen.ZenState();

  get zenMode(): boolean {
    return this.zen.on;
  }

  /** A host's timeline selector stays on screen in zen mode, so the strip collapses to it. */
  get timelineCollapsed(): boolean {
    return this.zenMode && !this.els.timelineControls.hidden;
  }

  setZenMode(on: boolean): void {
    return Zen.setZenMode(this, on);
  }

  // ================================================================== binding

  bind(): void {
    const ed = this.editor;
    const e = this.els;
    let canvasTap = false;
    this.app.addEventListener("pointerdown", (event) => {
      canvasTap = event.pointerType === "touch" && event.target === e.canvas;
    }, true);
    this.app.addEventListener("click", (event) => {
      // A touch can commit the first edit and reveal Undo before its compatibility
      // click is dispatched. That click still belongs to the canvas gesture.
      const fromCanvas = canvasTap;
      canvasTap = false;
      if (fromCanvas && event.detail > 0 && event.target !== e.canvas) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    const sub = <T>(off: T) => this.disposers.push(off as unknown as () => void);
    // Each editor event renders only the parts it can change (render-plan.ts); one microtask
    // renders everything asked for in the task.
    sub(ed.events.on("state", (change) => {
      this.queueRender(partsForChange(change));
      // Layer and frame counts: announce additions and deletions.
      const nl = ed.doc.layers.length;
      const nf = ed.doc.frames.length;
      if (this.lastCounts && this.lastCounts.doc === ed.doc) {
        if (nl !== this.lastCounts.layers) this.announce(this.t(nl > this.lastCounts.layers ? "announce.layerAdded" : "announce.layerDeleted"));
        else if (nf !== this.lastCounts.frames) this.announce(nf > this.lastCounts.frames ? this.t("announce.frameAdded", { number: ed.doc.frameIndex(ed.activeFrameId) + 1 }) : this.t("announce.frameDeleted"));
      }
      this.lastCounts = { doc: ed.doc, layers: nl, frames: nf };
      if (ed.tool !== this.lastAnnouncedTool) {
        const nameKey = TOOLS.find((t) => t.id === ed.tool)?.nameKey ?? (ed.tool === "hand" ? HAND_TOOL_KEY : null);
        if (this.lastAnnouncedTool) this.announce(nameKey ? this.t(nameKey) : ed.tool);
        this.lastAnnouncedTool = ed.tool;
      }
    }));
    sub(ed.events.on("document", (doc) => this.els.canvas.setAttribute("aria-label", canvasLabel(this.t, doc.width, doc.height))));
    e.canvas.setAttribute("aria-label", canvasLabel(this.t, ed.doc.width, ed.doc.height));
    sub(ed.events.on("document", () => {
      this.drawerTouched = false;
      this.aiTool.quietLayers.clear();
      this.lastLayersKey = "";
      this.lastFramesKey = "";
      FramesPanel.stopPlay(this);
      this.queueRender();
    }));
    sub(ed.events.on("pixels", ({ frameId, layerId, rect, layerProperties }) => {
      if (!layerProperties) Thumbnails.markThumbs(this, frameId, layerId, rect);
      else if (layerProperties === "appearance") {
        this.staleFrameThumbs.all = true;
        Thumbnails.queueThumbs(this);
      }
    }));
    sub(ed.events.on("document", (doc) => {
      this.cancelHostImageDownload?.();
      this.hasArt = !doc.layers.every((l) => doc.frames.every((f) => !doc.peekCel(l.id, f.id) || doc.peekCel(l.id, f.id)!.isEmpty()));
      this.hasHistory = false;
      // A host session owns its own guidance: the editor's first-run cue never shows there.
      if (this.hasArt || doc.host) this.els.startHint.hidden = true;
      this.staleLayerThumbs.all = true;
      this.staleFrameThumbs.all = true;
      this.callHost(() => this.opts.onDocumentChange?.());
    }));
    sub(ed.events.on("frame", () => {
      // Choosing a frame while playing stops playback on the chosen frame.
      if (this.playing) FramesPanel.stopPlay(this, false);
      // Navigation: the layer thumbnails show the new frame; frame thumbnails are unchanged.
      this.staleLayerThumbs.all = true;
      Thumbnails.queueThumbs(this);
    }));
    sub(ed.events.on("history", () => {
      FramesPanel.stopPlay(this);
      setProp(this.els.startHint, "hidden", true); // the first mark dismisses the hint for good
      this.queueRender(0); // the history buttons and title
      this.hasArt = true;
    }));
    sub(ed.events.on("overlay", () => Status.renderCoords(this)));
    sub(ed.events.on("history", () => this.callHost(() => this.opts.onChange?.())));
    sub(ed.events.on("notice", (n) => this.notify(this.say(n), n.tone)));
    sub(ed.events.on("refused", (r) => {
      if (!ed.quietRefusals) this.notify(this.say(r), "info");
    }));
    this.viewport.onPlaybackTap = () => FramesPanel.stopPlay(this);
    // Touch: a two-finger tap undoes, a three-finger tap redoes. The notice says what happened.
    this.viewport.onMultiTap = (fingers) => {
      const h = ed.doc.history;
      if (fingers === 2) {
        const label = h.undoLabel;
        const outcome = this.undoAnnounced();
        if (outcome === "undone") this.notify(label ? this.t("announce.undoStep", { label: this.historyLabel(label) }) : this.t("announce.undo"));
        else if (outcome === "cancelled") this.notify(this.t("announce.cancelled"));
        else if (outcome === "restored") this.notify(this.t("announce.undoDiscard"));
      } else if (fingers === 3) {
        const label = h.redoLabel;
        if (this.redoAnnounced() === "redone") this.notify(label ? this.t("announce.redoStep", { label: this.historyLabel(label) }) : this.t("announce.redo"));
      } else if (fingers >= 4 && this.app.dataset.chrome !== "none") {
        // Procreate's full-screen gesture.
        this.setZenMode(!this.zenMode);
      }
    };
    Zen.bindZen(this);
    // Playback marks the frame on screen in the timeline; the edit frame stays highlighted as before.
    // With host clips the mark goes on the position playing, so a repeated frame is marked once.
    sub(ed.events.on("display", (id) => {
      for (const b of this.els.frameList.querySelectorAll<HTMLElement>(".frame")) {
        const on = ed.playing && (b.dataset.occ !== undefined ? b.dataset.occ === String(ed.playOccurrence) : b.dataset.id === id);
        toggleClass(b, "frame-playing", on);
      }
    }));
    // A change of clip stops playback where the edit target is.
    sub(ed.events.on("clip", () => {
      if (this.playing) FramesPanel.stopPlay(this, false);
    }));
    sub(ed.events.on("dirty", (d) => {
      setProp(e.dirtyDot, "hidden", !d);
      this.queueRender(0); // the title and Main menu name
      this.callHost(() => this.opts.onDirtyChange?.(d));
      this.app.dispatchEvent(new CustomEvent("pixiful-dirty", { detail: d, bubbles: true, composed: true }));
    }));

    roving(e.frameList, ".frame");
    Popovers.bindPopoverButton(this, e.docBtn, () => MainMenu.openDocMenu(this));
    Popovers.bindPopoverButton(this, e.zoom, () => Popovers.menu(this, e.zoom, Status.zoomItems(this), undefined, this.t("chrome.zoom.name")));
    Popovers.bindPopoverButton(this, e.paletteZoom, () => Popovers.menu(this, e.paletteZoom, Status.zoomItems(this), undefined, this.t("chrome.zoom.name")));

    const host = this.root.host as HTMLElement;
    // Leaving the page with unsaved work asks the host to store it now, before any debounce.
    this.disposers.push(watchPageLeave(window, () => ({ dirty: ed.dirty, version: ed.doc.history.revision }),
      (reason) => host.dispatchEvent(new CustomEvent("persistrequest", { detail: { reason } }))));
    // Re-rendering a panel can remove the focused button, which would drop
    // focus to <body> and silently disable shortcuts. Track focus and restore it.
    const focusIn = () => (this.hasFocus = true);
    const focusOut = (ev: FocusEvent) => {
      const next = ev.relatedTarget as Node | null;
      if (next && (host.contains(next) || this.root.contains(next))) return;
      if (next) this.hasFocus = false;
    };
    host.addEventListener("focusin", focusIn);
    host.addEventListener("focusout", focusOut);
    this.disposers.push(() => {
      host.removeEventListener("focusin", focusIn);
      host.removeEventListener("focusout", focusOut);
    });
    const keydown = (ev: KeyboardEvent) => Keyboard.onKey(this, ev);
    const keyup = (ev: KeyboardEvent) => {
      if (ev.key === " " && ed.tool === "hand") ed.releaseTool();
      if (ev.key === "Alt" && ed.tool === "picker") ed.releaseTool();
    };
    host.addEventListener("keydown", keydown);
    host.addEventListener("keyup", keyup);
    const blur = () => ed.releaseTool();
    window.addEventListener("blur", blur);
    const paste = (ev: ClipboardEvent) => void FileIO.onPaste(this, ev);
    host.addEventListener("paste", paste as EventListener);
    this.disposers.push(() => {
      host.removeEventListener("keydown", keydown);
      host.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", blur);
      host.removeEventListener("paste", paste as EventListener);
    });

    // drag & drop files onto the stage
    const st = e.stage;
    st.addEventListener("dragover", (ev) => {
      if (![...(ev.dataTransfer?.types ?? [])].includes("Files")) return;
      ev.preventDefault();
      if (this.editor.doc.can("replaceDocument")) st.classList.add("dragging");
    });
    st.addEventListener("dragleave", () => st.classList.remove("dragging"));
    st.addEventListener("drop", (ev) => {
      ev.preventDefault();
      st.classList.remove("dragging");
      const file = ev.dataTransfer?.files?.[0];
      if (file && this.editor.doc.can("replaceDocument")) void FileIO.openFile(this, file);
    });
    this.els.canvas.addEventListener("pointermove", () => (this.kbdCursor = false));
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => this.refreshTheme();
    scheme.addEventListener("change", onScheme);
    this.disposers.push(() => scheme.removeEventListener("change", onScheme));
    this.app.addEventListener("pixiful-error", (ev) => {
      const err = (ev as CustomEvent).detail;
      if (err instanceof EditRefusedError) return; // already shown
      this.notify(this.say(err), "error");
    });
    // The chrome fades while a stroke is in progress; the class always mirrors editor state.
    this.app.addEventListener("pointerdown", (ev) => {
      const b = (ev.composedPath()[0] as HTMLElement | undefined)?.closest?.("button");
      this.lastPressed = b instanceof HTMLButtonElement ? b : null;
    }, true);
    Tooltips.bindTips(this);
  }

  /** True once the document holds any pixels (the first-run cue then steps back). */
  hasArt = false;
  /** True once this document has had something to undo or redo (Undo and Redo are then on screen). */
  hasHistory = false;


  // ================================================================== render

  /** Renames the document (the bar, its accessible name and exports follow). */
  setTitle(title: string): void {
    this.title = title;
    this.queueRender();
  }

  /** Asks for a render at the end of this task; `parts` (render-plan.ts) narrows what it updates. */
  queueRender(parts: number = ALL_PARTS): void {
    this.renderParts |= parts;
    if (this.renderQueued) return;
    this.renderQueued = true;
    queueMicrotask(() => {
      this.renderQueued = false;
      const queued = this.renderParts;
      this.renderParts = 0;
      this.render(queued);
    });
  }

  /** Parts asked for by queueRender since the queued render last ran. */
  renderParts = 0;

  hasFocus = false;

  /** Puts focus back on the canvas when a re-render removed the focused control. */
  restoreFocus(): void {
    if (!this.hasFocus || this.root.activeElement) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== this.root.host) return;
    this.els.canvas.focus({ preventScroll: true });
  }

  /** Layout work asked for in this task. One microtask runs it, however many changes asked. */
  layoutRequest: { always: boolean; refit: boolean; refitIfPending: boolean; reconsiderLauncher: boolean } | null = null;
  /** The layout inputs the chrome was last laid out with (see layoutKey). */
  lastLayoutKey = "";
  /** The chrome as the last layout pass left it (see layoutSignature). */
  layoutSignature = "";

  /**
   * Brings the UI up to date with the editor. The chrome always follows; `parts` (render-plan.ts)
   * says which of the rest may have changed. A value that is already shown is not written again.
   */
  render(parts: number = ALL_PARTS): void {
    queueMicrotask(() => this.restoreFocus());
    toggleClass(this.app, "stroking", this.editor.stroking);
    Zen.syncScreenButton(this);
    // A label or value can move a bar without changing its outer size: a host chrome change
    // always lays out and refits. Otherwise layout runs only when a layout input changed.
    // Neither moves the chrome during a stroke: a host chrome change stays pending until the
    // render that ends the stroke.
    if (!this.editor.stroking) {
      if (this.hostChromeChanged) Layout.requestLayout(this, { refit: true });
      else Layout.requestLayout(this, { always: false, refitIfPending: true });
      this.hostChromeChanged = false;
    }
    const ed = this.editor;
    const doc = ed.doc;
    const e = this.els;
    // A focused button that becomes disabled drops keyboard focus to the page in Chromium and
    // Firefox, and with it every shortcut. Focus moves to the other history button, or the canvas.
    const undoOff = !doc.history.canUndo && !ed.floating;
    const redoOff = !doc.history.canRedo;
    if (!undoOff) setProp(e.undo, "disabled", false);
    if (!redoOff) setProp(e.redo, "disabled", false);
    const focused = this.root.activeElement;
    if ((focused === e.undo && undoOff) || (focused === e.redo && redoOff)) {
      const other = focused === e.undo ? e.redo : e.undo;
      ((other === e.undo ? undoOff : redoOff) ? e.canvas : other).focus({ preventScroll: true });
    }
    setProp(e.undo, "disabled", undoOff);
    setProp(e.redo, "disabled", redoOff);
    // Once this document has history the buttons stay, enabled or not, so nothing jumps about.
    if (!e.undo.disabled || !e.redo.disabled) this.hasHistory = true;
    toggleClass(this.app, "has-history", this.hasHistory);
    const { undoLabel, redoLabel } = doc.history;
    setTip(e.undo, tip(undoLabel ? this.t("chrome.undoStep", { label: this.historyLabel(undoLabel) }) : this.t("chrome.undo"), `${mod}Z`));
    setTip(e.redo, tip(redoLabel ? this.t("chrome.redoStep", { label: this.historyLabel(redoLabel) }) : this.t("chrome.redo"), `${mod}${shift}Z`));
    setProp(e.dirtyDot, "hidden", !ed.dirty);
    setText(e.docName, this.shownName);
    if (this.title !== this.shownTitle) {
      // The standalone app mirrors the name in the browser tab.
      this.shownTitle = this.title;
      this.app.dispatchEvent(new CustomEvent("pixiful-title", { detail: this.title, bubbles: true, composed: true }));
    }
    setAttr(e.docBtn, "aria-label", this.t(ed.dirty ? "chrome.mainMenu.labelUnsaved" : "chrome.mainMenu.label", { title: this.shownName }));
    setTip(e.docBtn, tip(this.shownName, undefined, this.t(ed.doc.can("replaceDocument") ? (ed.dirty ? "chrome.mainMenu.aboutUnsaved" : "chrome.mainMenu.aboutSaved") : "chrome.mainMenu.aboutLocked")));
    if (this.recoveryAttention) setAttr(e.docBtn, "aria-description", read(this.recoveryAttention));
    // File actions follow the host policy: an action the policy refuses is not offered.
    setProp(e.exportBtn, "hidden", !this.canOpenExport);
    for (const control of this.app.querySelectorAll<HTMLElement>("[data-requires]")) {
      const capability = control.dataset.requires as "layers" | "frames" | "timing";
      setProp(control, "hidden", !ed.doc.can(capability));
    }
    for (const action of Object.values(this.panelActions)) action.sync();
    toggleClass(e.exportBtn, "opt", this.saveShown);
    HostTools.renderSaveButton(this);
    if (parts & Part.tool) {
      // A host tool with a native button (controller.setHostTools) is current while its interaction is active.
      const hostOn = this.hostTools.findIndex((t) => t.active());
      // Any other tool (or Same color) ends Generate; a held tool (Space, Alt) returns to it.
      AiTool.syncAiTool(this);
      const aiReady = AiTool.aiVisible(this);
      for (const b of e.rail.querySelectorAll<HTMLButtonElement>("button[data-tool]")) {
        const ai = b.dataset.tool === AI_TOOL.id;
        const on = AiTool.isTool(this, b.dataset.tool as ToolId);
        if (ai) setTip(b, tip(this.t(AI_TOOL.nameKey), AiTool.aiKey(this), this.t(AI_TOOL.aboutKey)));
        setAttr(b, "aria-pressed", String(ed.hostTool === null && on));
        // The editor's own tool, pressed or not: a collapsed dock keeps showing it (and it opens the tool list),
        // so the dock is never empty while a host tool without a button is active.
        toggleAttr(b, "data-current", hostOn < 0 && on);
        setProp(b, "hidden", !ed.toolAllowed(ai ? "select" : b.dataset.tool as ToolId) || (ai && !aiReady));
      }
      for (const b of e.rail.querySelectorAll<HTMLButtonElement>("button[data-host-tool]")) {
        const on = Number(b.dataset.hostTool) === hostOn;
        setAttr(b, "aria-pressed", String(on));
        toggleAttr(b, "data-current", on);
      }
      setData(e.stage, "tool", ed.hostTool !== null ? "host" : ed.tool);
      setStyle(e.canvas, "cursor", ed.hostTool !== null ? (this.viewport.interactionCursor ?? "default") : ed.tool === "hand" ? "grab" : ed.tool === "move" ? "move" : "crosshair");
    }
    if (parts & Part.options) OptionsBar.renderOptions(this);
    // A popover whose control left the screen (the tool changed) closes with it.
    if (this.popover && this.popoverAnchor && !this.popoverAnchor.isConnected) Popovers.closePopover(this);
    if (parts & Part.colors) ColorsPanel.renderColors(this);
    if (parts & Part.layers) LayersPanel.renderLayers(this);
    if (parts & Part.frames) FramesPanel.renderFrames(this);
    if (parts & Part.status) Status.renderStatus(this);
    // The layers panel opens by itself the first time a second layer exists, unless AI's Keep added it:
    // that one is said in a toast with Show, so the workspace never reflows at the moment of commit (round 6 QA, D1).
    const quiet = this.aiTool.quietLayers;
    if (!this.drawerTouched && (quiet.size ? doc.layers.filter((l) => !quiet.has(l.id)).length : doc.layers.length) > 1 && !this.drawerOpen && this.app.clientWidth >= 900) this.setPanelEnabled(LAYERS_PANEL.id, true, false);
    if (this.timelineAvailable && doc.frames.length > 1 && !this.framesOpen && !this.framesDismissed) this.setPanelEnabled(ANIMATE_PANEL.id, true, false);
    if (this.syncPanels()) this.queuePanelLayout();
    setTip(this.panels.get(LAYERS_PANEL.id)!.shortcut!, tip(this.t(LAYERS_PANEL.labelKey), undefined,
      doc.layers.length > 1 ? this.t("panels.layersCount", { count: doc.layers.length }) : this.t("panels.layersAbout")));
    setAttr(e.onionBtn, "aria-pressed", String(ed.onionSkin));
  }

  framesDismissed = false;
  shownTitle = "";

  hostChrome: HostChrome | null = null;
  matchesHostTool = () => false;

  hostControls!: HostChromeControls;
  timelineControls!: HostChromeControls;
  hostOptionControls!: HostChromeControls;
  protectedChromeBottom = 0;
  paintPaletteSession: string | undefined;

  get activeHostOptions(): HostChrome["toolOptions"] {
    const options = this.hostChrome?.toolOptions;
    if (!this.matchesHostTool() || (options?.wholeLayerOnly && (this.editor.selection || this.editor.floating))) {
      return undefined;
    }
    return options;
  }

  lastOptionsKey = "";
  /** The icon the tool options buttons show (a tool icon name or a host tool's icon). */
  shownToolGlyph: unknown = undefined;
  hostChromeChanged = false;

  /** Re-renders the tool-options popover, when open. */
  optionsPopRefresh: (() => void) | null = null;

  lastPaletteKey = "";

  get paintColors(): readonly Color[] {
    return this.editor.paintPalette ?? this.editor.doc.palette;
  }

  quickKey = "";

  /** Re-renders the open color popover, if any. */
  colorsRefresh: (() => void) | null = null;

  lastLayersKey = "";
  lastLayerPropertiesKey = "";
  lastActiveLayerId = "";
  layerRevealFrame = 0;

  /** The layer rows (newest on top), keyed by layer: a row and its thumbnail live as long as its layer. */
  layerRows: KeyedList<Layer> | null = null;

  opacityRange: HTMLInputElement | null = null;
  dialogCount = 0;
  readonly transientDialogs = new Set<(force: boolean) => void>();
  /** Last export scale chosen per format (starts at 1×, like the API). */
  exportScale: Record<string, number> = {};
  /** True while the canvas crosshair is driven by the keyboard (pointer movement clears it). */
  kbdCursor = false;

  /** Undo or redo, announcing what changed (WCAG 4.1.3 status messages). */
  /**
   * Undo, with one rule for every route (keyboard, toolbar, menu, element, controller, touch):
   * something live (a host gesture, a stroke or drag, a floating selection) is cancelled first and
   * nothing else changes; only when nothing is live is the last committed step undone. The
   * announcement says what actually happened. Returns the outcome.
   */
  undoAnnounced(): "cancelled" | "undone" | "restored" | "nothing" {
    const ed = this.editor;
    if (this.viewport.gestureActive) {
      this.viewport.cancelHostGesture("undo");
      this.announce(this.t("announce.cancelled"));
      return "cancelled";
    }
    if (ed.floating) {
      const pasted = !ed.floating.lifted;
      ed.undo(); // puts the floating pixels back (a paste was never in the cel)
      this.announce(this.t(pasted ? "announce.pasteCancelled" : "announce.selectionPutBack"));
      return "cancelled";
    }
    if (ed.stroking) {
      ed.undo(); // cancels only the stroke in progress
      this.announce(this.t("announce.strokeCancelled"));
      return "cancelled";
    }
    // Right after Generate's Discard, Undo brings the paid results back (round 6 QA, F4).
    if (this.aiOn && this.aiTool.surface?.undo()) return "restored";
    const label = ed.doc.history.undoLabel;
    if (!label) return "nothing";
    ed.undo();
    this.announce(this.t("announce.undid", { label: this.historyLabel(label) }));
    return "undone";
  }

  /** Redo; ignored while something is live (a stroke, a drag or a host gesture comes first). */
  redoAnnounced(): "redone" | "nothing" {
    const ed = this.editor;
    // A floating block is live too: Redo would first have to place (or put back) it.
    if (this.viewport.gestureActive || ed.stroking || ed.floating) return "nothing";
    const label = ed.doc.history.redoLabel;
    if (!label) return "nothing";
    ed.redo();
    this.announce(this.t("announce.redid", { label: this.historyLabel(label) }));
    return "redone";
  }

  lastAnnouncedTool = "";
  lastCounts: { doc: PixelDocument; layers: number; frames: number } | null = null;

  /** Polite screen-reader announcement. */
  announce(text: string): void {
    // A repeated message gets a no-break space so VoiceOver announces it again.
    this.els.live.textContent = this.els.live.textContent === text ? `${text}\u00a0` : text;
  }

  /** Cancels an in-flight export (Esc in the export dialog). */
  exportAbort: AbortController | null = null;
  cancelHostImageDownload: (() => void) | null = null;
  lastPressed: HTMLButtonElement | null = null;
  opacityOut: HTMLOutputElement | null = null;

  lastFrameListWidth = 0;
  lastFramesKey = "";

  /** The frame tiles, keyed by position and frame: a tile and its thumbnail live as long as both stay. */
  frameTiles: KeyedList<FrameTile> | null = null;
  lastTilesKey = "";

  /** Thumbnails needing a redraw, tracked separately for the two panels. */
  staleLayerThumbs = { all: true, ids: new Set<string>() };
  staleFrameThumbs = { all: true, ids: new Set<string>() };

  // ================================================================== panels

  queuePanelLayout(): void {
    Layout.requestLayout(this, { refit: true, reconsiderLauncher: true });
  }

  syncPanels(): boolean {
    let changed = false;
    for (const panel of this.panels.values()) changed = panel.sync(this.app, this.timelineCollapsed) || changed;
    return changed;
  }

  setPanelEnabled(id: string, enabled: boolean, user = true): void {
    const panel = this.panels.get(id)!;
    if (panel.enabled === enabled) return;
    panel.enabled = enabled;
    // Turned on while hidden by zen mode: show it on its edge for a moment so the change is seen.
    if (enabled) Zen.flashNewZenGroups(this);
    panel.sync(this.app, this.timelineCollapsed);
    panel.definition.changed?.(enabled, user);
    this.queuePanelLayout();
  }

  togglePlay(): void {
    return FramesPanel.togglePlay(this);
  }

  /** Stops playback. `keepShown` (standalone only) leaves the timeline on the frame that was showing. */
  stopPlay(keepShown = true): void {
    return FramesPanel.stopPlay(this, keepShown);
  }

  /** `message` may name a place in the menus as `{ path: [...] }`: it shows as one chip, "Main menu › AI › Use AI". */
  notify(message: string | ReadonlyArray<string | { path: readonly string[] }>, tone: "info" | "error" = "info", duration = tone === "error" ? 6000 : 2600): void {
    const n = this.els.notice;
    const parts = typeof message === "string" ? [message] : message;
    n.replaceChildren(...parts.map((p) => (typeof p === "string" ? p : h("span", { class: "menu-path" }, p.path.join(" › ")))));
    n.dataset.tone = tone;
    this.announce(parts.map((p) => (typeof p === "string" ? p : p.path.join(", "))).join(""));
    this.noticeToast.show(duration);
  }

  // ================================================================== popovers & menus

  recoveryNoticeShown = false;
  /** The Main menu description while recoverable work waits (it replaces the tooltip line). */
  recoveryAttention: Text | null = null;

  refreshRecoveryAttention(): void {
    return RecoveryAttention.refreshRecoveryAttention(this);
  }

  panelVisible(id: string): boolean {
    return this.panels.get(id)?.enabled ?? false;
  }

  /** The edges a panel can use now. Host selectors in Animate's strip need a row: it keeps to the bottom or top while they show. */
  panelDocks(panel: PanelRegistration): readonly Dock[] {
    const rowOnly = panel.definition.kind === "animate" && !this.els.timelineControls.hidden;
    return rowOnly ? panel.docks.filter((dock) => dock === "bottom" || dock === "top") : panel.docks;
  }

  /** The edge a panel is laid out on: its chosen one, or its default where this layout does not offer that. */
  panelDock(panel: PanelRegistration): Dock {
    const docks = this.panelDocks(panel);
    return docks.includes(panel.dock) ? panel.dock : docks[0] ?? panel.docks[0] ?? "right";
  }

  /** Whether a panel can be moved to another edge now (panel-hold.ts, panel-window.ts bindHandleDrag). */
  canMovePanel(panel: PanelRegistration): boolean {
    const element = panel.element;
    if (!element || this.panelDocks(panel).length < 2 || this.zenMode || element.parentElement !== this.app || !element.offsetWidth) return false;
    if (element.hasAttribute("data-launcher")) return false;
    return panel.definition.kind === "toolbar" || element.hasAttribute("data-docked");
  }

  /** Docks a panel to one of its edges, remembers it on this device, and lays out at once. */
  setPanelDock(id: string, dock: Dock): void {
    const panel = this.panels.get(id);
    if (!panel || !panel.docks.includes(dock) || panel.dock === dock) return;
    panel.dock = dock;
    // Phone and wide layouts each keep their own choice (PanelRegistration.dock).
    writePanelPrefs(id, { [panel.phone ? "phoneDock" : "dock"]: dock === panel.home ? undefined : dock });
    // Laid out now, so a drop can animate from where the panel was let go to where it settles.
    this.layoutChrome();
    this.requestChromeFrame();
  }

  /** Lets a panel float over the artwork, or keeps the artwork clear of it (remembered on this device). */
  setPanelOverlay(id: string, overlay: boolean): void {
    const panel = this.panels.get(id);
    const element = panel?.element;
    if (!panel || !element || panel.overlay === overlay) return;
    panel.overlay = overlay;
    writePanelPrefs(id, { overlay: overlay === (panel.definition.surface?.artwork === "overlay") ? undefined : overlay });
    // The chrome observer sees the attribute and refits the artwork.
    element.toggleAttribute("data-artwork-overlay", overlay);
  }

  togglePanel(id: string): void {
    const panel = this.panels.get(id);
    if (panel?.available) this.setPanelEnabled(id, !panel.enabled);
  }

  colorsPinned = false;

  /**
   * The color popover: primary/secondary targets, the palette, and a picker.
   * It can be pinned open for palette work.
   */
  openColors(initial: "primary" | "secondary"): void {
    return LazyDialogs.openColors(this, initial);
  }

  openFrameMenuLabels = "";

  createPanelActions() {
    const ed = this.editor;
    const layers = () => ed.doc.can("layers");
    const frames = () => ed.doc.can("frames");
    const noClip = () => !!ed.clips && !ed.activeClip;
    const action = (definition: Parameters<typeof createPanelAction>[1]) => createPanelAction(this.t, definition);
    return {
      newLayer: action({ labelKey: "panels.newLayer", icon: "plus", kbd: `${shift}N`, allowed: layers, run: () => ed.addLayer() }),
      newFrame: action({ labelKey: "panels.newFrame", icon: "plus", kbd: `${alt}N`, allowed: frames, run: () => ed.addFrame(false) }),
      duplicateFrame: action({ labelKey: "panels.duplicateFrame", icon: "duplicate", kbd: `${shift}${alt}N`, allowed: frames, run: () => ed.addFrame(true) }),
      deleteFrame: action({ labelKey: "panels.deleteFrame", icon: "trash", allowed: frames, disabled: () => ed.doc.frames.length <= 1,
        run: () => ed.doc.removeFrame(ed.activeFrameId) }),
      // With host clips but none active there is nothing to step through ("No clip").
      previousFrame: action({ labelKey: "panels.previousFrame", icon: "prev", kbd: ",", disabled: noClip, run: () => ed.stepFrame(-1) }),
      nextFrame: action({ labelKey: "panels.nextFrame", icon: "next", kbd: ".", disabled: noClip, run: () => ed.stepFrame(1) }),
      onion: action({ labelKey: "panels.onion", icon: "onion", kbd: "O", aboutKey: "panels.onionAbout",
        allowed: () => !this.viewport.hasDisplay, checkbox: () => ed.onionSkin,
        run: () => ed.setOnionSkin(!ed.onionSkin) }),
    };
  }

  // ================================================================== dialogs

  openNewDialog(): void {
    return LazyDialogs.openNewDialog(this);
  }

  openResizeDialog(): void {
    return LazyDialogs.openResizeDialog(this);
  }

  get canOpenExport(): boolean {
    return !!this.opts.imageDownload || this.editor.doc.can("export");
  }

  openExportDialog(): void {
    return LazyDialogs.openExportDialog(this);
  }

  openShortcuts(): void {
    return LazyDialogs.openShortcuts(this);
  }

  // ================================================================== file operations

  newDocument(width: number, height: number, background?: Color): void {
    return FileIO.newDocument(this, width, height, background);
  }

  async openFromPicker(): Promise<void> {
    return FileIO.openFromPicker(this);
  }

  async openFile(file: File): Promise<void> {
    return FileIO.openFile(this, file);
  }

  /** Opens an image or project; replaces the current document. */
  openGeneration = 0;

  get historyOptions() {
    return { maxBytes: (this.opts.historyLimitMB ?? 128) * 1024 * 1024 };
  }

  /**
   * Opens an image or project; replaces the current document. When opens
   * overlap, only the most recent request is applied.
   */
  async open(source: ImageSource | { project: unknown }): Promise<void> {
    return FileIO.open(this, source);
  }

  /** Re-attaches a document kept across an element disconnect. */
  adoptDocument(doc: PixelDocument, title: string): void {
    return FileIO.adoptDocument(this, doc, title);
  }

  async loadPalette(): Promise<void> {
    return FileIO.loadPalette(this);
  }

  async exportImage(opts: ExportOptions = {}, source?: PixelDocument, frameId?: string): Promise<Blob> {
    return FileIO.exportImage(this, opts, source, frameId);
  }

  async projectBlob(source?: PixelDocument): Promise<Blob> {
    return FileIO.projectBlob(this, source);
  }

  async downloadProject(): Promise<void> {
    return FileIO.downloadProject(this);
  }

  /** Checks a capability; a refusal is shown as a notice through the refusal event. */
  allowed(cap: Parameters<PixelDocument["can"]>[0]): boolean {
    if (this.editor.doc.can(cap)) return true;
    try {
      this.editor.doc.requireCapability(cap);
    } catch {
      /* reported through the refusal event */
    }
    return false;
  }

  /** Runs a host callback; a throwing host never interrupts the editor's own bookkeeping. */
  callHost(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      if (typeof reportError === "function") reportError(err);
      else console.error(err);
    }
  }

  /** Runs a UI action; refusals were already shown, other errors become a notice. */
  attempt(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      if (!(err instanceof EditRefusedError)) this.notify(this.say(err), "error");
    }
  }

  /**
   * Builds the save payload from one frozen copy of the document, so every
   * format describes the same revision even if the user keeps drawing.
   */
  async buildSaveResult(): Promise<{ result: SaveResult; revision: number; doc: PixelDocument }> {
    return FileIO.buildSaveResult(this);
  }

  // ---------------------------------------------------------------- host Save control

  /** Host tools with native buttons (controller.setHostTools), in rail order. */
  hostTools: HostToolEntry[] = [];

  /** True when a letter is one of the editor's own shortcuts (a host tool may not use it). */
  reservedKey(key: string): boolean {
    return HostTools.reservedKey(this, key);
  }

  /**
   * Puts the host's tools in the native tool controls, after the built-in tools: the rail, the compact
   * dock (the same element) and the tools popover. An empty list removes them.
   */
  setHostTools(tools: HostToolEntry[]): void {
    return HostTools.setHostTools(this, tools);
  }

  /** Host session Save button: set by controller.setSaveControl(); null leaves the `onSave` default. */
  hostSaveControl: { visible: boolean; label: string | null; compactLabel: string | null; feedback?: "button"; detail?: string } | null = null;
  /** Host session Save state: set by controller.setSaveState(). */
  hostSaveStatus: "idle" | "saving" | "saved" | "error" = "idle";
  /** The host's own message for its save state, or "" (HostTools.hostSaveText adds the editor's words). */
  hostSaveMessage = "";

  /**
   * Save is always offered unless turned off (`saveButton: false`, setSaveControl({ visible: false })):
   * a host session's Save requests the host's save, `onSave` hands over the result, and otherwise
   * Save downloads the project file unless the host turned project files off (`projectDownload: false`).
   */
  get saveShown(): boolean {
    if (this.hostSaveControl) return this.hostSaveControl.visible;
    if (this.opts.saveButton === false) return false;
    return this.canSave;
  }

  /** Whether saving is possible at all (a host session, onSave or a project download), shown or not. */
  get canSave(): boolean {
    return !!this.editor.doc.host || !!this.opts.onSave || this.opts.projectDownload !== false;
  }

  /** The open "Save changes before closing?" prompt, if any (close.ts). */
  closePrompt: Promise<boolean> | null = null;
  /** Told each host save state (setSaveState), e.g. by a close waiting for the host's save. */
  readonly hostSaveListeners = new Set<(status: "idle" | "saving" | "saved" | "error") => void>();

  /** Closes through `onClose`, first asking to save unsaved work. Resolves true when it closed. */
  requestClose(): Promise<boolean> {
    return LazyDialogs.requestClose(this);
  }

  get saveLabel(): string {
    return this.hostSaveControl?.label ?? (this.opts.saveLabel === undefined ? undefined : read(this.opts.saveLabel)) ?? this.t(this.opts.oneShot ? "chrome.save.done" : this.opts.onSave || this.editor.doc.host ? "chrome.save.label" : "chrome.save.project");
  }

  /** What the host said about its save, else the editor's words for the save state. */
  get hostSaveText(): string {
    return HostTools.hostSaveText(this);
  }

  /** Shows or hides the native Save button and sets its label (host controller). */
  setHostSaveControl(control: { visible: boolean; label: string | null; compactLabel: string | null; feedback?: "button"; detail?: string } | null): void {
    return HostTools.setHostSaveControl(this, control);
  }

  /** Reflects the host's save in the native Save button: pending, saved or failed (host controller). */
  setHostSaveState(status: "idle" | "saving" | "saved" | "error", message?: string): void {
    return HostTools.setHostSaveState(this, status, message);
  }

  async save(): Promise<boolean> {
    return FileIO.save(this);
  }

  info(): DocumentInfo {
    const d = this.editor.doc;
    return { width: d.width, height: d.height, layers: d.layers.length, frames: d.frames.length, dirty: this.editor.dirty, title: this.title, format: d.origin?.format ?? "pixiful" };
  }

  focus(options?: FocusOptions): void {
    this.els.canvas.focus({ preventScroll: true, ...options });
  }

  duplicateLayer(): void {
    const l = this.editor.doc.duplicateLayer(this.editor.activeLayerId);
    if (l) this.editor.setActiveLayer(l.id);
  }

  state() {
    const ed = this.editor;
    const s = ed.settings;
    return {
      tool: ed.tool, shapeKind: s.shapeKind, selectMode: s.selectMode, primary: toHex(ed.primary), secondary: toHex(ed.secondary), brushSize: s.size,
      mirrorX: s.mirrorX, mirrorY: s.mirrorY, pixelPerfect: s.pixelPerfect, fillMode: s.fillGlobal ? ("everywhere" as const) : ("area" as const), shapeFilled: s.shapeFilled, brushShape: s.shape,
    };
  }

  /** Sets drawing-tool options from the embed API. Every key is checked before anything changes. */
  setToolOptions(options: Partial<ToolOptions>): void {
    if (!options || typeof options !== "object") throw new TypeError("Tool options must be an object.");
    const patch: Parameters<Editor["updateSettings"]>[0] = {};
    for (const [key, value] of Object.entries(options)) {
      if (value === undefined) continue;
      const flag = () => {
        if (typeof value !== "boolean") throw new TypeError(`Tool option "${key}" must be true or false.`);
        return value;
      };
      if (key === "mirrorX") patch.mirrorX = flag();
      else if (key === "mirrorY") patch.mirrorY = flag();
      else if (key === "pixelPerfect") patch.pixelPerfect = flag();
      else if (key === "shapeFilled") patch.shapeFilled = flag();
      else if (key === "fillMode") {
        if (value !== "area" && value !== "everywhere") throw new RangeError('Tool option "fillMode" must be "area" or "everywhere".');
        patch.fillGlobal = value === "everywhere";
      } else if (key === "brushShape") {
        if (value !== "square" && value !== "round") throw new RangeError('Tool option "brushShape" must be "square" or "round".');
        patch.shape = value;
      } else throw new RangeError(`Unknown tool option "${key}". Use mirrorX, mirrorY, pixelPerfect, fillMode, shapeFilled or brushShape.`);
    }
    this.editor.updateSettings(patch);
  }

  setTool(tool: string): void {
    this.aiTool.on = false;
    // Friendly aliases for shape and selection variants.
    const base = tool === "line" || tool === "rect" || tool === "ellipse" ? "shape" : tool === "wand" ? "select" : tool;
    if ((TOOLS.some((t) => t.id === base) || base === "hand") && !this.editor.toolAllowed(base as ToolId)) {
      throw refusedError({ code: "tool-disabled", message: `The ${tool} tool is not available in this editor.` });
    }
    if (tool === "line" || tool === "rect" || tool === "ellipse") {
      this.editor.setTool("shape");
      this.editor.updateSettings({ shapeKind: tool });
      return;
    }
    if (tool === "wand" || tool === "select") {
      this.editor.setTool("select");
      this.editor.updateSettings({ selectMode: tool === "wand" ? "wand" : "rect" });
      return;
    }
    if (!TOOLS.some((t) => t.id === tool) && tool !== "hand") throw new RangeError(`Unknown tool "${tool}".`);
    if (!this.editor.setTool(tool as ToolId)) throw refusedError({ code: "tool-disabled", message: `The ${tool} tool is not available in this editor.` });
  }

  setColor(hex: string, which: "primary" | "secondary"): void {
    const c = parseHex(hex);
    if (c === null) throw new TypeError(`"${hex}" is not a hex color.`);
    if (which === "primary") this.editor.setPrimary(c);
    else this.editor.setSecondary(c);
  }

  /** The language the editor shows. */
  get locale(): string {
    return this.i18n.getLocale() || "en";
  }

  /**
   * Shows another language without rebuilding the editor. `requested` is a language tag, or null to follow
   * the browser. True once it shows; false when its catalog could not be loaded or a newer call won.
   */
  async setLocale(requested: string | null): Promise<boolean> {
    const next = resolveLocale(requested);
    const before = this.locale;
    const request = ++this.localeRequest;
    // The AI tool's words are a file of their own: an editor that shows them needs them in the new language too.
    if (usesAiWords(this.i18n)) await loadAiWords(this.i18n, next).catch(() => {});
    const shown = await this.i18n.setLocale(next);
    if (request !== this.localeRequest || this.destroyed) return false;
    if (!shown) {
      this.languageFailed(next);
      return false;
    }
    const changed = before !== next || this.localeChoice !== requested;
    this.localeChoice = requested;
    if (changed) {
      // A host that follows the pick may need to fetch its own words first: they are read again once it has them.
      const following = this.opts.onLocaleChange?.(next, requested);
      if (following instanceof Promise) void following.then(() => request === this.localeRequest && this.relocalize(), () => {});
    }
    return true;
  }

  private languageFailed(locale: string): void {
    this.notify(this.t("language.failed", { language: localeName(locale) }), "error");
  }

  /** Every word on screen again, in the language of the moment. Nothing else changes: not the document, the view or the focus. */
  relocalize(): void {
    if (this.destroyed) return;
    setAttr(this.app, "lang", this.locale);
    refreshLive();
    // Parts that skip a render when their inputs are unchanged: their words changed.
    const memo = this as unknown as Record<string, unknown>;
    for (const name of Object.keys(memo)) if (/Key$/.test(name) && typeof memo[name] === "string") memo[name] = "";
    // A menu was written in the language it opened in: it closes, and focus goes back to its control.
    // Dialogs and popovers follow the language and stay.
    while (this.popover?.classList.contains("menu-host")) {
      const anchor = this.popoverAnchor;
      const focused = this.popover.contains(this.root.activeElement);
      Popovers.closePopover(this);
      if (focused) (anchor?.getClientRects().length ? anchor : this.els.canvas).focus({ preventScroll: true });
    }
    this.relocalizers.forEach((run) => run());
    this.render();
    this.queuePanelLayout();
  }

  /** Extra work on a change of language, for a module that keeps words outside `h()` and `render()`. */
  readonly relocalizers = new Set<() => void>();

  /** Whether this editor has the message, in its language or in English: for text named by data. */
  private has(key: string): key is MessageKey {
    return this.i18n.has(key);
  }

  /**
   * The words for an error, a refusal or a notice from code that has no language (see `Keyed`): its
   * catalog message when it names one, else its own text.
   */
  say(value: unknown): string {
    const named = value as (Keyed & { message?: unknown }) | null;
    if (named && typeof named === "object" && typeof named.key === "string" && this.has(named.key)) {
      // A value that is itself a message names its key beside it: `action` with `actionKey`.
      const vars = { ...(named.vars as Vars | undefined) } as Record<string, unknown>;
      for (const [name, key] of Object.entries(vars)) {
        if (name.endsWith("Key") && typeof key === "string" && this.has(key)) vars[name.slice(0, -3)] = this.t(key);
      }
      return this.t(named.key, vars as Vars);
    }
    return value instanceof Error ? value.message : typeof named?.message === "string" ? named.message : String(value);
  }

  /** An undo step's label in the editor's language. A label the catalogs do not know (a host's) shows as it is. */
  historyLabel(label: string): string {
    const key = historyKey(label);
    if (this.has(key)) return this.t(key);
    // The Generate tool names its step after the words it was given, or after the action that ran.
    const prompt = /^Generate “(.*)”$/s.exec(label)?.[1];
    if (prompt !== undefined) return this.t("history.generateNamed", { prompt });
    const action = labelKey(label);
    return action ? this.t(action) : label;
  }

  /** The drawing's name as shown: a drawing nobody named is "Untitled" in the editor's language. The name itself is data. */
  get shownName(): string {
    return this.title === "Untitled" ? this.t("recovery.untitled") : this.title;
  }

  /**
   * A text field of display data from code without a language, such as an AI provider's option: the
   * catalog message its `keys` name for that field, else the field's own text.
   */
  field<F extends string>(data: { readonly keys?: Readonly<Record<string, string>> } & Readonly<Partial<Record<F, string>>>, name: F): string {
    const key = data.keys?.[name];
    return key && this.has(key) ? this.t(key) : (data[name] ?? "");
  }

  /** Re-reads theme tokens and repaints (after a theme change at runtime). */
  refreshTheme(): void {
    this.viewport.request();
  }

  setChrome(chrome: string): void {
    this.app.dataset.chrome = chrome;
  }

  hostController: HostController | null = null;
  hostControllerLoading: Promise<HostController> | null = null;
  destroyed = false;

  /** The host controller for this mounted editor, loaded on first use (standalone editors never fetch it). */
  controller(): Promise<HostController> {
    this.hostControllerLoading ??= import("../host/controller.js").then(({ HostController }) => {
      const ws = this;
      const ctl = new HostController({
        editor: this.editor,
        viewport: this.viewport,
        adoptDocument: (doc, title) => FileIO.adoptDocument(this, doc, title),
        setTool: (t) => this.setTool(t),
        undoAnnounced: () => this.undoAnnounced(),
        redoAnnounced: () => this.redoAnnounced(),
        togglePlay: () => FramesPanel.togglePlay(this),
        stopPlay: () => FramesPanel.stopPlay(this),
        get isPlaying() {
          return ws.playing !== 0;
        },
        historyOptions: () => this.historyOptions,
        announce: (t) => this.announce(t),
        setHostSaveControl: (c) => HostTools.setHostSaveControl(this, c),
        setHostSaveState: (s, m) => HostTools.setHostSaveState(this, s, m),
        setHostTools: (t) => HostTools.setHostTools(this, t),
        setHostChrome: (chrome, matchesTool) => HostTools.setHostChrome(this, chrome, matchesTool),
        dismissTransient: () => Popovers.dismissTransient(this),
        reservedKey: (k) => HostTools.reservedKey(this, k),
      });
      // Removed while loading: hand back a disposed controller (its methods throw InvalidStateError).
      if (this.destroyed) ctl.dispose();
      else {
        this.hostController = ctl;
        this.app.dataset.hostSession = "";
      }
      return ctl;
    });
    return this.hostControllerLoading;
  }

  destroy(): void {
    this.destroyed = true;
    Zen.disposeZen(this);
    cancelAnimationFrame(this.layerRevealFrame);
    this.hostController?.dispose();
    this.hostController = null;
    this.aiTool.surface?.destroy();
    FramesPanel.stopPlay(this);
    this.noticeToast.hide();
    while (Popovers.dismissTransient(this, true)) { /* Close from the innermost surface out. */ }
    for (const d of this.disposers) d();
    this.viewport.destroy();
    this.editor.destroy();
    clear(this.root);
    if (sharedSheet) this.root.adoptedStyleSheets = this.root.adoptedStyleSheets.filter((s) => s !== sharedSheet);
  }
}
