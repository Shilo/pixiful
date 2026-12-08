/**
 * The editor workspace: builds the shadow-DOM UI around an Editor and a
 * Viewport, wires shortcuts, and implements the host-facing operations
 * (open, export, save) used by the custom element and the JS API.
 */
import type { RecoveryEntry, RecoveryProvider } from "../types.js";
import { recoveryTimes } from "./recovery-time.js";
import {
  PixelDocument, deserializeProject, parseHex, parsePaletteText, paletteToHexText,
  red, green, blue, TRANSPARENT, projectToJSON, spritesheet, sheetColumns, MAX_EXPORT_AXIS, MAX_EXPORT_PIXELS, flattenFrame, toHex, collectColors, DEFAULT_PALETTE, PROJECT_EXTENSION, type Color, type Anchor, type Layer,
} from "../core/index.js";
import { Editor, type ToolId } from "../editor/editor.js";
import { decodeImage, encodePng, downloadBlob, copyImageToClipboard, imageFromClipboardEvent, pickFile, sanitizeFilename, imageDownloadBasename } from "../io/browser.js";
import { ASEPRITE_ACCEPT, ASEPRITE_EXTENSION, asepriteBytes, isAsepriteBlob, isAsepriteName, isAsepriteUrl, openAseprite, saveAseprite } from "../io/formats.js";
import type { DocumentInfo, ExportOptions, ImageSource, PixelEditorOptions, SaveResult, ToolOptions } from "../types.js";
import { pixifulVersion, pixifulVersionDetails } from "../version.js";
import { createColorPicker } from "./colorpicker.js";
import { alt, clear, dropdownButton, h, isMac, mod, shift, tip } from "./dom.js";
import type { HostChrome } from "../host/types.js";
import { HostChromeControls, selectBox } from "./host-chrome.js";
import { icon, type IconName } from "./icons.js";
import { openMenu, type MenuItem } from "./menu.js";
import { ANIMATE_PANEL, LAYERS_PANEL, QUICK_ACTIONS_PANEL, PANELS_MENU_LABEL, TOOLBARS, PanelRegistration, movePanel, sidePanelLauncherDocks, type PanelDefinition, type PanelSurface, type WorkspacePanel } from "./panels.js";
import { createSidePanel } from "./side-panel.js";
import { createPanelAction } from "./panel-action.js";
import { STYLES } from "./styles.js";
import { findSafeArea, fitScale, MIN_ART, type Box, type FitRoom } from "./fit.js";
import { placeToast, standaloneToastLanes, Toast } from "./toast.js";
import { dock, dockInOrder, dockScrollable, padded } from "./dock.js";
import { artworkCheckerSize, checkerStep, paintArtworkPreview } from "./transparency.js";
import { Viewport } from "./viewport.js";

/** A color as people say it: "Transparent" for an empty color, which paints as the eraser does. */
const colorName = (c: Color): string => (c >>> 24 === 0 ? "Transparent" : toHex(c));
const imageDownloadFormats = new Map([
  ["image/png", { extension: "png", label: "PNG", suffix: /\.png$/i }],
  ["image/jpeg", { extension: "jpg", label: "JPEG", suffix: /\.jpe?g$/i }],
  ["image/webp", { extension: "webp", label: "WebP", suffix: /\.webp$/i }],
]);

interface ToolDef {
  id: ToolId;
  name: string;
  key: string;
  icon: IconName;
  /** One plain line for the tooltip. */
  about: string;
}

import type { HostController } from "../host/controller.js";
import { EditRefusedError } from "../errors.js";
import { refusedError } from "../core/session.js";

const TOOLS: ToolDef[] = [
  { id: "pencil", name: "Pencil", key: "B", icon: "pencil", about: "Draw one pixel at a time" },
  { id: "eraser", name: "Eraser", key: "E", icon: "eraser", about: "Rub pixels out" },
  { id: "fill", name: "Fill", key: "G", icon: "fill", about: "Fill an area with your color" },
  { id: "picker", name: "Eyedropper", key: "I", icon: "picker", about: "Pick a color from the canvas. Right-click for the secondary color." },
  { id: "shape", name: "Shapes", key: "U", icon: "shape", about: "Lines, rectangles and ovals" },
  { id: "select", name: "Select", key: "M", icon: "select", about: "Mark part of your drawing to move or change it" },
  { id: "move", name: "Move", key: "V", icon: "move", about: "Slide your drawing around" },
];

/** Zen mode: see docs/design/zen-mode.md for where these numbers come from. */
type ZenEdge = "top" | "right" | "bottom" | "left";
const ZEN_EDGES: readonly ZenEdge[] = ["top", "right", "bottom", "left"];
const ZEN_TIP_OFF = tip("Zen mode", "F", "Hide the controls. Point at an edge to bring them back.");
const ZEN_TIP_ON = tip("Exit zen mode", "F", "Bring the controls back.");
/** The View submenu (and the button beside the Main menu) for how the editor uses the screen. */
const SCREEN_MENU_LABEL = "Screen";
const SCREEN_TIP = tip(SCREEN_MENU_LABEL, undefined, "Zen mode and full screen");
/** Groups that stay on screen in zen mode (the leading bar and Quick actions keep a few controls each). */
const ZEN_KEEP = ".host-controls, .timeline.context-only, .exit-zen";
/** A group within this distance of an edge docks against it (corners touch two). */
const ZEN_TOUCHING = 16;
/**
 * The trigger strip along each edge. Only true full screen has walls that stop
 * the pointer; a windowed browser, a pane or a host page lets it overshoot.
 */
const ZEN_WALL_ZONE = 8;
const ZEN_SOFT_ZONE = 32;
/** A shown edge stays while the pointer is within its groups' depth plus this margin… */
const ZEN_BAND = 32;
/** …capped at this share of the editor, so a wide panel cannot claim the whole canvas. */
const ZEN_BAND_MAX = 0.5;
/** The pointer may wander this far from an open menu before the peek counts as left. */
const ZEN_NEAR = 24;
const ZEN_DWELL = 250;
/** Pen hover jitters, so it rests a little longer. */
const ZEN_PEN_DWELL = 400;
const ZEN_GRACE = 600;
/** Leaving through an edge and coming straight back reveals it at once (overshoot). */
const ZEN_RETURN = 1000;
const ZEN_RETURN_REACH = 48;
/** A just-revealed group ignores presses for a moment, so a click racing the reveal draws instead. */
const ZEN_FRESH = 150;
/** A touch on the artwork closes the peek unless more fingers join this soon (pinch, undo). */
const ZEN_TOGETHER = 180;
const ZEN_IDLE = 2500;
const ZEN_HINT = 6000;
/** A group turned on while hidden shows on its edge this long (after any open menu closes), then leaves. */
const ZEN_BRIEF = 1200;
/** Touch handle hit area along and across its edge (the visible pill is smaller). */
const ZEN_HANDLE = 96;
const ZEN_HANDLE_DEPTH = 48;
/** Handle drag: inward travel that opens, and the slop below which it is a tap. */
const ZEN_SWIPE = 16;
const ZEN_TAP_SLOP = 10;

const SIZE_PRESETS = [16, 32, 64, 128];

/**
 * Letters the editor's own shortcuts use without a modifier (tools, L, O, X, H, F, W and so on). A host
 * tool's shortcut may not take one of them.
 */
const RESERVED_KEYS = "abcdefghilmnosuvwxyz";

/** A host tool's native button (controller.setHostTools), already validated. */
export interface HostToolEntry {
  label: string;
  /** SVG path data on a 24 × 24 grid, drawn like the built-in icons. */
  icon: readonly string[];
  key: string | null;
  about: string | null;
  select(): void;
  active(): boolean;
}

/** A host tool's tooltip ("|" separates the tooltip's parts, so host text never contains one). */
function hostTip(t: HostToolEntry): string {
  const clean = (v: string | null) => (v ?? "").replaceAll("|", "/") || undefined;
  return tip(clean(t.label)!, clean(t.key), clean(t.about));
}

/** Builds a host tool's icon from path data with createElementNS: host text never reaches innerHTML. */
function hostIcon(paths: readonly string[]): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  const attrs: Record<string, string> = { class: "icon", viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const d of paths) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

