/**
 * The editor workspace: builds the shadow-DOM UI around an Editor and a
 * Viewport, wires shortcuts, and implements the host-facing operations
 * (open, export, save) used by the custom element and the JS API.
 */
import type { DocumentInfo, ExportOptions, ImageSource, PixelEditorOptions, SaveResult, ToolOptions } from "../types.js";
import { PixelDocument, parseHex, red, green, blue, TRANSPARENT, toHex, DEFAULT_PALETTE, type Color, type Layer } from "../core/index.js";
import { Editor, type ToolId } from "../editor/editor.js";
import { alt, clear, dropdownButton, h, mod, setTip, shift, tip } from "./dom.js";
import type { HostChrome } from "../host/types.js";
import { HostChromeControls } from "./host-chrome.js";
import { icon, type IconName } from "./icons.js";
import { ANIMATE_PANEL, LAYERS_PANEL, PANELS_MENU_LABEL, TOOLBARS, PanelRegistration, type PanelDefinition, type PanelSurface, type WorkspacePanel } from "./panels.js";
import { createSidePanel } from "./side-panel.js";
import { createPanelAction } from "./panel-action.js";
import { standaloneToastLanes, Toast } from "./toast.js";
import { dock } from "./dock.js";
import { Viewport } from "./viewport.js";
import { KeyedList } from "./keyed.js";
import type { HostController } from "../host/controller.js";
import { EditRefusedError } from "../errors.js";
import { refusedError } from "../core/session.js";
import { TOOLS, RESERVED_KEYS, type HostToolEntry, hostTip, hostIcon, type FrameTile, sharedSheet, adoptStyles, roving, maxExportScale, zoomLabel, defaultExportScale, canvasLabel } from "./workspace-shared.js";
import * as Dialogs from "./dialogs.js";
import * as ExportDialog from "./export-dialog.js";
import * as RecoveryDialog from "./recovery-dialog.js";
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
    saveText: HTMLSpanElement;
    saveCompactText: HTMLSpanElement;
    saveIndicator: HTMLSpanElement;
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
    layerActions: HTMLButtonElement;
    layerList: HTMLUListElement;
    layerProps: HTMLDivElement;
    frames: HTMLElement;
    frameList: HTMLDivElement;
    clipName: HTMLSpanElement;
    prevFrame: HTMLButtonElement;
    nextFrame: HTMLButtonElement;
    frameDuration: HTMLInputElement;
    frameActions: HTMLButtonElement;
    playBtn: HTMLButtonElement;
    onionBtn: HTMLButtonElement;
    coords: HTMLSpanElement;
    exitFocus: HTMLButtonElement;
    exitMinimalFocus: HTMLButtonElement;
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

  constructor(root: ShadowRoot, opts: PixelEditorOptions, panels: readonly PanelDefinition[] = []) {
    this.root = root;
    this.opts = opts;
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
    this.viewport = new Viewport(this.editor, this.els.canvas, this.els.stage);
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
    this.render();
  }

  // ================================================================== build

  build(panels: readonly PanelDefinition[]): void {
    const style = adoptStyles(this.root);
    const e = this.els;
    const iconBtn = (name: IconName, label: string, tipText: string, onclick?: () => void, extra: Record<string, string> = {}) =>
      h("button", { type: "button", class: "icon", "aria-label": label, "data-tip": tipText, html: icon(name), onclick, ...extra });
    const actions = this.panelActions = this.createPanelActions();

    // Leading group: the document and its history.
    e.docName = h("span", { class: "name" }, this.title);
    e.dirtyDot = h("span", { class: "dot", hidden: true });
    e.recoveryBadge = h("span", { class: "recovery-badge", hidden: true, "aria-hidden": "true" });
    e.docBtn = dropdownButton({ class: "doc-btn", "aria-haspopup": "menu", "data-tip": tip("Main menu", undefined, "Project actions, editing and view options") },
      h("span", { class: "file-menu-glyph", html: icon("menu") }), e.recoveryBadge, e.docName, e.dirtyDot);
    e.undo = iconBtn("undo", "Undo", tip("Undo", `${mod}Z`), () => this.undoAnnounced());
    e.redo = iconBtn("redo", "Redo", tip("Redo", `${mod}${shift}Z`), () => this.redoAnnounced());
    // Undo and Redo join the bar with the first edit: before it there is nothing to undo.
    e.undo.classList.add("hist");
    e.redo.classList.add("hist");
    e.exitFocus = iconBtn("panels", "Show controls", tip("Show controls", "F"), () => this.setFocusMode(false));
    e.exitFocus.hidden = true;
    const lead = h("div", { class: "float bar lead", role: "toolbar", "aria-label": "Document" }, e.docBtn, h("span", { class: "sep hist" }), e.undo, e.redo, e.exitFocus);

    // Active tool and its main option. Each layout uses the same options trigger.
    const toolOptionsButton = (className: string) => {
      const button = dropdownButton({ class: `${className} tool-options-trigger`, "aria-haspopup": "dialog", "aria-label": "Tool options" },
        h("span", { class: "tool-glyph" }));
      Popovers.bindPopoverButton(this, button, () => OptionsBar.openOptionsPopover(this, button));
      return button;
    };
    e.nativeOptions = h("div", { class: "native-options" });
    e.hostOptions = h("div", { class: "host-options-inline", hidden: true });
    this.hostOptionControls = new HostChromeControls(e.hostOptions);
    e.toolOptionsTrigger = toolOptionsButton("icon");
    e.options = h("div", { class: "float bar ctx", role: "toolbar", "aria-label": "Tool options" }, e.toolOptionsTrigger, e.nativeOptions, e.hostOptions);
    e.optionsMore = toolOptionsButton("float options-more");

    // Trailing group: panels and the one primary action.
    e.panelsBtn = iconBtn("more", PANELS_MENU_LABEL, tip(PANELS_MENU_LABEL, undefined, "Choose which panels are visible"), undefined, { "aria-haspopup": "menu" });
    Popovers.bindPopoverButton(this, e.panelsBtn, () => Popovers.menu(this, e.panelsBtn, MainMenu.panelVisibilityItems(this, "toolbar"), "below"));
    const hostSaves = !!this.opts.onSave && this.opts.saveButton !== false;
    // Export is the standalone editor's primary action, but only once there is something to export.
    e.exportBtn = iconBtn("share", "Export", tip("Export", `${mod}${shift}E`, this.opts.imageDownload ? "Preview and download an image" : "Download or copy your picture"), () => ExportDialog.openExportDialog(this), { class: hostSaves ? "icon" : "icon export-btn" });
    // Always built: shown by the `onSave` option (standalone hosts) or by the host controller's
    // setSaveControl() in a host session, where it requests the host's save.
    e.saveText = h("span", { class: "save-text" }, this.opts.saveLabel ?? "Save");
    e.saveCompactText = h("span", { class: "save-compact-text", hidden: true });
    e.saveIndicator = h("span", { class: "save-indicator", hidden: true, "aria-hidden": "true" });
    e.saveBtn = h("button", { type: "button", class: "primary save-btn", hidden: !hostSaves, onclick: () => void FileIO.save(this) }, e.saveText, e.saveCompactText, e.saveIndicator);
    const closeLabel = this.opts.closeLabel ?? "Close editor";
    const closeBtn = this.opts.onClose ? iconBtn("close", closeLabel, closeLabel.replaceAll("|", "/"), () => this.opts.onClose?.(), { class: "icon close-btn" }) : null;
    // When space is tight, panel shortcuts yield to the shared Panels menu.
    if (hostSaves) e.exportBtn.classList.add("opt");
    e.redo.classList.add("opt2");
    e.toolbarFit = iconBtn("fit", "Fit to window", tip("Fit to window", "0"), () => this.viewport.fit());
    e.toolbarFit.hidden = true;
    const trail = h("div", { class: "float bar trail", role: "toolbar", "aria-label": "Panels and output" }, e.panelsBtn, h("span", { class: "sep" }), e.exportBtn, e.toolbarFit, e.saveBtn, closeBtn);

    e.hostControls = h("div", { class: "float bar host-controls", hidden: true });
    this.hostControls = new HostChromeControls(e.hostControls);
    e.hostStatus = this.hostToast.element;
    e.hostStatusLive = h("div", { class: "sr-only", role: "status", "aria-atomic": "true" });

    // Tool rail.
    e.rail = h("div", { class: "float rail", role: "toolbar", "aria-label": "Tools", "aria-orientation": "vertical" });
    for (const t of TOOLS) {
      if (t.id === "shape") e.rail.append(h("span", { class: "rule", role: "separator" }));
      e.rail.append(
        h("button", {
          type: "button",
          "data-tool": t.id,
          "aria-label": t.name,
          "aria-pressed": "false",
          "data-tip": tip(t.name, t.key, t.about),
          html: icon(t.icon),
          onclick: (ev: Event) => {
            // Narrowest hosts show only the current tool: pressing it opens the full set.
            if (this.app.classList.contains("tools-collapsed") && this.editor.tool === t.id) return OptionsBar.toggleToolsPopover(this, ev.currentTarget as HTMLElement);
            this.editor.setTool(t.id);
          },
        }),
      );
    }

    // Palette bar: the current color and the palette's swatches, always in reach.
    e.wellB = h("span", { class: "b checks" });
    e.wellA = h("span", { class: "a checks" });
    e.well = h("button", { type: "button", class: "well", "aria-label": "Colors", "aria-haspopup": "dialog", "data-tip": tip("Colors", "X swaps", "Mix any color and edit the palette") }, e.wellB, e.wellA);
    Popovers.bindPopoverButton(this, e.well, () => ColorsPanel.openColors(this, "primary"));
    e.quick = h("div", { class: "quick", role: "listbox", "aria-label": "Palette", "aria-orientation": "horizontal" });
    roving(e.quick, ".swatch");
    // A mouse wheel moves along the strip.
    e.quick.addEventListener("wheel", (ev) => {
      if (e.quick.scrollWidth <= e.quick.clientWidth || Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
      ev.preventDefault();
      e.quick.scrollLeft += ev.deltaY;
    }, { passive: false });
    e.quick.addEventListener("scroll", () => Layout.syncQuickFade(this), { passive: true });
    e.quickOptions = toolOptionsButton("icon quick-options");
    e.palette = h("div", { class: "float palette", role: "toolbar", "aria-label": "Colors" }, e.well, e.quick, e.quickOptions);

    // Stage
    e.canvas = h("canvas", { tabindex: 0, "aria-label": canvasLabel(32, 32), role: "application", "aria-roledescription": "drawing canvas" });
    e.notice = this.noticeToast.element;
    // The first-run cue: a full line under the paper, or two words on it when there is no room below.
    e.startHint = h("div", { class: "start-hint", "aria-hidden": "true" },
      h("span", { class: "long" }, (this.opts.chrome ?? "full") !== "full" ? "Draw anywhere"
        : matchMedia("(pointer: coarse)").matches ? "Draw with one finger · pinch to zoom · two-finger tap undoes"
        : "Click or drag to draw · drop an image to open it"),
      h("span", { class: "short" }, "Draw here"));
    e.stage = h("main", { class: "stage" }, e.canvas, e.startHint, h("div", { class: "drop" }, "Drop an image or project to open it"));

    // Zoom
    const zoomButton = (className: string, label: HTMLSpanElement) => dropdownButton({
      class: className,
      "aria-haspopup": "menu",
      "data-tip": tip("Zoom", undefined, "Zoom in, zoom out, fit or show actual size"),
    }, label);
    e.zoomLabel = h("span", { class: "zoom-value" });
    e.zoom = zoomButton("zoom-btn", e.zoomLabel);
    e.paletteZoomLabel = h("span", { class: "zoom-value" });
    e.paletteZoom = zoomButton("palette-zoom", e.paletteZoomLabel);
    e.paletteZoom.hidden = true;
    e.palette.append(e.paletteZoom);
    e.coords = h("span", { class: "coords", "aria-label": "Pointer position", hidden: true });
    const zoombar = e.zoomBar = h(
      "div",
      { class: "float zoombar", role: "toolbar", "aria-label": "View" },
      // Fit leads the bar so its appearance grows the right-anchored bar leftward
      // without shifting the zoom buttons.
      (e.fit = iconBtn("fit", "Fit to window", tip("Fit to window", "0"), () => this.viewport.fit())),
      e.coords,
      iconBtn("minus", "Zoom out", tip("Zoom out", "−"), () => this.viewport.zoomStep(-1)),
      e.zoom,
      iconBtn("plus", "Zoom in", tip("Zoom in", "+"), () => this.viewport.zoomStep(1)),
    );
    e.fit.classList.add("zoom-fit");
    e.fit.hidden = true; // appears once the view has been zoomed or moved

    // Layers panel
    e.layerList = h("ul", { class: "layer-list", "aria-label": "Layers" });
    e.layerProps = h("div", { class: "layer-props" });
    const layerActions = e.layerActions = iconBtn("more", "Layer actions", "Layer actions", undefined, { "aria-haspopup": "menu" });
    const drawer = createSidePanel("layers-panel", LAYERS_PANEL.label,
      [actions.newLayer.button, layerActions],
      e.layerList,
      e.layerProps,
    );
    e.drawer = drawer.element;
    Popovers.bindPopoverButton(this, layerActions, () => LayersPanel.openLayerMenu(this, layerActions));

    // Timeline
    e.playBtn = iconBtn("play", "Play", tip("Play", "Enter"), () => FramesPanel.togglePlay(this));
    e.onionBtn = actions.onion.button;
    e.onionBtn.setAttribute("aria-pressed", "false");
    e.frameList = h("div", { class: "frame-list", role: "listbox", "aria-label": "Frames", "aria-orientation": "horizontal" });
    e.frameDuration = h("input", { type: "number", min: 10, max: 10000, step: 10, "aria-label": "Frame duration in milliseconds", "data-tip": tip("Frame time", undefined, "How long this frame shows, in milliseconds") });
    e.frameDuration.addEventListener("change", () => {
      const id = this.editor.activeFrameId;
      this.attempt(() => FramesPanel.setFrameDuration(this, id, e.frameDuration.value));
      e.frameDuration.value = String(this.editor.doc.frame(id)?.duration ?? "");
    });
    const wide = <T extends HTMLElement>(el: T) => (el.classList.add("wide-only"), el);
    const frameActions = e.frameActions = iconBtn("more", "Frame actions", "Frame actions", undefined, { "aria-haspopup": "menu" });
    frameActions.hidden = true;
    Popovers.bindPopoverButton(this, frameActions, () => FramesPanel.openFrameMenu(this, frameActions));
    e.prevFrame = actions.previousFrame.button;
    e.nextFrame = actions.nextFrame.button;
    // The active host clip's name (controller.setClips); hidden without clips.
    e.clipName = h("span", { class: "clip-name", hidden: true });
    e.timelineControls = h("div", { class: "timeline-context", hidden: true });
    this.timelineControls = new HostChromeControls(e.timelineControls);
    e.frames = h(
      "section",
      { class: "float timeline", "aria-label": ANIMATE_PANEL.label, hidden: true },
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
      wide(h("label", { class: "ms", "data-requires": "timing" }, h("span", { class: "sr-only" }, "Duration"), e.frameDuration, "ms")),
      frameActions,
    );

    e.exitMinimalFocus = h("button", { type: "button", class: "float exit-focus", hidden: true, onclick: () => this.setFocusMode(false) }, "Show controls");
    e.live = h("div", { class: "sr-only", role: "status", "aria-live": "polite", "aria-atomic": "true" });
    e.tip = h("div", { class: "tip", "aria-hidden": "true", hidden: true });
    e.overflow = h("div", { class: "float dock-overflow", role: "region", "aria-label": "Workspace controls", tabindex: 0, hidden: true });
    // Toolbars come first in reading/tab order; the stage sits underneath them visually.
    e.recoveryNotice = this.recoveryToast.element;
    e.feedback = h("div", { class: "feedback toast-lane" }, e.hostStatus, e.notice, e.recoveryNotice);
    this.app = h("div", { class: "app", "data-chrome": this.opts.chrome ?? "full" }, lead, e.hostControls, trail, e.options, e.optionsMore, e.rail, e.palette, e.stage, zoombar, e.overflow, e.feedback, e.exitMinimalFocus, e.live, e.hostStatusLive, e.tip);
    for (const toolbar of TOOLBARS) this.registerPanel(toolbar);
    this.registerPanel({
      ...LAYERS_PANEL,
      kind: "side",
      surface: {
        ...drawer,
        minimumHeight: () => e.drawer.querySelector("header")!.offsetHeight
          + Math.max(40, e.layerList.querySelector<HTMLElement>(".layer")?.offsetHeight ?? 0),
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
      menu: () => LayersPanel.layersPanelItems(this),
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
      },
      menu: () => FramesPanel.animatePanelItems(this),
    });
    for (const definition of panels) this.registerPanel({ ...definition, kind: "side" });
    this.root.append(style, this.app);
  }

  registerPanel(definition: WorkspacePanel): void {
    const { id, surface, label } = definition;
    if (this.panels.has(id)) throw new Error(`Panel is already registered: ${id}`);
    const panel = new PanelRegistration(definition, () => this.togglePanel(id));
    this.panels.set(id, panel);
    if (panel.shortcut) this.els.panelsBtn.before(panel.shortcut);
    if (surface && panel.chip) {
      const chip = panel.chip;
      surface.element.classList.add("float");
      surface.element.toggleAttribute("data-artwork-overlay", surface.artwork === "overlay");
      this.els.zoomBar.before(surface.element, chip);
      this.dockablePanels.push({ panel, surface, chip });
      Popovers.bindPopoverButton(this, chip, () => Layout.openPanelChip(this, panel, surface, chip, label));
    }
    panel.sync(this.app, this.focusMode);
  }

  fittedChromeKey = "";
  /** A chrome change arrived mid-stroke or mid-gesture: refit once it ends (the next render). */
  refitPending = false;

  layoutChrome(reconsiderLauncher = false): void {
    return Layout.layoutChrome(this, reconsiderLauncher);
  }

  lastCompact: boolean | null = null;

  get timelineShown(): boolean {
    return !this.focusMode && this.timelineAvailable && this.framesOpen;
  }

  /** Re-places the open popover (host resize, rotation, chrome changes). */
  repositionPopover: (() => void) | null = null;

  get focusMode(): boolean {
    return this.app.classList.contains("focus-mode");
  }

  setFocusMode(on: boolean): void {
    const focused = this.root.activeElement;
    if (on) while (this.popover) Popovers.closePopover(this);
    this.app.classList.toggle("focus-mode", on);
    this.els.exitFocus.hidden = !on;
    this.els.exitMinimalFocus.hidden = !on;
    this.syncPanels();
    this.layoutChrome();
    Layout.refitChrome(this);
    if (!on) LayersPanel.queueLayerReveal(this);
    // Keep the current focus unless toggling the controls took it away.
    const active = this.root.activeElement;
    if (focused && (!active || (active === focused && !focused.getClientRects().length))) this.focus();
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
    sub(ed.events.on("state", () => {
      this.queueRender();
      // Layer and frame counts: announce additions and deletions.
      const nl = ed.doc.layers.length;
      const nf = ed.doc.frames.length;
      if (this.lastCounts && this.lastCounts.doc === ed.doc) {
        if (nl !== this.lastCounts.layers) this.announce(nl > this.lastCounts.layers ? "Layer added" : "Layer deleted");
        else if (nf !== this.lastCounts.frames) this.announce(nf > this.lastCounts.frames ? `Frame ${ed.doc.frameIndex(ed.activeFrameId) + 1} added` : "Frame deleted");
      }
      this.lastCounts = { doc: ed.doc, layers: nl, frames: nf };
      if (ed.tool !== this.lastAnnouncedTool) {
        if (this.lastAnnouncedTool) this.announce(TOOLS.find((t) => t.id === ed.tool)?.name ?? (ed.tool === "hand" ? "Hand" : ed.tool));
        this.lastAnnouncedTool = ed.tool;
      }
    }));
    sub(ed.events.on("document", (doc) => this.els.canvas.setAttribute("aria-label", canvasLabel(doc.width, doc.height))));
    e.canvas.setAttribute("aria-label", canvasLabel(ed.doc.width, ed.doc.height));
    sub(ed.events.on("document", () => {
      this.drawerTouched = false;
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
      this.els.startHint.hidden = true; // the first mark dismisses the hint for good
      this.hasArt = true;
    }));
    sub(ed.events.on("overlay", () => Status.renderCoords(this)));
    sub(ed.events.on("history", () => this.callHost(() => this.opts.onChange?.())));
    sub(ed.events.on("notice", (n) => this.notify(n.message, n.tone)));
    sub(ed.events.on("refused", (r) => {
      if (!ed.quietRefusals) this.notify(r.message, "info");
    }));
    this.viewport.onPlaybackTap = () => FramesPanel.stopPlay(this);
    // Touch: a two-finger tap undoes, a three-finger tap redoes. The notice says what happened.
    this.viewport.onMultiTap = (fingers) => {
      const h = ed.doc.history;
      if (fingers === 2) {
        const label = h.undoLabel;
        const outcome = this.undoAnnounced();
        if (outcome === "undone") this.notify(label ? `Undo: ${label}` : "Undo");
        else if (outcome === "cancelled") this.notify("Cancelled");
      } else if (fingers === 3) {
        const label = h.redoLabel;
        if (this.redoAnnounced() === "redone") this.notify(label ? `Redo: ${label}` : "Redo");
      }
    };
    // Playback marks the frame on screen in the timeline; the edit frame stays highlighted as before.
    // With host clips the mark goes on the position playing, so a repeated frame is marked once.
    sub(ed.events.on("display", (id) => {
      for (const b of this.els.frameList.querySelectorAll<HTMLElement>(".frame")) {
        const on = ed.playing && (b.dataset.occ !== undefined ? b.dataset.occ === String(ed.playOccurrence) : b.dataset.id === id);
        b.classList.toggle("frame-playing", on);
      }
    }));
    // A change of clip stops playback where the edit target is.
    sub(ed.events.on("clip", () => {
      if (this.playing) FramesPanel.stopPlay(this, false);
    }));
    sub(ed.events.on("dirty", (d) => {
      e.dirtyDot.hidden = !d;
      this.callHost(() => this.opts.onDirtyChange?.(d));
      this.app.dispatchEvent(new CustomEvent("pixiful-dirty", { detail: d, bubbles: true, composed: true }));
    }));

    roving(e.frameList, ".frame");
    Popovers.bindPopoverButton(this, e.docBtn, () => MainMenu.openDocMenu(this));
    Popovers.bindPopoverButton(this, e.zoom, () => Popovers.menu(this, e.zoom, Status.zoomItems(this), undefined, "Zoom"));
    Popovers.bindPopoverButton(this, e.paletteZoom, () => Popovers.menu(this, e.paletteZoom, Status.zoomItems(this), undefined, "Zoom"));

    const host = this.root.host as HTMLElement;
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
      this.notify(err instanceof Error ? err.message : String(err), "error");
    });
    // The chrome fades while a stroke is in progress; the class always mirrors editor state.
    this.app.addEventListener("pointerdown", (ev) => {
      const b = (ev.composedPath()[0] as HTMLElement | undefined)?.closest?.("button");
      this.lastPressed = b instanceof HTMLButtonElement ? b : null;
    }, true);
    Tooltips.bindTips(this);
  }

  /** True once the document holds any pixels (it decides whether Export is the primary action). */
  hasArt = false;
  /** True once this document has had something to undo or redo (Undo and Redo are then on screen). */
  hasHistory = false;


  // ================================================================== render

  /** Renames the document (the bar, its accessible name and exports follow). */
  setTitle(title: string): void {
    this.title = title;
    this.queueRender();
  }

  queueRender(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    queueMicrotask(() => {
      this.renderQueued = false;
      this.render();
    });
  }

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

  render(): void {
    queueMicrotask(() => this.restoreFocus());
    this.app.classList.toggle("stroking", this.editor.stroking);
    const chromeChanged = this.hostChromeChanged;
    this.hostChromeChanged = false;
    // A label or value can move a bar without changing its outer size: a host chrome change
    // always lays out and refits. Otherwise layout waits for the stroke and runs only when a
    // layout input changed.
    if (chromeChanged) Layout.requestLayout(this, { refit: true });
    else if (!this.editor.stroking) Layout.requestLayout(this, { always: false, refitIfPending: true });
    const ed = this.editor;
    const doc = ed.doc;
    const e = this.els;
    // A focused button that becomes disabled drops keyboard focus to the page in Chromium and
    // Firefox, and with it every shortcut. Focus moves to the other history button, or the canvas.
    const undoOff = !doc.history.canUndo && !ed.floating;
    const redoOff = !doc.history.canRedo;
    if (!undoOff) e.undo.disabled = false;
    if (!redoOff) e.redo.disabled = false;
    const focused = this.root.activeElement;
    if ((focused === e.undo && undoOff) || (focused === e.redo && redoOff)) {
      const other = focused === e.undo ? e.redo : e.undo;
      ((other === e.undo ? undoOff : redoOff) ? e.canvas : other).focus({ preventScroll: true });
    }
    e.undo.disabled = undoOff;
    e.redo.disabled = redoOff;
    // Once this document has history the buttons stay, enabled or not, so nothing jumps about.
    if (!e.undo.disabled || !e.redo.disabled) this.hasHistory = true;
    this.app.classList.toggle("has-history", this.hasHistory);
    setTip(e.undo, tip(doc.history.undoLabel ? `Undo ${doc.history.undoLabel}` : "Undo", `${mod}Z`));
    setTip(e.redo, tip(doc.history.redoLabel ? `Redo ${doc.history.redoLabel}` : "Redo", `${mod}${shift}Z`));
    e.dirtyDot.hidden = !ed.dirty;
    e.docName.textContent = this.title;
    if (this.title !== this.shownTitle) {
      // The standalone app mirrors the name in the browser tab.
      this.shownTitle = this.title;
      this.app.dispatchEvent(new CustomEvent("pixiful-title", { detail: this.title, bubbles: true, composed: true }));
    }
    e.docBtn.setAttribute("aria-label", `Main menu: ${this.title}${ed.dirty ? " (unsaved changes)" : ""}`);
    setTip(e.docBtn, tip(this.title, undefined, ed.doc.can("replaceDocument") ? (ed.dirty ? "Not saved yet · new, open, save and resize" : "New, open, save and resize") : "Editor commands and recovery"));
    if (this.recoveryAttention && e.docBtn.getAttribute("aria-description") !== this.recoveryAttention) e.docBtn.setAttribute("aria-description", this.recoveryAttention);
    // Export becomes the filled primary button once there is something to export.
    if (e.exportBtn.classList.contains("export-btn")) e.exportBtn.classList.toggle("primary", this.hasArt && !this.saveShown);
    // File actions follow the host policy: an action the policy refuses is not offered.
    e.exportBtn.hidden = !this.canOpenExport;
    for (const control of this.app.querySelectorAll<HTMLElement>("[data-requires]")) {
      const capability = control.dataset.requires as "layers" | "frames" | "timing";
      control.hidden = !ed.doc.can(capability);
    }
    for (const action of Object.values(this.panelActions)) action.sync();
    e.exportBtn.classList.toggle("opt", this.saveShown);
    this.renderSaveButton();
    // A host tool with a native button (controller.setHostTools) is current while its interaction is active.
    const hostOn = this.hostTools.findIndex((t) => t.active());
    for (const b of e.rail.querySelectorAll<HTMLButtonElement>("button[data-tool]")) {
      b.setAttribute("aria-pressed", String(ed.hostTool === null && b.dataset.tool === ed.tool));
      // The editor's own tool, pressed or not: a collapsed dock keeps showing it (and it opens the tool list),
      // so the dock is never empty while a host tool without a button is active.
      b.toggleAttribute("data-current", hostOn < 0 && b.dataset.tool === ed.tool);
      b.hidden = !ed.toolAllowed(b.dataset.tool as ToolId);
    }
    for (const b of e.rail.querySelectorAll<HTMLButtonElement>("button[data-host-tool]")) {
      const on = Number(b.dataset.hostTool) === hostOn;
      b.setAttribute("aria-pressed", String(on));
      b.toggleAttribute("data-current", on);
    }
    this.els.stage.dataset.tool = ed.hostTool !== null ? "host" : ed.tool;
    this.els.canvas.style.cursor = ed.hostTool !== null ? (this.viewport.interactionCursor ?? "default") : ed.tool === "hand" ? "grab" : ed.tool === "move" ? "move" : "crosshair";
    OptionsBar.renderOptions(this);
    // A popover whose control left the screen (the tool changed) closes with it.
    if (this.popover && this.popoverAnchor && !this.popoverAnchor.isConnected) Popovers.closePopover(this);
    ColorsPanel.renderColors(this);
    LayersPanel.renderLayers(this);
    FramesPanel.renderFrames(this);
    Status.renderStatus(this);
    // The layers panel opens by itself the first time a second layer exists.
    if (!this.drawerTouched && doc.layers.length > 1 && !this.drawerOpen && this.app.clientWidth >= 900) this.setPanelEnabled(LAYERS_PANEL.id, true, false);
    if (this.timelineAvailable && doc.frames.length > 1 && !this.framesOpen && !this.framesDismissed) this.setPanelEnabled(ANIMATE_PANEL.id, true, false);
    if (this.syncPanels()) this.queuePanelLayout();
    setTip(this.panels.get(LAYERS_PANEL.id)!.shortcut!, tip(LAYERS_PANEL.label, undefined,
      doc.layers.length > 1 ? `${doc.layers.length} layers · stack parts of your drawing` : "Stack parts of your drawing"));
    e.onionBtn.setAttribute("aria-pressed", String(ed.onionSkin));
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

  /** Replaces the host's chrome without replacing corresponding controls. */
  setHostChrome(chrome: HostChrome | null, matchesTool: () => boolean): void {
    const previous = this.hostChrome;
    const valuePalette = (value: HostChrome | null) => value?.paintPalette?.join(",");
    // Handler refreshes and status updates should never refit or reposition the canvas.
    const layout = (value: HostChrome | null) => JSON.stringify([
      value?.controls, value?.timelineControls, value?.fitLabel, value?.renameLayers, value?.toolOptions?.controls, value?.toolOptions?.details, value?.toolOptions?.wholeLayerOnly,
    ]);
    const layoutChanged = previous?.toolOptions?.tool !== chrome?.toolOptions?.tool || layout(previous) !== layout(chrome);
    this.hostChrome = chrome;
    const ed = this.editor;
    const newPalette = this.paintPaletteSession !== ed.doc.sessionId;
    if (valuePalette(previous) !== valuePalette(chrome) || (chrome?.paintPalette?.length && newPalette)) {
      const colors = chrome?.paintPalette?.map(parseHex).filter((color): color is Color => color !== null);
      ed.paintPalette = colors ?? null;
      if (colors?.length) {
        const brightness = (color: Color) => 2126 * red(color) + 7152 * green(color) + 722 * blue(color);
        let darkest = colors[0]!;
        let lightest = darkest;
        for (const color of colors) {
          if (brightness(color) < brightness(darkest)) darkest = color;
          if (brightness(color) > brightness(lightest)) lightest = color;
        }
        if (newPalette || !colors.includes(ed.primary)) ed.setPrimary(darkest);
        if (newPalette || (!colors.includes(ed.secondary) && !(ed.secondary === TRANSPARENT && ed.toolAllowed("eraser")))) ed.setSecondary(lightest);
        this.paintPaletteSession = ed.doc.sessionId;
      }
      this.queueRender();
    }
    this.matchesHostTool = matchesTool;
    this.hostControls.update(chrome?.controls);
    this.els.hostControls.hidden = !chrome?.controls?.length;
    this.timelineControls.update(chrome?.timelineControls);
    this.els.timelineControls.hidden = !chrome?.timelineControls?.length;
    this.syncPanels();
    this.els.toolbarFit.hidden = !chrome?.fitLabel;
    if (chrome?.fitLabel) {
      this.els.toolbarFit.setAttribute("aria-label", chrome.fitLabel);
      setTip(this.els.toolbarFit, tip(chrome.fitLabel.replaceAll("|", "/"), "0"));
    }
    const text = chrome?.status?.text ?? "";
    this.els.hostStatus.dataset.tone = chrome?.status?.tone ?? "info";
    if (this.els.hostStatus.textContent !== text) this.els.hostStatus.textContent = text;
    if (this.els.hostStatusLive.textContent !== text) this.els.hostStatusLive.textContent = text;
    if (text) this.hostToast.show();
    else this.hostToast.hide();
    if (layoutChanged) {
      this.hostChromeChanged = true;
      this.queueRender();
    } else if (chrome?.toolOptions?.controls) {
      OptionsBar.renderOptions(this);
    }
  }

  lastOptionsKey = "";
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
  undoAnnounced(): "cancelled" | "undone" | "nothing" {
    const ed = this.editor;
    if (this.viewport.gestureActive) {
      this.viewport.cancelHostGesture("undo");
      this.announce("Cancelled");
      return "cancelled";
    }
    if (ed.floating) {
      const pasted = !ed.floating.lifted;
      ed.undo(); // puts the floating pixels back (a paste was never in the cel)
      this.announce(pasted ? "Paste cancelled" : "Selection put back");
      return "cancelled";
    }
    if (ed.stroking) {
      ed.undo(); // cancels only the stroke in progress
      this.announce("Stroke cancelled");
      return "cancelled";
    }
    const label = ed.doc.history.undoLabel;
    if (!label) return "nothing";
    ed.undo();
    this.announce(`Undid ${label}`);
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
    this.announce(`Redid ${label}`);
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
    for (const panel of this.panels.values()) changed = panel.sync(this.app, this.focusMode) || changed;
    return changed;
  }

  setPanelEnabled(id: string, enabled: boolean, user = true): void {
    const panel = this.panels.get(id)!;
    if (panel.enabled === enabled) return;
    panel.enabled = enabled;
    panel.sync(this.app, this.focusMode);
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

  notify(message: string, tone: "info" | "error" = "info"): void {
    const n = this.els.notice;
    n.textContent = message;
    n.dataset.tone = tone;
    this.announce(message);
    this.noticeToast.show(tone === "error" ? 6000 : 2600);
  }

  // ================================================================== popovers & menus

  recoveryNoticeShown = false;
  /** The Main menu description while recoverable work waits (it replaces the tooltip line). */
  recoveryAttention: string | null = null;

  refreshRecoveryAttention(): void {
    return RecoveryDialog.refreshRecoveryAttention(this);
  }

  panelVisible(id: string): boolean {
    return this.panels.get(id)?.enabled ?? false;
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
    return ColorsPanel.openColors(this, initial);
  }

  openFrameMenuLabels = "";

  createPanelActions() {
    const ed = this.editor;
    const layers = () => ed.doc.can("layers");
    const frames = () => ed.doc.can("frames");
    return {
      newLayer: createPanelAction({ label: "New layer", icon: "plus", kbd: `${shift}N`, allowed: layers, run: () => ed.addLayer() }),
      newFrame: createPanelAction({ label: "New frame", icon: "plus", kbd: `${alt}N`, allowed: frames, run: () => ed.addFrame(false) }),
      duplicateFrame: createPanelAction({ label: "Duplicate frame", icon: "duplicate", kbd: `${shift}${alt}N`, allowed: frames, run: () => ed.addFrame(true) }),
      deleteFrame: createPanelAction({ label: "Delete frame", icon: "trash", allowed: frames, disabled: () => ed.doc.frames.length <= 1,
        run: () => ed.doc.removeFrame(ed.activeFrameId) }),
      previousFrame: createPanelAction({ label: "Previous frame", icon: "prev", kbd: ",", run: () => ed.stepFrame(-1) }),
      nextFrame: createPanelAction({ label: "Next frame", icon: "next", kbd: ".", run: () => ed.stepFrame(1) }),
      onion: createPanelAction({ label: "Onion skin", icon: "onion", kbd: "O", about: "Show the frames before and after, faintly",
        allowed: () => !this.viewport.hasDisplay, checkbox: () => ed.onionSkin,
        run: () => ed.setOnionSkin(!ed.onionSkin) }),
    };
  }

  // ================================================================== dialogs

  openNewDialog(): void {
    return Dialogs.openNewDialog(this);
  }

  openResizeDialog(): void {
    return Dialogs.openResizeDialog(this);
  }

  get canOpenExport(): boolean {
    return !!this.opts.imageDownload || this.editor.doc.can("export");
  }

  openExportDialog(): void {
    return ExportDialog.openExportDialog(this);
  }

  openShortcuts(): void {
    return Dialogs.openShortcuts(this);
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
      if (!(err instanceof EditRefusedError)) this.notify(err instanceof Error ? err.message : String(err), "error");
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
    return RESERVED_KEYS.includes(key.toLowerCase());
  }

  /**
   * Puts the host's tools in the native tool controls, after the built-in tools: the rail, the compact
   * dock (the same element) and the tools popover. An empty list removes them.
   */
  setHostTools(tools: HostToolEntry[]): void {
    if (this.destroyed) return;
    if (this.popover?.querySelector(".tools-pop")) Popovers.dismissTransient(this);
    this.hostTools = tools;
    const rail = this.els.rail;
    for (const el of rail.querySelectorAll("[data-host-tool], .host-rule")) el.remove();
    // Short hosts move the color well into the rail, at its end: host tools stay before it.
    const before = this.els.well.parentElement === rail ? this.els.well : null;
    if (tools.length) rail.insertBefore(h("span", { class: "rule host-rule", role: "separator" }), before);
    tools.forEach((t, i) => {
      const b = h("button", {
        type: "button",
        "data-host-tool": String(i),
        "aria-label": t.label,
        "aria-pressed": "false",
        "data-tip": hostTip(t),
        onclick: (ev: Event) => {
          // As with the built-in tools: in a collapsed dock, pressing the current tool opens the full set.
          if (this.app.classList.contains("tools-collapsed") && t.active()) return OptionsBar.toggleToolsPopover(this, ev.currentTarget as HTMLElement);
          this.callHost(() => t.select());
        },
      });
      b.append(hostIcon(t.icon));
      rail.insertBefore(b, before);
    });
    this.render();
    Layout.requestLayout(this);
  }

  /** Host session Save button: set by controller.setSaveControl(); null leaves the `onSave` default. */
  hostSaveControl: { visible: boolean; label: string | null; compactLabel: string | null; feedback?: "button"; detail?: string } | null = null;
  /** Host session Save state: set by controller.setSaveState(). */
  hostSaveStatus: "idle" | "saving" | "saved" | "error" = "idle";
  hostSaveMessage = "";

  get saveShown(): boolean {
    if (this.hostSaveControl) return this.hostSaveControl.visible;
    return !!this.opts.onSave && this.opts.saveButton !== false;
  }

  get saveLabel(): string {
    return this.hostSaveControl?.label ?? this.opts.saveLabel ?? (this.opts.onSave || this.editor.doc.host ? "Save" : "Save project");
  }

  /** Shows or hides the native Save button and sets its label (host controller). */
  setHostSaveControl(control: { visible: boolean; label: string | null; compactLabel: string | null; feedback?: "button"; detail?: string } | null): void {
    this.hostSaveControl = control;
    this.queueRender();
  }

  /** Reflects the host's save in the native Save button: pending, saved or failed (host controller). */
  setHostSaveState(status: "idle" | "saving" | "saved" | "error", message?: string): void {
    this.hostSaveStatus = status;
    this.hostSaveMessage = message ?? (status === "saved" ? "Saved" : status === "error" ? "Could not save. Try again." : status === "saving" ? "Saving…" : "");
    if (this.hostSaveControl?.feedback === "button") {
      if (this.hostSaveMessage) this.announce(this.hostSaveMessage);
    } else if (status === "saved" || status === "error") {
      this.notify(this.hostSaveMessage, status === "error" ? "error" : "info");
    }
    this.renderSaveButton();
  }

  renderSaveButton(): void {
    const btn = this.els.saveBtn;
    if (!btn) return;
    btn.hidden = !this.saveShown;
    if (this.saving) return; // the standalone onSave flow shows its own pending state
    const pending = this.hostSaveStatus === "saving";
    const inline = this.hostSaveControl?.feedback === "button";
    btn.disabled = pending && !inline;
    if (pending && inline) btn.setAttribute("aria-disabled", "true");
    else btn.removeAttribute("aria-disabled");
    btn.setAttribute("aria-busy", String(pending));
    const label = this.saveLabel;
    const text = pending && !inline ? "Saving…" : label;
    const compact = pending && !inline ? null : this.hostSaveControl?.compactLabel;
    const detail = [inline && this.hostSaveMessage, this.hostSaveControl?.detail].filter(Boolean).join(" ");
    const shortcut = `${mod}S`;
    const indicator = this.els.saveIndicator;
    const visualState = this.hostSaveStatus;
    indicator.hidden = !inline || visualState === "idle";
    if (indicator.dataset.state !== visualState) {
      indicator.dataset.state = visualState;
      indicator.innerHTML = visualState === "saved" ? icon("check") : visualState === "error" ? icon("close") : "";
    }
    if (this.els.saveText.textContent !== text) this.els.saveText.textContent = text;
    if (this.els.saveCompactText.textContent !== (compact ?? "")) this.els.saveCompactText.textContent = compact ?? "";
    this.els.saveCompactText.hidden = !compact;
    btn.setAttribute("aria-label", text);
    setTip(btn, tip(label.replaceAll("|", "/"), shortcut, detail.replaceAll("|", "/")));
    btn.setAttribute("aria-description", [shortcut, detail].filter(Boolean).join(". "));
  }

  async save(): Promise<boolean> {
    return FileIO.save(this);
  }

  info(): DocumentInfo {
    const d = this.editor.doc;
    return { width: d.width, height: d.height, layers: d.layers.length, frames: d.frames.length, dirty: this.editor.dirty, title: this.title, format: d.origin?.format ?? "pixiful" };
  }

  focus(): void {
    this.els.canvas.focus({ preventScroll: true });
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
        setHostSaveControl: (c) => this.setHostSaveControl(c),
        setHostSaveState: (s, m) => this.setHostSaveState(s, m),
        setHostTools: (t) => this.setHostTools(t),
        setHostChrome: (chrome, matchesTool) => this.setHostChrome(chrome, matchesTool),
        dismissTransient: () => Popovers.dismissTransient(this),
        reservedKey: (k) => this.reservedKey(k),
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
    cancelAnimationFrame(this.layerRevealFrame);
    this.hostController?.dispose();
    this.hostController = null;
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