export class Workspace {
  readonly editor: Editor;
  readonly viewport: Viewport;
  readonly root: ShadowRoot;
  title: string;
  private opts: PixelEditorOptions;
  private app!: HTMLDivElement;
  private els = {} as {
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
    exitMinimalZen: HTMLButtonElement;
    zenBtn: HTMLButtonElement;
    zenHandles: HTMLButtonElement[];
    startHint: HTMLDivElement;
    optionsMore: HTMLButtonElement;
    live: HTMLDivElement;
  };
  private readonly panels = new Map<string, PanelRegistration>();
  private panelActions!: ReturnType<Workspace["createPanelActions"]>;
  private readonly dockablePanels: Array<{ panel: PanelRegistration; surface: PanelSurface; chip: HTMLButtonElement }> = [];
  private readonly overflowRestores: Array<() => void> = [];
  private panelPopover: { panel: PanelRegistration; size: string } | null = null;
  private drawerTouched = false;
  private drawerInitialFit = false;
  private get drawerOpen(): boolean { return this.panelVisible(LAYERS_PANEL.id); }
  private get framesOpen(): boolean { return this.panelVisible(ANIMATE_PANEL.id); }
  private get timelineAvailable(): boolean {
    return this.editor.clips === null || this.editor.activeClip !== null;
  }
  private playing = 0;
  private readonly noticeToast = new Toast(h("div", { class: "notice", "aria-hidden": "true" }), () => this.layoutFeedback());
  private readonly recoveryToast = new Toast(h("div", { class: "recovery-notice" }), () => this.layoutFeedback());
  private readonly hostToast = new Toast(h("div", { class: "host-status", "aria-hidden": "true" }), () => this.layoutFeedback());
  private readonly standaloneFeedback: HTMLElement | undefined;
  private popover: HTMLElement | null = null;
  /** The control the open popover belongs to. */
  private popoverAnchor: HTMLElement | null = null;
  private popoverCleanup: (() => void) | null = null;
  private popoverKeepOpen: (() => boolean) | undefined;
  private restoreParentPopover: (() => void) | null = null;
  private saving = false;
  private disposers: Array<() => void> = [];
  private renderQueued = false;
  private thumbsQueued = false;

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
    this.viewport.onViewChange = () => this.renderStatus();
    // Keep the artwork clear of whatever floating chrome is actually on screen.
    this.viewport.getRoom = () => this.measureRoom();
    this.layoutChrome();
    this.viewport.fit();
    this.observeChrome();
    const feedbackResize = new ResizeObserver(() => this.layoutFeedback());
    feedbackResize.observe(this.els.feedback);
    if (this.standaloneFeedback) {
      feedbackResize.observe(this.standaloneFeedback);
      // A message can change width while the surrounding stack stays the same size.
      const feedbackContent = new MutationObserver(() => this.layoutFeedback());
      feedbackContent.observe(this.standaloneFeedback, {
        subtree: true, childList: true, characterData: true, attributeFilter: ["hidden"],
      });
      this.disposers.push(() => feedbackContent.disconnect());
    }
    this.disposers.push(() => feedbackResize.disconnect());
    this.bind();
    this.render();
  }

  private observeChrome(): void {
    // Any change in the host or in a floating group's size re-runs layout and,
    // while the view is still fitted, refits the artwork.
    // Layout resizes the floating groups. Doing that inside a callback that a group's own resize
    // triggered makes the browser report "ResizeObserver loop completed with undelivered
    // notifications" (a Save label change, for example). So only a change of the host box lays
    // out at once (before paint, so the host never sees a stale layout; the groups are deeper
    // and are delivered next). A group-only change, and the settle pass some engines need (WebKit
    // container queries on rotation), run in one coalesced frame.
    let frame = 0;
    let layoutNeeded = false;
    const pass = () => {
      this.fitLayerPanelOnce();
      this.layoutChrome();
      for (const { surface } of this.dockablePanels) surface.syncResizeHandle?.();
    };
    const schedule = (layout: boolean) => {
      layoutNeeded ||= layout;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const needsLayout = layoutNeeded;
        layoutNeeded = false;
        if (needsLayout) pass();
        this.refitChrome();
      });
    };
    const ro = new ResizeObserver((entries) => {
      if (entries.some((e) => e.target === this.app)) {
        pass();
        this.refitChrome();
      }
      schedule(true);
    });
    ro.observe(this.app);
    ro.observe(this.els.paletteZoom);

    // Observe the live set. A move can change only an element's position, which ResizeObserver misses.
    let groups = new Set<HTMLElement>();
    const attributes = ["style", "class", "hidden", "data-artwork-overlay"];
    const snapshots = new WeakMap<Node, string>();
    const snapshot = (el: Element) => JSON.stringify(attributes.map((name) => el.getAttribute(name)));
    const changes = new MutationObserver((records) => {
      if (records.some((record) => record.type === "childList") && syncGroups()) {
        this.fittedChromeKey = "";
        schedule(true);
        return;
      }
      if (records.some((record) => record.attributeName === "data-artwork-overlay")) {
        this.fittedChromeKey = "";
        schedule(true);
      }
      // Layout can clear reapplyable styles while measuring. Only react to the settled attributes.
      const changed = new Set(records.filter((record) => record.type === "attributes").map((record) => record.target as Element));
      for (const el of changed) {
        const current = snapshot(el);
        if (snapshots.get(el) !== current) schedule(false);
        snapshots.set(el, current);
      }
    });
    const syncGroups = () => {
      const next = new Set(this.floatingGroups());
      if (next.size === groups.size && [...next].every((el) => groups.has(el))) return false;
      for (const el of groups) if (!next.has(el)) ro.unobserve(el);
      for (const el of next) if (!groups.has(el)) ro.observe(el);
      groups = next;
      changes.disconnect();
      changes.observe(this.app, { childList: true });
      for (const el of groups) {
        snapshots.set(el, snapshot(el));
        changes.observe(el, { attributes: true, attributeFilter: attributes });
      }
      return true;
    };
    changes.observe(this.app, { childList: true });
    syncGroups();
    const settled = (event: Event) => {
      if (groups.has(event.target as HTMLElement) && (event as TransitionEvent).propertyName !== "opacity") schedule(false);
    };
    this.app.addEventListener("transitionend", settled);
    this.app.addEventListener("animationend", settled);
    this.disposers.push(() => {
      this.app.removeEventListener("transitionend", settled);
      this.app.removeEventListener("animationend", settled);
      changes.disconnect();
      ro.disconnect();
      cancelAnimationFrame(frame);
    });
  }

  // ================================================================== build

  private build(panels: readonly PanelDefinition[]): void {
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
    // One toggle enters and leaves zen mode. It sits next to the Main menu, which zen mode
    // keeps too, so a top peek bringing back Undo and Redo never moves it.
    // Screen: the same menu as View → Screen (zen mode, full screen). It stays in zen mode, so full
    // screen is reachable there too. Where zen mode is the only choice it toggles zen mode itself.
    e.zenBtn = iconBtn("scan", SCREEN_MENU_LABEL, SCREEN_TIP, undefined, { class: "icon zen-btn", "aria-haspopup": "menu" });
    this.bindPopoverButton(e.zenBtn, () => {
      if (this.fullscreenItems().length) this.menu(e.zenBtn, this.screenItems(), "below");
      else this.setZenMode(!this.zenMode);
    });
    const lead = h("div", { class: "float bar lead", role: "toolbar", "aria-label": "Document" }, e.docBtn, e.zenBtn, h("span", { class: "sep hist" }), e.undo, e.redo);

    // Active tool and its main option. Each layout uses the same options trigger.
    const toolOptionsButton = (className: string) => {
      const button = dropdownButton({ class: `${className} tool-options-trigger`, "aria-haspopup": "dialog", "aria-label": "Tool options" },
        h("span", { class: "tool-glyph" }));
      this.bindPopoverButton(button, () => this.openOptionsPopover(button));
      return button;
    };
    e.nativeOptions = h("div", { class: "native-options" });
    e.hostOptions = h("div", { class: "host-options-inline", hidden: true });
    this.hostOptionControls = new HostChromeControls(e.hostOptions);
    e.toolOptionsTrigger = toolOptionsButton("icon");
    e.options = h("div", { class: "float bar ctx", role: "toolbar", "aria-label": "Tool options" }, e.toolOptionsTrigger, e.nativeOptions, e.hostOptions);
    e.optionsMore = toolOptionsButton("float options-more");

    // Quick actions: panel shortcuts, Export and Fit, plus host Save and Close.
    e.panelsBtn = iconBtn("more", PANELS_MENU_LABEL, tip(PANELS_MENU_LABEL, undefined, "Choose which panels are visible"), undefined, { "aria-haspopup": "menu" });
    this.bindPopoverButton(e.panelsBtn, () => this.menu(e.panelsBtn, this.panelVisibilityItems("toolbar"), "below"));
    const hostSaves = !!this.opts.onSave && this.opts.saveButton !== false;
    // Export is the standalone editor's primary action, but only once there is something to export.
    e.exportBtn = iconBtn("share", "Export", tip("Export", `${mod}${shift}E`, this.opts.imageDownload ? "Preview and download an image" : "Download or copy your picture"), () => this.openExportDialog(), { class: hostSaves ? "icon" : "icon export-btn" });
    // Always built: shown by the `onSave` option (standalone hosts) or by the host controller's
    // setSaveControl() in a host session, where it requests the host's save.
    e.saveText = h("span", { class: "save-text" }, this.opts.saveLabel ?? "Save");
    e.saveCompactText = h("span", { class: "save-compact-text", hidden: true });
    e.saveIndicator = h("span", { class: "save-indicator", hidden: true, "aria-hidden": "true" });
    e.saveBtn = h("button", { type: "button", class: "primary save-btn", hidden: !hostSaves, onclick: () => void this.save() }, e.saveText, e.saveCompactText, e.saveIndicator);
    const closeLabel = this.opts.closeLabel ?? "Close editor";
    const closeBtn = this.opts.onClose ? iconBtn("close", closeLabel, closeLabel.replaceAll("|", "/"), () => this.opts.onClose?.(), { class: "icon close-btn" }) : null;
    // When space is tight, panel shortcuts yield to the shared Panels menu.
    if (hostSaves) e.exportBtn.classList.add("opt");
    e.redo.classList.add("opt2");
    e.toolbarFit = iconBtn("fit", "Fit to window", tip("Fit to window", "0"), () => this.viewport.fit());
    e.toolbarFit.hidden = true;
    const quickActions = h("div", { class: "float bar quick-actions", role: "toolbar", "aria-label": QUICK_ACTIONS_PANEL.label }, e.panelsBtn, h("span", { class: "sep" }), e.exportBtn, e.toolbarFit, e.saveBtn, closeBtn);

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
            if (this.app.classList.contains("tools-collapsed") && this.editor.tool === t.id) return this.toggleToolsPopover(ev.currentTarget as HTMLElement);
            this.editor.setTool(t.id);
          },
        }),
      );
    }

    // Palette bar: the current color and the palette's swatches, always in reach.
    e.wellB = h("span", { class: "b checks" });
    e.wellA = h("span", { class: "a checks" });
    e.well = h("button", { type: "button", class: "well", "aria-label": "Colors", "aria-haspopup": "dialog", "data-tip": tip("Colors", "X swaps", "Mix any color and edit the palette") }, e.wellB, e.wellA);
    this.bindPopoverButton(e.well, () => this.openColors("primary"));
    e.quick = h("div", { class: "quick", role: "listbox", "aria-label": "Palette", "aria-orientation": "horizontal" });
    roving(e.quick, ".swatch");
    // A mouse wheel moves along the strip.
    e.quick.addEventListener("wheel", (ev) => {
      if (e.quick.scrollWidth <= e.quick.clientWidth || Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
      ev.preventDefault();
      e.quick.scrollLeft += ev.deltaY;
    }, { passive: false });
    e.quick.addEventListener("scroll", () => this.syncQuickFade(), { passive: true });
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
    this.bindPopoverButton(layerActions, () => this.openLayerMenu(layerActions));

    // Timeline
    e.playBtn = iconBtn("play", "Play", tip("Play", "Enter"), () => this.togglePlay());
    e.onionBtn = actions.onion.button;
    e.onionBtn.setAttribute("aria-pressed", "false");
    e.frameList = h("div", { class: "frame-list", role: "listbox", "aria-label": "Frames", "aria-orientation": "horizontal" });
    e.frameDuration = h("input", { type: "number", min: 10, max: 10000, step: 10, "aria-label": "Frame duration in milliseconds", "data-tip": tip("Frame time", undefined, "How long this frame shows, in milliseconds") });
    e.frameDuration.addEventListener("change", () => {
      const id = this.editor.activeFrameId;
      this.attempt(() => this.setFrameDuration(id, e.frameDuration.value));
      e.frameDuration.value = String(this.editor.doc.frame(id)?.duration ?? "");
    });
    const wide = <T extends HTMLElement>(el: T) => (el.classList.add("wide-only"), el);
    const frameActions = e.frameActions = iconBtn("more", "Frame actions", "Frame actions", undefined, { "aria-haspopup": "menu" });
    frameActions.hidden = true;
    this.bindPopoverButton(frameActions, () => this.openFrameMenu(frameActions));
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

    e.exitMinimalZen = h("button", { type: "button", class: "float exit-zen", hidden: true, onclick: () => this.setZenMode(false) }, "Exit zen mode");
    const edgeNames: Record<ZenEdge, string> = { top: "top", right: "right", bottom: "bottom", left: "left" };
    e.zenHandles = ZEN_EDGES.map((edge) => h("button", {
      type: "button", class: "zen-handle", "data-edge": edge, hidden: true, "aria-expanded": "false",
      "aria-label": `Show the ${edgeNames[edge]} controls`,
      onpointerdown: (ev: Event) => this.zenHandleDown(edge, ev as PointerEvent),
      // Pointer taps are read from the press itself; click covers the keyboard (Enter, Space).
      onclick: (ev: Event) => {
        if ((ev as MouseEvent).detail !== 0) return;
        if (this.zenPeek.has(edge)) {
          this.closeZenEdge(edge);
          return;
        }
        // Opened from the keyboard, the edge stays while focus is in it (not sticky like a tap).
        this.openZenPeek([edge], false);
        this.focusZenEdge(edge);
      },
    }));
    e.live = h("div", { class: "sr-only", role: "status", "aria-live": "polite", "aria-atomic": "true" });
    e.tip = h("div", { class: "tip", "aria-hidden": "true", hidden: true });
    e.overflow = h("div", { class: "float dock-overflow", role: "region", "aria-label": "Workspace controls", tabindex: 0, hidden: true });
    // Toolbars come first in reading/tab order; the stage sits underneath them visually.
    e.recoveryNotice = this.recoveryToast.element;
    e.feedback = h("div", { class: "feedback toast-lane" }, e.hostStatus, e.notice, e.recoveryNotice);
    this.app = h("div", { class: "app", "data-chrome": this.opts.chrome ?? "full" }, lead, e.hostControls, quickActions, e.options, e.optionsMore, e.rail, e.palette, e.stage, zoombar, e.overflow, e.feedback, e.exitMinimalZen, ...e.zenHandles, e.live, e.hostStatusLive, e.tip);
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
          this.lastLayersKey = "";
          this.staleLayerThumbs.all = true;
          this.renderLayers();
          this.fitLayerPanelOnce();
          this.queueLayerReveal();
        }
      },
      menu: () => this.layersPanelItems(),
    });
    this.registerPanel({
      ...ANIMATE_PANEL,
      kind: "animate",
      available: () => this.timelineAvailable,
      present: (open) => this.presentTimeline(open),
      canUseLauncher: () => !!e.timelineControls.hidden,
      changed: (open, user) => {
        if (!open && user) this.framesDismissed = true;
        if (open) {
          this.lastFramesKey = "";
          this.staleFrameThumbs.all = true;
          this.renderFrames();
        } else this.stopPlay();
      },
      surface: {
        element: e.frames,
        focusTarget: () => e.frameList.querySelector(".frame-current"),
      },
      menu: () => this.animatePanelItems(),
    });
    for (const definition of panels) this.registerPanel({ ...definition, kind: "side" });
    this.root.append(style, this.app);
  }

  private registerPanel(definition: WorkspacePanel): void {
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
      this.bindPopoverButton(chip, () => this.openPanelChip(panel, surface, chip, label));
    }
    panel.sync(this.app, this.timelineCollapsed);
  }

  private fittedChromeKey = "";
  /** A chrome change arrived mid-stroke or mid-gesture: refit once it ends (the next render). */
  private refitPending = false;

  private refitChrome(): void {
    // Never move the artwork under a pointer that is drawing or selecting (a selection shows its actions).
    if (this.editor.stroking || this.viewport.gestureActive) {
      this.refitPending = true;
      return;
    }
    this.refitPending = false;
    if (this.hostChrome?.timelineControls?.length) {
      // Editors embedded with persistent selectors keep the same artboard during edits and tool
      // changes. Refit when the host size or the persistent panel layout changes.
      const key = [
        this.app.clientWidth, this.app.clientHeight,
        ...this.dockablePanels.flatMap(({ panel, surface: { element } }) => {
          const reserves = panel.definition.kind === "side" && element.hasAttribute("data-docked")
            && !element.hasAttribute("data-artwork-overlay");
          return [panel.enabled, panel.available, reserves ? element.offsetWidth : 0, reserves ? element.style.height : ""];
        }),
        this.editor.doc.width, this.editor.doc.height,
      ].join("/");
      // Same layout: keep the artboard, unless a persistent control has grown over it.
      if (key === this.fittedChromeKey && this.viewport.fitStillClear()) return;
      this.fittedChromeKey = key;
    } else this.fittedChromeKey = "";
    this.viewport.refit();
  }

  private chromeBounds(): Box {
    const style = getComputedStyle(this.app);
    const gap = Number.parseFloat(style.getPropertyValue("--pixiful-gap")) || 0;
    const edge = (side: string) => (Number.parseFloat(style.getPropertyValue("--pixiful-safe-" + side)) || 0) + gap;
    return { x0: edge("l"), y0: edge("t"), x1: this.app.clientWidth - edge("r"), y1: this.app.clientHeight - edge("b") };
  }

  private floatingGroups(): NodeListOf<HTMLElement> {
    return this.app.querySelectorAll<HTMLElement>(":scope > .float");
  }

  /**
   * The rectangles of the floating groups. `visible` is what is on screen now.
   * `layout` also counts groups zen mode hides, which keep their docked places.
   * `artwork` is what the artwork fits around: in zen mode only the controls
   * that stay, measured as they rest, so a peek never moves the artwork.
   */
  private chromeRects(exclude?: ReadonlySet<HTMLElement>, use: "visible" | "layout" | "artwork" = "visible"): Map<HTMLElement, Box> {
    const origin = this.app.getBoundingClientRect();
    const groups = new Map<HTMLElement, Box>();
    const zen = this.zenMode;
    const box = (r: DOMRect): Box => ({ x0: Math.floor(r.left - origin.left), y0: Math.floor(r.top - origin.top),
      x1: Math.ceil(r.right - origin.left), y1: Math.ceil(r.bottom - origin.top) });
    for (const el of this.floatingGroups()) {
      if (exclude?.has(el) || !el.offsetWidth || !el.offsetHeight || el.matches(".panel-chip:not([data-docked])")) continue;
      if (zen && use === "artwork" && !el.matches(ZEN_KEEP)) {
        // The side bars rest as their kept controls only.
        const kept = [...el.querySelectorAll<HTMLElement>(":scope > :is(.doc-btn, .zen-btn, .save-btn, .close-btn)")]
          .filter((child) => child.offsetWidth).map((child) => child.getBoundingClientRect());
        if (!kept.length || !el.matches(".bar.lead, .bar.quick-actions")) continue;
        const r = el.getBoundingClientRect();
        const pad = (r.height - kept[0]!.height) / 2;
        groups.set(el, box(new DOMRect(Math.min(...kept.map((k) => k.left)) - pad, r.top,
          Math.max(...kept.map((k) => k.right)) - Math.min(...kept.map((k) => k.left)) + 2 * pad, r.height)));
        continue;
      }
      if (!(zen && use === "layout") && getComputedStyle(el).visibility === "hidden") continue;
      groups.set(el, box(el.getBoundingClientRect()));
    }
    return groups;
  }

  private artworkObstacles(groups: ReadonlyMap<HTMLElement, Box>, gap: number): Box[] {
    const obstacles: Box[] = [];
    for (const [element, rect] of groups) {
      if (!element.hasAttribute("data-artwork-overlay")) obstacles.push(padded(rect, gap));
    }
    return obstacles;
  }

  private measureRoom(): FitRoom {
    const gap = this.panelGap();
    return { bounds: this.chromeBounds(), obstacles: this.artworkObstacles(this.chromeRects(undefined, "artwork"), gap) };
  }

  private panelGap(): number {
    return Number.parseFloat(getComputedStyle(this.app).getPropertyValue("--pixiful-panel-gap")) || 0;
  }

  private syncPanelChip(surface: PanelSurface, chip: HTMLButtonElement, use: boolean): void {
    const panel = surface.element;
    const focused = this.root.activeElement;
    panel.toggleAttribute("data-launcher", use);
    if (use && panel.contains(focused)) chip.focus({ preventScroll: true });
    if (!use && focused === chip) {
      const target = surface.focusTarget?.() ?? popoverFocusables(panel)[0];
      target?.focus({ preventScroll: true });
    }
  }

  private restoreOverflow(): void {
    for (const restore of this.overflowRestores) restore();
    this.overflowRestores.length = 0;
    this.els.overflow.hidden = true;
  }

  /** A host shorter than its controls uses a scrollable dock with the same live controls. */
  private useOverflow(): void {
    const overflow = this.els.overflow;
    for (const panel of this.app.querySelectorAll<HTMLElement>(":scope > .float:not(.panel-chip, .dock-overflow)")) {
      if (!panel.offsetHeight) continue;
      this.overflowRestores.push(movePanel(panel, overflow));
    }
    overflow.hidden = false;
  }

  private openPanelChip(registration: PanelRegistration, surface: PanelSurface, chip: HTMLButtonElement, label: string): void {
    const panel = surface.element;
    const container = h("div", { class: "panel-chip-content", role: "dialog", "aria-label": label });
    // Keep the real controls, including their listeners and selection state.
    delete panel.dataset.launcher;
    delete panel.dataset.docked;
    panel.style.removeProperty("max-height");
    const restore = movePanel(panel, container);
    this.openPopover(chip, container, "panel");
    this.panelPopover = { panel: registration, size: [this.app.clientWidth, this.app.clientHeight].join("/") };
    surface.focusTarget?.()?.focus({ preventScroll: true });
    if (registration.definition.id === LAYERS_PANEL.id) this.queueLayerReveal();
    const cleanup = this.popoverCleanup;
    this.popoverCleanup = () => {
      cleanup?.();
      restore();
      panel.dataset.launcher = "";
      this.panelPopover = null;
    };
  }

  /** Resolve preferred docks against the rectangles actually occupying each lane. */
  private layoutPanels(compact: boolean): void {
    const { app, els: e } = this;
    const bounds = this.chromeBounds();
    const mid = (bounds.x0 + bounds.x1) / 2;
    const gap = this.panelGap();
    const visible = (el: HTMLElement) => !!(el.offsetWidth && el.offsetHeight);
    const size = (el: HTMLElement) => ({ width: el.offsetWidth, height: el.offsetHeight });
    const ctxBottom = compact && !app.classList.contains("ctx-top") && visible(e.options);
    const fixedGroups = this.chromeRects(new Set([
      e.rail, e.palette, e.zoomBar, ...this.dockablePanels.flatMap(({ surface, chip }) => [surface.element, chip]),
      ...(ctxBottom ? [e.options] : []),
    ]), "layout");
    const fixed = Array.from(fixedGroups.values(), (rect) => padded(rect, gap));
    const fixedArtwork = this.artworkObstacles(fixedGroups, gap);
    const { width, height } = this.editor.doc;
    const minArt = MIN_ART * Math.min(width, height) / Math.max(width, height);
    const room: FitRoom = { bounds, obstacles: [] };
    const placed = new Map<HTMLElement, Box>();
    const panelMaxHeights = new Map<HTMLElement, number>();
    const add = (el: HTMLElement, box: Box | null) => {
      if (!box) return false;
      placed.set(el, box);
      room.obstacles.push(padded(box, gap));
      return true;
    };
    const bottom = (el: HTMLElement, y = bounds.y1, align = mid, max = bounds.x1 - bounds.x0) => {
      const dims = size(el);
      return dock(room, { ...dims, width: Math.min(dims.width, max) }, "bottom", align, y - dims.height);
    };
    const zoom = e.zoomBar;
    const fallbacks = ["tl-compact", "tools-collapsed", "short"];
    // Keep Animate's transport and host controls inline while standalone panels can use their launchers.
    const launcherCandidates = this.dockablePanels.filter(({ panel, surface }) => visible(surface.element) && panel.canUseLauncher)
      .sort((a, b) => Number(a.panel.definition.kind === "animate") - Number(b.panel.definition.kind === "animate"));
    const animateChip = this.panels.get(ANIMATE_PANEL.id)!.chip!;
    let feasible = false;
    let foldZoom = false;
    for (let i = 0; i <= fallbacks.length + launcherCandidates.length; i++) {
      const variant = fallbacks.slice(0, i);
      const chips = launcherCandidates.slice(0, Math.max(0, i - fallbacks.length)).map(({ chip }) => chip);
      placed.clear();
      panelMaxHeights.clear();
      room.obstacles = [...fixed];
      app.classList.remove("rail-2col");
      for (const cls of fallbacks) app.classList.toggle(cls, variant.includes(cls));
      const toolsSmall = variant.includes("tools-collapsed");
      const colorsSmall = variant.includes("short");
      e.frameActions.hidden = !this.timelineShown || !this.frameMenuItems().length;
      if (e.frames.scrollWidth > e.frames.clientWidth + 1) {
        app.classList.add("tl-compact");
        e.frameActions.hidden = !this.timelineShown || !this.frameMenuItems().length;
      }
      const palette = visible(e.palette);
      const rail = visible(e.rail);
      const animate = visible(e.frames);
      // Launchers are measured even before they take the place of a docked panel.
      const frames = chips.includes(animateChip) ? animateChip : e.frames;
      let ok = true;
      let y = bounds.y1;
      if (rail && !compact && !toolsSmall) {
        let at = dock(room, size(e.rail), "left", app.clientHeight / 2);
        for (let cols = 2; !at && cols <= 4; cols++) {
          app.classList.add("rail-2col");
          app.style.setProperty("--pixiful-rail-cols", String(cols));
          at = dock(room, size(e.rail), "left", app.clientHeight / 2);
        }
        ok = add(e.rail, at);
      }
      if (rail && compact && !toolsSmall && e.rail.offsetHeight > e.rail.querySelector("button")!.offsetHeight + 24) ok = false;
      let tw = size(frames);
      let pw = size(e.palette);
      let shared = false;
      if (animate && palette && (!compact || colorsSmall)) {
        const separation = compact ? gap : 12;
        const h = Math.max(tw.height, pw.height);
        const pair = { width: pw.width + separation + tw.width, height: h };
        zoom.dataset.density = "compact";
        const leftInset = toolsSmall && rail ? e.rail.offsetWidth + gap : 0;
        const rightInset = visible(zoom) ? zoom.offsetWidth + gap : 0;
        const withNeighbors = { ...room, bounds: { ...bounds, x0: bounds.x0 + leftInset, x1: bounds.x1 - rightInset } };
        let group = (frames === animateChip && dock(withNeighbors, pair, "bottom", mid))
          || dock(room, pair, "bottom", mid);
        if (!group && !compact && frames === e.frames && app.clientHeight < app.clientWidth / 2) {
          // On a short landscape host, keep a row clear for the artwork by
          // compacting the timeline and letting the swatch strip scroll.
          const wasCompact = app.classList.contains("tl-compact");
          app.classList.add("tl-compact");
          e.frameActions.hidden = !this.timelineShown || !this.frameMenuItems().length;
          tw = size(frames);
          const width = Math.min(pw.width, bounds.x1 - bounds.x0 - separation - tw.width);
          if (width >= pw.width * 0.7) {
            group = dock(room, { width: width + separation + tw.width, height: Math.max(tw.height, pw.height) }, "bottom", mid);
            if (group) pw = { ...pw, width };
          }
          if (!group && !wasCompact) {
            app.classList.remove("tl-compact");
            e.frameActions.hidden = !this.timelineShown || !this.frameMenuItems().length;
          }
        }
        if (group) {
          add(e.palette, { x0: group.x0, x1: group.x0 + pw.width, y0: group.y1 - pw.height, y1: group.y1 });
          add(frames, { x0: group.x1 - tw.width, x1: group.x1, y0: group.y1 - tw.height, y1: group.y1 });
          y = group.y0 - gap;
          shared = true;
        }
      }
      if (!shared) {
        if (animate) {
          const t = bottom(frames);
          ok = add(frames, t) && ok;
          if (t) y = t.y0 - gap;
        }
        if (palette) {
          const reserve = toolsSmall && rail ? size(e.rail).width + gap : 0;
          const max = bounds.x1 - bounds.x0 - reserve;
          const at = bottom(e.palette, y, mid + reserve / 2, max);
          ok = add(e.palette, at) && ok;
          if (at && !reserve) y = at.y0 - gap;
        }
      }
      if (rail && (compact || toolsSmall)) {
        const align = toolsSmall ? bounds.x0 + e.rail.offsetWidth / 2 : mid;
        const at = bottom(e.rail, y, align) ?? (toolsSmall ? bottom(e.rail, bounds.y1, align) : null);
        ok = add(e.rail, at) && ok;
        if (at) y = at.y0 - gap;
      }
      if (ctxBottom) {
        const dims = size(e.options);
        const width = Math.max(dims.width, e.options.scrollWidth + 2);
        const at = dock(room, { ...dims, width }, "bottom", mid, y - dims.height);
        add(e.options, at);
      }
      foldZoom = false;
      if (visible(zoom)) {
        let at: Box | null = null;
        const height = zoom.offsetHeight;
        const bottomPanels = [e.palette, frames, e.options, ...(compact || toolsSmall ? [e.rail] : [])];
        const nextRow = Math.max(-Infinity, ...bottomPanels
          .map((el) => placed.get(el)?.y1 ?? Infinity)
          .filter((edge) => edge <= bounds.y1 - height));
        // Zoom can share either bottom row. Failure to fit both sends it to Colors.
        for (const edge of [bounds.y1, nextRow]) {
          if (edge - height < bounds.y0) continue;
          for (const density of ["full", "no-coords", "no-fit", "compact"]) {
            zoom.dataset.density = density;
            const width = Math.ceil(zoom.getBoundingClientRect().width);
            at = dock(room, { width, height }, "bottom", bounds.x1, edge - height);
            if (at) break;
          }
          if (at) break;
        }
        const paletteBox = placed.get(e.palette);
        if (at) add(zoom, at);
        else if (paletteBox) {
          e.paletteZoom.hidden = false;
          const paletteMin = e.palette.offsetWidth - e.quick.offsetWidth + e.paletteZoom.offsetWidth + 2;
          foldZoom = paletteMin <= paletteBox.x1 - paletteBox.x0;
          if (!foldZoom) {
            // A palette with few swatches can grow on its own row to fit the button.
            const obstacles = fixed.concat([...placed]
              .filter(([panel]) => panel !== e.palette)
              .map(([, rect]) => padded(rect, gap)));
            const expanded = dock({ bounds, obstacles }, { width: paletteMin, height: paletteBox.y1 - paletteBox.y0 },
              "bottom", (paletteBox.x0 + paletteBox.x1) / 2, paletteBox.y0);
            if (expanded) {
              room.obstacles = obstacles;
              foldZoom = add(e.palette, expanded);
            }
          }
        }
      }
      for (const { panel, surface, chip } of this.dockablePanels) {
        if (panel.definition.kind !== "side" || !visible(surface.element)) continue;
        if (chips.includes(chip)) {
          ok = add(chip, dockInOrder(room, size(chip), sidePanelLauncherDocks(bounds))) && ok;
          continue;
        }
        const dims = size(surface.element);
        const minimum = surface.minimumHeight?.() ?? dims.height;
        const docked = dockScrollable(room, dims, minimum, surface.align?.(bounds) ?? bounds.y0);
        if (docked) panelMaxHeights.set(surface.element, docked.maxHeight);
        // Side panels live in the right lane whatever their shape (zen mode reveals them from there).
        surface.element.dataset.dockEdge = "right";
        ok = add(surface.element, docked?.rect ?? null) && ok;
      }
      feasible = ok;
      if (!ok) continue;
      const area = findSafeArea({ bounds, obstacles: fixedArtwork.concat(this.artworkObstacles(placed, gap)) });
      if (area && fitScale(area, width, height) * Math.min(width, height) >= minArt) break;
    }

    const selectionNeedsDock = ctxBottom && !placed.has(e.options);
    const overflow = !feasible || (selectionNeedsDock && !visible(e.quickOptions) && !visible(e.optionsMore));
    // In the scrollable dock or a palette too narrow for its button, use the Colors sheet.
    const zoomInColorsSheet = visible(zoom) && visible(e.palette) && (overflow || (!placed.has(zoom) && !foldZoom));
    app.toggleAttribute("data-zoom-in-colors", zoomInColorsSheet);
    zoom.hidden = overflow || !placed.has(zoom);
    e.paletteZoom.hidden = overflow || !foldZoom;
    e.paletteZoom.style.removeProperty("position");
    if (overflow) {
      this.useOverflow();
      return;
    }
    if (selectionNeedsDock) e.options.dataset.launcher = "";
    for (const [panel, rect] of placed) {
      panel.dataset.docked = "";
      panel.style.setProperty("--pixiful-dock-x", rect.x0 + "px");
      panel.style.setProperty("--pixiful-dock-y", rect.y0 + "px");
      panel.style.setProperty("--pixiful-dock-width", (rect.x1 - rect.x0) + "px");
      const maxHeight = panelMaxHeights.get(panel);
      if (maxHeight !== undefined) panel.style.maxHeight = `${maxHeight}px`;
    }
    for (const { panel, surface, chip } of this.dockablePanels) {
      this.syncPanelChip(surface, chip, placed.has(chip));
    }
  }

  private focusZoomControl(): void {
    const { zoom, paletteZoom, well } = this.els;
    const target = [zoom, paletteZoom, this.app.hasAttribute("data-zoom-in-colors") ? well : null].find((button) => button?.offsetWidth);
    if (target) target.focus({ preventScroll: true });
    else this.focus();
  }

  private layoutChrome(reconsiderLauncher = false): void {
    const app = this.app;
    const e = this.els;
    const layersUsedLauncher = e.drawer.hasAttribute("data-launcher") || this.panelPopover?.panel.definition.id === LAYERS_PANEL.id;
    let restorePanelFocus: PanelSurface | undefined;
    if (this.panelPopover) {
      const { panel, size } = this.panelPopover;
      const shown = panel.enabled && panel.available;
      const eligible = shown && panel.canUseLauncher;
      if (!reconsiderLauncher && eligible && size === [app.clientWidth, app.clientHeight].join("/")) return;
      const focused = !!this.root.activeElement && !!this.popover?.contains(this.root.activeElement);
      while (this.popover) this.closePopover();
      if (focused && eligible) panel.chip?.focus({ preventScroll: true });
      else if (focused && shown) restorePanelFocus = panel.definition.surface;
      else if (focused) this.focus();
    }
    const focused = this.root.activeElement as HTMLElement | null;
    const scrolled = e.overflow.scrollTop;
    const layerScroll = e.layerList.scrollTop;
    const frameScroll = e.frameList.scrollLeft;
    const paletteScroll = e.quick.scrollLeft;
    this.restoreOverflow();
    const before = app.className;
    // Zen mode lays the groups out as they are outside it, so a peek shows them in place.
    app.toggleAttribute("data-zen-measure", true);
    const compact = app.clientWidth <= 640;
    app.classList.toggle("file-compact", app.clientWidth <= 440);
    // Crossing the compact boundary moves groups without resizing them: refit once layout settles.
    if (compact !== this.lastCompact) {
      this.lastCompact = compact;
      requestAnimationFrame(() => requestAnimationFrame(() => this.refitChrome()));
    }
    const timelineOpen = this.timelineShown;
    app.classList.toggle("animating", timelineOpen);
    app.classList.toggle("ctx-live", !!(this.editor.selection || this.editor.floating));
    // Every measured class and position is cleared first, so each measurement sees the uncollapsed chrome.
    app.classList.remove("ctx-tight", "ctx-below", "zen-tight", "tight", "tighter", "tightest", "save-compact", "save-wrap", "tiniest", "rail-2col", "ctx-icons", "ctx-collapsed", "tools-collapsed", "tl-compact", "short", "ctx-top");
    for (const panel of app.querySelectorAll<HTMLElement>(":scope > [data-docked]")) delete panel.dataset.docked;
    for (const panel of app.querySelectorAll<HTMLElement>(":scope > [data-dock-edge]")) delete panel.dataset.dockEdge;
    for (const panel of app.querySelectorAll<HTMLElement>(":scope > [data-launcher]")) delete panel.dataset.launcher;
    for (const v of ["--pixiful-host-ctx-top", "--pixiful-host-ctx-x", "--pixiful-protected-bottom", "--pixiful-save-max"]) app.style.removeProperty(v);
    this.protectedChromeBottom = 0;
    for (const { panel, surface } of this.dockablePanels) {
      if (panel.definition.kind === "side") surface.element.style.removeProperty("max-height");
    }
    const ar = app.getBoundingClientRect();
    const ctx = e.options;
    const zoom = e.zoomBar;
    // Measure the palette without its Zoom button in the flow, keeping focus on it if open.
    e.paletteZoom.style.position = "absolute";
    zoom.hidden = false;
    zoom.dataset.density = "full";
    const px = (n: number) => Math.round(n) + "px";

    let gap = 8;
    const hit = (a: Element, b: Element) => {
      const r = a.getBoundingClientRect();
      const s = b.getBoundingClientRect();
      if (!r.width || !s.width) return false;
      return r.left < s.right + gap && s.left < r.right + gap && r.top < s.bottom && s.top < r.bottom;
    };
    const lead = app.querySelector<HTMLElement>(".bar.lead")!;
    const quickActions = app.querySelector<HTMLElement>(".bar.quick-actions")!;
    for (const cls of ["zen-tight", "tight", "tighter", "tightest", "save-compact", "tiniest"]) {
      if (!hit(lead, quickActions)) break;
      app.classList.add(cls);
    }
    const save = e.saveBtn;
    if (save && !save.hidden && hit(lead, quickActions)) {
      const room = quickActions.getBoundingClientRect().right - lead.getBoundingClientRect().right - gap;
      const otherWidth = quickActions.offsetWidth - save.offsetWidth;
      app.style.setProperty("--pixiful-save-max", px(Math.floor(room - otherWidth - 1)));
      app.classList.add("save-wrap");
    }
    const bottomOf = (...groups: HTMLElement[]) => Math.max(0, ...groups.filter((group) => group.offsetHeight).map((group) => group.getBoundingClientRect().bottom - ar.top));
    const hostBar = e.hostControls;
    hostBar.style.removeProperty("left");
    hostBar.style.removeProperty("top");
    const hostTop = !!hostBar.offsetHeight;
    const hostBounds = hostBar.getBoundingClientRect();
    const sidesBottom = bottomOf(lead, quickActions);
    if (hostTop && (hit(hostBar, lead) || hit(hostBar, quickActions))) {
      hostBar.style.top = px(sidesBottom + gap);
    }
    const protectTopControls = (bottom: number) => {
      this.protectedChromeBottom = bottom + gap;
      app.style.setProperty("--pixiful-protected-bottom", px(this.protectedChromeBottom));
    };
    // Tool options use the same measured lane as other floating groups.
    const fitCtxInRow = (): boolean => {
      const width = Math.max(ctx.offsetWidth, ctx.scrollWidth);
      const height = ctx.offsetHeight;
      if (!width || !height) return false;
      const bounds = this.chromeBounds();
      const obstacles = [lead, quickActions].filter((bar) => bar.offsetWidth).map((bar) => {
        const rect = bar.getBoundingClientRect();
        return padded({ x0: rect.left - ar.left, y0: rect.top - ar.top, x1: rect.right - ar.left, y1: rect.bottom - ar.top }, 12);
      });
      const at = dock({ bounds, obstacles }, { width, height }, "top", (bounds.x0 + bounds.x1) / 2);
      if (!at) return false;
      app.style.setProperty("--pixiful-host-ctx-x", px(at.x0 + width / 2));
      return true;
    };
    let selectorsBottom = Math.max(sidesBottom, bottomOf(hostBar));
    // Reserve the selector row before sizing the compact dock or the wide options.
    if (hostTop) {
      app.style.setProperty("--pixiful-host-ctx-top", px(selectorsBottom + gap));
      protectTopControls(selectorsBottom);
    }

    if (compact) {
      // Tool options keep the top row when they fit there (labels first, then icons only).
      if (!hostTop) {
        app.classList.add("ctx-top");
        if (!fitCtxInRow()) {
          app.classList.add("ctx-icons");
          if (!fitCtxInRow()) app.classList.remove("ctx-top", "ctx-icons");
        }
      }
      if (!app.classList.contains("ctx-top") && !app.classList.contains("options-off") && !this.panelVisible("colors")) {
        app.classList.add("ctx-collapsed");
        app.style.setProperty("--pixiful-host-ctx-top", px(selectorsBottom + gap));
      }
      // Selection actions that do not fit keep Erase, Deselect and Done; the rest stay in Options.
      if (!app.classList.contains("ctx-top") && ctx.scrollWidth > ctx.clientWidth + 1) app.classList.add("ctx-tight");
    }

    if (!compact) {
      gap = 12; // the options capsule keeps the full gutter from its neighbours
      if ((hit(ctx, lead) || hit(ctx, quickActions)) && (hostTop || !fitCtxInRow())) {
        // Not even beside the side groups: icons only, if that fits the top row; else the row below.
        if (!hostTop) app.classList.add("ctx-icons");
        if (hostTop || !fitCtxInRow()) {
          app.classList.remove("ctx-icons");
          app.style.removeProperty("--pixiful-host-ctx-x");
          app.classList.add("ctx-below");
        }
      }
      // Options that do not fit show icons only; still too wide, or the artwork squeezed
      // under ~112 px (wide-but-short hosts): they move into an Options popover.
      if (ctx.scrollWidth > ctx.clientWidth + 1) app.classList.add("ctx-icons");
      const ctxOverflow = ctx.scrollWidth > ctx.clientWidth + 1;
      const stackedHostTop = hostBar.style.top;
      // Keep the two editing groups together between the side bars, or on one row below them.
      const placeHostOptions = (options: HTMLElement): void => {
        const width = options.getBoundingClientRect().width;
        const combined = hostBounds.width + gap + width;
        const style = getComputedStyle(app);
        const edge = (side: "l" | "r") => (Number.parseFloat(style.getPropertyValue(`--pixiful-safe-${side}`)) || 0)
          + (Number.parseFloat(style.getPropertyValue("--pixiful-gap")) || 0);
        const left = edge("l");
        const right = ar.width - edge("r");
        if (width && combined <= right - left) {
          const rowLeft = lead.offsetWidth ? lead.getBoundingClientRect().right - ar.left + gap : left;
          const rowRight = quickActions.offsetWidth ? quickActions.getBoundingClientRect().left - ar.left - gap : right;
          const fitsFirstRow = combined <= rowRight - rowLeft;
          const min = fitsFirstRow ? rowLeft : left;
          const max = (fitsFirstRow ? rowRight : right) - combined;
          const start = Math.max(min, Math.min(max, (left + right - combined) / 2));
          const top = fitsFirstRow ? hostBounds.top - ar.top : sidesBottom + gap;
          hostBar.style.left = `${start + hostBounds.width / 2}px`;
          hostBar.style.top = `${top}px`;
          app.style.setProperty("--pixiful-host-ctx-x", `${start + hostBounds.width + gap + width / 2}px`);
          app.style.setProperty("--pixiful-host-ctx-top", `${top}px`);
          selectorsBottom = Math.max(sidesBottom, bottomOf(hostBar));
        } else {
          // Keep the stacked rows when both groups need the full safe width.
          hostBar.style.removeProperty("left");
          hostBar.style.top = stackedHostTop;
          selectorsBottom = Math.max(sidesBottom, bottomOf(hostBar));
          app.style.removeProperty("--pixiful-host-ctx-x");
          app.style.setProperty("--pixiful-host-ctx-top", px(selectorsBottom + 8));
        }
      };
      if (hostTop && !ctxOverflow) placeHostOptions(ctx);
      if (ctxOverflow) {
        app.classList.add("ctx-collapsed");
        if (hostTop) placeHostOptions(e.optionsMore);
      }
      if (hostTop) protectTopControls(Math.max(selectorsBottom, bottomOf(ctx, e.optionsMore)));
    }
    this.layoutPanels(compact);
    this.classifyZenGroups();
    app.removeAttribute("data-zen-measure");
    this.applyZenPeek();
    // The layout may have moved the bands away from where the pointer last was.
    this.updateZenHide();
    if (focused?.offsetWidth && !this.root.activeElement) focused.focus({ preventScroll: true });
    else if (focused && !focused.offsetWidth && (zoom.contains(focused) || focused === e.paletteZoom || focused.matches(".colors-zoom"))) {
      this.focusZoomControl();
    }
    if (restorePanelFocus) {
      const target = restorePanelFocus.focusTarget?.();
      if (target?.offsetWidth) target.focus({ preventScroll: true });
      else this.focus();
    }
    if (!e.overflow.hidden) e.overflow.scrollTop = scrolled;
    e.layerList.scrollTop = layerScroll;
    if (layersUsedLauncher && !e.drawer.hasAttribute("data-launcher")) this.queueLayerReveal();
    e.frameList.scrollLeft = frameScroll;
    e.quick.scrollLeft = paletteScroll;
    if (this.popoverAnchor === e.frameActions) {
      const labels = this.frameMenuItems().map((item) => typeof item === "string" ? item : "label" in item ? item.label : item.note).join("|");
      if (e.frameActions.hidden || labels !== this.openFrameMenuLabels) {
        this.closePopover();
        const shortcut = this.panels.get(ANIMATE_PANEL.id)?.shortcut;
        (e.playBtn.offsetWidth ? e.playBtn : shortcut?.offsetWidth ? shortcut : e.panelsBtn).focus({ preventScroll: true });
      }
    }
    this.layoutFeedback();
    this.syncQuickFade();
    if (timelineOpen && e.frameList.clientWidth !== this.lastFrameListWidth) this.revealFrame();
    this.lastFrameListWidth = e.frameList.clientWidth;
    if (app.className !== before) queueMicrotask(() => this.refitChrome());
    const anchor = this.popoverAnchor;
    const zoomAnchor = anchor === e.zoom || anchor === e.paletteZoom || anchor?.matches(".colors-zoom");
    if (anchor && !anchor.offsetWidth && (hostTop || zoomAnchor)) {
      const menuFocused = this.popover?.contains(this.root.activeElement);
      this.closePopover();
      if (menuFocused && zoomAnchor) this.focusZoomControl();
      else if (menuFocused) {
        const options = [e.toolOptionsTrigger, e.optionsMore, e.quickOptions].find((button) => button.offsetWidth);
        if (options) options.focus();
        else this.focus();
      }
    } else this.repositionPopover?.();
  }

  private layoutFeedback(): void {
    const { feedback } = this.els;
    const top = [...feedback.children].find((child) => (child as HTMLElement).offsetHeight);
    const bottom = this.standaloneFeedback;
    const clearPosition = (lane: HTMLElement) => {
      lane.style.removeProperty("--pixiful-toast-x");
      lane.style.removeProperty("--pixiful-toast-y");
    };
    if (!top && !bottom?.offsetHeight) {
      feedback.removeAttribute("data-suppressed");
      clearPosition(feedback);
      if (bottom) clearPosition(bottom);
      return;
    }

    const stage = this.app.getBoundingClientRect();
    const style = getComputedStyle(this.app);
    const gap = Number.parseFloat(getComputedStyle(feedback).getPropertyValue("--pixiful-toast-gap")) || 8;
    const edge = (side: string) => Number.parseFloat(style.getPropertyValue("--pixiful-safe-" + side)) || 0;
    const bounds = { x0: edge("l"), y0: edge("t"), x1: this.app.clientWidth - edge("r"), y1: this.app.clientHeight - edge("b") };
    const docks = [...this.chromeRects().values()];
    let upperLimit = bounds.y1;
    const position = (lane: HTMLElement, surfaces: Element[], side: "top" | "bottom"): Box | null => {
      clearPosition(lane);
      const rects = surfaces.map((surface) => surface.getBoundingClientRect());
      const left = Math.min(...rects.map((rect) => rect.left));
      const top = Math.min(...rects.map((rect) => rect.top));
      const width = Math.ceil(Math.max(...rects.map((rect) => rect.right)) - left);
      const height = Math.ceil(Math.max(...rects.map((rect) => rect.bottom)) - top);
      // When a dock leaves only a tight slot, use less clearance before covering any controls.
      let box: Box | null;
      for (let clearance = gap; ; clearance = Math.max(0, clearance - 1)) {
        const room = padded(bounds, -clearance);
        room.y1 = Math.min(room.y1, upperLimit);
        box = placeToast({ bounds: room, obstacles: docks.map((dock) => padded(dock, clearance)) }, width, height, side);
        if (box || clearance === 0) break;
      }
      if (!box && (side === "bottom" || !bottom?.offsetHeight)) {
        const x0 = Math.max(bounds.x0, (bounds.x0 + bounds.x1 - width) / 2);
        const y0 = side === "top" ? bounds.y0 + gap : Math.max(bounds.y0, bounds.y1 - gap - height);
        box = { x0, y0, x1: x0 + width, y1: y0 + height };
      }
      if (box) {
        lane.style.setProperty("--pixiful-toast-x", `${stage.left + box.x0 - left}px`);
        lane.style.setProperty("--pixiful-toast-y", `${stage.top + box.y0 - top}px`);
      }
      return box;
    };
    // Persistent app actions get the first slot. Both lanes remain outside artwork measurement.
    if (bottom?.offsetHeight) {
      const visible = [...bottom.querySelectorAll<HTMLElement>(".toast")].filter((toast) => toast.offsetHeight);
      if (visible.length) {
        const box = position(bottom, visible, "bottom");
        if (box) upperLimit = box.y0 - gap;
      }
    }
    const suppressed = top && !position(feedback, [top], "top");
    if (suppressed && feedback.contains(this.root.activeElement)) this.els.docBtn.focus({ preventScroll: true });
    feedback.toggleAttribute("data-suppressed", Boolean(suppressed));
    this.noticeToast.defer(Boolean(suppressed && top === this.els.notice));
  }

  /** Marks which ends of the swatch strip continue off the edge (CSS fades them). */
  private syncQuickFade(): void {
    const q = this.els.quick;
    const more = (q.scrollLeft > 1 ? "l" : "") + (q.scrollLeft + q.clientWidth < q.scrollWidth - 1 ? "r" : "");
    if (q.dataset.more !== more) q.dataset.more = more;
  }

  private lastCompact: boolean | null = null;

  private get timelineShown(): boolean {
    return !this.timelineCollapsed && this.timelineAvailable && this.framesOpen;
  }

  /** Re-places the open popover (host resize, rotation, chrome changes). */
  private repositionPopover: (() => void) | null = null;

  // ================================================================== zen mode
  //
  // Zen mode hides the floating groups but keeps their docked places: a peek
  // shows them exactly where they live, over the artwork, without a refit.
  // Groups are mapped to the edges they dock against after every layout, so
  // panels registered later are revealed from their edge with no extra code.
  // See docs/design/zen-mode.md.

  private get zenMode(): boolean {
    return this.app.classList.contains("zen-mode");
  }

  /** A host's timeline selector stays on screen in zen mode, so the strip collapses to it. */
  private get timelineCollapsed(): boolean {
    return this.zenMode && !this.els.timelineControls.hidden;
  }

  /** Edges each hideable group is revealed from, from the last layout. */
  private zenGroups = new Map<HTMLElement, ReadonlySet<ZenEdge>>();
  /** Edges with a group docked along them: these get touch handles. */
  private zenHandleEdges = new Set<ZenEdge>();
  /** Edges whose groups are showing over the artwork. */
  private readonly zenPeek = new Set<ZenEdge>();
  /** Edges opened by a handle stay until dismissed; the others follow the pointer. */
  private readonly zenSticky = new Set<ZenEdge>();
  private zenDwell: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;
  private readonly zenHideTimers = new Map<ZenEdge, ReturnType<typeof setTimeout>>();
  private zenIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private zenFreshTimer: ReturnType<typeof setTimeout> | null = null;
  private zenIntroTimer: ReturnType<typeof setTimeout> | null = null;
  /** False after a press until the pointer leaves the edges: a stroke never ends in a peek. */
  private zenArmed = true;
  private zenPointer: { x: number; y: number; pen: boolean } | null = null;
  /** Shown edges the pointer left the editor through: they wait for it to come back. */
  private zenHeld = new Set<ZenEdge>();
  /** The edges the pointer last left the editor through, for an overshoot return. */
  private zenExit: { edges: Set<ZenEdge>; at: number } | null = null;
  /** Touches down on the editor, and a pending close from a one-finger touch on the artwork. */
  private readonly zenTouches = new Set<number>();
  private zenTouchClose: ReturnType<typeof setTimeout> | null = null;
  /** A handle drag in progress, or one that just ended (its click is not a tap). */
  /** Groups on screen before a panel was turned on in zen mode; the next layout shows the new ones briefly. */
  private zenFlashFrom: Set<HTMLElement> | null = null;
  /** Edges showing briefly after a panel was turned on, and until when (counted once menus close). */
  private readonly zenBrief = new Set<ZenEdge>();
  private zenBriefUntil = 0;
  private zenBriefTimer: ReturnType<typeof setTimeout> | null = null;
  /** The last input was the keyboard: focus in a shown group keeps it (WCAG 1.4.13). */
  private zenKeyboard = false;
  private zenHandleDrag: { id: number; x: number; y: number; t: number; done: boolean; skip: boolean } | null = null;

  setZenMode(on: boolean): void {
    const was = this.zenMode;
    const focused = this.root.activeElement;
    // Toggled from a menu: close the whole stack and remember who opened it.
    const fromMenu = !!focused && !!this.popover?.contains(focused);
    let opener: HTMLElement | null = null;
    while (this.popover) {
      opener = this.popoverAnchor;
      this.closePopover();
    }
    this.closeZenPeek(false);
    this.app.classList.toggle("zen-mode", on);
    this.els.exitMinimalZen.hidden = !on;
    this.syncScreenButton();
    this.syncPanels();
    this.layoutChrome();
    this.refitChrome();
    this.wakeZen();
    if (!on) this.queueLayerReveal();
    if (on !== was) {
      if (on) {
        const touch = matchMedia("(pointer: coarse)").matches;
        this.zenHint = touch
          ? "Zen mode. Tap or swipe a handle for controls. Four-finger tap to exit."
          : "Zen mode. Point at any edge for controls. F or Esc to exit.";
        this.notify(this.zenHint, "info", ZEN_HINT);
        // The handles pulse once so a touch user can find them.
        if (this.zenIntroTimer) clearTimeout(this.zenIntroTimer);
        this.app.toggleAttribute("data-zen-intro", true);
        this.zenIntroTimer = setTimeout(() => {
          this.zenIntroTimer = null;
          this.app.removeAttribute("data-zen-intro");
        }, 1200);
      } else {
        this.dismissZenHint();
        this.announce("Zen mode off");
      }
    }
    // Focus returns to the menu's opener while it stays on screen (the Main menu does).
    if (fromMenu && opener?.isConnected && opener.getClientRects().length && !this.zenConcealed(opener)) {
      opener.focus({ preventScroll: true });
      return;
    }
    // Keep the current focus unless toggling the controls took it away.
    const active = this.root.activeElement;
    if (focused && (!active || (active === focused && (!focused.getClientRects().length || this.zenConcealed(focused))))) this.focus();
  }

  /** The Screen button opens its menu, or is the zen mode toggle where there is no full screen. */
  private syncScreenButton(): void {
    const btn = this.els.zenBtn;
    const menu = this.fullscreenItems().length > 0;
    const zen = this.zenMode;
    const [label, name, tipText] = menu ? [SCREEN_MENU_LABEL, "scan", SCREEN_TIP] as const
      : zen ? ["Exit zen mode", "zenOff", ZEN_TIP_ON] as const : ["Zen mode", "zen", ZEN_TIP_OFF] as const;
    if (btn.dataset.icon !== name) {
      btn.dataset.icon = name;
      btn.innerHTML = icon(name);
    }
    if (btn.getAttribute("aria-label") !== label) btn.setAttribute("aria-label", label);
    if (menu && !btn.hasAttribute("aria-haspopup")) {
      btn.setAttribute("aria-haspopup", "menu");
      btn.setAttribute("aria-expanded", "false");
    } else if (!menu && btn.hasAttribute("aria-haspopup")) {
      btn.removeAttribute("aria-haspopup");
      btn.removeAttribute("aria-expanded");
    }
    if (btn.dataset.tip !== tipText) {
      btn.dataset.tip = tipText;
      this.describeTips(btn.parentElement!);
    }
  }

  private screenItems(): MenuItem[] {
    return [this.zenMenuItem(), ...this.fullscreenItems()];
  }

  private zenMenuItem(): MenuItem {
    return { label: "Zen mode", icon: "zen", kbd: "F", checkbox: () => this.zenMode, run: () => this.setZenMode(!this.zenMode) };
  }

  /** True when the element sits in a group zen mode is hiding right now. */
  private zenConcealed(el: Element): boolean {
    // From state, not computed style: a fading group is still visible for a moment.
    if (!this.zenMode) return false;
    const group = el.closest<HTMLElement>(".app > .float");
    if (!group || group.matches(ZEN_KEEP) || group.hasAttribute("data-zen-shown")) return false;
    // The side bars keep their zen controls.
    return !group.matches(".bar.lead, .bar.quick-actions") || !el.closest(".doc-btn, .zen-btn, .save-btn, .close-btn");
  }

  /**
   * Maps every hideable group to the edges it docks against, measured while the
   * groups have their full size (during layout): its nearest edge when it
   * touches none, as a second row does.
   */
  private classifyZenGroups(): void {
    const groups = new Map<HTMLElement, ReadonlySet<ZenEdge>>();
    const touching = new Map<HTMLElement, ZenEdge[]>();
    for (const el of this.zenGroups.keys()) delete el.dataset.zenEdges;
    if (this.zenMode) {
      const bounds = this.chromeBounds();
      const origin = this.app.getBoundingClientRect();
      for (const el of this.floatingGroups()) {
        if (!el.offsetWidth || !el.offsetHeight || el.matches(ZEN_KEEP) || el.matches(".panel-chip:not([data-docked])")) continue;
        const r = el.getBoundingClientRect();
        const distance: Record<ZenEdge, number> = {
          top: r.top - origin.top - bounds.y0,
          right: bounds.x1 - (r.right - origin.left),
          bottom: bounds.y1 - (r.bottom - origin.top),
          left: r.left - origin.left - bounds.x0,
        };
        // A group belongs to the edges it lies along: the full-width Colors row
        // touches the side edges too, but it is reached from the bottom.
        // A row stacked above another belongs to the nearest edge it lies along.
        const along = ZEN_EDGES.filter((edge) => edge === "top" || edge === "bottom" ? r.width >= r.height : r.height >= r.width);
        let edges = along.filter((edge) => distance[edge] <= ZEN_TOUCHING);
        if (!edges.length) edges = [along.reduce((a, b) => distance[b] < distance[a] ? b : a)];
        // A lane the layout docked the group in wins over its shape.
        const lane = el.dataset.dockEdge as ZenEdge | undefined;
        if (lane && ZEN_EDGES.includes(lane)) edges = [lane];
        groups.set(el, new Set(edges));
        touching.set(el, ZEN_EDGES.filter((edge) => distance[edge] <= ZEN_TOUCHING && !edges.includes(edge)));
      }
    }
    // An edge with nothing docked along it still reveals the corner groups touching it
    // (the right edge shows the Panels bar and Zoom until a side panel opens). Pointer only:
    // handles stay on the edges groups dock along.
    const primary = new Set<ZenEdge>();
    for (const edges of groups.values()) for (const edge of edges) primary.add(edge);
    for (const [el, extra] of touching) {
      const edges = groups.get(el)!;
      const all = new Set([...edges, ...extra.filter((edge) => !primary.has(edge))]);
      groups.set(el, all);
      el.dataset.zenEdges = [...all].join(" ");
    }
    this.zenHandleEdges = primary;
    this.zenGroups = groups;
    const before = this.zenFlashFrom;
    this.zenFlashFrom = null;
    if (before && this.zenMode) {
      const edges = new Set<ZenEdge>();
      for (const [el, groupEdges] of groups) if (!before.has(el)) for (const edge of groupEdges) edges.add(edge);
      if (edges.size) this.showZenBriefly(edges);
    }
    for (const edge of [...this.zenPeek]) if (!this.zenEdgeUsed(edge)) this.zenPeek.delete(edge);
  }

  private zenEdgeUsed(edge: ZenEdge): boolean {
    for (const edges of this.zenGroups.values()) if (edges.has(edge)) return true;
    return false;
  }

  /** Each handle sits mid-way along its edge's groups, clear of the controls that stay. */
  private placeZenHandles(): void {
    const origin = this.app.getBoundingClientRect();
    const kept = [...this.app.querySelectorAll<HTMLElement>(`:scope > :is(${ZEN_KEEP}, .bar.lead, .bar.quick-actions)`)]
      .filter((el) => el.offsetWidth && getComputedStyle(el).visibility !== "hidden")
      .map((el) => el.getBoundingClientRect());
    for (const handle of this.els.zenHandles) {
      const edge = handle.dataset.edge as ZenEdge;
      const horizontal = edge === "top" || edge === "bottom";
      const spans = [...this.zenGroups].filter(([, edges]) => edges.has(edge)).map(([el]) => el.getBoundingClientRect());
      handle.hidden = !this.zenMode || !spans.length || !this.zenHandleEdges.has(edge);
      if (handle.hidden) continue;
      const lo = Math.min(...spans.map((r) => horizontal ? r.left : r.top));
      const hi = Math.max(...spans.map((r) => horizontal ? r.right : r.bottom));
      const open = this.zenPeek.has(edge);
      handle.setAttribute("aria-label", `${open ? "Hide" : "Show"} the ${edge} controls`);
      if (open) {
        // An open handle rides just past its groups, like a sheet's grabber, so a tap closes them.
        const inset = edge === "top" ? Math.max(...spans.map((r) => r.bottom)) - origin.top
          : edge === "bottom" ? origin.bottom - Math.min(...spans.map((r) => r.top))
          : edge === "left" ? Math.max(...spans.map((r) => r.right)) - origin.left
          : origin.right - Math.min(...spans.map((r) => r.left));
        handle.style.setProperty("--pixiful-zen-inset", `${Math.round(inset)}px`);
        handle.style.setProperty("--pixiful-zen-at", `${Math.round((lo + hi) / 2 - (horizontal ? origin.left : origin.top))}px`);
        continue;
      }
      handle.style.removeProperty("--pixiful-zen-inset");
      const size = horizontal ? this.app.clientWidth : this.app.clientHeight;
      const start = horizontal ? origin.left : origin.top;
      // Free stretches along the edge: the handle avoids the corners' kept controls.
      let free: Array<[number, number]> = [[start + ZEN_HANDLE / 2, start + size - ZEN_HANDLE / 2]];
      for (const r of kept) {
        const near = edge === "top" ? r.top - origin.top < ZEN_HANDLE * 2 : edge === "bottom" ? origin.bottom - r.bottom < ZEN_HANDLE * 2
          : edge === "left" ? r.left - origin.left < ZEN_HANDLE * 2 : origin.right - r.right < ZEN_HANDLE * 2;
        if (!near) continue;
        const [a, b] = horizontal ? [r.left - ZEN_HANDLE / 2 - 4, r.right + ZEN_HANDLE / 2 + 4] : [r.top - ZEN_HANDLE / 2 - 4, r.bottom + ZEN_HANDLE / 2 + 4];
        free = free.flatMap(([x0, x1]): Array<[number, number]> => [[x0, Math.min(x1, a)], [Math.max(x0, b), x1]]).filter(([x0, x1]) => x1 >= x0);
      }
      const want = (lo + hi) / 2;
      let at = want;
      let best = Infinity;
      for (const [x0, x1] of free) {
        const p = Math.max(x0, Math.min(x1, want));
        if (Math.abs(p - want) < best) [best, at] = [Math.abs(p - want), p];
      }
      handle.style.setProperty("--pixiful-zen-at", `${Math.round(at - start)}px`);
    }
  }

  /** Marks the groups of the peeking edges, and any group whose menu is open. */
  private applyZenPeek(): void {
    const anchor = this.popoverAnchor;
    for (const [el, edges] of this.zenGroups) {
      const shown = this.zenMode && ([...edges].some((edge) => this.zenPeek.has(edge)) || (!!anchor && el.contains(anchor)));
      el.toggleAttribute("data-zen-shown", shown);
    }
    for (const handle of this.els.zenHandles) {
      handle.setAttribute("aria-expanded", String(this.zenPeek.has(handle.dataset.edge as ZenEdge)));
    }
    this.placeZenHandles();
    if (this.zenPeek.size) this.app.dataset.zenPeek = [...this.zenPeek].join(" ");
    else delete this.app.dataset.zenPeek;
    // Focus never stays on a control that just faded out.
    const focused = this.root.activeElement;
    if (focused && this.zenConcealed(focused) && !this.popover?.contains(focused)) this.focus();
  }

  private openZenPeek(edges: Iterable<ZenEdge>, sticky: boolean): void {
    const used = [...edges].filter((edge) => this.zenEdgeUsed(edge));
    const added = used.filter((edge) => !this.zenPeek.has(edge));
    // A handle makes its edge stay; a pointer reveal never unsticks an edge a handle opened.
    if (sticky) for (const edge of used) this.zenSticky.add(edge);
    for (const edge of used) this.cancelZenHide(edge);
    if (!added.length) return;
    for (const edge of added) this.zenPeek.add(edge);
    // The entry hint has done its job once the controls come back.
    this.dismissZenHint();
    const before = new Set(this.app.querySelectorAll(":scope > [data-zen-shown]"));
    this.applyZenPeek();
    if (!sticky) {
      // A press racing the reveal lands on the artwork, not on a control that just appeared
      // (groups already on screen, and the controls that never left, stay live).
      const fresh = [...this.app.querySelectorAll<HTMLElement>(":scope > [data-zen-shown]")].filter((el) => !before.has(el));
      if (!fresh.length) return;
      if (this.zenFreshTimer) clearTimeout(this.zenFreshTimer);
      for (const el of fresh) el.toggleAttribute("data-zen-fresh", true);
      this.app.toggleAttribute("data-zen-fresh", true);
      this.zenFreshTimer = setTimeout(() => {
        this.zenFreshTimer = null;
        for (const el of [this.app, ...this.app.querySelectorAll("[data-zen-fresh]")]) el.removeAttribute("data-zen-fresh");
      }, ZEN_FRESH);
    }
  }

  /** Hides every peeking group. Returns whether anything was showing. */
  private closeZenPeek(apply = true): boolean {
    this.cancelZenHide();
    if (this.zenDwell) clearTimeout(this.zenDwell.timer);
    this.zenDwell = null;
    if (this.zenTouchClose) clearTimeout(this.zenTouchClose);
    this.zenTouchClose = null;
    const had = this.zenPeek.size > 0;
    this.zenPeek.clear();
    this.zenHeld.clear();
    this.zenBrief.clear();
    if (this.zenBriefTimer) clearTimeout(this.zenBriefTimer);
    this.zenBriefTimer = null;
    this.zenSticky.clear();
    if (apply) this.applyZenPeek();
    return had;
  }

  /** Hides one edge's groups, leaving any other peeking edge alone. */
  private closeZenEdge(edge: ZenEdge): void {
    this.cancelZenHide(edge);
    if (!this.zenPeek.delete(edge)) return;
    this.zenHeld.delete(edge);
    this.zenBrief.delete(edge);
    this.zenSticky.delete(edge);
    this.applyZenPeek();
  }

  /** Shows edges for a moment (a panel just turned on), then lets the usual rules hide them. */
  private showZenBriefly(edges: Iterable<ZenEdge>): void {
    for (const edge of edges) if (this.zenEdgeUsed(edge)) this.zenBrief.add(edge);
    if (!this.zenBrief.size) return;
    // Classification runs inside layout: reveal once it has finished.
    queueMicrotask(() => {
      if (!this.zenMode) return;
      this.openZenPeek([...this.zenBrief], false);
      this.startZenBrief();
    });
  }

  /** The brief view counts from now, or from when the open menu closes. */
  private startZenBrief(): void {
    if (this.zenBriefTimer) clearTimeout(this.zenBriefTimer);
    this.zenBriefTimer = null;
    if (!this.zenBrief.size) return;
    this.zenBriefUntil = performance.now() + ZEN_BRIEF;
    this.zenBriefTimer = setTimeout(() => {
      this.zenBriefTimer = null;
      if (this.popover) return;
      this.zenBrief.clear();
      this.updateZenHide();
    }, ZEN_BRIEF);
  }

  private cancelZenHide(edge?: ZenEdge): void {
    for (const [key, timer] of this.zenHideTimers) {
      if (edge && key !== edge) continue;
      clearTimeout(timer);
      this.zenHideTimers.delete(key);
    }
  }

  /** Each pointer-peeking edge leaves once nothing has kept it for a moment. */
  private updateZenHide(): void {
    if (!this.zenMode) return;
    for (const edge of this.zenPeek) {
      if (this.zenSticky.has(edge) || this.zenKeepsEdge(edge)) {
        this.cancelZenHide(edge);
        continue;
      }
      if (this.zenHideTimers.has(edge)) continue;
      this.zenHideTimers.set(edge, setTimeout(() => {
        this.zenHideTimers.delete(edge);
        if (!this.zenSticky.has(edge) && !this.zenKeepsEdge(edge)) this.closeZenEdge(edge);
      }, ZEN_GRACE));
    }
  }

  /**
   * An edge stays while a menu is open, while keyboard focus is in one of its groups,
   * or while the pointer is in its band: from the edge to just past its deepest group,
   * along the whole edge. A pointer that left the editor through the band holds it.
   */
  private zenKeepsEdge(edge: ZenEdge): boolean {
    if (this.popover) return true;
    if (this.zenBrief.has(edge) && performance.now() < this.zenBriefUntil) return true;
    const focused = this.root.activeElement;
    if (focused && this.zenKeyboard) {
      const group = focused.closest<HTMLElement>(".app > .float");
      if (group && this.zenGroups.get(group)?.has(edge)) return true;
    }
    const p = this.zenPointer;
    if (!p) return this.zenHeld.has(edge);
    return this.zenInBand(edge, p.x, p.y);
  }

  private zenInBand(edge: ZenEdge, x: number, y: number): boolean {
    const origin = this.app.getBoundingClientRect();
    if (x < origin.left || x > origin.right || y < origin.top || y > origin.bottom) return false;
    const horizontal = edge === "top" || edge === "bottom";
    let depth = 0;
    for (const [el, edges] of this.zenGroups) {
      if (!edges.has(edge)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      depth = Math.max(depth, edge === "top" ? r.bottom - origin.top : edge === "bottom" ? origin.bottom - r.top
        : edge === "left" ? r.right - origin.left : origin.right - r.left);
    }
    const band = Math.min(depth + ZEN_BAND, (horizontal ? origin.height : origin.width) * ZEN_BAND_MAX);
    const inset = edge === "top" ? y - origin.top : edge === "bottom" ? origin.bottom - y : edge === "left" ? x - origin.left : origin.right - x;
    if (inset <= band) return true;
    // An open menu reaching past the band keeps it too.
    for (const el of this.app.querySelectorAll<HTMLElement>(":scope > .pop, :scope > .menu")) {
      const r = el.getBoundingClientRect();
      if (r.width && x >= r.left - ZEN_NEAR && x <= r.right + ZEN_NEAR && y >= r.top - ZEN_NEAR && y <= r.bottom + ZEN_NEAR) return true;
    }
    return false;
  }

  /**
   * The edges whose trigger strip holds this point. The strip is thin only where
   * the editor meets a real wall (true full screen); everywhere else the pointer
   * can overshoot, so it is wider.
   */
  private zenEdgesAt(x: number, y: number): Set<ZenEdge> {
    const r = this.app.getBoundingClientRect();
    const full = !!document.fullscreenElement || matchMedia("(display-mode: fullscreen)").matches;
    const wall = { top: full && r.top <= 0.5, left: full && r.left <= 0.5, right: full && r.right >= innerWidth - 0.5, bottom: full && r.bottom >= innerHeight - 0.5 };
    const zone = (edge: ZenEdge) => wall[edge] ? ZEN_WALL_ZONE : ZEN_SOFT_ZONE;
    const hit = new Set<ZenEdge>();
    if (y - r.top < zone("top")) hit.add("top");
    if (r.bottom - y < zone("bottom")) hit.add("bottom");
    if (x - r.left < zone("left")) hit.add("left");
    if (r.right - x < zone("right")) hit.add("right");
    return hit;
  }

  /** The point is on a control zen mode keeps on screen (not one a peek brought back). */
  private zenOverKept(x: number, y: number): boolean {
    for (const el of this.app.querySelectorAll<HTMLElement>(`:scope > :is(${ZEN_KEEP}), :scope > .bar.lead:not([data-zen-shown]), :scope > .bar.quick-actions:not([data-zen-shown])`)) {
      if (!el.offsetWidth || getComputedStyle(el).visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4) return true;
    }
    return false;
  }

  private zenPointerMove(ev: PointerEvent): void {
    this.wakeZen();
    if (!this.zenMode || ev.pointerType === "touch") return;
    const back = this.zenExit;
    this.zenExit = null;
    const last = this.zenPointer;
    // Pointing again (not a browser's synthetic move in place) hands the peek back to the pointer.
    if (!last || Math.hypot(ev.clientX - last.x, ev.clientY - last.y) > 2) this.zenKeyboard = false;
    this.zenPointer = { x: ev.clientX, y: ev.clientY, pen: ev.pointerType === "pen" };
    this.zenHeld.clear();
    if (ev.buttons !== 0 || this.editor.stroking || this.viewport.gestureActive) {
      this.zenArmed = false;
      if (this.zenDwell) clearTimeout(this.zenDwell.timer);
      this.zenDwell = null;
      this.updateZenHide();
      return;
    }
    // Overshoot: the pointer left through an edge and came straight back in through it.
    if (back && this.zenArmed && performance.now() - back.at <= ZEN_RETURN) {
      const origin = this.app.getBoundingClientRect();
      const reach: Record<ZenEdge, number> = { top: ev.clientY - origin.top, bottom: origin.bottom - ev.clientY, left: ev.clientX - origin.left, right: origin.right - ev.clientX };
      const edges = [...back.edges].filter((edge) => reach[edge] <= ZEN_RETURN_REACH && this.zenEdgeUsed(edge));
      if (edges.length) this.openZenPeek(edges, false);
    }
    // Reaching for a control that stays (Main menu, Exit, Save) is not reaching for the edge.
    const hit = this.zenOverKept(ev.clientX, ev.clientY) ? []
      : [...this.zenEdgesAt(ev.clientX, ev.clientY)].filter((edge) => this.zenEdgeUsed(edge));
    if (!hit.length) {
      this.zenArmed = true;
      if (this.zenDwell) clearTimeout(this.zenDwell.timer);
      this.zenDwell = null;
    } else if (this.zenArmed && hit.some((edge) => !this.zenPeek.has(edge))) {
      const key = hit.join(" ");
      if (this.zenDwell?.key !== key) {
        if (this.zenDwell) clearTimeout(this.zenDwell.timer);
        this.zenDwell = { key, timer: setTimeout(() => {
          this.zenDwell = null;
          if (!this.zenMode || this.editor.stroking) return;
          // Edges the pointer has moved on from leave on their own timers.
          this.openZenPeek(hit, false);
        }, ev.pointerType === "pen" ? ZEN_PEN_DWELL : ZEN_DWELL) };
      }
    } else if (!this.zenArmed) {
      if (this.zenDwell) clearTimeout(this.zenDwell.timer);
      this.zenDwell = null;
    }
    this.updateZenHide();
  }

  /** Leaving through a shown band holds it; leaving through an edge arms an overshoot return. */
  private zenPointerLeave(ev: PointerEvent): void {
    if (this.zenDwell) clearTimeout(this.zenDwell.timer);
    this.zenDwell = null;
    this.zenPointer = null;
    if (!this.zenMode || ev.pointerType === "touch") return;
    this.zenHeld = new Set([...this.zenPeek].filter((edge) => this.zenInBand(edge,
      Math.min(Math.max(ev.clientX, this.app.getBoundingClientRect().left), this.app.getBoundingClientRect().right),
      Math.min(Math.max(ev.clientY, this.app.getBoundingClientRect().top), this.app.getBoundingClientRect().bottom))));
    const origin = this.app.getBoundingClientRect();
    const edges = new Set<ZenEdge>();
    if (ev.buttons === 0 && !this.editor.stroking && this.zenArmed) {
      if (ev.clientY - origin.top <= ZEN_RETURN_REACH) edges.add("top");
      if (origin.bottom - ev.clientY <= ZEN_RETURN_REACH) edges.add("bottom");
      if (ev.clientX - origin.left <= ZEN_RETURN_REACH) edges.add("left");
      if (origin.right - ev.clientX <= ZEN_RETURN_REACH) edges.add("right");
    }
    this.zenExit = edges.size ? { edges, at: performance.now() } : null;
    this.updateZenHide();
  }

  /** Reaching for the artwork ends a peek; the stroke itself still draws. */
  private zenPointerDown(ev: PointerEvent): void {
    this.wakeZen();
    this.zenKeyboard = false;
    if (!this.zenMode) return;
    const target = ev.composedPath()[0] as Element | undefined;
    if (ev.pointerType === "touch") this.zenTouches.add(ev.pointerId);
    this.dismissZenHint();
    const onControls = target instanceof Element
      && !!target.closest(".app > [data-zen-shown], .app > :is(.pop, .menu), .zen-handle, .app > :is(.bar.lead, .bar.quick-actions, " + ZEN_KEEP + ")");
    if (onControls) return;
    this.zenArmed = false;
    if (!this.zenPeek.size) return;
    if (ev.pointerType !== "touch") {
      // A middle-button pan moves the view, like a two-finger pan on touch: the peek stays.
      if (ev.button !== 1) this.closeZenPeek();
      return;
    }
    // One finger draws and closes the peek; a second finger soon after (pinch, two-finger undo) keeps it.
    if (this.zenTouches.size > 1) {
      if (this.zenTouchClose) clearTimeout(this.zenTouchClose);
      this.zenTouchClose = null;
      return;
    }
    this.zenTouchClose = setTimeout(() => {
      this.zenTouchClose = null;
      if (this.zenTouches.size <= 1) this.closeZenPeek();
    }, ZEN_TOGETHER);
  }

  /** A handle opens or closes its edge on a tap, or on a short drag inward or outward. */
  private zenHandleDown(edge: ZenEdge, ev: PointerEvent): void {
    // A finger already down makes this one part of a gesture (palm, pinch), never a handle tap.
    const skip = (ev.pointerType === "touch" && this.zenTouches.size > 1) || this.editor.stroking || this.viewport.gestureActive;
    if (ev.button !== 0) return;
    this.zenHandleDrag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: ev.timeStamp, done: false, skip };
    const handle = ev.currentTarget as HTMLElement;
    try { handle.setPointerCapture(ev.pointerId); } catch { /* the pointer may already be gone */ }
    const move = (m: PointerEvent) => {
      const drag = this.zenHandleDrag;
      if (!drag || m.pointerId !== drag.id || drag.done || drag.skip) return;
      const dx = m.clientX - drag.x;
      const dy = m.clientY - drag.y;
      const inward = edge === "top" ? dy : edge === "bottom" ? -dy : edge === "left" ? dx : -dx;
      if (Math.abs(inward) < ZEN_SWIPE) return;
      drag.done = true;
      if (inward > 0) this.openZenPeek([edge], true);
      else this.closeZenEdge(edge);
    };
    const end = (u: PointerEvent) => {
      if (u.pointerId !== ev.pointerId) return;
      const drag = this.zenHandleDrag;
      this.zenHandleDrag = null;
      // A press that barely moved is a tap; one that already acted, or joined a gesture, is not.
      if (u.type === "pointerup" && drag && !drag.done && !drag.skip
        && Math.hypot(u.clientX - drag.x, u.clientY - drag.y) < ZEN_TAP_SLOP && u.timeStamp - drag.t < 500) this.toggleZenEdge(edge);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  /** Keyboard: opening an edge moves focus to its first control, so Tab continues there. */
  private focusZenEdge(edge: ZenEdge): void {
    // Groups that were hidden come first; within the side bars, only what the peek brought back.
    const groups = [...this.zenGroups].filter(([el, edges]) => edges.has(edge) && el.hasAttribute("data-zen-shown")).map(([el]) => el)
      .sort((a, b) => Number(a.matches(".lead, .quick-actions")) - Number(b.matches(".lead, .quick-actions")));
    for (const el of groups) {
      const target = [...el.querySelectorAll<HTMLElement>("button, input, select, [tabindex]")]
        .find((c) => !c.matches(":disabled, [hidden], [tabindex='-1']") && c.getClientRects().length > 0
          && !c.closest(".doc-btn, .zen-btn, .save-btn, .close-btn, " + ZEN_KEEP));
      if (target) {
        this.zenKeyboard = true;
        target.focus();
        return;
      }
    }
  }

  private toggleZenEdge(edge: ZenEdge): void {
    if (this.zenPeek.has(edge)) this.closeZenEdge(edge);
    else this.openZenPeek([edge], true);
  }

  private zenHint = "";

  /** The entry hint leaves early once the controls are found or the mode ends. */
  private dismissZenHint(): void {
    if (!this.zenHint) return;
    if (this.els.notice.textContent === this.zenHint && !this.els.notice.hidden) this.noticeToast.hide();
    this.zenHint = "";
  }

  /** Controls that stay rest at low opacity while the pointer is still. */
  private wakeZen(): void {
    if (this.zenIdleTimer) clearTimeout(this.zenIdleTimer);
    this.zenIdleTimer = null;
    delete this.app.dataset.zenIdle;
    if (!this.zenMode) return;
    this.zenIdleTimer = setTimeout(() => {
      this.zenIdleTimer = null;
      if (this.zenMode && !this.root.activeElement?.closest(".app > .float")) this.app.dataset.zenIdle = "";
    }, ZEN_IDLE);
  }

  // ================================================================== binding

  private bind(): void {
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
      this.stopPlay();
      this.queueRender();
    }));
    sub(ed.events.on("pixels", ({ frameId, layerId, rect, layerProperties }) => {
      if (!layerProperties) this.markThumbs(frameId, layerId, rect);
      else if (layerProperties === "appearance") {
        this.staleFrameThumbs.all = true;
        this.queueThumbs();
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
      if (this.playing) this.stopPlay(false);
      // Navigation: the layer thumbnails show the new frame; frame thumbnails are unchanged.
      this.staleLayerThumbs.all = true;
      this.queueThumbs();
    }));
    sub(ed.events.on("history", () => {
      this.stopPlay();
      this.els.startHint.hidden = true; // the first mark dismisses the hint for good
      this.hasArt = true;
    }));
    sub(ed.events.on("overlay", () => this.renderCoords()));
    sub(ed.events.on("history", () => this.callHost(() => this.opts.onChange?.())));
    sub(ed.events.on("notice", (n) => this.notify(n.message, n.tone)));
    sub(ed.events.on("refused", (r) => {
      if (!ed.quietRefusals) this.notify(r.message, "info");
    }));
    this.viewport.onPlaybackTap = () => this.stopPlay();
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
      } else if (fingers >= 4 && this.app.dataset.chrome !== "none") {
        // Procreate's full-screen gesture.
        this.setZenMode(!this.zenMode);
      }
    };
    // Zen mode follows the pointer to the edges; reaching for the artwork ends a peek.
    this.app.addEventListener("pointermove", (ev) => this.zenPointerMove(ev));
    this.app.addEventListener("pointerdown", (ev) => this.zenPointerDown(ev), true);
    for (const type of ["pointerup", "pointercancel"] as const) {
      this.app.addEventListener(type, (ev) => this.zenTouches.delete(ev.pointerId), true);
    }
    this.app.addEventListener("pointerleave", (ev) => this.zenPointerLeave(ev));
    // Keyboard focus keeps its group shown; when it moves on, the group may go.
    this.app.addEventListener("focusout", () => queueMicrotask(() => this.updateZenHide()));
    this.app.addEventListener("keydown", () => {
      this.zenKeyboard = true;
      this.wakeZen();
    }, true);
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
      if (this.playing) this.stopPlay(false);
    }));
    sub(ed.events.on("dirty", (d) => {
      e.dirtyDot.hidden = !d;
      this.callHost(() => this.opts.onDirtyChange?.(d));
      this.app.dispatchEvent(new CustomEvent("pixiful-dirty", { detail: d, bubbles: true, composed: true }));
    }));

    roving(e.frameList, ".frame");
    this.bindPopoverButton(e.docBtn, () => this.openDocMenu());
    this.bindPopoverButton(e.zoom, () => this.menu(e.zoom, this.zoomItems(), undefined, "Zoom"));
    this.bindPopoverButton(e.paletteZoom, () => this.menu(e.paletteZoom, this.zoomItems(), undefined, "Zoom"));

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
    const keydown = (ev: KeyboardEvent) => this.onKey(ev);
    const keyup = (ev: KeyboardEvent) => {
      if (ev.key === " " && ed.tool === "hand") ed.releaseTool();
      if (ev.key === "Alt" && ed.tool === "picker") ed.releaseTool();
    };
    host.addEventListener("keydown", keydown);
    host.addEventListener("keyup", keyup);
    const blur = () => ed.releaseTool();
    window.addEventListener("blur", blur);
    const paste = (ev: ClipboardEvent) => void this.onPaste(ev);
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
      if (file && this.editor.doc.can("replaceDocument")) void this.openFile(file);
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
    this.bindTips();
  }

  /**
   * Tooltips: a control's `data-tip` ("Name|Shortcut|One line") shows beside it
   * after a short hover, or at once on keyboard focus. Touch has no hover, so
   * nothing shows there; every control keeps its accessible name.
   */
  private bindTips(): void {
    const el = this.els.tip;
    const app = this.app;
    let timer = 0;
    let shown: HTMLElement | null = null;
    let lastHide = 0;
    const hide = () => {
      clearTimeout(timer);
      if (shown) lastHide = performance.now();
      shown = null;
      el.hidden = true;
    };
    const show = (target: HTMLElement) => {
      const [name, key, about] = (target.dataset.tip ?? "").split("|");
      if (!name || !target.isConnected || target.getAttribute("aria-expanded") === "true") return;
      clear(el);
      el.append(h("span", { class: "tip-name" }, name));
      if (key) el.append(h("kbd", {}, key));
      if (about) el.append(h("span", { class: "tip-about" }, about));
      el.hidden = false;
      const box = app.getBoundingClientRect();
      const a = target.getBoundingClientRect();
      const w = el.offsetWidth;
      const hh = el.offsetHeight;
      let x: number;
      let y: number;
      if (target.closest(".rail") && box.width > 640) {
        // Beside the vertical rail.
        x = a.right - box.left + 10;
        y = (a.top + a.bottom) / 2 - box.top - hh / 2;
      } else {
        x = (a.left + a.right) / 2 - box.left - w / 2;
        y = a.bottom - box.top + 8;
        if (y + hh > box.height - 8) y = a.top - box.top - hh - 8;
      }
      el.style.left = `${Math.round(Math.max(8, Math.min(box.width - w - 8, x)))}px`;
      el.style.top = `${Math.round(Math.max(8, Math.min(box.height - hh - 8, y)))}px`;
      shown = target;
    };
    const find = (ev: Event) => ((ev.composedPath()[0] as HTMLElement | undefined)?.closest?.("[data-tip]") as HTMLElement | null) ?? null;
    const over = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse") return;
      const target = find(ev);
      if (target === shown && target) return;
      hide();
      if (!target) return;
      // Moving along a toolbar shows the next tip at once.
      timer = window.setTimeout(() => show(target), performance.now() - lastHide < 500 ? 80 : 500);
    };
    const focus = (ev: FocusEvent) => {
      const target = find(ev);
      hide();
      if (target?.matches(":focus-visible")) show(target);
    };
    app.addEventListener("pointerover", over);
    app.addEventListener("pointerleave", hide);
    app.addEventListener("pointerdown", hide, true);
    app.addEventListener("focusin", focus);
    app.addEventListener("focusout", hide);
    app.addEventListener("keydown", hide, true);
    this.disposers.push(() => clearTimeout(timer));
  }

  /** True once the document holds any pixels (it decides whether Export is the primary action). */
  private hasArt = false;
  /** True once this document has had something to undo or redo (Undo and Redo are then on screen). */
  private hasHistory = false;


  private onKey(ev: KeyboardEvent): void {
    this.lastPressed = null; // the keyboard is in use: a later dialog returns focus to the focused control
    const t = ev.composedPath()[0] as HTMLElement | undefined;
    if (t?.hasAttribute("data-host-select")) {
      // Keep arrow keys and typeahead native. Save still belongs to the editor
      // while a persistent host selector has focus.
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
        ev.preventDefault();
        ev.stopPropagation();
        void this.save();
      }
      return;
    }
    if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable)) {
      if (ev.key === "Escape") {
        // Leaving a field is the editor's use of this Escape: it never also closes a host dialog.
        ev.preventDefault();
        ev.stopPropagation();
        t.blur();
      }
      return;
    }
    // Space and Enter belong to the focused control (buttons, menu items,
    // options); only the canvas turns them into editor shortcuts.
    if ((ev.key === " " || ev.key === "Enter") && t && t !== this.els.canvas && t.closest("button, [role=menuitem], [role=option], [role=radio], a")) return;
    const ed = this.editor;
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    const cmd = ev.ctrlKey || ev.metaKey;
    const handled = (fn: () => void) => {
      ev.preventDefault();
      ev.stopPropagation();
      try {
        fn();
      } catch (err) {
        if (!(err instanceof EditRefusedError)) this.notify(err instanceof Error ? err.message : String(err), "error");
      }
    };
    if (this.popover && ev.key === "Escape") return handled(() => this.dismissTransient());
    // The active host tool may claim keys first (Escape cancels its gesture).
    if (this.hostController?.handleKey(ev)) return handled(() => {});
    if (cmd) {
      if (k === "z" && !ev.shiftKey) return handled(() => this.undoAnnounced());
      if ((k === "z" && ev.shiftKey) || k === "y") return handled(() => this.redoAnnounced());
      if (k === "s") return handled(() => void this.save());
      if (k === "e" && ev.shiftKey) return handled(() => this.openExportDialog());
      if (k === "o") return handled(() => void this.openFromPicker());
      if (k === "n" && ev.altKey) return handled(() => this.openNewDialog());
      if (k === "a") return handled(() => ed.selectAll());
      if (k === "d") return handled(() => ed.deselect());
      if (k === "c") return handled(() => void this.copy());
      if (k === "x") return handled(() => void this.cut());
      if (k === "0") return handled(() => this.viewport.fit());
      if (k === "'") return handled(() => this.toggleGrid());
      // Ctrl+V falls through to the paste event so system images arrive.
      return;
    }
    if (ev.altKey && k === "n") return handled(() => ed.addFrame(!!ev.shiftKey));
    if (ev.shiftKey && k === "i") return handled(() => ed.invertSelection());
    if (ev.shiftKey && k === "s") return handled(() => ed.updateSettings({ mirrorX: !ed.settings.mirrorX }));
    if (ev.shiftKey && k === "n") return handled(() => ed.addLayer());
    if (ev.key === "Alt" && !ev.repeat) {
      if (["pencil", "eraser", "fill", "shape"].includes(ed.tool)) return handled(() => ed.holdTool("picker"));
      return;
    }
    if (ev.key === " " && !ev.repeat) return handled(() => ed.holdTool("hand"));
    if (ev.key === " ") return handled(() => {});
    const tool = TOOLS.find((x) => x.key.toLowerCase() === k);
    if (tool && !ev.shiftKey && !ev.altKey) return handled(() => ed.setTool(tool.id));
    const hostTool = this.hostTools.find((x) => x.key?.toLowerCase() === k);
    if (hostTool && !ev.shiftKey && !ev.altKey) return handled(() => this.callHost(() => hostTool.select()));
    if (ev.shiftKey && k === "u") return handled(() => {
      ed.setTool("shape");
      ed.updateSettings({ shapeKind: ed.settings.shapeKind === "ellipse" ? "rect" : "ellipse" });
    });
    if (k === "l") return handled(() => {
      ed.setTool("shape");
      ed.updateSettings({ shapeKind: "line" });
    });
    if (k === "w") return handled(() => {
      ed.setTool("select");
      ed.updateSettings({ selectMode: "wand" });
    });
    if (k === "h") return handled(() => ed.setTool("hand"));
    if (k === "x") return handled(() => ed.swapColors());
    if (k === "[" || k === "]") {
      return handled(() => {
        const d = k === "]" ? 1 : -1;
        if (ed.tool === "eraser") ed.updateSettings({ eraserSize: ed.settings.eraserSize + d });
        else ed.updateSettings({ size: ed.settings.size + d });
      });
    }
    if (k === "+" || k === "=" || k === "-" || k === "_") return handled(() => {
      this.viewport.zoomStep(k === "+" || k === "=" ? 1 : -1);
      if (!this.kbdCursor) this.viewport.refreshPointerHover();
      this.announceZoom();
    });
    if (k === "0") return handled(() => (this.viewport.fit(), this.announceZoom()));
    if (k === "1") return handled(() => (this.viewport.actualSize(), this.announceZoom()));
    if (k === ",") return handled(() => ed.stepFrame(-1));
    if (k === ".") return handled(() => ed.stepFrame(1));
    // Keyboard crosshair: arrows move it over the canvas, Enter applies the tool.
    // The keyboard crosshair drives built-in tools only: never while a host tool owns the canvas or during playback.
    const paintTool = ed.hostTool === null && !ed.playing && ["pencil", "eraser", "fill", "picker", "shape", "select"].includes(ed.tool);
    // Rectangle shapes and selections take two Enter presses: anchor, then finish.
    const twoStep = ed.tool === "shape" || (ed.tool === "select" && ed.settings.selectMode === "rect");
    const onCanvas = this.root.activeElement === this.els.canvas;
    if (ev.key === "Enter" && onCanvas && paintTool && !this.kbdCursor && !ed.floating) {
      // The first Enter shows the crosshair (at the center) rather than doing nothing.
      return handled(() => {
        const x = ed.doc.width >> 1;
        const y = ed.doc.height >> 1;
        this.kbdCursor = true;
        ed.setHover({ x, y });
        this.announce(`Crosshair at ${x}, ${y}. Arrow keys move it, Enter applies the tool.`);
      });
    }
    if (ev.key === "Enter" && onCanvas && paintTool && this.kbdCursor && ed.hover && !ed.floating) {
      return handled(() => {
        const h = ed.hover!;
        const p = { x: h.x + 0.5, y: h.y + 0.5, button: 0, shift: ev.shiftKey, alt: false, ctrl: false };
        let refused = false;
        const off = ed.events.on("refused", () => { refused = true; });
        try {
          if (twoStep) {
            if (!ed.stroking) ed.pointerDown(p); // first endpoint
            else ed.pointerUp(p); // second endpoint
          } else {
            ed.pointerDown(p);
            ed.pointerUp(p);
          }
        } finally {
          off();
        }
        if (refused || (ed.tool === "shape" && ed.paintRejected)) return;
        this.announce(twoStep && ed.stroking ? `Start at ${h.x}, ${h.y}. Move and press Enter to finish.` : ed.tool === "select" ? (ed.selection ? `Selected ${ed.selection.bounds?.w ?? ""} by ${ed.selection.bounds?.h ?? ""}` : "Nothing selected") : `Applied at ${h.x}, ${h.y}`);
      });
    }
    if (ev.key === "Enter") {
      if (ed.floating) return handled(() => void ed.placeFloating());
      if (ed.doc.frames.length > 1) return handled(() => this.togglePlay());
      return;
    }
    if (ev.key === "Escape") {
      if (ed.stroking) return handled(() => ed.cancelStroke());
      if (ed.floating) return handled(() => ed.cancelFloating());
      if (ed.selection) return handled(() => ed.deselect());
      if (this.zenPeek.size) return handled(() => this.closeZenPeek());
      if (this.zenMode) return handled(() => this.setZenMode(false));
      return;
    }
    if (ev.key === "Delete" || ev.key === "Backspace") return handled(() => ed.deleteSelection());
    if (ev.key.startsWith("Arrow") && onCanvas && paintTool && (!ed.selection || (twoStep && ed.stroking))) {
      return handled(() => {
        const step = ev.shiftKey ? 8 : 1;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key as "ArrowLeft"]!;
        const doc = ed.doc;
        const cur = this.kbdCursor && ed.hover ? ed.hover : { x: Math.floor(doc.width / 2), y: Math.floor(doc.height / 2) };
        const x = Math.max(0, Math.min(doc.width - 1, cur.x + (this.kbdCursor ? d[0]! : 0)));
        const y = Math.max(0, Math.min(doc.height - 1, cur.y + (this.kbdCursor ? d[1]! : 0)));
        this.kbdCursor = true;
        ed.setHover({ x, y });
        if (ed.stroking && twoStep) ed.pointerMove({ x: x + 0.5, y: y + 0.5, button: 0, shift: ev.shiftKey, alt: false, ctrl: false });
        if (ed.tool !== "shape" || !ed.paintRejected) this.announce(`${x}, ${y}`);
      });
    }
    if (ev.key.startsWith("Arrow") && (ed.selection || ed.tool === "move")) {
      const step = ev.shiftKey ? 8 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key as "ArrowLeft"]!;
      return handled(() => ed.nudge(d[0]!, d[1]!));
    }
    // Zen mode hides the controls. (Not on Tab: that would trap keyboard users.)
    if (k === "f" && !ev.shiftKey && !ev.altKey && this.app.dataset.chrome !== "none") return handled(() => this.setZenMode(!this.zenMode));
    if (k === "o" && !ev.shiftKey && !ev.altKey && !this.viewport.hasDisplay) return handled(() => ed.setOnionSkin(!ed.onionSkin));
    if (ev.key === "?" || (ev.shiftKey && k === "/")) return handled(() => this.openShortcuts());
  }

  // ================================================================== render

  /** Renames the document (the bar, its accessible name and exports follow). */
  setTitle(title: string): void {
    this.title = title;
    this.queueRender();
  }

  private queueRender(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    queueMicrotask(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  private hasFocus = false;

  /** Puts focus back on the canvas when a re-render removed the focused control. */
  private restoreFocus(): void {
    if (!this.hasFocus || this.root.activeElement) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== this.root.host) return;
    this.els.canvas.focus({ preventScroll: true });
  }

  private render(): void {
    queueMicrotask(() => this.restoreFocus());
    this.app.classList.toggle("stroking", this.editor.stroking);
    this.syncScreenButton();
    const chromeChanged = this.hostChromeChanged;
    this.hostChromeChanged = false;
    queueMicrotask(() => {
      if (this.destroyed || this.editor.stroking) return;
      this.layoutChrome();
      // A label or value can move a bar without changing its outer size.
      if (chromeChanged || this.refitPending) this.refitChrome();
    });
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
    e.undo.dataset.tip = tip(doc.history.undoLabel ? `Undo ${doc.history.undoLabel}` : "Undo", `${mod}Z`);
    e.redo.dataset.tip = tip(doc.history.redoLabel ? `Redo ${doc.history.redoLabel}` : "Redo", `${mod}${shift}Z`);
    e.dirtyDot.hidden = !ed.dirty;
    e.docName.textContent = this.title;
    if (this.title !== this.shownTitle) {
      // The standalone app mirrors the name in the browser tab.
      this.shownTitle = this.title;
      this.app.dispatchEvent(new CustomEvent("pixiful-title", { detail: this.title, bubbles: true, composed: true }));
    }
    e.docBtn.setAttribute("aria-label", `Main menu: ${this.title}${ed.dirty ? " (unsaved changes)" : ""}`);
    e.docBtn.dataset.tip = tip(this.title, undefined, ed.doc.can("replaceDocument") ? (ed.dirty ? "Not saved yet · new, open, save and resize" : "New, open, save and resize") : "Editor commands and recovery");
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
    this.renderOptions();
    // A popover whose control left the screen (the tool changed) closes with it.
    if (this.popover && this.popoverAnchor && !this.popoverAnchor.isConnected) this.closePopover();
    this.renderColors();
    this.renderLayers();
    this.renderFrames();
    this.renderStatus();
    // The layers panel opens by itself the first time a second layer exists.
    if (!this.drawerTouched && doc.layers.length > 1 && !this.drawerOpen && this.app.clientWidth >= 900) this.setPanelEnabled(LAYERS_PANEL.id, true, false);
    if (this.timelineAvailable && doc.frames.length > 1 && !this.framesOpen && !this.framesDismissed) this.setPanelEnabled(ANIMATE_PANEL.id, true, false);
    if (this.syncPanels()) this.queuePanelLayout();
    this.panels.get(LAYERS_PANEL.id)!.shortcut!.dataset.tip = tip(LAYERS_PANEL.label, undefined,
      doc.layers.length > 1 ? `${doc.layers.length} layers · stack parts of your drawing` : "Stack parts of your drawing");
    e.onionBtn.setAttribute("aria-pressed", String(ed.onionSkin));
    this.describeTips();
  }

  /**
   * Gives assistive technology what a tooltip shows sighted users: each control's shortcut
   * and one-line explanation become its accessible description (its name stays its label).
   */
  private describeTips(scope: ParentNode = this.app): void {
    for (const el of scope.querySelectorAll<HTMLElement>("[data-tip]")) {
      const [, key, about] = el.dataset.tip!.split("|");
      const text = [key, about].filter(Boolean).join(". ");
      if (text) {
        if (el.getAttribute("aria-description") !== text) el.setAttribute("aria-description", text);
      } else if (el.hasAttribute("aria-description")) el.removeAttribute("aria-description");
    }
  }

  private framesDismissed = false;
  private shownTitle = "";

  private renderStatus(): void {
    const z = zoomLabel(this.viewport.cssZoom);
    // Fit is offered only when the view is not already fitted.
    const adjusted = !this.hostChrome?.fitLabel && this.viewport.getView().userAdjusted;
    const fitChanged = this.els.fit.hidden === adjusted;
    if (fitChanged) {
      if (!adjusted && this.root.activeElement === this.els.fit) this.els.zoom.focus();
      this.els.fit.hidden = !adjusted;
    }
    const e = this.els;
    e.zoomLabel.textContent = z;
    e.paletteZoomLabel.textContent = z;
    e.zoom.setAttribute("aria-label", `Zoom: ${z}`);
    e.paletteZoom.setAttribute("aria-label", `Zoom: ${z}`);
    if (fitChanged) queueMicrotask(() => {
      if (this.destroyed) return;
      this.layoutChrome();
      if (!adjusted) this.refitChrome();
    });
    this.renderCoords();
  }

  /** The pointer position shows only while rulers are on (precision work); otherwise the bar stays quiet. */
  private renderCoords(): void {
    const c = this.els.coords;
    const on = this.viewport.showRulers;
    if (c.hidden === on) {
      c.hidden = !on;
      queueMicrotask(() => this.layoutChrome());
    }
    if (!on) return;
    const h = this.editor.hover;
    const doc = this.editor.doc;
    const inside = h && h.x >= 0 && h.y >= 0 && h.x < doc.width && h.y < doc.height;
    c.textContent = inside ? `${h.x}, ${h.y}` : `${doc.width} × ${doc.height}`;
  }

  private seg<T extends string>(label: string, value: T, items: Array<{ value: T; icon?: IconName; text?: string; title: string }>, set: (v: T) => void): HTMLElement {
    return h(
      "div",
      { class: "seg", role: "radiogroup", "aria-label": label },
      ...items.map((it) =>
        h("button", {
          type: "button",
          role: "radio",
          "aria-checked": String(it.value === value),
          // A segment with words is named by its words (label in name); the longer line is its tooltip.
          "aria-label": it.text ?? it.title.replace(/ \(.*\)$/, ""),
          "data-tip": it.text ? tip(it.text, (it.title.match(/ \((.*)\)$/) ?? [])[1], it.title.replace(/ \(.*\)$/, "")) : it.title,
          html: it.icon ? icon(it.icon) : undefined,
          onclick: () => set(it.value),
        }, it.text ?? ""),
      ),
    );
  }

  /** Exact stepper for integer brush sizes: − 4 px + */
  private sizeControl(value: number, set: (n: number) => void): HTMLElement[] {
    const out = h("span", { class: "value", "aria-live": "polite" }, `${value} px`);
    return [
      h("button", { type: "button", class: "icon", "aria-label": "Smaller brush", "data-tip": tip("Smaller", "["), html: icon("minus"), disabled: value <= 1, onclick: () => set(value - 1) }),
      out,
      h("button", { type: "button", class: "icon", "aria-label": "Larger brush", "data-tip": tip("Larger", "]"), html: icon("plus"), disabled: value >= 64, onclick: () => set(value + 1) }),
    ];
  }

  /** A pressed/unpressed option in the bar: icon plus label (icon only when space is short). */
  private toggle(label: string, on: boolean, set: (v: boolean) => void, iconName: IconName = "check"): HTMLElement {
    return h(
      "button",
      { type: "button", class: "toggle", "aria-pressed": String(on), "aria-label": label, "data-key": label, "data-tip": label, onclick: () => set(!on) },
      h("span", { html: icon(iconName) }),
      h("span", { class: "label-text" }, label),
    );
  }

  /** A labeled switch with one plain line of explanation (options popover). */
  private switchRow(label: string, about: string, on: boolean, set: (v: boolean) => void): HTMLElement {
    return h(
      "button",
      { type: "button", class: "op-switch", role: "switch", "aria-checked": String(on), "aria-label": label, onclick: () => set(!on) },
      h("span", { class: "op-text" }, h("span", { class: "op-label" }, label), h("span", { class: "op-about" }, about)),
      h("span", { class: "sw", "aria-hidden": "true" }),
    );
  }

  private hostChrome: HostChrome | null = null;
  private matchesHostTool = () => false;
  private presentTimeline(open: boolean): void {
    const hasContext = !this.els.timelineControls.hidden;
    this.els.frames.hidden = !open && !hasContext;
    this.els.frames.classList.toggle("context-only", !open && hasContext);
  }

  private hostControls!: HostChromeControls;
  private timelineControls!: HostChromeControls;
  private hostOptionControls!: HostChromeControls;
  private protectedChromeBottom = 0;
  private paintPaletteSession: string | undefined;

  private get activeHostOptions(): HostChrome["toolOptions"] {
    const options = this.hostChrome?.toolOptions;
    if (!this.matchesHostTool() || (options?.wholeLayerOnly && (this.editor.selection || this.editor.floating))) {
      return undefined;
    }
    return options;
  }

  /** Replaces the host's chrome without replacing corresponding controls. */
  private setHostChrome(chrome: HostChrome | null, matchesTool: () => boolean): void {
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
      this.els.toolbarFit.dataset.tip = tip(chrome.fitLabel.replaceAll("|", "/"), "0");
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
      this.renderOptions();
    }
  }

  private lastOptionsKey = "";
  private hostChromeChanged = false;

  private renderOptions(): void {
    const ed = this.editor;
    const s = ed.settings;
    const host = this.activeHostOptions;
    const hostName = host && ed.hostTool ? ed.hostTool : null;
    const activeHostTool = this.hostTools.find((tool) => tool.active());
    const activeTool = TOOLS.find((tool) => tool.id === ed.tool);
    const key = JSON.stringify([ed.tool, hostName, activeHostTool?.label, activeHostTool?.icon, s, !!ed.selection, !!ed.floating, ed.isHolding, !!host?.details?.length]);
    const changed = key !== this.lastOptionsKey;
    if (changed) {
      this.lastOptionsKey = key;
      const label = activeHostTool?.label ?? activeTool?.name ?? "Hand";
      for (const button of [this.els.toolOptionsTrigger, this.els.optionsMore, this.els.quickOptions]) {
        const glyph = button.querySelector(".tool-glyph")!;
        if (activeHostTool) glyph.replaceChildren(hostIcon(activeHostTool.icon));
        else glyph.innerHTML = icon(activeTool?.icon ?? "hand");
        button.dataset.tip = tip("Tool options", undefined, label.replaceAll("|", "/"));
      }
      this.fillOptions(this.els.nativeOptions, false, hostName);
    }
    if (host || this.els.hostOptions.childElementCount) {
      this.hostOptionControls.update(host?.controls);
      this.els.hostOptions.hidden = !host?.controls?.length;
    }
    this.optionsPopRefresh?.();
  }

  /** Re-renders the tool-options popover, when open. */
  private optionsPopRefresh: (() => void) | null = null;

  /**
   * Builds the active tool's options into `o`, keeping keyboard focus on the same control.
   *
   * The bar (`full` false) shows the main option and any option that is
   * switched on. The popover (`full` true) shows
   * every option with a label and a line of explanation.
   */
  private fillOptions(o: HTMLElement, full: boolean, hostName: string | null): void {
    if (hostName !== null) {
      o.replaceChildren(...(full ? [h("span", { class: "tool-name" }, hostName)] : []));
      return;
    }
    const ed = this.editor;
    const s = ed.settings;
    const focused = this.root.activeElement as HTMLElement | null;
    const refocus = focused && o.contains(focused) ? focused.getAttribute("aria-label") : null;
    if (refocus) {
      queueMicrotask(() => {
        const next = [...o.querySelectorAll<HTMLElement>("[aria-label]")].find((el) => el.getAttribute("aria-label") === refocus);
        (next && !(next as HTMLButtonElement).disabled ? next : o.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
      });
    }
    clear(o);
    const toolName = ed.tool === "hand" ? "Hand" : (TOOLS.find((t) => t.id === ed.tool)?.name ?? ed.tool);
    if (full) o.append(h("span", { class: "tool-name" }, toolName));
    const sep = () => h("span", { class: "sep" });
    const hint = (text: string) => h("span", { class: "hint" }, text);
    /** A labeled row in the popover; inline in the bar. */
    const row = (label: string, ...controls: HTMLElement[]) => (full ? [h("div", { class: "op-row" }, h("span", { class: "op-label" }, label), h("span", { class: "op-ctl" }, ...controls))] : [sep(), ...controls]);
    /** An action: icon in the bar, icon and words in the popover. */
    const act = (n: IconName, title: string, fn: () => void, cls = "") =>
      h("button", { type: "button", class: `${full ? "op-act" : "icon"} ${cls}`.trim(), "aria-label": title.replace(/ \(.*\)$/, ""), "data-tip": full ? undefined : title, html: icon(n), onclick: fn }, full ? h("span", {}, title.replace(/ \(.*\)$/, "")) : null);
    const tips = [
      { value: "square" as const, icon: "square" as const, title: "Square tip" },
      { value: "round" as const, icon: "round" as const, title: "Round tip" },
    ];
    const mirrors = (): HTMLElement[] => {
      const x = () => ed.updateSettings({ mirrorX: !s.mirrorX });
      const y = () => ed.updateSettings({ mirrorY: !s.mirrorY });
      if (full) {
        return [
          this.switchRow("Mirror left–right", "Draws the same on both sides", s.mirrorX, x),
          this.switchRow("Mirror top–bottom", "Draws the same above and below", s.mirrorY, y),
        ];
      }
      // In the bar a mirror shows only while it is on, so its state is never hidden.
      const out: HTMLElement[] = [];
      if (s.mirrorX) out.push(this.toggle("Mirror left–right", true, x, "flipV"));
      if (s.mirrorY) out.push(this.toggle("Mirror top–bottom", true, y, "flipH"));
      return out.length ? [sep(), ...out] : [];
    };
    switch (ed.tool) {
      case "pencil":
        o.append(...row("Size", ...this.sizeControl(s.size, (n) => ed.updateSettings({ size: n }))));
        if (full) {
          if (s.size > 2) o.append(...row("Tip", this.seg("Tip", s.shape, tips, (v) => ed.updateSettings({ shape: v }))));
          o.append(this.switchRow("Clean lines", s.size === 1 ? "Removes the extra corner pixels as you draw (pixel-perfect)" : "Works with a 1 px pencil", s.pixelPerfect, (v) => ed.updateSettings({ pixelPerfect: v })));
        }
        o.append(...mirrors());
        break;
      case "eraser":
        o.append(...row("Size", ...this.sizeControl(s.eraserSize, (n) => ed.updateSettings({ eraserSize: n }))));
        if (full && s.eraserSize > 2) o.append(...row("Tip", this.seg("Tip", s.shape, tips, (v) => ed.updateSettings({ shape: v }))));
        o.append(...mirrors());
        break;
      case "fill":
        o.append(...row("Fill", this.seg("Fill", s.fillGlobal ? "global" : "contiguous", [
          { value: "contiguous", text: "This area", title: "Fill the area you click" },
          { value: "global", text: "Everywhere", title: "Fill every pixel of that color" },
        ], (v) => ed.updateSettings({ fillGlobal: v === "global" }))));
        o.append(...mirrors());
        break;
      case "picker":
        if (full) o.append(hint("Pick a color from the canvas."));
        break;
      case "shape":
        o.append(...row("Shape", this.seg("Shape", s.shapeKind, [
          { value: "line", icon: "line", title: "Line (L)" },
          { value: "rect", icon: "rect", title: "Rectangle (U)" },
          { value: "ellipse", icon: "ellipse", title: `Oval (${shift}U)` },
        ], (v) => ed.updateSettings({ shapeKind: v }))));
        if (s.shapeKind !== "line") {
          if (full) o.append(this.switchRow("Filled", "Fills the shape with your color", s.shapeFilled, (v) => ed.updateSettings({ shapeFilled: v })));
          else o.append(this.toggle("Filled", s.shapeFilled, (v) => ed.updateSettings({ shapeFilled: v }), "filled"));
        }
        o.append(...mirrors());
        break;
      case "select":
        o.append(...row("Select", this.seg("Selection mode", s.selectMode, [
          { value: "rect", text: "Box", title: "Drag a box (M)" },
          { value: "wand", text: "Same color", title: "Click a color to select it (W)" },
        ], (v) => ed.updateSettings({ selectMode: v }))));
        break;
      case "move":
        if (!ed.selection && !ed.floating && full) o.append(hint("Drag to move this layer"));
        break;
      case "hand":
        o.append(hint("Drag to pan"));
        break;
    }
    // Selection actions belong to whatever tool is active: a selection also limits where you can paint.
    if (ed.selection || ed.floating || ed.tool === "move") {
      const actions = h("div", { class: full ? "op-acts" : "acts" });
      if (ed.tool === "select" || ed.tool === "move") {
        actions.append(
          act("flipH", "Flip horizontally", () => ed.transform("flipH"), "xf"),
          act("flipV", "Flip vertically", () => ed.transform("flipV"), "xf"),
          act("rotate", "Rotate 90°", () => ed.transform("rotate"), "xf"),
        );
        if (ed.selection && !ed.floating) {
          actions.append(
            act("crop", "Crop to selection", () => ed.cropToSelection(), "xf"),
            act("trash", "Erase selection (Delete)", () => ed.deleteSelection()),
          );
        }
      }
      if (ed.selection && !ed.floating) actions.append(act("close", `Deselect (${mod}D)`, () => ed.deselect()));
      if (actions.childElementCount) o.append(...(full ? [] : [sep()]), actions);
      if (ed.floating) o.append(...(full ? [] : [sep()]), h("button", { type: "button", class: "primary", onclick: () => void ed.placeFloating() }, "Done"));
    }
  }

  private lastPaletteKey = "";

  private get paintColors(): readonly Color[] {
    return this.editor.paintPalette ?? this.editor.doc.palette;
  }

  private renderColors(): void {
    const ed = this.editor;
    const e = this.els;
    e.wellA.style.setProperty("--c", toHex(ed.primary));
    e.wellB.style.setProperty("--c", toHex(ed.secondary));
    e.well.setAttribute("aria-label", `Colors: primary ${colorName(ed.primary)}, secondary ${colorName(ed.secondary)}`);
    const key = this.paintColors.join(",") + "|" + ed.primary + "|" + ed.secondary;
    if (key === this.lastPaletteKey) return;
    if (this.lastPaletteKey && !this.lastPaletteKey.endsWith(`|${ed.primary}|${ed.secondary}`)) {
      // The well answers a new color with a small pop (CSS; nothing under reduced motion).
      e.well.classList.remove("changed");
      void e.well.offsetWidth;
      e.well.classList.add("changed");
    }
    this.lastPaletteKey = key;
    this.renderQuick();
    this.syncQuickFade();
    this.colorsRefresh?.();
  }

  private quickKey = "";

  /** The swatch strip in the palette bar: the document palette, with the current color ringed. */
  private renderQuick(): void {
    const ed = this.editor;
    const q = this.els.quick;
    const key = this.paintColors.join(",");
    if (key !== this.quickKey) {
      this.quickKey = key;
      const active = this.root.activeElement as HTMLElement | null;
      const focusedHex = active && q.contains(active) ? active.dataset.hex : undefined;
      clear(q);
      for (const c of this.paintColors) {
        const hex = toHex(c);
        const b = h("button", { type: "button", class: "swatch checks", role: "option", "data-hex": hex, "aria-label": hex, style: `--c:${hex}` });
        b.addEventListener("click", () => {
          ed.setPrimary(c);
          // A small pop confirms the pick (CSS; nothing happens under reduced motion).
          b.classList.remove("picked");
          void b.offsetWidth;
          b.classList.add("picked");
        });
        b.addEventListener("contextmenu", (ev) => {
          ev.preventDefault();
          ed.setSecondary(c);
        });
        q.append(b);
      }
      if (focusedHex) (q.querySelector(`[data-hex="${focusedHex}"]`) as HTMLElement | null)?.focus();
    }
    const cur = toHex(ed.primary);
    let tabbable: HTMLElement | null = null;
    for (const b of q.querySelectorAll<HTMLElement>(".swatch")) {
      const sel = b.dataset.hex === cur;
      b.setAttribute("aria-selected", String(sel));
      b.tabIndex = sel && !tabbable ? 0 : -1;
      if (sel && !tabbable) tabbable = b;
    }
    if (!tabbable && q.firstElementChild) (q.firstElementChild as HTMLElement).tabIndex = 0;
    // Keep the current color in view when the strip scrolls (never scrolls the host page).
    if (tabbable && q.clientWidth && q.scrollWidth > q.clientWidth) {
      const l = tabbable.offsetLeft - q.offsetLeft;
      if (l < q.scrollLeft || l + tabbable.offsetWidth > q.scrollLeft + q.clientWidth) q.scrollLeft = l - (q.clientWidth - tabbable.offsetWidth) / 2;
    }
  }

  /** Re-renders the open color popover, if any. */
  private colorsRefresh: (() => void) | null = null;

  private lastLayersKey = "";
  private lastLayerPropertiesKey = "";
  private lastActiveLayerId = "";
  private layerRevealFrame = 0;
  private readonly layerRowUpdates = new Map<string, (layer: Layer) => void>();

  private queueLayerReveal(): void {
    if (!this.drawerOpen || this.layerRevealFrame) return;
    this.layerRevealFrame = requestAnimationFrame(() => {
      this.layerRevealFrame = 0;
      const { layerList } = this.els;
      const row = layerList.querySelector(".layer.selected");
      if (!row || !layerList.clientHeight) return;
      // Scroll only this list. scrollIntoView can also move the host page or dialog.
      const listBounds = layerList.getBoundingClientRect();
      // A launcher popover scales while it opens. Scroll offsets use layout pixels.
      const scale = listBounds.height / layerList.offsetHeight;
      if (!scale) return;
      const top = listBounds.top + layerList.clientTop * scale;
      const bottom = top + layerList.clientHeight * scale;
      const bounds = row.getBoundingClientRect();
      if (bounds.top < top && bounds.bottom > bottom) return;
      if (bounds.top < top) layerList.scrollTop += (bounds.top - top) / scale;
      else if (bounds.bottom > bottom) layerList.scrollTop += (bounds.bottom - bottom) / scale;
    });
  }

  private renderLayers(): void {
    const ed = this.editor;
    const doc = ed.doc;
    const e = this.els;
    const structural = doc.can("layers");
    const editable = doc.can("layerProperties");
    const rename = this.canRenameLayers();
    const key = JSON.stringify([doc.layers.map((layer) => layer.id), doc.width, doc.height, structural, editable, rename]);
    if (key !== this.lastLayersKey) {
      this.lastLayersKey = key;
      // Keep keyboard focus on the same control across the rebuild.
      const focused = this.root.activeElement as HTMLElement | null;
      const refocus = focused && e.layerList.contains(focused) ? focused.dataset.key : undefined;
      queueMicrotask(() => {
        if (refocus) (e.layerList.querySelector(`[data-key="${refocus}"]`) as HTMLElement | null)?.focus();
      });
      clear(e.layerList);
      this.layerRowUpdates.clear();
      this.lastLayerPropertiesKey = "";
      [...doc.layers].reverse().forEach((layer) => {
        const thumb = h("canvas", { class: "thumb artwork-checker", width: Math.min(doc.width, 64), height: Math.min(doc.height, 64), "data-layer": layer.id });
        const name = h("span", { class: "name" });
        const caption = h("span", { class: "sub" });
        const text = h("span", { class: "text" }, name, caption);
        const select = h("button", {
          type: "button",
          class: "layer-select",
          "data-key": `${layer.id}:select`,
        }, h("span", { class: "thumb-box" }, thumb), text);
        const eye = editable ? h("button", {
          type: "button",
          class: "icon",
          "data-key": `${layer.id}:eye`,
          onclick: (ev: Event) => {
            ev.stopPropagation();
            const current = doc.layer(layer.id);
            if (current) doc.updateLayer(current.id, { visible: !current.visible }, current.visible ? "Hide layer" : "Show layer");
          },
        }) : null;
        const lock = editable ? h("button", {
          type: "button",
          class: "icon",
          "data-key": `${layer.id}:lock`,
          onclick: (ev: Event) => {
            ev.stopPropagation();
            const current = doc.layer(layer.id);
            if (current) doc.updateLayer(current.id, { locked: !current.locked }, current.locked ? "Unlock layer" : "Lock layer");
          },
        }) : null;
        const li = h("li", { class: "layer", draggable: String(structural), "data-id": layer.id }, select, eye, lock);
        const selectDetails = [rename && "Double-click or Enter renames", structural && "Drag to reorder"].filter(Boolean).join(" · ");
        this.layerRowUpdates.set(layer.id, (current) => {
          const { name: title, visible, locked, alphaLocked, opacity } = current;
          li.classList.toggle("hidden-layer", !visible);
          if (!name.firstElementChild && name.textContent !== title) name.textContent = title;
          select.dataset.tip = tip(title, undefined, selectDetails);
          const state = [locked ? "Locked" : "", visible ? "" : "Hidden"].filter(Boolean).join(" · ");
          const sub = state || (alphaLocked ? "Draw only on existing pixels" : opacity < 1 ? `${Math.round(opacity * 100)}%` : "");
          if (caption.textContent !== sub) caption.textContent = sub;
          const eyeLabel = `${visible ? "Hide" : "Show"} ${title}`;
          if (eye && eye.getAttribute("aria-label") !== eyeLabel) {
            eye.setAttribute("aria-label", eyeLabel);
            eye.dataset.tip = visible ? "Hide" : "Show";
            eye.innerHTML = icon(visible ? "eye" : "eyeOff");
          }
          const lockLabel = `${locked ? "Unlock" : "Lock"} ${title}`;
          if (lock && lock.getAttribute("aria-label") !== lockLabel) {
            lock.setAttribute("aria-label", lockLabel);
            lock.setAttribute("aria-pressed", String(locked));
            lock.dataset.tip = locked ? "Unlock" : tip("Lock", undefined, "Protect this layer from changes");
            lock.innerHTML = icon(locked ? "lock" : "unlock");
          }
        });
        li.addEventListener("click", () => ed.setActiveLayer(layer.id));
        select.addEventListener("keydown", (ev) => {
          const idx = doc.layerIndex(layer.id);
          if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
            ev.preventDefault();
            ev.stopPropagation();
            const delta = ev.key === "ArrowUp" ? 1 : -1;
            if (ev.altKey && structural) this.attempt(() => doc.moveLayer(layer.id, idx + delta));
            else {
              const next = doc.layers[idx + delta];
              if (next) ed.setActiveLayer(next.id);
            }
            queueMicrotask(() => (e.layerList.querySelector(".layer.selected .layer-select") as HTMLElement | null)?.focus());
          } else if (rename && (ev.key === "F2" || ev.key === "Enter")) {
            ev.preventDefault();
            ev.stopPropagation();
            this.renameLayer(name, layer.id);
          }
        });
        if (rename) {
          const startRename = () => {
            if (!name.firstElementChild) this.renameLayer(name, layer.id);
          };
          text.addEventListener("dblclick", startRename);
          // Touch-generated clicks are reported as mouse clicks in WebKit, and
          // some engines never send dblclick for touch. Count completed taps.
          let touchPress = false;
          let lastTap: { time: number; x: number; y: number } | undefined;
          text.addEventListener("pointerdown", (ev) => {
            touchPress = ev.pointerType === "touch" && ev.isPrimary;
          });
          text.addEventListener("pointercancel", () => {
            touchPress = false;
            lastTap = undefined;
          });
          text.addEventListener("click", (ev) => {
            const tap = touchPress && ev.detail > 0 && !name.firstElementChild;
            touchPress = false;
            const previous = lastTap;
            lastTap = tap ? { time: ev.timeStamp, x: ev.clientX, y: ev.clientY } : undefined;
            if (lastTap && previous && lastTap.time - previous.time <= 350
                && Math.hypot(lastTap.x - previous.x, lastTap.y - previous.y) <= 24) {
              lastTap = undefined;
              startRename();
            }
          });
        }
        li.addEventListener("dragstart", (ev) => {
          ev.dataTransfer?.setData("text/x-layer", layer.id);
          if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "move";
        });
        li.addEventListener("dragover", (ev) => {
          if ([...(ev.dataTransfer?.types ?? [])].includes("text/x-layer")) ev.preventDefault();
        });
        li.addEventListener("drop", (ev) => {
          const id = ev.dataTransfer?.getData("text/x-layer");
          if (!structural || !id) return;
          ev.preventDefault();
          ev.stopPropagation();
          this.attempt(() => doc.moveLayer(id, doc.layerIndex(layer.id)));
        });
        e.layerList.append(li);
      });
      // The rows (and their thumbnail canvases) are new: every one needs painting, not only edited layers.
      this.staleLayerThumbs.all = true;
      this.queueThumbs();
    }
    const propertiesKey = JSON.stringify(doc.layers);
    if (propertiesKey !== this.lastLayerPropertiesKey) {
      this.lastLayerPropertiesKey = propertiesKey;
      for (const layer of doc.layers) this.layerRowUpdates.get(layer.id)?.(layer);
    }
    const selected = e.layerList.querySelector(".layer.selected");
    const target = e.layerList.querySelector(`.layer[data-id="${CSS.escape(ed.activeLayerId)}"]`);
    if (selected !== target) {
      selected?.classList.remove("selected");
      selected?.querySelector(".layer-select")?.removeAttribute("aria-current");
      target?.classList.add("selected");
      target?.querySelector(".layer-select")?.setAttribute("aria-current", "true");
    }
    if (this.lastActiveLayerId !== ed.activeLayerId) {
      this.lastActiveLayerId = ed.activeLayerId;
      this.queueLayerReveal();
    }
    e.layerActions.hidden = !structural && !editable;
    if (e.layerActions.hidden && this.popoverAnchor === e.layerActions) {
      const menuFocused = this.popover?.contains(this.root.activeElement);
      this.closePopover();
      if (menuFocused) target?.querySelector<HTMLElement>(".layer-select")?.focus({ preventScroll: true });
    }
    // Opacity of the active layer: mounted once, updated in place so a
    // keyboard or pointer adjustment never loses focus mid-gesture.
    e.layerProps.hidden = !editable;
    if (!editable) return;
    const layer = ed.activeLayer;
    if (!this.opacityRange) {
      const range = h("input", { id: "layer-opacity", type: "range", min: 0, max: 100, "aria-label": "Layer opacity" });
      const out = h("output", { for: range.id, "aria-hidden": "true" });
      let editing: string | null = null;
      const begin = () => (editing ??= this.editor.activeLayerId);
      range.addEventListener("pointerdown", begin);
      range.addEventListener("focus", begin);
      range.addEventListener("blur", () => (editing = null));
      range.addEventListener("input", () => {
        begin();
        this.updateOpacityReadout(range, out);
      });
      range.addEventListener("change", () => {
        const id = editing ?? this.editor.activeLayerId;
        this.attempt(() => this.setLayerOpacity(this.editor.doc, id, range.value));
        if (this.root.activeElement !== range) editing = null;
      });
      e.layerProps.append(h("label", { class: "muted", for: range.id }, "Opacity"), out, range);
      this.opacityRange = range;
      this.opacityOut = out;
    }
    if (this.root.activeElement !== this.opacityRange) this.opacityRange.value = String(Math.round(layer.opacity * 100));
    this.updateOpacityReadout(this.opacityRange, this.opacityOut!);
  }

  private updateOpacityReadout(range: HTMLInputElement, out: HTMLOutputElement): void {
    const percent = `${range.value}%`;
    if (out.value !== percent) out.value = percent;
    if (range.getAttribute("aria-valuetext") !== percent) range.setAttribute("aria-valuetext", percent);
  }

  private canRenameLayers(): boolean {
    return this.hostChrome?.renameLayers !== false && this.editor.doc.can("layerProperties");
  }

  private setLayerOpacity(doc: PixelDocument, id: string, value: string): void {
    doc.updateLayer(id, { opacity: Number(value) / 100 }, "Layer opacity");
  }

  private opacityRange: HTMLInputElement | null = null;
  private dialogCount = 0;
  private readonly transientDialogs = new Set<(force: boolean) => void>();
  /** Last export scale chosen per format (starts at 1×, like the API). */
  private exportScale: Record<string, number> = {};
  /** True while the canvas crosshair is driven by the keyboard (pointer movement clears it). */
  private kbdCursor = false;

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

  private lastAnnouncedTool = "";
  private lastCounts: { doc: PixelDocument; layers: number; frames: number } | null = null;

  /** Polite screen-reader announcement. */
  private announce(text: string): void {
    // A repeated message gets a no-break space so VoiceOver announces it again.
    this.els.live.textContent = this.els.live.textContent === text ? `${text}\u00a0` : text;
  }

  private announceZoom(): void {
    this.announce(`Zoom ${zoomLabel(this.viewport.cssZoom)}`);
  }
  /** Cancels an in-flight export (Esc in the export dialog). */
  private exportAbort: AbortController | null = null;
  private cancelHostImageDownload: (() => void) | null = null;
  private lastPressed: HTMLButtonElement | null = null;
  private opacityOut: HTMLOutputElement | null = null;

  private renameLayer(nameEl: HTMLElement, id: string): void {
    const doc = this.editor.doc;
    const layer = doc.layer(id);
    if (!layer) return;
    const input = h("input", { type: "text", value: layer.name, "aria-label": "Layer name", maxlength: 64 });
    clear(nameEl);
    nameEl.append(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (commit: boolean) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      const focus = this.root.activeElement === input;
      if (commit && v && v !== layer.name) this.attempt(() => doc.updateLayer(id, { name: v }, "Rename layer"));
      nameEl.textContent = layer.name;
      if (focus) nameEl.closest<HTMLElement>(".layer-select")?.focus();
    };
    input.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") finish(true);
      if (ev.key === "Escape") {
        ev.preventDefault(); // consumed: a host dialog stays open
        finish(false);
      }
    });
    input.addEventListener("blur", () => finish(true));
  }

  private revealFrame(tile = this.els.frameList.querySelector<HTMLElement>(".frame-current")): void {
    const list = this.els.frameList;
    if (!tile || !list.clientWidth) return;
    const track = list.getBoundingClientRect();
    const frame = tile.getBoundingClientRect();
    if (frame.left < track.left || frame.right > track.right + 1) {
      list.scrollLeft += (frame.left + frame.right - track.left - track.right) / 2;
    }
  }

  private lastFrameListWidth = 0;
  private lastFramesKey = "";

  private renderFrames(): void {
    const ed = this.editor;
    const doc = ed.doc;
    const e = this.els;
    // With host clips the filmstrip shows the active clip's positions in order: a repeated source frame
    // has a tile per position, and each tile edits that source frame. With clips but none active, none.
    const clipped = ed.clips !== null;
    const clip = ed.activeClip;
    type Tile = { id: string; occ: number | null; label: string; name: string; repeat: boolean };
    const tiles: Tile[] = clipped
      ? (clip?.occurrences ?? []).flatMap((o, i, all): Tile[] => {
          if (!doc.frame(o.frameId)) return [];
          const first = all.findIndex((x) => x.frameId === o.frameId);
          const label = o.label ?? String(i + 1);
          const name = `${clip!.name}, ${i + 1} of ${all.length}${o.label ? ` (${o.label})` : ""}: frame ${doc.frameIndex(o.frameId) + 1}${first < i ? `, the same frame as ${first + 1}` : ""}`;
          return [{ id: o.frameId, occ: i, label, name, repeat: first < i }];
        })
      : doc.frames.map((f, i) => ({ id: f.id, occ: null, label: String(i + 1), name: `Frame ${i + 1}`, repeat: false }));
    const isCurrent = (t: { id: string; occ: number | null }) => (t.occ !== null ? t.occ === ed.activeOccurrence : t.id === ed.activeFrameId);
    const noClip = clipped && !clip;
    e.clipName.hidden = !clipped || !e.timelineControls.hidden;
    e.clipName.textContent = clipped ? (clip?.name ?? "No clip") : "";
    e.frameList.setAttribute("aria-label", clipped ? (clip ? `${clip.name}: frames` : "No clip") : "Frames");
    for (const b of [e.prevFrame, e.nextFrame, e.playBtn]) b.disabled = noClip;
    const key = JSON.stringify([clipped, clip?.key, tiles.map((t) => [t.id, t.label, t.name]), doc.frames.map((f) => f.id), doc.width, doc.height, doc.can("frames")]);
    const active = doc.frame(ed.activeFrameId);
    if (active && this.root.activeElement !== e.frameDuration) e.frameDuration.value = String(active.duration);
    if (key === this.lastFramesKey) {
      // Same frames: only the selection moved. Patch tiles in place.
      for (const t of e.frameList.querySelectorAll<HTMLElement>(".frame")) {
        const on = isCurrent({ id: t.dataset.id!, occ: t.dataset.occ !== undefined ? Number(t.dataset.occ) : null });
        if (t.classList.contains("frame-current") === on) continue;
        t.classList.toggle("frame-current", on);
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        if (on) {
          this.revealFrame(t);
          if (e.frameList.contains(this.root.activeElement)) t.focus({ preventScroll: true });
        }
      }
      return;
    }
    this.lastFramesKey = key;
    this.staleFrameThumbs.all = true;
    const hadFocus = !!this.root.activeElement && e.frameList.contains(this.root.activeElement);
    if (hadFocus) queueMicrotask(() => (e.frameList.querySelector(".frame-current") as HTMLElement | null)?.focus());
    clear(e.frameList);
    tiles.forEach((tile, i) => {
      const c = h("canvas", { class: "artwork-checker", width: Math.min(doc.width, 64), height: Math.min(doc.height, 64), "data-frame": tile.id });
      const on = isCurrent(tile);
      const btn = h(
        "button",
        {
          type: "button",
          class: `frame${on ? " frame-current" : ""}${tile.repeat ? " frame-repeat" : ""}`,
          role: "option",
          "aria-selected": String(on),
          tabindex: on ? 0 : -1,
          "aria-label": tile.name,
          "data-id": tile.id,
          ...(tile.occ !== null ? { "data-occ": String(tile.occ) } : {}),
          onclick: () => (tile.occ !== null ? ed.selectOccurrence(tile.occ) : ed.setActiveFrame(tile.id)),
          draggable: String(tile.occ === null && doc.can("frames")),
        },
        c,
        h("span", { class: "num" }, h("span", {}, tile.label)),
      );
      // Reordering is for the document's own frames; a clip's order is the host's.
      if (tile.occ !== null || !doc.can("frames")) return void e.frameList.append(btn);
      const f = { id: tile.id };
      btn.addEventListener("dragstart", (ev) => ev.dataTransfer?.setData("text/x-frame", f.id));
      btn.addEventListener("dragover", (ev) => {
        if ([...(ev.dataTransfer?.types ?? [])].includes("text/x-frame")) ev.preventDefault();
      });
      btn.addEventListener("drop", (ev) => {
        const id = ev.dataTransfer?.getData("text/x-frame");
        if (id) this.attempt(() => doc.moveFrame(id, i));
      });
      e.frameList.append(btn);
    });
    this.revealFrame();
    this.queueThumbs();
  }

  private queueThumbs(): void {
    if (this.thumbsQueued) return;
    this.thumbsQueued = true;
    setTimeout(() => {
      this.thumbsQueued = false;
      this.drawThumbs();
    }, 50);
  }

  /** Thumbnails needing a redraw, tracked separately for the two panels. */
  private staleLayerThumbs = { all: true, ids: new Set<string>() };
  private staleFrameThumbs = { all: true, ids: new Set<string>() };

  /** Thumbnail size: at most 64 px on the long side, aspect preserved. */
  private thumbSize(): [number, number] {
    const { width: w, height: hh } = this.editor.doc;
    const s = Math.min(1, 64 / Math.max(w, hh));
    return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(hh * s))];
  }

  private markThumbs(frameId: string, layerId: string | null | undefined, rect: unknown): void {
    if (!rect || !layerId) {
      this.staleLayerThumbs.all = true;
      this.staleFrameThumbs.all = true;
    } else {
      const { activeClip, activeOccurrence } = this.editor;
      const current = activeOccurrence === null ? undefined : activeClip?.occurrences[activeOccurrence];
      if (frameId === this.editor.activeFrameId || frameId === current?.frameId || frameId === current?.alternateFrameId) {
        this.staleLayerThumbs.ids.add(layerId);
      }
      this.staleFrameThumbs.ids.add(frameId);
      const primary = frameId === current?.frameId
        ? undefined
        : activeClip?.occurrences.find(({ alternateFrameId }) => alternateFrameId === frameId)?.frameId;
      if (primary) this.staleFrameThumbs.ids.add(primary);
    }
    this.queueThumbs();
  }

  private drawThumbs(): void {
    const doc = this.editor.doc;
    const { activeFrameId, activeClip, activeOccurrence } = this.editor;
    const position = activeOccurrence === null ? undefined : activeClip?.occurrences[activeOccurrence];
    const [tw, th] = this.thumbSize();
    const side = Math.max(doc.width, doc.height);
    this.app.style.setProperty("--pixiful-thumb-width", `${100 * doc.width / side}%`);
    this.app.style.setProperty("--pixiful-thumb-height", `${100 * doc.height / side}%`);
    // A panel's staleness is cleared only when that panel was actually drawn.
    if (this.drawerOpen) {
      const st = this.staleLayerThumbs;
      for (const c of this.els.layerList.querySelectorAll<HTMLCanvasElement>("canvas[data-layer]")) {
        const id = c.dataset.layer!;
        if (doc.layer(id) && (st.all || st.ids.has(id))) {
          const alternate = position?.alternateFrameId;
          const frame = alternate && doc.host?.bounds.has(PixelDocument.key(id, alternate))
            ? alternate
            : position?.frameId ?? activeFrameId;
          paintArtworkPreview(c, new ImageData(doc.sample(frame, tw, th, id), tw, th), doc.width, doc.height);
        }
      }
      this.staleLayerThumbs = { all: false, ids: new Set() };
    }
    if (this.framesOpen) {
      const st = this.staleFrameThumbs;
      // Clip positions can share a source frame. Paint them from one sample.
      const canvasesByFrame = new Map<string, HTMLCanvasElement[]>();
      for (const canvas of this.els.frameList.querySelectorAll<HTMLCanvasElement>("canvas[data-frame]")) {
        const id = canvas.dataset.frame!;
        if (!st.all && !st.ids.has(id)) continue;
        const canvases = canvasesByFrame.get(id);
        if (canvases) canvases.push(canvas);
        else canvasesByFrame.set(id, [canvas]);
      }
      for (const [id, canvases] of canvasesByFrame) {
        if (!doc.frame(id)) continue;
        const image = new ImageData(this.viewport.sampleDisplay(id, tw, th) ?? doc.sample(id, tw, th), tw, th);
        for (const canvas of canvases) paintArtworkPreview(canvas, image, doc.width, doc.height);
      }
      this.staleFrameThumbs = { all: false, ids: new Set() };
    }
  }

  // ================================================================== panels

  private queuePanelLayout(): void {
    if (this.panelLayoutQueued) return;
    this.panelLayoutQueued = true;
    queueMicrotask(() => {
      this.panelLayoutQueued = false;
      if (this.destroyed) return;
      this.layoutChrome(true);
      this.refitChrome();
    });
  }

  private panelLayoutQueued = false;

  private syncPanels(): boolean {
    let changed = false;
    for (const panel of this.panels.values()) changed = panel.sync(this.app, this.timelineCollapsed) || changed;
    return changed;
  }

  private setPanelEnabled(id: string, enabled: boolean, user = true): void {
    const panel = this.panels.get(id)!;
    if (panel.enabled === enabled) return;
    panel.enabled = enabled;
    // Turned on while hidden by zen mode: show it on its edge for a moment so the change is seen.
    if (enabled && this.zenMode) this.zenFlashFrom ??= new Set(this.zenGroups.keys());
    panel.sync(this.app, this.timelineCollapsed);
    panel.definition.changed?.(enabled, user);
    this.queuePanelLayout();
  }

  private fitLayerPanelOnce(): void {
    const { drawer, layerList } = this.els;
    if (!this.drawerOpen || this.drawerInitialFit || !layerList.firstElementChild || !drawer.offsetWidth) return;
    drawer.dataset.measuringLayers = "";
    const preferredWidth = parseFloat(getComputedStyle(drawer).width);
    let rowWidth = 0;
    for (const row of layerList.children) rowWidth = Math.max(rowWidth, parseFloat(getComputedStyle(row).width));
    const listStyle = getComputedStyle(layerList);
    const chrome = preferredWidth - parseFloat(listStyle.width)
      + (layerList.offsetWidth - layerList.clientWidth)
      + parseFloat(listStyle.paddingLeft) + parseFloat(listStyle.paddingRight);
    delete drawer.dataset.measuringLayers;
    const fitWidth = Math.min(preferredWidth, Math.ceil(rowWidth + chrome));
    drawer.style.setProperty("--pixiful-panel-fit-w", `${fitWidth}px`);
    this.drawerInitialFit = true;
  }

  togglePlay(): void {
    if (this.playing) return this.stopPlay();
    const ed = this.editor;
    // The document's frames, or the active host clip's positions (nothing with clips but none active).
    let seq = ed.playSequence();
    if (seq.length < 2) return;
    ed.commitFloating();
    this.els.playBtn.innerHTML = icon("pause");
    this.els.playBtn.setAttribute("aria-label", "Pause");
    // Deadline-based: each step is due at a cumulative time; overdue steps are skipped so playback keeps
    // real time even when a frame paints slowly. The cursor is a position in the sequence, so a frame a
    // clip repeats plays at each of its positions.
    let i = ed.playStart(seq);
    ed.setPlayFrame(seq[i]!.frameId, seq[i]!.occurrence);
    let due = performance.now() + seq[i]!.duration;
    const tick = () => {
      seq = ed.playSequence();
      if (seq.length < 2) return this.stopPlay();
      if (i >= seq.length) i = 0;
      const now = performance.now();
      let guard = 0;
      while (now >= due && guard++ < seq.length * 4) {
        i = (i + 1) % seq.length;
        due += seq[i]!.duration;
      }
      if (guard >= seq.length * 4) due = now + seq[i]!.duration;
      ed.setPlayFrame(seq[i]!.frameId, seq[i]!.occurrence);
      this.playing = window.setTimeout(tick, Math.max(4, due - performance.now()));
    };
    this.playing = window.setTimeout(tick, Math.max(4, due - performance.now()));
    this.viewport.setPlaying(true);
    this.announce("Playing");
  }

  /** Stops playback. `keepShown` (standalone only) leaves the timeline on the frame that was showing. */
  stopPlay(keepShown = true): void {
    if (!this.playing) return;
    clearTimeout(this.playing);
    this.playing = 0;
    const ed = this.editor;
    const shown = ed.playFrameId;
    ed.setPlayFrame(null);
    // Standalone: the timeline stays on the frame playback stopped at. Host
    // sessions keep the edit target where it was (pause reviews, then restores).
    if (keepShown && shown && !ed.doc.host) ed.setActiveFrame(shown);
    this.viewport.setPlaying(false);
    this.announce("Stopped");
    this.els.playBtn.innerHTML = icon("play");
    this.els.playBtn.setAttribute("aria-label", "Play");
  }

  private toggleGrid(): void {
    this.viewport.grid = !this.viewport.grid;
    this.viewport.request();
    if (this.viewport.grid && !this.viewport.pixelGridReadable) this.notify("Zoom in to see the pixel grid");
    else this.announce(this.viewport.grid ? "Pixel grid on" : "Pixel grid off");
  }

  /** Changes only this editor instance's transparency backdrop; artwork, history and saves are untouched. */
  private setBackdrop(mode: "theme" | "light" | "dark"): void {
    this.app.dataset.canvasBackdrop = mode;
    this.viewport.request();
    this.announce(`Canvas background ${mode === "theme" ? "follows the theme" : mode}`);
  }

  notify(message: string, tone: "info" | "error" = "info", duration = tone === "error" ? 6000 : 2600): void {
    const n = this.els.notice;
    n.textContent = message;
    n.dataset.tone = tone;
    this.announce(message);
    this.noticeToast.show(duration);
  }

  // ================================================================== popovers & menus

  private dismissTransient(force = false): boolean {
    const dialog = [...this.transientDialogs].at(-1);
    if (dialog) {
      dialog(force);
      return true;
    }
    const anchor = this.popoverAnchor;
    if (!anchor) return false;
    this.closePopover();
    if (anchor.offsetWidth) anchor.focus({ preventScroll: true });
    else this.focus();
    return true;
  }

  private closePopover(): void {
    const restore = this.restoreParentPopover;
    this.restoreParentPopover = null;
    this.repositionPopover = null;
    this.optionsPopRefresh = null;
    this.popoverKeepOpen = undefined;
    this.popoverAnchor?.setAttribute("aria-expanded", "false");
    this.popoverAnchor = null;
    this.popoverCleanup?.();
    this.popoverCleanup = null;
    this.popover?.remove();
    this.popover = null;
    restore?.();
    if (this.zenMode) {
      this.applyZenPeek();
      if (!this.popover && this.zenBrief.size) this.startZenBrief();
      this.updateZenHide();
    }
  }

  private bindPopoverButton(button: HTMLElement, open: () => void): void {
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", () => this.togglePopover(button, open));
  }

  private togglePopover(button: HTMLElement, open: () => void): void {
    if (this.popoverAnchor === button) this.dismissTransient();
    else open();
  }

  private openPopover(anchor: HTMLElement, content: HTMLElement, where: Placement | (() => Placement) = "below", keepOpen?: () => boolean): void {
    const parent = !this.restoreParentPopover && this.popover?.contains(anchor) ? this.popover : null;
    const parentPlace = parent ? this.repositionPopover : null;
    if (parent) {
      const { popoverAnchor, popoverCleanup, popoverKeepOpen, optionsPopRefresh } = this;
      this.restoreParentPopover = () => {
        parent.inert = false;
        this.popover = parent;
        this.popoverAnchor = popoverAnchor;
        this.popoverCleanup = popoverCleanup;
        this.popoverKeepOpen = popoverKeepOpen;
        this.optionsPopRefresh = optionsPopRefresh;
        this.repositionPopover = parentPlace;
      };
    } else while (this.popover) this.closePopover();
    const pop = h("div", { class: content.classList.contains("menu-stack") ? "pop menu-host" : "pop" }, content);
    this.app.append(pop);
    // `.app` is a size container, so it is the containing block for fixed
    // descendants: position relative to it, not the viewport. This keeps
    // popovers correct when the editor is embedded anywhere on a page.
    const place = () => {
    if (parent) {
      parentPlace?.();
      this.placePanelMenu(parent, pop, anchor);
      return;
    }
    let placement = typeof where === "function" ? where() : where;
    const box = this.app.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const r = { left: a.left - box.left, right: a.right - box.left, top: a.top - box.top, bottom: a.bottom - box.top };
    // Layout size, not the visual size: the entry animation scales the box.
    const vw = box.width;
    const vh = box.height;
    const safe = getComputedStyle(this.app);
    if (placement === "panel") {
      const bounds = this.chromeBounds();
      pop.style.maxWidth = (bounds.x1 - bounds.x0) + "px";
      pop.style.maxHeight = (bounds.y1 - bounds.y0) + "px";
      pop.style.setProperty("--pixiful-panel-pop-max-height", pop.style.maxHeight);
      const left = Math.max(bounds.x0, Math.min(bounds.x1 - pop.offsetWidth, r.right - pop.offsetWidth));
      const top = Math.max(bounds.y0, Math.min(bounds.y1 - pop.offsetHeight, r.top - pop.offsetHeight - 6));
      pop.style.left = left + "px";
      pop.style.top = top + "px";
      return;
    }
    let sideLeft = 0;
    pop.style.removeProperty("max-width");
    if (placement === "art-side") {
      const artLeft = this.viewport.toClient(0, 0).x - box.left;
      const artRight = this.viewport.toClient(this.editor.doc.width, 0).x - box.left;
      const safeLeft = (Number.parseFloat(safe.getPropertyValue("--pixiful-safe-l")) || 0) + 12;
      const safeRight = vw - (Number.parseFloat(safe.getPropertyValue("--pixiful-safe-r")) || 0) - 12;
      const rail = this.els.rail;
      const leftEdge = rail.offsetWidth ? Math.max(safeLeft, rail.getBoundingClientRect().right - box.left + 8) : safeLeft;
      let rightEdge = safeRight;
      for (const { panel: registration, surface } of this.dockablePanels) {
        if (registration.definition.kind !== "side" || !surface.element.offsetWidth) continue;
        const panel = surface.element.getBoundingClientRect();
        rightEdge = Math.min(rightEdge, panel.left - box.left - 8);
      }
      const leftEnd = Math.min(artLeft, r.left) - 12;
      const rightRoom = rightEdge - Math.max(artRight, r.right) - 12;
      const leftRoom = leftEnd - leftEdge;
      const room = Math.max(rightRoom, leftRoom);
      if (room >= 220) {
        if (pop.offsetWidth > room) pop.style.maxWidth = `${Math.floor(room)}px`;
        sideLeft = (rightRoom >= leftRoom ? rightEdge : leftEnd) - pop.offsetWidth;
      } else placement = "below";
    }
    // The workspace controls remain reachable while a non-modal popover is open.
    // A tall popover scrolls below them, including in a short landscape embed.
    const minTop = Math.max(8, this.protectedChromeBottom);
    if (this.protectedChromeBottom) {
      const safeBottom = Number.parseFloat(safe.getPropertyValue("--pixiful-safe-b")) || 0;
      const maxBottom = vh - safeBottom - 12;
      let room = maxBottom - minTop;
      if ((placement === "above" || placement === "below") && !content.classList.contains("colors")) {
        // A tall popover keeps its own anchor clear too, so a second tap can close it.
        const above = r.top - minTop - 6;
        const below = maxBottom - Math.max(minTop, r.bottom + 6);
        const preferred = placement === "above" ? above : below;
        pop.style.maxHeight = `${Math.max(0, room)}px`;
        if (pop.offsetHeight > preferred && (placement === "above" ? below > above : above > below)) {
          placement = placement === "above" ? "below" : "above";
        }
        room = placement === "above" ? above : below;
      }
      pop.style.maxHeight = `${Math.max(0, room)}px`;
    } else pop.style.removeProperty("max-height");
    if (pop.classList.contains("menu-host")) pop.style.setProperty("--pixiful-menu-max-height", pop.style.maxHeight);
    const pr = { width: pop.offsetWidth, height: pop.offsetHeight };
    let left: number;
    let top: number;
    if (placement === "art-side") {
      left = sideLeft;
      top = Math.max(minTop, Math.min(r.top, vh - pr.height - 12));
    }
    if (placement === "aside") {
      // In the matte between the rail and the paper, so the whole drawing stays in view.
      // Without that much room it opens above its control instead.
      const railRight = this.els.rail.getBoundingClientRect().right - box.left;
      const artLeft = this.viewport.toClient(0, 0).x - box.left;
      if (vw > 640 && artLeft - railRight >= pr.width + 24) {
        left = Math.max(railRight + 10, artLeft - pr.width - 14);
        top = Math.max(8, vh - pr.height - 12);
      } else placement = "above";
    }
    if (placement === "aside" || placement === "art-side") {
      /* placed above */
    } else if (placement === "beside") {
      // To the right of a vertical toolbar, centered on the anchor.
      left = Math.min(r.right + 10, vw - pr.width - 8);
      top = Math.min(Math.max(8, (r.top + r.bottom) / 2 - pr.height / 2), vh - pr.height - 8);
    } else {
      left = Math.min(Math.max(8, r.left), vw - pr.width - 8);
      top = placement === "below" ? r.bottom + 6 : r.top - pr.height - 6;
      // A popover above the palette bar is centered on its control.
      if (placement === "above" && this.els.palette.contains(anchor) && vw > 640) left = Math.min(Math.max(8, (r.left + r.right) / 2 - pr.width / 2), vw - pr.width - 8);
      if (top + pr.height > vh - 8) top = r.top - pr.height - 6;
      if (top < 8) top = Math.min(vh - pr.height - 8, r.bottom + 6);
      // On wide hosts the rail is a column at the left edge: keep it visible beside the menu.
      const rail = this.els.rail;
      if (vw > 640 && !rail.contains(anchor) && rail.offsetParent) {
        const rr = rail.getBoundingClientRect();
        const rRight = rr.right - box.left;
        const overlaps = left < rRight && top < rr.bottom - box.top && top + pr.height > rr.top - box.top;
        if (overlaps && rRight + 8 + pr.width <= vw - 8) left = rRight + 8;
      }
    }
    left = Math.max(8, left!);
    top = Math.max(minTop, top!);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    // Grow out of the control that opened it.
    pop.style.transformOrigin = `${Math.min(Math.max(0, (r.left + r.right) / 2 - left), pr.width)}px ${Math.min(Math.max(0, (r.top + r.bottom) / 2 - top), pr.height)}px`;
    };
    place();
    this.repositionPopover = () => {
      if (pop.isConnected && anchor.isConnected) place();
    };
    anchor.setAttribute("aria-expanded", "true");
    this.describeTips(pop);
    this.popover = pop;
    this.popoverAnchor = anchor;
    this.popoverKeepOpen = keepOpen;
    // A menu keeps its group showing in zen mode, even one opened by a shortcut.
    if (this.zenMode) this.applyZenPeek();
    const onDown = (ev: PointerEvent) => {
      if (this.popover !== pop) return;
      const path = ev.composedPath();
      if (path.includes(pop) || path.includes(anchor) || keepOpen?.()) return;
      this.closePopover();
      if (parent && !path.includes(parent) && !path.includes(this.popoverAnchor!) && !this.popoverKeepOpen?.()) this.closePopover();
    };
    const focusables = () => popoverFocusables(pop);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        // The editor consumes this Escape: no outer handler, and no host <dialog>, may also act on it
        // (a native dialog's cancel is the key's default action, so stopping propagation is not enough).
        ev.preventDefault();
        ev.stopPropagation();
        this.dismissTransient();
      } else if (ev.key === "Tab" && !ev.defaultPrevented && !keepOpen?.()) {
        // Tab stays inside the popover (menus close on Tab themselves; a pinned popover lets focus leave).
        const items = focusables();
        const cur = this.root.activeElement as HTMLElement | null;
        const first = items[0];
        const last = items[items.length - 1];
        if (!first || !last) return;
        if (ev.shiftKey && (cur === first || !pop.contains(cur))) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && (cur === last || !pop.contains(cur))) {
          ev.preventDefault();
          first.focus();
        }
      }
    };
    const armTimer = setTimeout(() => window.addEventListener("pointerdown", onDown, true));
    pop.addEventListener("keydown", onKey);
    this.popoverCleanup = () => {
      clearTimeout(armTimer);
      window.removeEventListener("pointerdown", onDown, true);
    };
    // The first control that can take focus (a disabled one, like "Smaller" at 1 px, cannot).
    focusables()[0]?.focus();
  }

  private placePanelMenu(parent: HTMLElement, menu: HTMLElement, anchor: HTMLElement): void {
    const app = this.app.getBoundingClientRect();
    const panel = parent.getBoundingClientRect();
    const trigger = anchor.getBoundingClientRect();
    const left = Math.max(8, 8 - app.left);
    const top = Math.max(8, 8 - app.top, this.protectedChromeBottom);
    const right = Math.min(app.width, window.innerWidth - app.left) - 8;
    const bottom = Math.min(app.height, window.innerHeight - app.top) - 8;
    const backFocused = this.root.activeElement?.classList.contains("panel-back");
    menu.classList.remove("menu-replaces-panel");
    menu.style.maxHeight = `${Math.max(0, bottom - top)}px`;
    menu.style.setProperty("--pixiful-menu-max-height", menu.style.maxHeight);
    const { offsetWidth: width, offsetHeight: height } = menu;
    const x = Math.max(left, Math.min(right - width, trigger.left - app.left));
    const y = Math.max(top, Math.min(bottom - height, trigger.top - app.top));
    const positions = [
      { x: panel.right - app.left + 8, y },
      { x: panel.left - app.left - width - 8, y },
      { x, y: panel.top - app.top - height - 8 },
      { x, y: panel.bottom - app.top + 8 },
    ];
    const fit = positions.find((p) => p.x >= left && p.y >= top && p.x + width <= right && p.y + height <= bottom);
    parent.inert = !fit;
    menu.classList.toggle("menu-replaces-panel", !fit);
    const menuTop = fit?.y ?? Math.max(top, Math.min(panel.top - app.top, bottom - menu.offsetHeight));
    menu.style.left = `${fit?.x ?? Math.max(left, Math.min(right - width, panel.left - app.left))}px`;
    menu.style.top = `${menuTop}px`;
    menu.style.maxHeight = `${Math.max(0, bottom - menuTop)}px`;
    menu.style.setProperty("--pixiful-menu-max-height", menu.style.maxHeight);
    if (fit && backFocused) menu.querySelector<HTMLElement>('[role="menuitem"]:not(.panel-back)')?.focus({ preventScroll: true });
  }

  private menu(anchor: HTMLElement, items: MenuItem[], placement?: Placement, label = anchor.getAttribute("aria-label") ?? "Menu"): void {
    openMenu(items, label, (content, reflow) => {
      this.openPopover(anchor, content, placement);
      const place = this.repositionPopover;
      this.repositionPopover = () => {
        place?.();
        reflow();
      };
    }, () => {
      this.closePopover();
      if (anchor.getClientRects().length) anchor.focus({ preventScroll: true });
    }, (error) => {
      if (!(error instanceof EditRefusedError)) this.notify(error instanceof Error ? error.message : String(error), "error");
    }, () => {
      const box = this.app.getBoundingClientRect();
      const left = Math.max(0, box.left) + 8;
      const top = Math.max(8, box.top + Math.max(8, this.protectedChromeBottom));
      return new DOMRect(left, top,
        Math.min(window.innerWidth, box.right) - 8 - left,
        Math.min(window.innerHeight, box.bottom) - 8 - top);
    });
  }

  private recoveryNoticeShown = false;

  refreshRecoveryAttention(): void {
    const provider = this.opts.recovery;
    if (!provider?.acknowledge || (this.opts.chrome ?? "full") !== "full") return;
    const { docBtn, recoveryBadge, recoveryNotice } = this.els;
    const pending = provider.list().some((entry) => entry.attention && !entry.unavailable);
    const text = provider.labels?.attention ?? "Recoverable work is available.";
    recoveryBadge.hidden = !pending;
    if (pending) docBtn.setAttribute("aria-description", text);
    else docBtn.removeAttribute("aria-description");
    if (!pending) this.recoveryToast.hide();
    else if (!this.recoveryNoticeShown) {
      this.recoveryNoticeShown = true;
      recoveryNotice.replaceChildren(
        h("span", { id: "recovery-notice-message" }, text),
        h("button", { type: "button", onclick: () => {
          docBtn.focus({ preventScroll: true });
          this.openRecovery(provider);
        } }, provider.labels?.viewDrafts ?? "View recovery copies"),
        h("button", { type: "button", "aria-label": provider.labels?.dismiss ?? "Dismiss recovery notice",
          "aria-describedby": "recovery-notice-message", html: icon("close"),
          onclick: () => {
            docBtn.focus({ preventScroll: true });
            this.recoveryToast.hide();
          } }),
      );
      this.recoveryToast.show();
      this.announce(text);
    }
  }

  private openDocMenu(): void {
    const ed = this.editor;
    const doc = ed.doc;
    const extra = this.hostMenuItems();
    const row = (show: boolean, item: MenuItem): MenuItem[] => show ? [item] : [];
    const build = `Pixiful ${this.opts.displayVersion || pixifulVersion}`;
    const canSelect = ed.selectionAllowed();
    const selectionTools = ed.toolAllowed("select") || ed.toolAllowed("move");
    const recovery = this.opts.recovery;
    const recoveryEntries = recovery?.list() ?? [];
    this.menu(this.els.docBtn, [
      ...[this.hostSaveControl?.feedback === "button" && this.hostSaveMessage, this.hostSaveControl?.detail]
        .filter((message): message is string => !!message)
        .map((note) => ({ note })),
      ...row(doc.can("replaceDocument"), { label: "New…", icon: "plus" as const, kbd: `${mod}${alt}N`, run: () => this.openNewDialog() }),
      ...row(doc.can("replaceDocument"), { label: "Open…", icon: "folder" as const, kbd: `${mod}O`, run: () => this.openFromPicker() }),
      { label: this.saveLabel, icon: "save", kbd: `${mod}S`, disabled: this.hostSaveStatus === "saving", run: () => this.save() },
      ...row(!!this.opts.onSave && this.opts.projectDownload !== false && doc.can("export"), { label: "Download project file", icon: "download", run: () => this.downloadProject() }),
      ...row(this.canOpenExport, { label: "Export…", icon: "share" as const, kbd: `${mod}${shift}E`, run: () => this.openExportDialog() }),
      "sep",
      ...extra.filter((item) => item.section !== "app"),
      ...row(recoveryEntries.length > 0, {
        label: recovery?.labels?.title ?? "Recover work…",
        icon: "history",
        attention: recovery?.acknowledge && recoveryEntries.some((entry) => entry.attention && !entry.unavailable)
          ? recovery.labels?.attention ?? "Recoverable work is available." : undefined,
        run: () => {
          if (recovery) this.openRecovery(recovery);
        },
      }),
      "sep",
      { label: "Edit", icon: "pencil", items: [
        { label: doc.history.undoLabel ? `Undo ${doc.history.undoLabel}` : "Undo", icon: "undo", kbd: `${mod}Z`, disabled: !doc.history.canUndo && !ed.floating, run: () => this.undoAnnounced() },
        { label: doc.history.redoLabel ? `Redo ${doc.history.redoLabel}` : "Redo", icon: "redo", kbd: `${mod}${shift}Z`, disabled: !doc.history.canRedo, run: () => this.redoAnnounced() },
        "sep",
        { label: "Cut", icon: "cut", kbd: `${mod}X`, disabled: !ed.selection && !ed.floating, run: () => this.cut() },
        { label: "Copy", icon: "duplicate", kbd: `${mod}C`, run: () => this.copy() },
        "sep",
        ...row(selectionTools, { label: "Select all", icon: "select", kbd: `${mod}A`, disabled: !canSelect, run: () => ed.selectAll() }),
        ...row(selectionTools, { label: "Select everything else", icon: "select", kbd: `${shift}I`,
          disabled: !canSelect || !ed.selection, run: () => ed.invertSelection() }),
        ...row(selectionTools || !!ed.selection, { label: "Deselect", icon: "close", kbd: `${mod}D`, disabled: !ed.selection, run: () => ed.deselect() }),
        "sep",
        ...row(selectionTools || !!ed.selection || !!ed.floating, { label: "Erase selection", icon: "trash", kbd: "Delete",
          disabled: !ed.selection && !ed.floating, run: () => ed.deleteSelection() }),
      ] },
      { label: "Drawing", icon: "file", items: [
        ...row(doc.can("replaceDocument"), { label: "Rename…", icon: "pencil" as const, run: () => this.openRenameDialog() }),
        ...row(doc.can("canvasSize"), { label: "Canvas size…", icon: "crop", value: `${doc.width} × ${doc.height}`, run: () => this.openResizeDialog() }),
      ] },
      { label: "View", icon: "eye", items: [
        { label: "Zoom", icon: "zoom", items: this.zoomItems() },
        "sep",
        { label: "Background", icon: "contrast", items: this.backgroundItems() },
        { label: "Pixel grid", icon: "grid", kbd: `${mod}'`, checkbox: () => this.viewport.grid, run: () => this.toggleGrid() },
        { label: "Rulers", icon: "ruler", checkbox: () => this.viewport.showRulers, run: () => {
          this.viewport.showRulers = !this.viewport.showRulers;
          this.viewport.center();
          this.renderCoords();
        } },
        "sep",
        { label: PANELS_MENU_LABEL, icon: "panels", items: this.panelVisibilityItems("main") },
        // The same menu as the Screen button; a lone Zen mode row stays a row.
        this.fullscreenItems().length ? { label: SCREEN_MENU_LABEL, icon: "scan", items: this.screenItems() } : this.zenMenuItem(),
      ] },
      ...this.panelMenus(),
      { label: "Palette", icon: "palette", items: this.paletteMenuItems() },
      "sep",
      { label: "Help", icon: "help", description: build, items: [
        { label: build, icon: "wholePixels", actionIcon: "duplicate", description: "Copy version details", run: async () => {
          const hostDetails = this.opts.hostBuildDetails?.map((line) => line.trim()).filter(Boolean) ?? [];
          const lines = this.opts.hostBuildDetailsPosition === "before"
            ? [...hostDetails, pixifulVersionDetails]
            : [pixifulVersionDetails, ...hostDetails];
          try {
            await navigator.clipboard.writeText(lines.join("\n"));
            this.notify("Version details copied.");
          } catch {
            this.notify("Could not copy version details.", "error");
          }
        } },
        ...row(!/^(www\.)?pixiful\.app$/.test(location.hostname), { label: "Pixiful.app website", icon: "website", href: "https://pixiful.app/" }),
        { label: "Source code on GitHub", icon: "github", href: "https://github.com/Shilo/pixiful" },
        "sep",
        ...extra.filter((item) => item.section === "app"),
        "sep",
        { label: "Shortcuts and gestures", icon: "keyboard", kbd: "?", run: () => this.openShortcuts() },
        { label: "Report a problem", icon: "bug", href: "https://github.com/Shilo/pixiful/issues/new?template=problem-report.yml" },
      ] },
    ], undefined, "Main");
  }

  /**
   * Enter or exit full screen. Page full screen (Fullscreen API) can be left
   * from here; browser full screen (F11, ⌃⌘F) matches display-mode but cannot
   * be left by script, so the row names the key instead.
   */
  private fullscreenItems(): MenuItem[] {
    const host = this.hostChrome?.fullscreen;
    const mode = this.opts.fullscreen ?? "editor";
    if (mode === false) return [];
    const target = mode === "page" ? document.documentElement : this.root.host;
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
        else if (browser) this.notify(`Press ${key} to exit full screen.`);
        else {
          await target.requestFullscreen({ navigationUI: "hide" });
          lockEscape();
        }
      },
    }];
  }

  private panelVisibilityItems(source: "main" | "toolbar"): MenuItem[] {
    const defaultOn: MenuItem[] = [];
    const defaultOff: MenuItem[] = [];
    for (const panel of this.panels.values()) {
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
        run: () => this.togglePanel(id),
      });
    }
    return [...defaultOn, ...(defaultOn.length && defaultOff.length ? ["sep" as const] : []), ...defaultOff];
  }

  private panelMenus(): MenuItem[] {
    return [...this.panels.values()].flatMap((panel): MenuItem[] => {
      const { label, icon, menu } = panel.definition;
      if (!panel.available || !menu) return [];
      return [{ label, icon, items: menu() }];
    });
  }

  private panelVisible(id: string): boolean {
    return this.panels.get(id)?.enabled ?? false;
  }

  private togglePanel(id: string): void {
    const panel = this.panels.get(id);
    if (panel?.available) this.setPanelEnabled(id, !panel.enabled);
  }

  /** Host rows are refreshed each time the main menu opens. */
  private hostMenuItems(): Array<{ label: string; icon: IconName; run: () => void | Promise<void>; disabled?: boolean; section?: "app" }> {
    try {
      return (this.opts.documentMenuItems?.() ?? []).map((item) => ({ ...item, label: String(item.label), icon: item.icon ?? "more", run: () => item.run() }));
    } catch (err) {
      this.callHost(() => { throw err; });
      return [];
    }
  }

  private zoomItems(): MenuItem[] {
    const v = this.viewport;
    return [
      { label: "Zoom in", icon: "plus", kbd: "+", run: () => v.zoomStep(1) },
      { label: "Zoom out", icon: "minus", kbd: "−", run: () => v.zoomStep(-1) },
      "sep",
      { label: this.hostChrome?.fitLabel || "Fit", icon: "fit", kbd: "0", run: () => v.fit() },
      { label: "Fit to whole pixels", icon: "wholePixels", run: () => {
        v.fit("whole-pixels");
        if (v.getView().zoom < 1) this.notify("Whole pixels need more room. Showing the full artwork.");
        else this.announceZoom();
      } },
      { label: "Actual size (1×)", icon: "actualSize", kbd: "1", run: () => v.actualSize() },
    ];
  }

  private backgroundItems(): MenuItem[] {
    const mode = this.app.dataset.canvasBackdrop ?? "theme";
    return [
      { label: "Match theme", icon: "theme", checked: mode === "theme", run: () => this.setBackdrop("theme") },
      { label: "Light", icon: "sun", checked: mode === "light", run: () => this.setBackdrop("light") },
      { label: "Dark", icon: "moon", checked: mode === "dark", run: () => this.setBackdrop("dark") },
    ];
  }

  private paletteMenuItems(): MenuItem[] {
    const ed = this.editor;
    return [
        { label: "Load palette…", icon: "folder", disabled: !ed.doc.can("palette"), run: () => void this.loadPalette() },
        { label: "Save palette", icon: "download", run: () => {
          const filename = `${sanitizeFilename(this.title)}.hex`;
          downloadBlob(new Blob([paletteToHexText(ed.doc.palette)], { type: "text/plain" }), filename);
          this.notify(`Saved palette as ${filename}`);
        } },
        "sep",
        { label: "Replace with artwork colors", icon: "picker", disabled: !ed.doc.can("palette"), run: () => {
          const datas: Uint32Array[] = [];
          for (const l of ed.doc.layers) for (const f of ed.doc.frames) if (ed.doc.hasCel(l.id, f.id)) datas.push(ed.doc.cel(l.id, f.id).data);
          const colors = collectColors(datas, 256);
          if (colors.length) ed.doc.setPalette(colors, "Palette from image");
          else this.notify("The image has no colors yet.");
        } },
        { label: "Restore default palette", icon: "rotate", disabled: !ed.doc.can("palette"), run: () => ed.doc.setPalette(DEFAULT_PALETTE, "Reset palette") },
    ];
  }

  private colorsPinned = false;

  /**
   * The color popover: primary/secondary targets, the palette, and a picker.
   * It can be pinned open for palette work.
   */
  openColors(initial: "primary" | "secondary"): void {
    const ed = this.editor;
    let which = initial;
    const current = () => (which === "primary" ? ed.primary : ed.secondary);
    const set = (c: Color) => (which === "primary" ? ed.setPrimary(c) : ed.setSecondary(c));

    // Targets: primary / secondary
    const target = (w: "primary" | "secondary", label: string) =>
      h("button", {
        type: "button",
        class: "target checks",
        role: "radio",
        "data-which": w,
        "data-tip": tip(label, undefined, w === "primary" ? "The color you draw with" : "Right-click draws with this one"),
        onclick: () => {
          which = w;
          sync();
          picker.set(current());
        },
      });
    const tPrimary = target("primary", "Main color");
    const tSecondary = target("secondary", "Second color");
    const whichLabel = h("span", { class: "which" });
    const pin = h("button", {
      type: "button",
      class: "icon pin",
      html: icon("pin"),
      onclick: () => {
        this.colorsPinned = !this.colorsPinned;
        sync();
        this.repositionPopover?.(); // pinned, it steps aside so the drawing is clear
      },
    });
    const header = h(
      "div",
      { class: "targets", role: "radiogroup", "aria-label": "Color to edit" },
      tPrimary,
      tSecondary,
      whichLabel,
      h("span", { class: "grow" }),
      h("button", { type: "button", class: "icon", "aria-label": "Swap colors", "data-tip": tip("Swap the two colors", "X"), html: icon("swap"), onclick: () => ed.swapColors() }),
      pin,
      h("button", { type: "button", class: "sheet-done", onclick: () => {
        this.closePopover();
        this.els.well.focus();
      } }, "Done"),
    );

    // Palette: rebuilt only when the palette itself changes.
    const grid = h("div", { class: "swatches", role: "listbox", "aria-label": "Palette" });
    roving(grid, ".swatch");
    let paletteKey = "";
    const buildSwatches = () => {
      const focusedHex = (this.root.activeElement as HTMLElement | null)?.closest?.(".swatches") ? (this.root.activeElement as HTMLElement).dataset.hex : undefined;
      clear(grid);
      // Transparent: not a palette color but a way to erase with any drawing tool, most usefully
      // as the second color so right-click erases. Offered only where the eraser is allowed.
      if (ed.toolAllowed("eraser")) {
        const clearSwatch = h("button", {
          type: "button",
          class: "swatch checks clear",
          role: "option",
          "data-hex": toHex(TRANSPARENT),
          "aria-label": "Transparent",
          "aria-description": "Erases as you draw",
          "data-tip": tip("Transparent", undefined, "Erases as you draw. Right-click to make it the second color"),
          style: `--c:${toHex(TRANSPARENT)}`,
        });
        clearSwatch.addEventListener("click", () => set(TRANSPARENT));
        clearSwatch.addEventListener("contextmenu", (ev) => {
          ev.preventDefault();
          ed.setSecondary(TRANSPARENT);
        });
        grid.append(clearSwatch);
      }
      this.paintColors.forEach((c, i) => {
        const b = h("button", {
          type: "button",
          class: "swatch checks",
          role: "option",
          "data-hex": toHex(c),
          "aria-label": toHex(c),
          "data-tip": tip(toHex(c), undefined, ed.doc.can("palette") ? `${alt.replace("+", "")}-click removes it from the palette` : undefined),
          style: `--c:${toHex(c)}`,
        });
        b.addEventListener("click", (ev) => {
          if (ev.altKey) this.attempt(() => ed.doc.setPalette(ed.doc.palette.filter((_, j) => j !== i), "Remove color"));
          else set(c);
        });
        b.addEventListener("contextmenu", (ev) => {
          ev.preventDefault();
          ed.setSecondary(c);
        });
        grid.append(b);
      });
      if (focusedHex) (grid.querySelector(`[data-hex="${focusedHex}"]`) as HTMLElement | null)?.focus();
    };
    const add = h("button", {
      type: "button",
      hidden: !ed.doc.can("palette"), // never offer an action the policy refuses
      class: "swatch add",
      "aria-label": "Add this color to the palette",
      "data-tip": "Add this color to the palette",
      html: icon("plus"),
      onclick: () => {
        const c = current();
        if (c >>> 24 !== 0 && !ed.doc.palette.includes(c)) ed.doc.setPalette([...ed.doc.palette, c], "Add color");
      },
    });
    const fixedHostPalette = !!this.hostChrome?.timelineControls?.length && !ed.doc.can("palette");
    const paletteMenu = h("button", { type: "button", hidden: fixedHostPalette, "aria-label": "Palette actions", "aria-haspopup": "menu", html: icon("more") });
    this.bindPopoverButton(paletteMenu, () => this.menu(paletteMenu, [
      { label: "Back to Colors", icon: "chevronDown", panelBack: true, run: () => {} },
      ...this.paletteMenuItems(),
    ], "above", "Palette"));

    const picker = createColorPicker(current(), (c) => set(c));
    const scroller = h(
      "div",
      { class: "colors-body" },
      h("div", { class: "section-title" }, h("span", {}, "Palette"), h("span", { class: "title-actions" }, add, paletteMenu)),
      h("div", { class: "palette-row" }, grid),
      fixedHostPalette ? null : picker.el,
    );
    const zoom = dropdownButton({ class: "colors-zoom", "aria-haspopup": "menu" }, "Zoom");
    this.bindPopoverButton(zoom, () => this.menu(zoom, [
      { label: "Back to Colors", icon: "chevronDown", panelBack: true, run: () => {} },
      ...this.zoomItems(),
    ], "above", "Zoom"));
    const body = h("div", { class: "colors", role: "dialog", "aria-label": "Colors" }, zoom, header, scroller);

    /** Patches everything in place: no element the user is touching is ever replaced. */
    const sync = () => {
      const key = this.paintColors.join(",");
      if (key !== paletteKey) {
        paletteKey = key;
        buildSwatches();
      }
      tPrimary.style.setProperty("--c", toHex(ed.primary));
      tSecondary.style.setProperty("--c", toHex(ed.secondary));
      tPrimary.setAttribute("aria-label", `Main color ${colorName(ed.primary)}`);
      tSecondary.setAttribute("aria-label", `Second color ${colorName(ed.secondary)}`);
      tPrimary.setAttribute("aria-checked", String(which === "primary"));
      tSecondary.setAttribute("aria-checked", String(which === "secondary"));
      whichLabel.textContent = which === "primary" ? "Main color" : "Second color";
      add.disabled = current() >>> 24 === 0; // the empty color is not a palette color
      pin.setAttribute("aria-pressed", String(this.colorsPinned));
      pin.setAttribute("aria-label", "Pin colors");
      pin.dataset.tip = this.colorsPinned ? "Unpin colors" : tip("Pin colors", undefined, "Stays open while you draw");
      const cur = current();
      let tabbable = false;
      for (const b of grid.querySelectorAll<HTMLElement>(".swatch")) {
        const sel = b.dataset.hex === toHex(cur);
        b.setAttribute("aria-selected", String(sel));
        b.tabIndex = sel && !tabbable ? 0 : -1;
        if (sel) tabbable = true;
      }
      if (!tabbable && grid.firstElementChild) (grid.firstElementChild as HTMLElement).tabIndex = 0;
      picker.set(cur);
    };
    sync();
    this.colorsRefresh = () => {
      if (body.isConnected) sync();
    };
    // Above the palette bar (beside the rail when the well sits there, on short wide hosts).
    // Kept open, it steps aside into the matte so the drawing is clear.
    this.openPopover(this.els.well, body, () => (this.els.well.parentElement === this.els.rail ? "beside" : this.colorsPinned ? "aside" : "above"), () => this.colorsPinned);
  }

  /** Narrowest hosts: every tool in a popover above the single-tool dock. */
  private toggleToolsPopover(anchor: HTMLElement): void {
    this.togglePopover(anchor, () => this.openToolsPopover(anchor));
  }

  private openToolsPopover(anchor: HTMLElement): void {
    const box = h("div", { class: "tools-pop", role: "toolbar", "aria-label": "Tools" });
    for (const t of TOOLS.filter((x) => this.editor.toolAllowed(x.id))) {
      box.append(h("button", {
        type: "button",
        "aria-label": t.name,
        "aria-pressed": String(this.editor.hostTool === null && this.editor.tool === t.id),
        "data-tip": tip(t.name, t.key, t.about),
        html: icon(t.icon),
        onclick: () => {
          this.editor.setTool(t.id);
          this.closePopover();
          anchor.isConnected && this.els.rail.querySelector<HTMLElement>(`[data-tool="${t.id}"]`)?.focus();
        },
      }));
    }
    this.hostTools.forEach((t, i) => {
      const b = h("button", {
        type: "button",
        "aria-label": t.label,
        "aria-pressed": String(t.active()),
        "data-tip": hostTip(t),
        onclick: () => {
          this.callHost(() => t.select());
          this.closePopover();
          anchor.isConnected && this.els.rail.querySelector<HTMLElement>(`[data-host-tool="${i}"]`)?.focus();
        },
      });
      b.append(hostIcon(t.icon));
      box.append(b);
    });
    this.openPopover(anchor, box, "above");
  }

  /** Every option of the active tool, labeled, in a popover (More in the bar; Options on compact hosts). */
  private openOptionsPopover(anchor: HTMLElement): void {
    const box = h("div", { class: "options-pop", role: "dialog", "aria-label": "Tool options", tabindex: -1 });
    const native = h("div", { class: "native-options" });
    const controls = new HostChromeControls(h("div", { class: "host-options-full" }));
    const details = h("div", { class: "host-option-details" });
    box.append(native, controls.container, details);
    let nativeKey = "";
    const refresh = () => {
      const focused = this.root.activeElement;
      const previous = focused && box.contains(focused) ? popoverFocusables(box) : [];
      const index = previous.findIndex((item) => item === focused);
      const options = this.activeHostOptions;
      if (nativeKey !== this.lastOptionsKey) {
        nativeKey = this.lastOptionsKey;
        this.fillOptions(native, true, options ? this.editor.hostTool : null);
      }
      controls.update(anchor === this.els.toolOptionsTrigger ? [] : options?.controls);
      const lines = options?.details ?? [];
      while (details.children.length > lines.length) details.lastElementChild?.remove();
      lines.forEach((text, i) => {
        const line = details.children[i] ?? details.appendChild(h("p"));
        if (line.textContent !== text) line.textContent = text;
      });
      if (index < 0) return;
      const current = popoverFocusables(box);
      const same = current.find((item) => item === focused);
      if (same === this.root.activeElement) return;
      // Prefer the next surviving control, then the previous one. If the host
      // replaced the whole set, keep the same position where possible.
      const next = previous.slice(index + 1).find((item) => current.includes(item));
      const prior = previous.slice(0, index).findLast((item) => current.includes(item));
      const fallback = next ?? prior ?? current[Math.min(index, current.length - 1)] ?? box;
      if (same) same.focus({ preventScroll: true });
      else fallback.focus();
    };
    refresh();
    this.openPopover(anchor, box, () => {
      const view = this.app.getBoundingClientRect();
      if (this.activeHostOptions && view.width >= 640 && view.height <= 480) return "art-side";
      return anchor.getBoundingClientRect().top - view.top > view.height / 2 ? "above" : "below";
    });
    this.optionsPopRefresh = refresh;
    if (!box.contains(this.root.activeElement)) box.focus({ preventScroll: true });
  }

  private openFrameMenuLabels = "";

  private createPanelActions() {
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

  private animatePanelItems(overflowOnly = false): MenuItem[] {
    const ed = this.editor;
    const doc = ed.doc;
    const { previousFrame, nextFrame, onion, newFrame, duplicateFrame, deleteFrame } = this.panelActions;
    const groups: MenuItem[][] = [
      [
        ...(!overflowOnly ? [{
          label: ed.playing ? "Pause" : "Play", icon: ed.playing ? "pause" as const : "play" as const,
          disabled: !ed.playing && ed.playSequence().length < 2, run: () => this.togglePlay(),
        }] : []),
        ...previousFrame.items(overflowOnly), ...nextFrame.items(overflowOnly),
      ],
      onion.items(overflowOnly),
      [
        ...(!overflowOnly ? newFrame.items() : []), ...duplicateFrame.items(overflowOnly),
        ...(doc.can("timing") && (!overflowOnly || !this.els.frameDuration.getClientRects().length)
          ? [{ label: "Frame duration…", icon: "duration" as const, run: () => this.openDurationDialog() }] : []),
      ],
      doc.can("frames") ? [
        { label: "Move earlier", icon: "prev" as const, disabled: doc.frameIndex(ed.activeFrameId) <= 0, run: () => doc.moveFrame(ed.activeFrameId, doc.frameIndex(ed.activeFrameId) - 1) },
        { label: "Move later", icon: "next" as const, disabled: doc.frameIndex(ed.activeFrameId) >= doc.frames.length - 1, run: () => doc.moveFrame(ed.activeFrameId, doc.frameIndex(ed.activeFrameId) + 1) },
      ] : [],
      deleteFrame.items(overflowOnly),
    ];
    return groups.filter((group) => group.length).flatMap((group, index) => index ? ["sep" as const, ...group] : group);
  }

  private frameMenuItems(): MenuItem[] {
    return this.animatePanelItems(true);
  }

  private openFrameMenu(anchor: HTMLElement): void {
    const items = this.frameMenuItems();
    if (!items.length) return;
    this.openFrameMenuLabels = items.map((item) => typeof item === "string" ? item : "label" in item ? item.label : item.note).join("|");
    this.menu(anchor, items, "above");
  }

  private openOpacityDialog(): void {
    const doc = this.editor.doc;
    const l = doc.layer(this.editor.activeLayerId);
    if (!l) return;
    const v = String(Math.round(l.opacity * 100));
    const range = h("input", { type: "range", min: 0, max: 100, value: v, "aria-label": "Layer opacity" });
    const out = h("output", { class: "muted" }, `${v}%`);
    range.addEventListener("input", () => (out.textContent = `${range.value}%`));
    this.dialog("Layer opacity", h("div", { class: "row" }, h("span", {}, l.name), range, out), [
      { label: "Cancel", run: () => {} },
      { label: "Set", primary: true, run: () => this.setLayerOpacity(doc, l.id, range.value) },
    ]);
  }

  private openDurationDialog(): void {
    const f = this.editor.doc.frame(this.editor.activeFrameId);
    if (!f) return;
    const input = h("input", { type: "number", min: 10, max: 10000, step: 10, value: f.duration, "aria-label": "Duration in milliseconds" });
    this.dialog("Frame duration", h("div", { class: "row" }, h("span", {}, "Duration"), input, h("span", { class: "muted" }, "ms")), [
      { label: "Cancel", run: () => {} },
      { label: "Set", primary: true, run: () => this.setFrameDuration(f.id, input.value) },
    ]);
  }

  private setFrameDuration(id: string, value: string): void {
    const ms = Number(value);
    if (!Number.isFinite(ms) || ms < 10 || ms > 10000) throw new Error("Enter a duration from 10 to 10000 ms.");
    this.editor.doc.setFrameDuration(id, ms);
  }

  private layersPanelItems(overflowOnly = false): MenuItem[] {
    const ed = this.editor;
    const doc = ed.doc;
    const idx = doc.layerIndex(ed.activeLayerId);
    const structural = doc.can("layers");
    const editable = doc.can("layerProperties");
    const groups: MenuItem[][] = [
      [
        ...this.panelActions.newLayer.items(overflowOnly),
        ...(structural ? [{ label: "Duplicate layer", icon: "duplicate" as const, run: () => this.duplicateLayer() }] : []),
      ],
      [
        ...(this.canRenameLayers() ? [{ label: "Rename", icon: "pencil" as const, run: () => this.renameActiveLayerFromMenu() }] : []),
        ...(editable ? [{ label: "Opacity…", icon: "sliders" as const, run: () => this.openOpacityDialog() }] : []),
      ],
      editable ? [
        { label: "Draw only on existing pixels", icon: "lock", checkbox: () => !!ed.activeLayer.alphaLocked, closeOnSelect: true, run: () => {
          const l = ed.activeLayer;
          doc.updateLayer(l.id, { alphaLocked: !l.alphaLocked }, l.alphaLocked ? "Allow drawing on empty pixels" : "Draw only on existing pixels");
          this.announce(doc.layer(l.id)?.alphaLocked ? "Draw only on existing pixels is on" : "Draw only on existing pixels is off");
        } },
      ] : [],
      structural ? [
        { label: "Move up", icon: "up" as const, disabled: idx >= doc.layers.length - 1, run: () => doc.moveLayer(ed.activeLayerId, idx + 1) },
        { label: "Move down", icon: "down" as const, disabled: idx <= 0, run: () => doc.moveLayer(ed.activeLayerId, idx - 1) },
      ] : [],
      structural ? [
        { label: "Merge with layer below", icon: "merge" as const, disabled: idx <= 0, run: () => doc.mergeDown(ed.activeLayerId) },
        { label: "Delete layer", icon: "trash" as const, disabled: doc.layers.length <= 1, run: () => { doc.removeLayer(ed.activeLayerId); } },
      ] : [],
    ];
    return groups.filter((group) => group.length).flatMap((group, index) => index ? ["sep" as const, ...group] : group);
  }

  private openLayerMenu(anchor: HTMLElement): void {
    const items = this.layersPanelItems(true);
    if (items.length) this.menu(anchor, items);
  }

  private renameActiveLayerFromMenu(): void {
    const { doc, activeLayerId } = this.editor;
    if (!this.drawerOpen && !this.zenMode) this.setPanelEnabled(LAYERS_PANEL.id, true, false);
    // Panel layout runs in a microtask and may replace the visible drawer with a launcher.
    queueMicrotask(() => {
      if (this.destroyed || this.editor.doc !== doc || !this.canRenameLayers()) return;
      const layer = doc.layer(activeLayerId);
      if (!layer) return;
      const name = this.els.layerList.querySelector<HTMLElement>(".layer.selected .name");
      if (this.editor.activeLayerId === activeLayerId && name?.getClientRects().length && !this.zenConcealed(name)) {
        this.renameLayer(name, activeLayerId);
        return;
      }
      const input = h("input", { type: "text", value: layer.name, "aria-label": "Layer name", maxlength: 64 });
      this.dialog("Rename layer", input, [
        { label: "Cancel", run: () => {} },
        { label: "Rename", primary: true, run: () => {
          const value = input.value.trim();
          if (this.editor.doc !== doc || !this.canRenameLayers() || !doc.layer(activeLayerId)) return;
          if (value && value !== layer.name) doc.updateLayer(activeLayerId, { name: value }, "Rename layer");
        } },
      ]);
      input.focus({ preventScroll: true });
      input.select();
    });
  }

  // ================================================================== dialogs

  private dialog(title: string, body: HTMLElement, actions: Array<{ label: string; primary?: boolean; danger?: boolean; run: (event: MouseEvent) => boolean | void | Promise<boolean | void> }>,
    options?: { focus?: (dialog: HTMLDialogElement) => HTMLElement | null | undefined; busy?: () => boolean;
      pendingFocus?: () => HTMLElement; onEscape?: () => boolean; onClose?: () => void }): HTMLDialogElement {
    this.closePopover();
    const titleId = `pe-dlg-${++this.dialogCount}`;
    const d = h("dialog", { "aria-labelledby": titleId, "aria-modal": "true", tabindex: -1 });
    const form = h("form", { method: "dialog" });
    if (options) form.addEventListener("submit", (event) => event.preventDefault());
    // Host-local modal: the scrim and dialog live inside the editor, so an
    // embedded editor never covers or freezes the host page. Everything else
    // in the editor becomes inert while it is open.
    const scrim = h("div", { class: "scrim" }, d);
    // Safari does not focus buttons on click, so fall back to the last pressed control.
    const active = this.root.activeElement as HTMLElement | null;
    const invoker = active && active !== this.els.canvas ? active : (this.lastPressed ?? active);
    const madeInert: HTMLElement[] = [];
    for (const el of this.app.children) {
      if (el instanceof HTMLElement && !el.inert && el !== scrim && !el.classList.contains("sr-only")) {
        el.inert = true;
        madeInert.push(el);
      }
    }
    const err = h("div", { class: "error-text", role: "alert" });
    form.append(
      h("h2", { id: titleId }, title),
      h("div", { class: "body" }, body, err),
      h(
        "div",
        { class: "actions" },
        ...actions.map((a) =>
          h("button", {
            // Recovery sets its own focus. An implicit Enter submit would bypass the action button.
            type: a.primary && !options ? "submit" : "button",
            class: a.primary ? "primary" : a.danger ? "danger" : "btn",
            autofocus: a.primary && !options ? true : undefined,
            onclick: async (ev: Event) => {
              ev.preventDefault();
              const btn = ev.currentTarget as HTMLButtonElement;
              if (btn.dataset.busy || options?.busy?.() || btn.getAttribute("aria-disabled") === "true") return;
              err.textContent = "";
              btn.dataset.busy = "1";
              if (a.primary) {
                // No double submits while work is pending. Focus moves to Cancel first, so Escape
                // still reaches the dialog (a disabled focused button drops focus to <body>).
                if (this.root.activeElement === btn) (options?.pendingFocus?.() ?? d.querySelector<HTMLElement>(".actions button:not(.primary)") ?? d).focus();
                btn.disabled = true;
              }
              try {
                const keep = await a.run(ev as MouseEvent);
                if (keep !== false) closeNow();
              } catch (e) {
                // A cancelled dialog has nothing left to report.
                if (d.open && !(e instanceof DOMException && e.name === "AbortError")) err.textContent = e instanceof Error ? e.message : String(e);
              } finally {
                delete btn.dataset.busy;
                btn.disabled = false;
              }
            },
          }, a.label),
        ),
      ),
    );
    d.append(form);
    d.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Tab") {
        // Keep keyboard focus inside the dialog (the host page itself stays usable).
        const items = [...d.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])")]
          .filter((item) => item.getClientRects().length)
          .filter((item) => item instanceof HTMLInputElement && item.type === "radio"
            ? item.checked || !d.querySelector('input[type="radio"]:checked')
            : true);
        if (!items.length) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        const cur = this.root.activeElement;
        if (ev.shiftKey && (cur === first || !d.contains(cur))) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && (cur === last || !d.contains(cur))) {
          ev.preventDefault();
          first.focus();
        }
        return;
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        dismiss(false);
      }
    });
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      options?.onClose?.();
      this.transientDialogs.delete(dismiss);
      // Closing the dialog by any route (Cancel, Escape, teardown) cancels its pending work.
      this.exportAbort?.abort();
      scrim.remove();
      for (const el of madeInert) el.inert = false;
      // Return focus to whatever opened the dialog (or the canvas).
      const back = invoker && invoker.isConnected && !invoker.closest("[inert]") ? invoker : this.els.canvas;
      back.focus({ preventScroll: true });
    };
    // The close event arrives a task later. Settling at once means a key typed straight after
    // Escape reaches the editor instead of the dialog that just closed.
    const closeNow = () => {
      d.close();
      settle();
    };
    const dismiss = (force: boolean) => {
      if (force || (!options?.busy?.() && !options?.onEscape?.())) closeNow();
    };
    d.addEventListener("close", settle);
    this.app.append(scrim);
    this.describeTips(d);
    d.show();
    this.transientDialogs.add(dismiss);
    (options?.focus?.(d) ?? d.querySelector<HTMLElement>("[autofocus]"))?.focus({ preventScroll: true });
    d.scrollTop = 0;
    return d;
  }

  private openRecovery(provider: RecoveryProvider): void {
    const labels = {
      title: "Recover work…", recover: "Recover", cancel: "Cancel", discard: "Discard…",
      discardTitle: "Discard draft?", confirmDiscard: "Discard draft", discardWarning: "This draft will be permanently deleted.",
      empty: "There is no work to recover.", changed: "This recovery copy has changed. Choose a record again.",
      preview: "Artwork preview", previewUnavailable: "Preview unavailable",
      ...provider.labels,
    };
    const dialogTitle = labels.title.replace(/(?:…|\.\.\.)$/, "");
    const description = h("p", { class: "recovery-description" },
      typeof provider.description === "function" ? provider.description() : provider.description ?? "");
    const entries = h("fieldset", { class: "recovery-list", "aria-label": dialogTitle });
    const reasonId = `pe-recovery-reason-${this.dialogCount + 1}`;
    const reason = h("p", { class: "recovery-reason", id: reasonId, role: "status" });
    const confirmationId = `pe-recovery-confirm-${this.dialogCount + 1}`;
    const confirmation = h("div", { class: "recovery-confirmation", id: confirmationId, hidden: true });
    const hero = h("div", { class: "recovery-preview", hidden: true });
    const body = h("div", { class: "recovery-body" }, description, hero, entries, reason, confirmation);
    const previewAbort = new AbortController();
    const previewCache = new Map<string, Promise<{ url: string; width?: number; height?: number } | undefined>>();
    const previewUrls = new Set<string>();
    const picture = (id: string, large = false) => {
      const image = h("img", { class: "artwork-checker", alt: large ? labels.preview : "", decoding: "async", hidden: true });
      const frame = h("span", { class: "recovery-artwork", "aria-hidden": large ? undefined : "true" }, image);
      const fallback = h("span", { class: "recovery-preview-unavailable", hidden: true }, labels.previewUnavailable);
      if (large) frame.append(fallback);
      let pending = previewCache.get(id);
      if (!pending && provider.preview) {
        pending = Promise.resolve().then(() => provider.preview!(id, previewAbort.signal)).then((preview) => {
          if (!preview || previewAbort.signal.aborted) return;
          const blob = preview instanceof Blob ? { png: preview } : preview;
          const url = URL.createObjectURL(blob.png);
          previewUrls.add(url);
          return { ...blob, url };
        }).catch(() => undefined);
        previewCache.set(id, pending);
      }
      const showFallback = () => { image.hidden = true; fallback.hidden = false; };
      image.addEventListener("error", showFallback);
      void pending?.then((preview) => {
        if (previewAbort.signal.aborted) return;
        if (!preview) { showFallback(); return; }
        image.addEventListener("load", () => {
          const width = preview.width ?? image.naturalWidth;
          const height = preview.height ?? image.naturalHeight;
          image.style.setProperty("--pixiful-checker-size", artworkCheckerSize(width, height));
          image.style.setProperty("--pixiful-recovery-image-ratio", String(width / height));
          image.hidden = false;
        }, { once: true });
        image.src = preview.url;
      });
      return frame;
    };
    let selected: string | undefined;
    let previewed: string | undefined;
    let times: string[] = [];
    let calendarDay = "";
    let confirming = false;
    let busy = false;
    let refresh: number;
    let rendered: RecoveryEntry[] = [];
    let recoverButton: HTMLButtonElement;
    let discardButton: HTMLButtonElement | undefined;
    let confirmButton: HTMLButtonElement | undefined;
    let cancelButton: HTMLButtonElement;
    let discardOpener: MouseEvent | undefined;

    const selectedEntry = () => provider.list().find((entry) => entry.id === selected);
    const blocked = () => provider.blocked?.()
      ?? (this.editor.floating ? "Place or cancel the floating selection first." : undefined)
      ?? (this.hostSaveStatus === "saving" ? "Wait for the current save to finish." : undefined);
    const update = (records = provider.list()) => {
      const index = records.findIndex(({ id }) => id === selected);
      const record = records[index];
      const previewId = provider.preview && record?.hasPreview !== false ? record?.id : undefined;
      hero.hidden = !previewId;
      if (previewed !== previewId) {
        previewed = previewId;
        hero.replaceChildren(...(previewId ? [picture(previewId, true)] : []));
      }
      const unavailable = record?.unavailable ?? blocked();
      const discardBlocked = provider.discardBlocked?.();
      const message = !record ? (records.length ? labels.changed : labels.empty)
        : (record.unavailable ? undefined : unavailable) ?? discardBlocked ?? "";
      if (reason.textContent !== message) reason.textContent = message;
      reason.hidden = confirming && !discardBlocked;
      recoverButton.hidden = confirming;
      recoverButton.setAttribute("aria-disabled", String(!record || !!unavailable));
      recoverButton.setAttribute("aria-describedby", record?.unavailable ? `${reasonId}-${index}` : reasonId);
      if (discardButton) {
        discardButton.hidden = !record || confirming;
        discardButton.setAttribute("aria-disabled", String(!!discardBlocked));
        discardButton.setAttribute("aria-describedby", reasonId);
      }
      if (confirmButton) {
        confirmButton.hidden = !confirming;
        confirmButton.setAttribute("aria-disabled", String(!!discardBlocked));
        confirmButton.setAttribute("aria-describedby", discardBlocked ? `${confirmationId} ${reasonId}` : confirmationId);
      }
    };
    const render = (records = provider.list(), preselect = true) => {
      rendered = records.map((record) => ({ ...record }));
      const now = new Date();
      calendarDay = now.toDateString();
      times = recoveryTimes(records, provider.locale?.(), now);
      const thumbnails = provider.preview && records.length > 1 && records.some(({ hasPreview }) => hasPreview !== false);
      body.classList.toggle("recovery-multiple", !!thumbnails);
      for (const [id, pending] of previewCache) {
        if (records.some((record) => record.id === id)) continue;
        previewCache.delete(id);
        void pending.then((preview) => {
          if (preview && previewUrls.delete(preview.url)) URL.revokeObjectURL(preview.url);
        });
      }
      selected = records.find((entry) => entry.id === selected)?.id
        ?? (preselect ? records.find((entry) => !entry.unavailable)?.id ?? records[0]?.id : undefined);
      entries.replaceChildren(...records.map((entry, index) => h("label", { class: "recovery-entry" },
        h("input", { type: "radio", name: "recovery-entry", value: entry.id, checked: entry.id === selected, onchange: () => {
          selected = entry.id;
          const error = body.closest("dialog")?.querySelector(".error-text");
          if (error) error.textContent = "";
          update();
        } }),
        thumbnails ? entry.hasPreview === false ? h("span", { class: "recovery-artwork", "aria-hidden": "true" }) : picture(entry.id) : null,
        h("span", { class: "recovery-entry-copy" },
          h("span", { class: "recovery-entry-title" }, entry.title || times[index] || "Untitled"),
          h("span", { class: "recovery-entry-details" }, [entry.title && times[index], entry.details].filter(Boolean).join(" · ")),
          entry.unavailable ? h("span", { class: "recovery-entry-details", id: `${reasonId}-${index}` }, entry.unavailable) : null),
      )));
    };
    const confirm = (active: boolean) => {
      confirming = active;
      heading.textContent = active ? labels.discardTitle : dialogTitle;
      confirmation.hidden = !active;
      description.hidden = active;
      entries.hidden = active;
      if (active) cancelButton.setAttribute("aria-describedby", confirmationId);
      else cancelButton.removeAttribute("aria-describedby");
      update();
      if (active) cancelButton.focus();
      else (entries.querySelector<HTMLInputElement>("input:checked") ?? cancelButton).focus();
    };
    const act = async (action: (id: string) => Promise<void>, id: string) => {
      busy = true;
      entries.disabled = true;
      try {
        try {
          await action(id);
        } finally {
          busy = false;
          entries.disabled = false;
        }
      } catch (error) {
        render(provider.list(), false);
        confirm(false);
        throw error;
      }
    };

    render();
    const d = this.dialog(dialogTitle, body, [
      ...(provider.discard ? [{ label: labels.discard, danger: true, run: (event: MouseEvent) => {
        if (provider.discardBlocked?.()) return false;
        const record = selectedEntry();
        if (!record) throw new Error(labels.changed);
        discardOpener = event;
        confirmation.replaceChildren(h("strong", {}, record.title || times[rendered.findIndex(({ id }) => record.id === id)] || "Untitled"),
          ...(record.details ? [h("span", { class: "recovery-entry-details" }, record.details)] : []),
          h("p", {}, labels.discardWarning));
        confirm(true);
        return false;
      } }] : []),
      { label: labels.cancel, run: () => {
        if (!confirming) return;
        confirm(false);
        return false;
      } },
      { label: labels.recover, primary: true, run: async () => {
        const record = selectedEntry();
        if (!record) throw new Error(labels.changed);
        if (record.unavailable || blocked()) {
          update();
          return false;
        }
        await act(provider.recover, record.id);
      } },
      ...(provider.discard ? [{ label: labels.confirmDiscard, danger: true, run: async (event: MouseEvent) => {
        // A second click from the opening gesture must not commit the discard.
        if (event.detail > 1 || (event.detail > 0 && discardOpener && event.timeStamp - discardOpener.timeStamp < 500 &&
            Math.hypot(event.clientX - discardOpener.clientX, event.clientY - discardOpener.clientY) < 12)) return false;
        if (provider.discardBlocked?.()) return false;
        const record = selectedEntry();
        if (!record) {
          render(provider.list(), false);
          confirm(false);
          throw new Error(labels.changed);
        }
        await act(provider.discard!, record.id);
        render();
        confirm(false);
        return false;
      } }] : []),
    ], {
      focus: () => entries.querySelector<HTMLInputElement>("input:checked") ?? undefined,
      busy: () => busy,
      pendingFocus: () => cancelButton,
      onEscape: () => {
        if (confirming) confirm(false);
        else return false;
        return true;
      },
      onClose: () => {
        clearInterval(refresh);
        previewAbort.abort();
        for (const url of previewUrls) URL.revokeObjectURL(url);
      },
    });
    d.classList.add("recovery-dialog");
    const heading = d.querySelector("h2")!;
    const buttons = [...d.querySelectorAll<HTMLButtonElement>(".actions button")];
    if (provider.discard) confirmButton = buttons.pop();
    recoverButton = buttons.pop()!;
    cancelButton = buttons.pop()!;
    discardButton = buttons.pop();
    update();
    const acknowledge = (records: readonly RecoveryEntry[]) => {
      const seen = records.filter((entry) => entry.attention && !entry.unavailable).map((entry) => entry.id);
      if (!seen.length || !provider.acknowledge) return;
      provider.acknowledge(seen);
      this.refreshRecoveryAttention();
    };
    acknowledge(rendered);
    // A host operation can finish even while this editor-local dialog is open.
    refresh = window.setInterval(() => {
      if (busy) return;
      if (confirming) { update(); return; }
      const records = provider.list();
      if (new Date().toDateString() !== calendarDay || records.length !== rendered.length || records.some((entry, i) => {
        const old = rendered[i];
        return entry.id !== old?.id || entry.title !== old.title || entry.details !== old.details ||
          entry.unavailable !== old.unavailable || entry.savedAt !== old.savedAt || entry.hasPreview !== old.hasPreview;
      })) {
        const focusedRow = this.root.activeElement;
        render(records, false);
        if (focusedRow instanceof HTMLInputElement) {
          const inputs = [...entries.querySelectorAll<HTMLInputElement>("input")];
          (inputs.find(({ value }) => value === focusedRow.value) ?? inputs[0] ?? cancelButton).focus();
        }
      }
      update(records);
      acknowledge(records);
    }, 250);
  }

  private async confirmDiscard(): Promise<boolean> {
    if (!this.editor.dirty) return true;
    return new Promise((resolve) => {
      let answered = false;
      const d = this.dialog("Discard unsaved changes?", h("p", { style: "margin:0;color:var(--pixiful-label-2)" }, `“${this.title}” has changes that are not saved.`), [
        { label: "Keep editing", run: () => { answered = true; resolve(false); } },
        { label: "Discard", danger: true, run: () => { answered = true; resolve(true); } },
      ]);
      d.addEventListener("close", () => { if (!answered) resolve(false); });
    });
  }

  private sizeFields(w: number, hgt: number) {
    const wi = h("input", { type: "number", min: 1, max: 4096, value: w, "aria-label": "Width in pixels", required: true });
    const hi = h("input", { type: "number", min: 1, max: 4096, value: hgt, "aria-label": "Height in pixels", required: true });
    const read = () => {
      const W = Number(wi.value);
      const H = Number(hi.value);
      if (!Number.isInteger(W) || !Number.isInteger(H) || W < 1 || H < 1 || W > 4096 || H > 4096) {
        throw new Error("Width and height must be whole numbers from 1 to 4096.");
      }
      return [W, H] as const;
    };
    return { wi, hi, read };
  }

  openNewDialog(): void {
    if (!this.allowed("replaceDocument")) return;
    const doc = this.editor.doc;
    const f = this.sizeFields(doc.width, doc.height);
    const presets = h("div", { class: "presets" }, ...SIZE_PRESETS.map((n) => h("button", { type: "button", "data-n": n, "aria-pressed": "false", onclick: () => { f.wi.value = String(n); f.hi.value = String(n); syncPresets(); } }, `${n} × ${n}`)));
    // The preset matching the fields reads as selected.
    const syncPresets = () => {
      for (const b of presets.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(f.wi.value === b.dataset.n && f.hi.value === b.dataset.n));
    };
    f.wi.addEventListener("input", syncPresets);
    f.hi.addEventListener("input", syncPresets);
    queueMicrotask(syncPresets);
    const bgSel = h("select", { "aria-label": "Background" }, h("option", { value: "transparent" }, "Transparent"), h("option", { value: "white" }, "White"), h("option", { value: "secondary" }, "Second color"));
    this.dialog(
      "New drawing",
      h("div", { style: "display:grid;gap:10px" },
        h("div", { class: "row" }, h("span", {}, "Size"), f.wi, h("span", {}, "×"), f.hi, h("span", { style: "color:var(--pixiful-label-2)" }, "px")),
        presets,
        h("div", { class: "row" }, h("span", {}, "Background"), selectBox(bgSel))),
      [
        { label: "Cancel", run: () => {} },
        { label: "Create", primary: true, run: async () => {
          const [W, H] = f.read();
          if (!(await this.confirmDiscard())) return false;
          const bg = bgSel.value === "white" ? 0xffffffff : bgSel.value === "secondary" ? this.editor.secondary : undefined;
          this.newDocument(W, H, bg);
        } },
      ],
    );
  }

  private openRenameDialog(): void {
    const input = h("input", { type: "text", value: this.title, "aria-label": "Name", maxlength: 80, style: "width:100%" });
    this.dialog("Rename drawing", h("div", {},
      input,
      h("p", { class: "muted" }, "This changes the name in Pixiful. Any existing file keeps its filename."),
    ), [
      { label: "Cancel", run: () => {} },
      { label: "Rename", primary: true, run: () => {
        const v = input.value.trim();
        if (!v) throw new Error("Give your drawing a name.");
        this.title = v;
        this.queueRender();
        this.opts.onChange?.();
      } },
    ]);
    queueMicrotask(() => input.select());
  }

  openResizeDialog(): void {
    if (!this.allowed("canvasSize")) return;
    const doc = this.editor.doc;
    const f = this.sizeFields(doc.width, doc.height);
    let anchor: Anchor = "c";
    const anchors: Anchor[] = ["nw", "n", "ne", "w", "c", "e", "sw", "s", "se"];
    const grid = h("div", { class: "anchor-grid", role: "radiogroup", "aria-label": "Anchor" });
    const paint = () => grid.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.a === anchor)));
    const names: Record<Anchor, string> = { nw: "Top left", n: "Top", ne: "Top right", w: "Left", c: "Center", e: "Right", sw: "Bottom left", s: "Bottom", se: "Bottom right" };
    for (const a of anchors) grid.append(h("button", { type: "button", role: "radio", "data-a": a, "aria-label": names[a], "data-tip": names[a], onclick: () => { anchor = a; paint(); } }));
    paint();
    this.dialog(
      "Canvas size",
      h("div", { style: "display:grid;gap:10px" },
        h("div", { class: "row" }, h("span", {}, "Size"), f.wi, h("span", {}, "×"), f.hi),
        h("div", { class: "row" }, h("span", {}, "Keep art at"), grid),
        h("p", { style: "margin:0;color:var(--pixiful-label-2)" }, "Adds or trims space around your drawing. Your pixels stay the same size.")),
      [
        { label: "Cancel", run: () => {} },
        { label: "Apply", primary: true, run: () => {
          const [W, H] = f.read();
          this.editor.commitFloating();
          this.editor.doc.resize(W, H, anchor);
          this.viewport.fit();
        } },
      ],
    );
  }

  private get canOpenExport(): boolean {
    return !!this.opts.imageDownload || this.editor.doc.can("export");
  }

  private openHostImageDownload(provider: NonNullable<PixelEditorOptions["imageDownload"]>): void {
    if (this.cancelHostImageDownload) return;
    const controller = new AbortController();
    const status = h("p", { class: "muted", role: "status" }, "Preparing image…");
    const preview = h("img", { class: "export-preview artwork-checker", alt: "Image to download", hidden: true });
    const scope = h("p", { hidden: true });
    const details = h("p", { class: "muted", hidden: true });
    const name = h("input", { type: "text", "aria-label": "File name" });
    const suffix = h("span", { class: "muted" });
    const nameRow = h("label", { class: "row host-image-name", hidden: true }, h("span", {}, "Name"), name, suffix);
    let url: string | undefined;
    let file: { blob: Blob; extension: string } | undefined;
    const dialog = this.dialog("Export",
      h("div", { class: "host-image-export" },
        scope, h("div", { class: "export-stage" }, status, preview), details, nameRow),
      [
        { label: "Cancel", run: () => {} },
        { label: "Download", primary: true, run: () => {
          if (!file || controller.signal.aborted) return false;
          downloadBlob(file.blob, `${imageDownloadBasename(name.value, file.extension)}.${file.extension}`);
        } },
      ], {
        focus: (dialog) => dialog.querySelector<HTMLElement>(".actions button"),
        onClose: () => {
          this.cancelHostImageDownload = null;
          controller.abort();
          if (url) URL.revokeObjectURL(url);
        },
      });
    const download = dialog.querySelector<HTMLButtonElement>(".actions .primary")!;
    download.disabled = true;
    this.cancelHostImageDownload = () => {
      controller.abort();
      dialog.close();
    };

    void (async () => {
      try {
        const { blob, filename, label } = await provider.prepare(controller.signal);
        if (controller.signal.aborted || !dialog.open) return;
        const format = imageDownloadFormats.get(blob.type);
        if (!format) throw new Error("Unsupported image format");
        url = URL.createObjectURL(blob);
        preview.src = url;
        await preview.decode();
        if (controller.signal.aborted || !dialog.open) return;
        const { naturalWidth: width, naturalHeight: height } = preview;
        const long = Math.max(width, height);
        const scale = long <= 168 ? Math.floor(168 / long) : 168 / long;
        preview.style.setProperty("--host-image-preview-width", `${Math.max(1, Math.round(width * scale))}px`);
        preview.style.setProperty("--host-image-preview-ratio", String(width / height));
        preview.style.setProperty("--pixiful-checker-size", artworkCheckerSize(width, height));
        file = { blob, extension: format.extension };
        name.value = imageDownloadBasename(filename.trim().replace(format.suffix, ""), format.extension);
        suffix.textContent = `.${format.extension}`;
        details.textContent = `${format.label} · ${width} × ${height} px`;
        scope.textContent = label ?? "";
        scope.hidden = !label;
        status.hidden = true;
        preview.hidden = false;
        details.hidden = false;
        nameRow.hidden = false;
        download.disabled = false;
      } catch {
        if (controller.signal.aborted || !dialog.open) return;
        if (url) URL.revokeObjectURL(url);
        url = undefined;
        status.textContent = "Could not prepare the image. Close Export and try again.";
      }
    })();
  }

  openExportDialog(): void {
    if (this.opts.imageDownload) return this.openHostImageDownload(this.opts.imageDownload);
    if (!this.allowed("export")) return;
    const doc = this.editor.doc;
    const multi = doc.frames.length > 1;
    const fmt = h("select", { "aria-label": "Format" },
      h("option", { value: "png" }, multi ? "Picture of this frame (PNG)" : "Picture (PNG)"),
      multi ? h("option", { value: "gif" }, "Animation (GIF)") : null,
      multi ? h("option", { value: "spritesheet" }, "All frames on one sheet (PNG)") : null,
      // Host documents belong to the host's own format.
      doc.host ? null : h("option", { value: "aseprite" }, "Aseprite sprite (.aseprite)"),
    );
    const choices = fmt.options.length > 1;
    // An Aseprite file keeps the sprite at its own size, with every layer and frame.
    const isAse = () => fmt.value === "aseprite";
    if (multi) fmt.value = "gif";
    // Scale: 1x, 2x, 4x, 8x or Custom (a number field appears only for Custom).
    // The first export starts at a size that looks sharp when opened elsewhere, not at a tiny 1× image.
    const startScale = (f: string) => this.exportScale[f] ?? defaultExportScale(doc, f as "png" | "gif" | "spritesheet");
    const scale = { value: String(startScale(fmt.value)), max: "64" };
    let actionBtns: HTMLButtonElement[] = [];
    const scaleNum = h("input", { type: "number", min: 1, max: 64, value: scale.value, "aria-label": "Custom scale", style: "width:64px", hidden: true });
    let custom = ![1, 2, 4, 8].includes(Number(scale.value));
    const name = h("input", { type: "text", value: sanitizeFilename(this.title), "aria-label": "File name", style: "flex:1" });
    const info = h("output", { class: "muted" });
    const presets = h("div", { class: "seg", role: "radiogroup", "aria-label": "Scale" });
    const sizeRow = h("div", { class: "row" }, h("span", {}, "Size"), presets, scaleNum);
    const infoRow = h("div", { class: "row" }, h("span", {}, ""), info);
    const upd = () => {
      sizeRow.hidden = infoRow.hidden = isAse();
      if (isAse()) {
        for (const b of actionBtns) b.disabled = false;
        return;
      }
      // Never offer a scale the browser could not allocate.
      const max = Math.max(1, Math.min(64, maxExportScale(doc, fmt.value as "png" | "gif" | "spritesheet")));
      scale.max = scaleNum.max = String(max);
      const typed = Number(scale.value);
      if (typed > max) scale.value = String(max);
      const s = Number(scale.value);
      // A clamped preset becomes the Custom value, so one control always shows the real scale.
      if (!custom && ![1, 2, 4, 8].includes(s)) custom = true;
      const over = custom && this.root.activeElement === scaleNum && Number(scaleNum.value) > max;
      if (this.root.activeElement !== scaleNum) scaleNum.value = String(s);
      scaleNum.setAttribute("aria-invalid", String(over));
      // While the typed value is out of range, nothing exports a different size.
      for (const b of actionBtns) b.disabled = over;
      scaleNum.hidden = !custom;
      for (const b of presets.querySelectorAll<HTMLButtonElement>("button[data-s]")) {
        if (b.dataset.s !== "custom") b.disabled = Number(b.dataset.s) > max;
      }
      this.exportScale[fmt.value] = s;
      const sheet = fmt.value === "spritesheet";
      const cols = sheet ? sheetColumns(doc) : 1;
      const rows = sheet ? Math.ceil(doc.frames.length / cols) : 1;
      info.textContent = maxExportScale(doc, fmt.value as "png" | "gif" | "spritesheet") < 1
        ? "Too large to export as one image"
        : `${doc.width * s * cols} × ${doc.height * s * rows} px${s > 1 ? " · pixels stay sharp" : ""}${sheet && rows > 1 ? ` · ${cols} × ${rows} frames` : ""}${over ? ` · up to ${max}× for this image` : ""}`;
      for (const b of presets.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-checked", String(b.dataset.s === "custom" ? custom : !custom && Number(b.dataset.s) === s));
    };
    for (const n of [1, 2, 4, 8]) presets.append(h("button", { type: "button", role: "radio", "data-s": n, onclick: () => { custom = false; scale.value = String(n); upd(); } }, `${n}×`));
    presets.append(h("button", { type: "button", role: "radio", "data-s": "custom", onclick: () => { custom = true; upd(); scaleNum.focus(); scaleNum.select(); } }, "Custom"));
    scaleNum.addEventListener("input", () => {
      const v = Math.round(Number(scaleNum.value));
      if (v >= 1) {
        scale.value = String(v);
        upd();
      }
    });
    // Leaving the field writes the clamped value back.
    scaleNum.addEventListener("blur", () => queueMicrotask(upd));
    fmt.addEventListener("change", () => {
      if (isAse()) return upd();
      scale.value = String(startScale(fmt.value));
      custom = ![1, 2, 4, 8].includes(Number(scale.value));
      upd();
    });
    upd();
    // What will be saved, shown large: this frame, the animation playing, or the whole sheet.
    const preview = h("canvas", { class: "export-preview artwork-checker", width: doc.width, height: doc.height, "aria-hidden": "true" });
    let previewTimer = 0;
    const cell = checkerStep(doc.width, doc.height);
    const show = (buf: ReturnType<typeof flattenFrame>) => {
      paintArtworkPreview(preview, new ImageData(buf.bytes(), buf.width, buf.height), buf.width, buf.height, cell);
      // Whole-number enlargement up to about 168 px, so preview pixels are all the same size.
      const long = Math.max(buf.width, buf.height);
      const k = long <= 168 ? Math.floor(168 / long) : 168 / long;
      preview.style.width = `${Math.max(1, Math.round(buf.width * k))}px`;
      preview.style.aspectRatio = `${buf.width} / ${buf.height}`;
    };
    const paintPreview = () => {
      clearTimeout(previewTimer);
      const format = (isAse() ? (multi ? "gif" : "png") : fmt.value) as "png" | "gif" | "spritesheet";
      if (maxExportScale(doc, format) < 1) return;
      if (format === "spritesheet") return show(spritesheet(doc, { scale: 1 }).image);
      if (format === "gif" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        let i = 0;
        const step = () => {
          const f = doc.frames[i++ % doc.frames.length]!;
          show(flattenFrame(doc, f.id, 1));
          previewTimer = window.setTimeout(step, f.duration);
        };
        return step();
      }
      show(flattenFrame(doc, format === "gif" ? doc.frames[0]!.id : this.editor.activeFrameId, 1));
    };
    paintPreview();
    fmt.addEventListener("change", paintPreview);
    const exportDialog = this.dialog(
      "Export",
      h("div", { style: "display:grid;gap:10px" },
        h("div", { class: "export-stage" }, preview),
        choices ? h("div", { class: "row" }, h("span", {}, "Save as"), selectBox(fmt)) : null,
        sizeRow,
        infoRow,
        h("div", { class: "row" }, h("span", {}, "Name"), name)),
      [
        { label: "Cancel", run: () => {} },
        { label: multi ? "Copy this frame" : "Copy image", run: async () => {
          const ok = await copyImageToClipboard(flattenFrame(doc, this.editor.activeFrameId, Number(scale.value)));
          this.notify(ok ? "Image copied" : "Could not copy the image. Use Download.", ok ? "info" : "error");
        } },
        { label: "Download", primary: true, run: async () => {
          if (isAse()) {
            const blob = await this.exportImage({ format: "aseprite" });
            return downloadBlob(blob, `${sanitizeFilename(name.value)}${ASEPRITE_EXTENSION}`);
          }
          const format = fmt.value as "png" | "gif" | "spritesheet";
          const controller = new AbortController();
          this.exportAbort = controller;
          const slow = setTimeout(() => this.notify(`Encoding ${format === "gif" ? "GIF" : "image"}…`), 250);
          let blob: Blob;
          try {
            blob = await this.exportImage({ format, scale: Number(scale.value), signal: controller.signal });
          } finally {
            clearTimeout(slow);
            this.exportAbort = null;
          }
          controller.signal.throwIfAborted();
          const ext = format === "gif" ? "gif" : "png";
          downloadBlob(blob, `${sanitizeFilename(name.value)}${format === "spritesheet" ? "-sheet" : ""}.${ext}`);
        } },
      ],
    );
    exportDialog.addEventListener("close", () => clearTimeout(previewTimer));
    actionBtns = [...exportDialog.querySelectorAll<HTMLButtonElement>(".actions button")].slice(1);
  }

  openShortcuts(): void {
    const ed = this.editor;
    const doc = ed.doc;
    const row = (visible: boolean, label: string, keys: string): Array<[string, string]> => visible ? [[label, keys]] : [];
    const rows: Array<[string, Array<[string, string]>]> = [
      ["Touch", [["Zoom", "Pinch"], ["Move the view", "Two-finger drag"], ["Undo", "Two-finger tap"], ["Redo", "Three-finger tap"], ...row(this.app.dataset.chrome !== "none", "Zen mode", "Four-finger tap"), ["Cancel a stroke", "Add a second finger"], ["Pen", "Draws; your palm is ignored"]]],
      ["Tools", [
        ...TOOLS.filter(({ id }) => ed.toolAllowed(id)).map(({ name, key }): [string, string] => [name, key]),
        ...this.hostTools.flatMap(({ label, key }) => row(!!key, label, key ?? "")),
        ["Move the view (hold)", "Space"], ["Pick a color (hold)", alt.replace("+", "")],
      ]],
      ["Drawing", [["Undo", `${mod}Z`], ["Redo", `${mod}${shift}Z`], ["Brush size", "[ ]"], ["Swap the two colors", "X"], ["Draw with the second color", "Right-click"], ...row(ed.toolAllowed("shape"), "Straight or square shape", `${shift.replace("+", "")} drag`), ["Mirror left–right", `${shift}S`], ["Draw with the keyboard", "Arrows, then Enter"]]],
      ["Selection", ed.toolAllowed("select") ? [["Select all", `${mod}A`], ["Deselect", `${mod}D`], ["Select everything else", `${shift}I`], ["Copy / cut / paste", `${mod}C / X / V`], ["Nudge", "Arrows (Shift ×8)"], ["Place / cancel", "Enter / Esc"], ["Erase selection", "Delete"]] : []],
      ["View", [["Zoom", "+ / − / wheel / pinch"], ["Fit to window", "0 / double middle-click"], ["Actual size", "1"], ["Pixel grid", `${mod}'`], ...row(this.fullscreenItems().length > 0, "Full screen", isMac ? "⌃⌘F" : "F11"), ...row(this.app.dataset.chrome !== "none", "Zen mode", "F")]],
      ["Layers and frames", [
        ...row(doc.can("layers"), "New layer", `${shift}N`),
        ...row(doc.can("frames"), "New frame", `${alt}N`),
        ...row(doc.can("frames"), "Duplicate frame", `${shift}${alt}N`),
        ...row(this.timelineAvailable, "Previous / next frame", ", / ."),
        ...row(this.timelineAvailable, "Play / pause", "Enter"),
        ...row(this.timelineAvailable && !this.viewport.hasDisplay, "Onion skin", "O"),
      ]],
      ["File", [
        ...row(doc.can("replaceDocument"), "New", `${mod}${alt}N`),
        ...row(doc.can("replaceDocument"), "Open", `${mod}O`),
        ["Save", `${mod}S`],
        ...row(this.canOpenExport, "Export", `${mod}${shift}E`),
      ]],
    ];
    const coarse = matchMedia("(any-pointer: coarse)").matches;
    const sheet = h("div", { class: "sheet" });
    for (const [group, items] of rows) {
      if (!items.length || (group === "Touch" && !coarse)) continue;
      sheet.append(h("section", {}, h("h3", {}, group), ...items.map(([a, b]) => h("div", {}, h("span", {}, a), h("kbd", {}, b)))));
    }
    const d = this.dialog("Shortcuts and gestures", sheet, [{ label: "Done", primary: true, run: () => {} }]);
    d.classList.add("wide");
    d.scrollTop = 0;
  }

  // ================================================================== file operations

  newDocument(width: number, height: number, background?: Color): void {
    this.editor.doc.requireCapability("replaceDocument");
    this.openGeneration++;
    const doc = new PixelDocument({ width, height, palette: this.editor.doc.palette, background, history: this.historyOptions });
    this.title = "Untitled";
    this.setPanelEnabled(ANIMATE_PANEL.id, false, false);
    this.framesDismissed = false;
    this.editor.setDocument(doc);
  }

  async openFromPicker(): Promise<void> {
    if (!this.allowed("replaceDocument")) return; // checked before the file chooser opens
    const file = await pickFile(`image/png,image/gif,image/jpeg,image/webp,${PROJECT_EXTENSION},application/json,.json,${ASEPRITE_ACCEPT}`);
    if (file) await this.openFile(file);
  }

  async openFile(file: File): Promise<void> {
    if (!this.editor.doc.can("replaceDocument")) {
      try {
        this.editor.doc.requireCapability("replaceDocument");
      } catch {
        /* shown as a notice through the refusal event */
      }
      return;
    }
    if (!(await this.confirmDiscard())) return;
    try {
      await this.open(file);
      this.title = file.name.replace(/\.(pxproj|json|png|gif|jpe?g|webp|aseprite|ase)$/i, "") || "Untitled";
      this.queueRender();
    } catch (e) {
      this.notify(e instanceof Error ? e.message : "This file could not be opened.", "error");
    }
  }

  /** Opens an image or project; replaces the current document. */
  private openGeneration = 0;

  get historyOptions() {
    return { maxBytes: (this.opts.historyLimitMB ?? 128) * 1024 * 1024 };
  }

  /**
   * Opens an image or project; replaces the current document. When opens
   * overlap, only the most recent request is applied.
   */
  async open(source: ImageSource | { project: unknown }): Promise<void> {
    this.editor.doc.requireCapability("replaceDocument");
    const gen = ++this.openGeneration;
    const apply = (doc: PixelDocument) => {
      if (gen !== this.openGeneration) return; // superseded by a newer open or a host load
      this.editor.doc.requireCapability("replaceDocument"); // the policy may have changed while loading
      this.setDoc(doc);
    };
    const history = this.historyOptions;
    if (source && typeof source === "object" && "project" in source) {
      const p = source.project;
      apply(await deserializeProject(typeof p === "string" ? p : p instanceof Blob ? await p.text() : (p as never), { history }));
      return;
    }
    if (source instanceof Blob && (source.type === "application/json" || (source instanceof File && /\.(pxproj|json)$/i.test(source.name)))) {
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
      if (gen !== this.openGeneration) return;
      apply(await openAseprite(bytes, { history }));
      return;
    }
    const buf = await decodeImage(source as ImageSource);
    if (gen !== this.openGeneration) return;
    const doc = new PixelDocument({ width: buf.width, height: buf.height, palette: this.editor.doc.palette, history });
    doc.layers[0]!.name = "Image";
    doc.cel(doc.layers[0]!.id, doc.frames[0]!.id).data.set(buf.data);
    apply(doc);
  }

  /** Re-attaches a document kept across an element disconnect. */
  adoptDocument(doc: PixelDocument, title: string): void {
    this.openGeneration++; // any open still loading must not replace this document
    this.title = title;
    this.setDoc(doc);
  }

  private setDoc(doc: PixelDocument): void {
    this.setPanelEnabled(ANIMATE_PANEL.id, false, false);
    this.framesDismissed = false;
    this.editor.setDocument(doc);
  }

  async loadPalette(): Promise<void> {
    if (!this.allowed("palette")) return; // checked before the file chooser opens
    const file = await pickFile(".hex,.gpl,.txt,text/plain");
    if (!file) return;
    const colors = parsePaletteText(await file.text());
    if (!colors.length) return this.notify("That file has no colors we can read. Try a .hex or .gpl palette file.", "error");
    this.editor.doc.setPalette(colors, "Load palette");
    this.notify(`Loaded ${colors.length} colors`);
  }

  async exportImage(opts: ExportOptions = {}, source?: PixelDocument, frameId?: string): Promise<Blob> {
    // Reads what is shown (including a floating paste) without placing it.
    const doc = source ?? this.editor.doc;
    // Validate before allocating anything.
    const format = opts.format ?? "png";
    if (format === "aseprite") {
      if ((opts.scale ?? 1) !== 1 || opts.frame !== undefined || opts.columns !== undefined) throw new RangeError("An Aseprite file keeps every frame at its own size: scale, frame and columns do not apply.");
      // A frozen copy: encoding awaits compression while the user may keep drawing.
      return saveAseprite(source ?? doc.snapshot({ committed: true }));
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
    const frame = opts.frame !== undefined ? doc.frames[opts.frame] : doc.frame(frameId ?? this.editor.activeFrameId);
    if (!frame) throw new RangeError("No such frame");
    return encodePng(flattenFrame(doc, frame.id, scale));
  }

  async projectBlob(source?: PixelDocument): Promise<Blob> {
    // Serialises a frozen copy, so autosave and host reads never place a
    // floating paste and never mix revisions while compression awaits.
    return new Blob([await projectToJSON(source ?? this.editor.doc.snapshot({ committed: true }))], { type: "application/json" });
  }

  async downloadProject(): Promise<void> {
    if (!this.allowed("export")) return;
    this.editor.commitFloating();
    const doc = this.editor.doc;
    const revision = doc.history.revision;
    downloadBlob(await this.projectBlob(), `${sanitizeFilename(this.title)}${PROJECT_EXTENSION}`);
    // A project file never holds host draft records or keys, so it never marks a host session saved.
    if (!this.opts.onSave && !doc.host && this.editor.doc === doc) this.editor.markSaved(revision);
  }

  /** Checks a capability; a refusal is shown as a notice through the refusal event. */
  private allowed(cap: Parameters<PixelDocument["can"]>[0]): boolean {
    if (this.editor.doc.can(cap)) return true;
    try {
      this.editor.doc.requireCapability(cap);
    } catch {
      /* reported through the refusal event */
    }
    return false;
  }

  /** Runs a host callback; a throwing host never interrupts the editor's own bookkeeping. */
  private callHost(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      if (typeof reportError === "function") reportError(err);
      else console.error(err);
    }
  }

  /** Runs a UI action; refusals were already shown, other errors become a notice. */
  private attempt(fn: () => void): void {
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
    this.editor.commitFloating();
    const doc = this.editor.doc;
    const revision = doc.history.revision;
    // Committed pixels only: a stroke still in progress is not part of `revision`, so it must not be in the file.
    const snap = this.editor.doc.snapshot({ committed: true });
    const frameId = this.editor.activeFrameId;
    const [png, project] = await Promise.all([this.exportImage({ format: "png" }, snap, frameId), this.projectBlob(snap)]);
    const result: SaveResult = {
      png,
      project,
      // Encoded only if the host asks for it.
      gif: snap.frames.length > 1 ? () => this.exportImage({ format: "gif" }, snap) : null,
      aseprite: () => this.exportImage({ format: "aseprite" }, snap),
      width: snap.width,
      height: snap.height,
      frames: snap.frames.length,
      layers: snap.layers.length,
      title: this.title,
    };
    return { result, revision, doc };
  }

  // ---------------------------------------------------------------- host Save control

  /** Host tools with native buttons (controller.setHostTools), in rail order. */
  private hostTools: HostToolEntry[] = [];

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
    if (this.popover?.querySelector(".tools-pop")) this.dismissTransient();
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
          if (this.app.classList.contains("tools-collapsed") && t.active()) return this.toggleToolsPopover(ev.currentTarget as HTMLElement);
          this.callHost(() => t.select());
        },
      });
      b.append(hostIcon(t.icon));
      rail.insertBefore(b, before);
    });
    this.render();
    queueMicrotask(() => this.layoutChrome());
  }

  /** Host session Save button: set by controller.setSaveControl(); null leaves the `onSave` default. */
  private hostSaveControl: { visible: boolean; label: string | null; compactLabel: string | null; feedback?: "button"; detail?: string } | null = null;
  /** Host session Save state: set by controller.setSaveState(). */
  hostSaveStatus: "idle" | "saving" | "saved" | "error" = "idle";
  private hostSaveMessage = "";

  private get saveShown(): boolean {
    if (this.hostSaveControl) return this.hostSaveControl.visible;
    return !!this.opts.onSave && this.opts.saveButton !== false;
  }

  private get saveLabel(): string {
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

  private renderSaveButton(): void {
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
    btn.setAttribute("aria-description", [shortcut, detail].filter(Boolean).join(". "));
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
    btn.dataset.tip = tip(label.replaceAll("|", "/"), shortcut, detail.replaceAll("|", "/"));
  }

  async save(): Promise<boolean> {
    if (this.saving) return false;
    if (this.editor.doc.host) {
      // Host session: the host owns saving. Settle a floating paste at this gesture boundary,
      // then ask the host (controller event "save-requested"); nothing is downloaded or marked saved here.
      // While the host reports a save in progress, a second request is not sent.
      if (this.hostSaveStatus === "saving") {
        this.announce("Already saving");
        return false;
      }
      // A floating block that would clip is never saved clipped, nor silently put back: the user
      // places or cancels it first.
      if (this.editor.floatingOverhangs) {
        this.editor.events.emit("refused", { code: "clipped", message: "Place the selection inside the piece, or press Escape to cancel it, then save." });
        return false;
      }
      if (!this.editor.commitFloating()) return false;
      this.editor.events.emit("saverequest", undefined);
      return false;
    }
    // Synchronous, inside the user's gesture: lets a host open a native save
    // picker before transient user activation expires.
    this.opts.onSaveStart?.();
    if (!this.opts.onSave) {
      await this.downloadProject();
      return true;
    }
    this.saving = true;
    const btn = this.els.saveBtn;
    if (btn) {
      btn.disabled = true;
      this.els.saveText.textContent = "Saving…";
      this.els.saveCompactText.hidden = true;
      btn.setAttribute("aria-label", "Saving…");
    }
    try {
      const { result, revision, doc } = await this.buildSaveResult();
      await this.opts.onSave(result);
      // Only the saved document's saved revision becomes clean.
      if (this.editor.doc === doc) this.editor.markSaved(revision);
      this.notify("Saved");
      return true;
    } catch (e) {
      this.notify(`Could not save. Try again. ${e instanceof Error ? e.message : String(e)}`, "error");
      return false;
    } finally {
      this.saving = false;
      this.renderSaveButton();
    }
  }

  private async copy(): Promise<void> {
    const buf = this.editor.copy();
    if (buf) {
      // The editor clipboard is ready now. A delayed system write must not replace a newer notice.
      const { doc, activeFrameId, floating, selection } = this.editor;
      this.notify(floating ? "Copied floating pixels" : selection ? "Copied selection"
        : doc.frames.length > 1 ? `Copied layer, frame ${doc.frameIndex(activeFrameId) + 1}` : "Copied layer");
      await copyImageToClipboard(buf);
    }
  }

  private async cut(): Promise<void> {
    const buf = this.editor.cut();
    if (buf) await copyImageToClipboard(buf);
  }

  private async onPaste(ev: ClipboardEvent): Promise<void> {
    const t = ev.composedPath()[0] as HTMLElement | undefined;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    ev.preventDefault();
    const file = imageFromClipboardEvent(ev);
    try {
      if (file) {
        const buf = await decodeImage(file);
        this.editor.paste(buf, this.editor.doc.host ? undefined : { x: 0, y: 0 });
        if (buf.width > this.editor.doc.width || buf.height > this.editor.doc.height) {
          this.notify(`The ${buf.width} × ${buf.height} image extends past the canvas. Placing it trims the edges.`);
        }
      } else {
        this.editor.paste();
      }
    } catch (e) {
      this.notify(e instanceof Error ? e.message : "Could not paste.", "error");
    }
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

  private hostController: HostController | null = null;
  private hostControllerLoading: Promise<HostController> | null = null;
  private destroyed = false;

  /** The host controller for this mounted editor, loaded on first use (standalone editors never fetch it). */
  controller(): Promise<HostController> {
    this.hostControllerLoading ??= import("../host/controller.js").then(({ HostController }) => {
      const ws = this;
      const ctl = new HostController({
        editor: this.editor,
        viewport: this.viewport,
        adoptDocument: (doc, title) => this.adoptDocument(doc, title),
        setTool: (t) => this.setTool(t),
        undoAnnounced: () => this.undoAnnounced(),
        redoAnnounced: () => this.redoAnnounced(),
        togglePlay: () => this.togglePlay(),
        stopPlay: () => this.stopPlay(),
        get isPlaying() {
          return ws.playing !== 0;
        },
        historyOptions: () => this.historyOptions,
        announce: (t) => this.announce(t),
        setHostSaveControl: (c) => this.setHostSaveControl(c),
        setHostSaveState: (s, m) => this.setHostSaveState(s, m),
        setHostTools: (t) => this.setHostTools(t),
        setHostChrome: (chrome, matchesTool) => this.setHostChrome(chrome, matchesTool),
        dismissTransient: () => this.dismissTransient(),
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
    this.closeZenPeek(false);
    for (const timer of [this.zenIdleTimer, this.zenFreshTimer, this.zenIntroTimer]) if (timer) clearTimeout(timer);
    cancelAnimationFrame(this.layerRevealFrame);
    this.hostController?.dispose();
    this.hostController = null;
    this.stopPlay();
    this.noticeToast.hide();
    while (this.dismissTransient(true)) { /* Close from the innermost surface out. */ }
    for (const d of this.disposers) d();
    this.viewport.destroy();
    this.editor.destroy();
    clear(this.root);
    if (sharedSheet) this.root.adoptedStyleSheets = this.root.adoptedStyleSheets.filter((s) => s !== sharedSheet);
  }
}

function popoverFocusables(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>("button, input, select, [tabindex]")]
    .filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.offsetParent !== null);
}

/** Where a popover opens relative to its control. */
type Placement = "below" | "above" | "beside" | "aside" | "art-side" | "panel";

/** Tooltip text for `data-tip`: name, optional shortcut and optional one-line description. */
let sharedSheet: CSSStyleSheet | null = null;

/**
 * Styles the shadow root with a constructable stylesheet, which a strict
 * Content-Security-Policy (no `style-src 'unsafe-inline'`) allows. Falls back
 * to a <style> element where constructable sheets are unavailable.
 */
function adoptStyles(root: ShadowRoot): Node {
  try {
    if (!sharedSheet) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLES);
      sharedSheet = sheet;
    }
    if (!root.adoptedStyleSheets.includes(sharedSheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sharedSheet];
    return document.createComment(" pixiful-editor styles are adopted ");
  } catch {
    return h("style", {}, STYLES);
  }
}

/**
 * Roving tabindex: a group of buttons is one Tab stop; arrow keys, Home and
 * End move between items (WAI-ARIA listbox/toolbar keyboard pattern).
 */
function roving(container: HTMLElement, selector: string): void {
  container.addEventListener("keydown", (ev) => {
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
    if (!keys.includes(ev.key)) return;
    const items = [...container.querySelectorAll<HTMLElement>(selector)];
    const root = container.getRootNode() as ShadowRoot;
    const i = items.indexOf(root.activeElement as HTMLElement);
    if (i < 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const next = ev.key === "Home" ? 0 : ev.key === "End" ? items.length - 1 : i + (ev.key === "ArrowLeft" || ev.key === "ArrowUp" ? -1 : 1);
    const target = items[Math.max(0, Math.min(items.length - 1, next))];
    if (!target) return;
    for (const it of items) it.tabIndex = it === target ? 0 : -1;
    target.focus();
  });
}

/** Largest integer scale an export may use without exceeding browser canvas/memory limits. */
export function maxExportScale(doc: PixelDocument, format: "png" | "gif" | "spritesheet", columns?: number): number {
  const MAX_AXIS = MAX_EXPORT_AXIS;
  const MAX_PIXELS = MAX_EXPORT_PIXELS;
  const n = doc.frames.length;
  const cols = format === "spritesheet" ? sheetColumns(doc, columns) : 1;
  const rows = format === "spritesheet" ? Math.ceil(n / cols) : 1;
  const w = doc.width * cols;
  const h = doc.height * rows;
  let s = Math.floor(Math.min(MAX_AXIS / w, MAX_AXIS / h, Math.sqrt(MAX_PIXELS / (w * h))));
  if (format === "gif") s = Math.min(s, Math.floor(Math.sqrt((512 * 1024 * 1024) / (doc.width * doc.height * n))));
  return Math.max(0, Math.min(64, s));
}

/** Zoom as a multiplier of actual size ("20×", "0.5×"): the same words the export scale uses. */
export function zoomLabel(cssZoom: number): string {
  const precision = cssZoom < 0.1 ? 100 : 10;
  const z = Math.round(cssZoom * precision) / precision;
  return `${z}×`;
}

/**
 * The export scale offered first: the largest of 1×, 2×, 4× and 8× whose longer
 * side stays within 512 px, so a small drawing is not exported as a tiny image.
 */
export function defaultExportScale(doc: PixelDocument, format: "png" | "gif" | "spritesheet"): number {
  const max = maxExportScale(doc, format);
  const cols = format === "spritesheet" ? sheetColumns(doc) : 1;
  const rows = format === "spritesheet" ? Math.ceil(doc.frames.length / cols) : 1;
  const side = Math.max(doc.width * cols, doc.height * rows);
  let best = 1;
  for (const s of [2, 4, 8]) if (s <= max && side * s <= 512) best = s;
  return Math.max(1, Math.min(best, Math.max(1, max)));
}

function canvasLabel(w: number, hgt: number): string {
  return `Canvas, ${w} by ${hgt} pixels. Arrow keys move the crosshair, Enter applies the tool.`;
}

type KeyboardLock = { lock(keys: string[]): Promise<void>; unlock(): void };

/**
 * Esc cancels and closes menus, so in Chromium hold Esc to leave page full
 * screen instead of losing it on every tap. Other browsers ignore this.
 */
function lockEscape(): void {
  const keyboard = (navigator as Navigator & { keyboard?: Partial<KeyboardLock> }).keyboard;
  if (!keyboard?.lock || !keyboard.unlock) return;
  keyboard.lock(["Escape"]).then(() => {
    const release = () => {
      if (document.fullscreenElement) return;
      document.removeEventListener("fullscreenchange", release);
      keyboard.unlock?.();
    };
    document.addEventListener("fullscreenchange", release);
    release();
  }, () => {});
}
