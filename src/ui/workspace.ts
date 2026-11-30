/**
 * The editor workspace: builds the shadow-DOM UI around an Editor and a
 * Viewport, wires shortcuts, and implements the host-facing operations
 * (open, export, save) used by the custom element and the JS API.
 */
import {
  PixelDocument, deserializeProject, parseHex, parsePaletteText, paletteToHexText,
  projectToJSON, spritesheet, sheetColumns, MAX_EXPORT_AXIS, MAX_EXPORT_PIXELS, flattenFrame, toHex, collectColors, DEFAULT_PALETTE, PROJECT_EXTENSION, type Color, type Anchor,
} from "../core/index.js";
import { Editor, type ToolId } from "../editor/editor.js";
import { decodeImage, encodePng, downloadBlob, copyImageToClipboard, imageFromClipboardEvent, pickFile, sanitizeFilename } from "../io/browser.js";
import type { DocumentInfo, ExportOptions, ImageSource, PixelEditorOptions, SaveResult } from "../types.js";
import { createColorPicker } from "./colorpicker.js";
import { alt, clear, h, mod, shift } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import { STYLES } from "./styles.js";
import { Viewport } from "./viewport.js";

interface ToolDef {
  id: ToolId;
  name: string;
  key: string;
  icon: IconName;
}

import type { HostController } from "../host/controller.js";
import { EditRefusedError } from "../errors.js";
import { refusedError } from "../core/session.js";

const TOOLS: ToolDef[] = [
  { id: "pencil", name: "Pencil", key: "B", icon: "pencil" },
  { id: "eraser", name: "Eraser", key: "E", icon: "eraser" },
  { id: "fill", name: "Fill", key: "G", icon: "fill" },
  { id: "picker", name: "Eyedropper", key: "I", icon: "picker" },
  { id: "shape", name: "Shapes", key: "U", icon: "shape" },
  { id: "select", name: "Select", key: "M", icon: "select" },
  { id: "move", name: "Move", key: "V", icon: "move" },
];

const SIZE_PRESETS = [16, 32, 64, 128];

export class Workspace {
  readonly editor: Editor;
  readonly viewport: Viewport;
  readonly root: ShadowRoot;
  title: string;
  private opts: PixelEditorOptions;
  private app!: HTMLDivElement;
  private els = {} as {
    docBtn: HTMLButtonElement;
    docName: HTMLSpanElement;
    dirtyDot: HTMLSpanElement;
    undo: HTMLButtonElement;
    redo: HTMLButtonElement;
    options: HTMLDivElement;
    zoom: HTMLButtonElement;
    layersBtn: HTMLButtonElement;
    animateBtn: HTMLButtonElement;
    saveBtn: HTMLButtonElement | null;
    rail: HTMLElement;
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
    frameDuration: HTMLInputElement;
    playBtn: HTMLButtonElement;
    onionBtn: HTMLButtonElement;
    coords: HTMLSpanElement;
    exitFocus: HTMLButtonElement;
    startHint: HTMLDivElement;
    optionsMore: HTMLButtonElement;
    live: HTMLDivElement;
  };
  private drawerOpen = false;
  private drawerTouched = false;
  private framesOpen = false;
  private playing = 0;
  private noticeTimer = 0;
  private popover: HTMLElement | null = null;
  private popoverCleanup: (() => void) | null = null;
  private saving = false;
  private disposers: Array<() => void> = [];
  private renderQueued = false;
  private thumbsQueued = false;

  constructor(root: ShadowRoot, opts: PixelEditorOptions) {
    this.root = root;
    this.opts = opts;
    this.title = opts.title ?? "Untitled";
    const doc = new PixelDocument({
      width: opts.width ?? 32,
      height: opts.height ?? 32,
      palette: opts.palette?.map(parseHex).filter((c): c is Color => c !== null) ?? DEFAULT_PALETTE,
      history: { maxBytes: (opts.historyLimitMB ?? 128) * 1024 * 1024 },
    });
    this.editor = new Editor(doc);
    this.build();
    this.viewport = new Viewport(this.editor, this.els.canvas, this.els.stage);
    this.viewport.onViewChange = () => this.renderStatus();
    // Keep the artwork clear of the floating chrome when fitting.
    // Keep the artwork clear of whatever floating chrome is actually on screen.
    this.viewport.getInsets = () => this.measureInsets();
    this.layoutChrome();
    this.viewport.fit();
    // Any change in the host or in a floating group's size re-runs layout and,
    // while the view is still fitted, refits the artwork.
    let lastSizes = "";
    const ro = new ResizeObserver(() => {
      this.layoutChrome();
      const sizes = [...this.app.querySelectorAll<HTMLElement>(":scope > .float")].map((f) => `${f.offsetWidth}x${f.offsetHeight}`).join();
      if (sizes !== lastSizes) {
        lastSizes = sizes;
        this.viewport.refit();
      }
      // Some engines settle container-query layout a frame later (WebKit on rotation).
      requestAnimationFrame(() => {
        this.layoutChrome();
        this.viewport.refit();
      });
    });
    ro.observe(this.app);
    for (const f of this.app.querySelectorAll(":scope > .float")) ro.observe(f);
    this.disposers.push(() => ro.disconnect());
    this.bind();
    this.render();
  }

  // ================================================================== build

  private build(): void {
    const style = adoptStyles(this.root);
    const e = this.els;
    const tip = (name: string, key?: string) => (key ? `${name} (${key})` : name);
    const iconBtn = (name: IconName, label: string, title: string, onclick?: () => void, extra: Record<string, string> = {}) =>
      h("button", { type: "button", class: "icon", "aria-label": label, title, html: icon(name), onclick, ...extra });

    // Leading group: the document and its history.
    e.docName = h("span", { class: "name" }, this.title);
    e.dirtyDot = h("span", { class: "dot", hidden: true, title: "Unsaved changes" });
    e.docBtn = h("button", { type: "button", class: "doc-btn", "aria-haspopup": "menu", title: "Document" }, h("span", { class: "doc-glyph", html: icon("file") }), e.docName, e.dirtyDot, h("span", { html: icon("chevronDown") }));
    e.undo = iconBtn("undo", "Undo", tip("Undo", `${mod}Z`), () => this.undoAnnounced());
    e.redo = iconBtn("redo", "Redo", tip("Redo", `${mod}${shift}Z`), () => this.redoAnnounced());
    const lead = h("div", { class: "float bar lead", role: "toolbar", "aria-label": "Document" }, e.docBtn, h("span", { class: "sep" }), e.undo, e.redo);

    // Centre group: the active tool, named, with its options.
    e.options = h("div", { class: "float bar ctx", role: "toolbar", "aria-label": "Tool options" });
    e.optionsMore = h("button", { type: "button", class: "float options-more", "aria-haspopup": "dialog", "aria-label": "Tool options", hidden: true }, h("span", { html: icon("sliders") }), h("span", {}, "Options"));
    e.optionsMore.addEventListener("click", () => this.openOptionsPopover());

    // Trailing group: panels and the one primary action.
    e.layersBtn = h("button", { type: "button", class: "labelled layers-btn", "aria-pressed": "false", title: tip("Layers", "L key: line tool; use the button"), html: icon("layers") }, h("span", { class: "label-text" }, "Layers"));
    e.layersBtn.setAttribute("aria-label", "Layers");
    e.layersBtn.title = "Layers";
    e.animateBtn = h("button", { type: "button", class: "labelled", "aria-pressed": "false", "aria-label": "Animate", title: "Frames and playback", html: icon("frames") }, h("span", { class: "label-text" }, "Animate"));
    const hostSaves = !!this.opts.onSave && this.opts.saveButton !== false;
    const exportBtn = h(
      "button",
      { type: "button", class: hostSaves ? "labelled" : "primary export-btn", title: tip("Export", `${mod}${shift}E`), "aria-label": "Export", onclick: () => this.openExportDialog() },
      h("span", { class: hostSaves ? "" : "tightest-only", html: icon("share") }),
      h("span", { class: "label-text" }, "Export…"),
    );
    e.saveBtn = hostSaves
      ? h("button", { type: "button", class: "primary", title: tip(this.opts.saveLabel ?? "Save", `${mod}S`), onclick: () => void this.save() }, this.opts.saveLabel ?? "Save")
      : null;
    const closeBtn = this.opts.onClose ? iconBtn("close", "Close editor", "Close", () => this.opts.onClose?.()) : null;
    // When space is tight, Animate steps back into the Document menu first; Redo next.
    e.animateBtn.classList.add("opt");
    if (hostSaves) exportBtn.classList.add("opt");
    e.redo.classList.add("opt2");
    const trail = h("div", { class: "float bar trail", role: "toolbar", "aria-label": "Panels and output" }, e.layersBtn, e.animateBtn, h("span", { class: "sep" }), exportBtn, e.saveBtn, closeBtn);

    // Tool rail with the colour well.
    e.rail = h("div", { class: "float rail", role: "toolbar", "aria-label": "Tools", "aria-orientation": "vertical" });
    for (const t of TOOLS) {
      if (t.id === "shape") e.rail.append(h("span", { class: "rule", role: "separator" }));
      e.rail.append(
        h("button", {
          type: "button",
          "data-tool": t.id,
          "aria-label": t.name,
          "aria-pressed": "false",
          title: tip(t.name, t.key),
          html: icon(t.icon),
          onclick: (ev: Event) => {
            // Narrowest hosts show only the current tool: pressing it opens the full set.
            if (this.app.classList.contains("tools-collapsed") && this.editor.tool === t.id) return this.openToolsPopover(ev.currentTarget as HTMLElement);
            this.editor.setTool(t.id);
          },
        }),
      );
    }
    e.wellB = h("span", { class: "b checks" });
    e.wellA = h("span", { class: "a checks" });
    e.well = h("button", { type: "button", class: "well", "aria-label": "Colours", "aria-haspopup": "dialog", title: tip("Colours", "X swaps") }, e.wellB, e.wellA);
    e.well.addEventListener("click", () => this.openColors("primary"));
    e.rail.append(h("span", { class: "rule", role: "separator" }), e.well);

    // Stage
    e.canvas = h("canvas", { tabindex: 0, "aria-label": canvasLabel(32, 32), role: "application", "aria-roledescription": "drawing canvas" });
    e.notice = h("div", { class: "notice", role: "status", hidden: true });
    e.startHint = h("div", { class: "start-hint", "aria-hidden": "true" },
      (this.opts.chrome ?? "full") !== "full" ? "Draw anywhere" : matchMedia("(pointer: coarse)").matches ? "Draw anywhere · Open… adds an image" : "Draw anywhere · drop an image to open it");
    e.stage = h("main", { class: "stage" }, e.canvas, e.startHint, h("div", { class: "drop" }, "Drop an image or project to open it"));

    // Zoom
    e.zoom = h("button", { type: "button", class: "zoom-btn", "aria-haspopup": "menu", title: "View" });
    e.coords = h("span", { class: "coords", "aria-label": "Pointer position" });
    const zoombar = h(
      "div",
      { class: "float zoombar", role: "toolbar", "aria-label": "View" },
      e.coords,
      iconBtn("minus", "Zoom out", tip("Zoom out", "−"), () => this.viewport.zoomStep(-1)),
      e.zoom,
      iconBtn("plus", "Zoom in", tip("Zoom in", "+"), () => this.viewport.zoomStep(1)),
      iconBtn("fit", "Fit to window", tip("Fit to window", "0"), () => this.viewport.fit()),
    );

    // Layers panel
    e.layerList = h("ul", { class: "layer-list", "aria-label": "Layers" });
    e.layerProps = h("div", { class: "layer-props" });
    e.drawer = h(
      "aside",
      { class: "float panel", "aria-label": "Layers", hidden: true },
      h(
        "header",
        {},
        h("h2", {}, "Layers"),
        iconBtn("plus", "New layer", tip("New layer", `${shift}N`), () => this.editor.addLayer()),
        iconBtn("more", "Layer actions", "More", undefined, { "aria-haspopup": "menu" }),
        iconBtn("close", "Close layers", "Close", () => this.toggleDrawer(false)),
      ),
      e.layerList,
      e.layerProps,
    );
    e.drawer.querySelector('[aria-label="Layer actions"]')!.addEventListener("click", (ev) => this.openLayerMenu(ev.currentTarget as HTMLElement));

    // Timeline
    e.playBtn = iconBtn("play", "Play", tip("Play", "Enter"), () => this.togglePlay());
    e.onionBtn = iconBtn("onion", "Onion skin", tip("Onion skin", "O"), () => this.editor.setOnionSkin(!this.editor.onionSkin), { "aria-pressed": "false" });
    e.frameList = h("div", { class: "frame-list", role: "listbox", "aria-label": "Frames", "aria-orientation": "horizontal" });
    e.frameDuration = h("input", { type: "number", min: 10, max: 10000, step: 10, "aria-label": "Frame duration in milliseconds" });
    e.frameDuration.addEventListener("change", () => this.attempt(() => this.editor.doc.setFrameDuration(this.editor.activeFrameId, Number(e.frameDuration.value))));
    const wide = <T extends HTMLElement>(el: T) => (el.classList.add("wide-only"), el);
    const frameActions = iconBtn("more", "Frame actions", "Frame actions", undefined, { "aria-haspopup": "menu" });
    frameActions.classList.add("compact-only");
    frameActions.addEventListener("click", () => this.openFrameMenu(frameActions));
    e.frames = h(
      "section",
      { class: "float timeline", "aria-label": "Animation", hidden: true },
      wide(iconBtn("prev", "Previous frame", tip("Previous frame", ","), () => this.editor.stepFrame(-1))),
      e.playBtn,
      wide(iconBtn("next", "Next frame", tip("Next frame", "."), () => this.editor.stepFrame(1))),
      wide(e.onionBtn),
      wide(h("span", { class: "sep" })),
      e.frameList,
      iconBtn("plus", "New frame", tip("New frame", `${alt}N`), () => this.editor.addFrame(false)),
      wide(iconBtn("duplicate", "Duplicate frame", tip("Duplicate frame", `${shift}${alt}N`), () => this.editor.addFrame(true))),
      wide(iconBtn("trash", "Delete frame", "Delete frame", () => this.editor.doc.removeFrame(this.editor.activeFrameId))),
      wide(h("span", { class: "sep" })),
      wide(h("label", { class: "ms" }, h("span", { class: "sr-only" }, "Duration"), e.frameDuration, "ms")),
      frameActions,
    );

    e.exitFocus = h("button", { type: "button", class: "float exit-focus", hidden: true, onclick: () => this.setFocusMode(false) }, "Exit focus mode");
    e.live = h("div", { class: "sr-only", "aria-live": "polite" });
    // Toolbars come first in reading/tab order; the stage sits underneath them visually.
    this.app = h("div", { class: "app", "data-chrome": this.opts.chrome ?? "full" }, lead, e.options, e.optionsMore, trail, e.rail, e.stage, e.drawer, e.frames, zoombar, e.notice, e.exitFocus, e.live);
    this.root.append(style, this.app);
  }

  /**
   * Measures where each floating group sits and returns how much of each edge
   * it occupies, so fitting never puts the artwork underneath a control.
   * Panels and popovers are excluded: they are temporary and may overlap.
   */
  private measureInsets(): { top: number; right: number; bottom: number; left: number } {
    const ins = { top: 8, right: 8, bottom: 8, left: 8 };
    if (this.app.dataset.chrome === "none") return ins;
    const a = this.app.getBoundingClientRect();
    if (!a.width || !a.height) return ins;
    const compact = a.width <= 640;
    for (const el of this.app.querySelectorAll<HTMLElement>(compact ? ":scope > .float:not(.panel)" : ":scope > .float")) {
      if (el.hidden || getComputedStyle(el).display === "none") continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // Each group reserves an explicit edge (inferring it from position fails on short hosts).
      const edge: "top" | "right" | "bottom" | "left" =
        el.matches(".rail") ? (compact ? "bottom" : "left")
        : el.matches(".bar.ctx, .options-more") ? (compact ? "bottom" : "top")
        : el.matches(".zoombar") ? (compact ? "top" : "bottom")
        : el.matches(".timeline") ? "bottom"
        : el.matches(".panel") ? "right"
        : "top";
      const extent = edge === "top" ? r.bottom - a.top : edge === "bottom" ? a.bottom - r.top : edge === "left" ? r.right - a.left : a.right - r.left;
      ins[edge] = Math.max(ins[edge], extent + 8);
    }
    return ins;
  }

  /**
   * Resolves collisions between the top groups by measurement rather than
   * fixed breakpoints: the tool options drop to a second row when they would
   * touch the side groups, and the side groups shed secondary buttons (still
   * reachable from the Document menu) when they would touch each other.
   */
  private layoutChrome(): void {
    const app = this.app;
    const before = app.className;
    const compact = app.clientWidth <= 640;
    // Crossing the compact boundary moves groups without resizing them: refit once layout settles.
    if (compact !== this.lastCompact) {
      this.lastCompact = compact;
      requestAnimationFrame(() => requestAnimationFrame(() => this.viewport.refit()));
    }
    // The colour well joins the trailing bar on compact layouts so the 7-tool dock fits.
    const trailBar = app.querySelector(".bar.trail")!;
    if (compact && this.els.well.parentElement !== trailBar) trailBar.prepend(this.els.well);
    if (!compact && this.els.well.parentElement !== this.els.rail) this.els.rail.append(this.els.well);
    app.classList.toggle("animating", this.framesOpen);
    // Every measured class is cleared first, so each measurement sees the uncollapsed chrome.
    app.classList.remove("ctx-below", "tight", "tighter", "tightest", "tiniest", "rail-2col", "ctx-icons", "ctx-collapsed", "sheet-covers", "tools-collapsed");
    this.els.optionsMore.hidden = true;
    const ar = app.getBoundingClientRect();
    if (!compact) {
      // A vertical rail that would scroll gets as many columns as it needs.
      const rail = this.els.rail;
      const items = rail.querySelectorAll(":scope > button").length;
      const tool = (rail.querySelector("button") as HTMLElement | null)?.offsetHeight || 40;
      const room = ar.height - 2 * ((this.els.undo.offsetHeight || 32) + 12) - 48 - 12;
      const rows = Math.max(1, Math.floor(room / (tool + 4)));
      let cols = Math.ceil(items / rows);
      // Separators and padding also take room: any hidden overflow means at least two columns.
      if (cols === 1 && rail.scrollHeight > rail.clientHeight + 1) cols = 2;
      if (cols > 1) {
        app.classList.add("rail-2col");
        app.style.setProperty("--pe-rail-cols", String(cols));
        // Verify after layout; add a column while anything is still cut off.
        while (cols < 4 && rail.getBoundingClientRect().height > room + 16) {
          cols++;
          app.style.setProperty("--pe-rail-cols", String(cols));
        }
      }
      const rr = rail.getBoundingClientRect();
      app.style.setProperty("--pe-tl-left", `${Math.round(rr.right - ar.left + 12)}px`);
      // Keep the timeline clear of an open Layers panel.
      const panel = this.els.drawer;
      app.style.setProperty("--pe-tl-right", this.drawerOpen && !panel.hidden ? `${Math.round(ar.right - panel.getBoundingClientRect().left + 12)}px` : "var(--pe-edge-r)");
    } else {
      app.style.removeProperty("--pe-tl-left");
      app.style.removeProperty("--pe-tl-right");
      // Compact stack: dock, options above it, timeline above both.
      // A dock that would wrap onto two rows shows only the current tool instead.
      const tool = this.els.rail.querySelector<HTMLElement>("button[data-tool]")?.offsetHeight || 44;
      if (this.els.rail.offsetHeight > tool + 24) app.classList.add("tools-collapsed");
      app.style.setProperty("--pe-rail-h", `${this.els.rail.offsetHeight}px`);
      app.style.setProperty("--pe-ctx-h", `${this.els.options.offsetHeight || 0}px`);
    }
    let gap = 8;
    const hit = (a: Element, b: Element) => {
      const r = a.getBoundingClientRect();
      const s = b.getBoundingClientRect();
      if (!r.width || !s.width) return false;
      return r.left < s.right + gap && s.left < r.right + gap && r.top < s.bottom && s.top < r.bottom;
    };
    const lead = app.querySelector(".bar.lead")!;
    const trail = app.querySelector(".bar.trail")!;
    const ctx = this.els.options;
    if (hit(lead, trail)) app.classList.add("tight");
    if (hit(lead, trail)) app.classList.add("tighter");
    if (hit(lead, trail)) app.classList.add("tightest");
    if (hit(lead, trail)) app.classList.add("tiniest");
    gap = 12; // the options capsule keeps the full gutter from its neighbours
    if (getComputedStyle(ctx).top !== "auto" && (hit(ctx, lead) || hit(ctx, trail))) app.classList.add("ctx-below");
    // The rail never slides under the top groups on short hosts.
    if (!compact) {
      const below = Math.max(lead.getBoundingClientRect().bottom, getComputedStyle(ctx).top !== "auto" && ctx.offsetWidth ? ctx.getBoundingClientRect().bottom : 0) - ar.top + 12;
      const rail = this.els.rail;
      app.style.removeProperty("--pe-rail-top");
      app.style.removeProperty("--pe-rail-shift");
      if (rail.getBoundingClientRect().top - ar.top < below) {
        app.style.setProperty("--pe-rail-top", `${Math.round(below)}px`);
        app.style.setProperty("--pe-rail-shift", "none");
      }
    }
    // The timeline drops its secondary controls (they stay in Frame actions) when it would overflow.
    // Measure the options bar uncollapsed (a collapsed bar is display:none and never overflows).
    app.classList.remove("ctx-icons", "ctx-collapsed");
    this.els.optionsMore.hidden = true;
    if (ctx.scrollWidth > ctx.clientWidth + 1) app.classList.add("ctx-icons");
    // Still too wide even as icons: the options move into an Options popover (below).
    const ctxOverflow = ctx.scrollWidth > ctx.clientWidth + 1;
    if (compact) app.style.setProperty("--pe-ctx-h", `${ctx.offsetHeight || 0}px`);
    const tl = this.els.frames;
    app.classList.remove("tl-compact");
    if (this.framesOpen && tl.scrollWidth > tl.clientWidth + 1) app.classList.add("tl-compact");
    // Tiny hosts: if the stacked controls would leave the artwork under ~112 px,
    // the options bar collapses into an Options button with a popover.
    {
      // Any host (wide-but-short ones too) where the artwork would be squeezed under ~112 px.
      const ins = this.measureInsets();
      if (ctxOverflow || ar.height - ins.top - ins.bottom < Math.max(112, ar.height * 0.5)) {
        app.classList.add("ctx-collapsed");
        this.els.optionsMore.hidden = false;
        app.style.setProperty("--pe-ctx-h", `${this.els.optionsMore.offsetHeight || 0}px`);
      }
    }
    // Short compact hosts: the Layers sheet ends above the timeline.
    if (compact && this.drawerOpen && this.framesOpen) {
      const top = this.els.drawer.getBoundingClientRect().top;
      this.els.drawer.style.maxHeight = `${Math.max(120, tl.getBoundingClientRect().top - top - 8)}px`;
    } else if (compact && this.drawerOpen) {
      // The Layers sheet ends above whatever sits below it (Options, the options bar or the dock);
      // never less than its header plus one row.
      const top = this.els.drawer.getBoundingClientRect().top;
      const roomAbove = (els: HTMLElement[]) => {
        const tops = els.filter((el) => !el.hidden && el.offsetHeight && getComputedStyle(el).display !== "none").map((el) => el.getBoundingClientRect().top);
        return tops.length ? Math.min(...tops) - top - 8 : Infinity;
      };
      let room = roomAbove([this.els.optionsMore, this.els.options, this.els.rail]);
      if (room < 112) {
        // Too short for the sheet above the tool options: they step back while Layers is open.
        app.classList.add("sheet-covers");
        room = roomAbove([this.els.rail]);
      }
      if (Number.isFinite(room)) this.els.drawer.style.maxHeight = `${Math.max(112, room)}px`;
      else this.els.drawer.style.removeProperty("max-height");
    } else this.els.drawer.style.removeProperty("max-height");
    if (app.className !== before) queueMicrotask(() => this.viewport.refit());
    this.repositionPopover?.();
  }

  private lastCompact: boolean | null = null;

  /** Re-places the open popover (host resize, rotation, chrome changes). */
  private repositionPopover: (() => void) | null = null;

  setFocusMode(on: boolean): void {
    this.app.classList.toggle("focus-mode", on);
    this.els.exitFocus.hidden = !on;
    this.viewport.refit();
    if (!on) this.focus();
  }

  // ================================================================== binding

  private bind(): void {
    const ed = this.editor;
    const e = this.els;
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
      this.stopPlay();
      this.queueRender();
    }));
    sub(ed.events.on("pixels", ({ frameId, layerId, rect }) => this.markThumbs(frameId, layerId, rect)));
    sub(ed.events.on("document", (doc) => {
      if (!doc.layers.every((l) => doc.frames.every((f) => !doc.peekCel(l.id, f.id) || doc.peekCel(l.id, f.id)!.isEmpty()))) this.els.startHint.hidden = true;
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
    }));
    sub(ed.events.on("overlay", () => this.renderCoords()));
    sub(ed.events.on("history", () => this.callHost(() => this.opts.onChange?.())));
    sub(ed.events.on("notice", (n) => this.notify(n.message, n.tone)));
    sub(ed.events.on("refused", (r) => {
      if (!ed.quietRefusals) this.notify(r.message, "info");
    }));
    this.viewport.onPlaybackTap = () => this.stopPlay();
    // Playback marks the frame on screen in the timeline; the edit frame stays highlighted as before.
    sub(ed.events.on("display", (id) => {
      for (const b of this.els.frameList.querySelectorAll<HTMLElement>(".frame")) b.classList.toggle("frame-playing", ed.playing && b.dataset.id === id);
    }));
    sub(ed.events.on("dirty", (d) => {
      e.dirtyDot.hidden = !d;
      this.callHost(() => this.opts.onDirtyChange?.(d));
      this.app.dispatchEvent(new CustomEvent("pe-dirty", { detail: d, bubbles: true, composed: true }));
    }));

    roving(e.frameList, ".frame");
    e.docBtn.addEventListener("click", () => this.openDocMenu());
    e.zoom.addEventListener("click", () => this.openViewMenu());
    e.layersBtn.addEventListener("click", () => this.toggleDrawer());
    e.animateBtn.addEventListener("click", () => this.toggleFrames());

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
      if (ev.key === " " || ev.key === "Alt") ed.releaseTool();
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
      st.classList.add("dragging");
    });
    st.addEventListener("dragleave", () => st.classList.remove("dragging"));
    st.addEventListener("drop", (ev) => {
      ev.preventDefault();
      st.classList.remove("dragging");
      const file = ev.dataTransfer?.files?.[0];
      if (file) void this.openFile(file);
    });
    this.els.canvas.addEventListener("pointermove", () => (this.kbdCursor = false));
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => this.refreshTheme();
    scheme.addEventListener("change", onScheme);
    this.disposers.push(() => scheme.removeEventListener("change", onScheme));
    this.app.addEventListener("pe-error", (ev) => {
      const err = (ev as CustomEvent).detail;
      if (err instanceof EditRefusedError) return; // already shown
      this.notify(err instanceof Error ? err.message : String(err), "error");
    });
    // The chrome fades while a stroke is in progress; the class always mirrors editor state.
    this.app.addEventListener("pointerdown", (ev) => {
      const b = (ev.composedPath()[0] as HTMLElement | undefined)?.closest?.("button");
      this.lastPressed = b instanceof HTMLButtonElement ? b : null;
    }, true);
  }


  private onKey(ev: KeyboardEvent): void {
    const t = ev.composedPath()[0] as HTMLElement | undefined;
    if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable)) {
      if (ev.key === "Escape") t.blur();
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
    if (this.popover && ev.key === "Escape") return handled(() => this.closePopover());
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
    if (k === "+" || k === "=") return handled(() => (this.viewport.zoomStep(1), this.announceZoom()));
    if (k === "-" || k === "_") return handled(() => (this.viewport.zoomStep(-1), this.announceZoom()));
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
      // The first Enter shows the crosshair (at the centre) rather than doing nothing.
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
        if (twoStep) {
          if (!ed.stroking) ed.pointerDown(p); // first endpoint
          else ed.pointerUp(p); // second endpoint
        } else {
          ed.pointerDown(p);
          ed.pointerUp(p);
        }
        this.announce(twoStep && ed.stroking ? `Start at ${h.x}, ${h.y}. Move and press Enter to finish.` : ed.tool === "select" ? (ed.selection ? `Selected ${ed.selection.bounds?.w ?? ""} by ${ed.selection.bounds?.h ?? ""}` : "Nothing selected") : `Applied at ${h.x}, ${h.y}`);
      });
    }
    if (ev.key === "Enter") {
      if (ed.floating) return handled(() => ed.commitFloating());
      if (ed.doc.frames.length > 1) return handled(() => this.togglePlay());
      return;
    }
    if (ev.key === "Escape") {
      if (ed.stroking) return handled(() => ed.cancelStroke());
      if (ed.floating) return handled(() => ed.cancelFloating());
      if (ed.selection) return handled(() => ed.deselect());
      if (this.app.classList.contains("focus-mode")) return handled(() => this.setFocusMode(false));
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
        this.announce(`${x}, ${y}`);
      });
    }
    if (ev.key.startsWith("Arrow") && (ed.selection || ed.tool === "move")) {
      const step = ev.shiftKey ? 8 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key as "ArrowLeft"]!;
      return handled(() => ed.nudge(d[0]!, d[1]!));
    }
    // Focus mode hides all chrome. (Not on Tab: that would trap keyboard users.)
    if (k === "f" && !ev.shiftKey && !ev.altKey) return handled(() => this.setFocusMode(!this.app.classList.contains("focus-mode")));
    if (k === "o" && !ev.shiftKey && !ev.altKey) return handled(() => ed.setOnionSkin(!ed.onionSkin));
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
    queueMicrotask(() => this.layoutChrome());
    const ed = this.editor;
    const doc = ed.doc;
    const e = this.els;
    e.undo.disabled = !doc.history.canUndo && !ed.floating;
    e.redo.disabled = !doc.history.canRedo;
    e.undo.title = doc.history.undoLabel ? `Undo ${doc.history.undoLabel} (${mod}Z)` : `Undo (${mod}Z)`;
    e.redo.title = doc.history.redoLabel ? `Redo ${doc.history.redoLabel} (${mod}${shift}Z)` : `Redo (${mod}${shift}Z)`;
    e.dirtyDot.hidden = !ed.dirty;
    e.docName.textContent = this.title;
    e.docBtn.setAttribute("aria-label", `Document: ${this.title}${ed.dirty ? " (unsaved changes)" : ""}`);
    for (const b of e.rail.querySelectorAll<HTMLButtonElement>("button[data-tool]")) {
      b.setAttribute("aria-pressed", String(ed.hostTool === null && b.dataset.tool === ed.tool));
      b.hidden = !ed.toolAllowed(b.dataset.tool as ToolId);
    }
    this.els.stage.dataset.tool = ed.hostTool !== null ? "host" : ed.tool;
    this.els.canvas.style.cursor = ed.hostTool !== null ? (this.viewport.interactionCursor ?? "default") : ed.tool === "hand" ? "grab" : ed.tool === "move" ? "move" : "crosshair";
    this.renderOptions();
    this.renderColors();
    this.renderLayers();
    this.renderFrames();
    this.renderStatus();
    // The layers panel opens by itself the first time a second layer exists.
    if (!this.drawerTouched && doc.layers.length > 1 && !this.drawerOpen && this.app.clientWidth >= 900) this.toggleDrawer(true, false);
    if (doc.frames.length > 1 && !this.framesOpen && !this.framesDismissed) this.toggleFrames(true);
    e.layersBtn.setAttribute("aria-pressed", String(this.drawerOpen));
    e.layersBtn.title = `Layers (${doc.layers.length})`;
    e.animateBtn.setAttribute("aria-pressed", String(this.framesOpen));
    e.onionBtn.setAttribute("aria-pressed", String(ed.onionSkin));
  }

  private framesDismissed = false;

  private renderStatus(): void {
    this.els.zoom.textContent = `${Math.round(this.viewport.cssZoom * 100)}%`;
    this.renderCoords();
  }

  private renderCoords(): void {
    const h = this.editor.hover;
    const doc = this.editor.doc;
    const inside = h && h.x >= 0 && h.y >= 0 && h.x < doc.width && h.y < doc.height;
    this.els.coords.textContent = inside ? `${h.x}, ${h.y}` : `${doc.width} × ${doc.height}`;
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
          "aria-label": it.title,
          title: it.title,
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
      h("button", { type: "button", class: "icon", "aria-label": "Smaller brush", title: "Smaller ([)", html: icon("minus"), disabled: value <= 1, onclick: () => set(value - 1) }),
      out,
      h("button", { type: "button", class: "icon", "aria-label": "Larger brush", title: "Larger (])", html: icon("plus"), disabled: value >= 64, onclick: () => set(value + 1) }),
    ];
  }

  /** Symmetry toggles (icon buttons with full names). */
  private mirrorControls(): HTMLElement[] {
    const ed = this.editor;
    const s = ed.settings;
    const t = (label: string, on: boolean, iconName: IconName, set: () => void) =>
      h("button", { type: "button", class: "icon", "aria-pressed": String(on), "aria-label": label, title: label, onclick: set },
        h("span", { html: icon(iconName) }), h("span", { class: "pop-label" }, label.replace(/ \(.*\)$/, "")));
    return [
      t("Mirror left and right (Shift+S)", s.mirrorX, "flipV", () => ed.updateSettings({ mirrorX: !s.mirrorX })),
      t("Mirror top and bottom", s.mirrorY, "flipH", () => ed.updateSettings({ mirrorY: !s.mirrorY })),
    ];
  }

  /** A pressed/unpressed option: icon plus label (icon only on compact hosts). */
  private toggle(label: string, on: boolean, set: (v: boolean) => void, iconName: IconName = "check"): HTMLElement[] {
    return [
      h(
        "button",
        { type: "button", class: "toggle", "aria-pressed": String(on), "aria-label": label, "data-key": label, title: label, onclick: () => set(!on) },
        h("span", { html: icon(iconName) }),
        h("span", { class: "label-text" }, label),
      ),
    ];
  }

  private lastOptionsKey = "";

  private renderOptions(): void {
    const ed = this.editor;
    const s = ed.settings;
    const key = JSON.stringify([ed.tool, s, !!ed.selection, !!ed.floating, ed.isHolding]);
    if (key === this.lastOptionsKey) return;
    this.lastOptionsKey = key;
    this.fillOptions(this.els.options);
    this.optionsPopRefresh?.();
    queueMicrotask(() => this.layoutChrome());
  }

  /** Re-renders the tool-options popover used on tiny hosts, when open. */
  private optionsPopRefresh: (() => void) | null = null;

  /** Builds the active tool's options into `o`, keeping keyboard focus on the same control. */
  private fillOptions(o: HTMLElement): void {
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
    const name = (t: string) => h("span", { class: "tool-name" }, t);
    const sep = () => h("span", { class: "sep" });
    const hint = (text: string) => h("span", { class: "hint" }, text);
    const tips = [
      { value: "square" as const, icon: "square" as const, title: "Square tip" },
      { value: "round" as const, icon: "round" as const, title: "Round tip" },
    ];
    const act = (n: IconName, title: string, fn: () => void, cls = "icon") =>
      h("button", { type: "button", class: cls, "aria-label": title, title, html: icon(n), onclick: fn });
    switch (ed.tool) {
      case "pencil":
        o.append(name("Pencil"), sep(), ...this.sizeControl(s.size, (n) => ed.updateSettings({ size: n })));
        o.append(sep(), ...this.mirrorControls());
        if (s.size > 2) o.append(this.seg("Tip", s.shape, tips, (v) => ed.updateSettings({ shape: v })));
        if (s.size === 1) o.append(sep(), ...this.toggle("Pixel-perfect", s.pixelPerfect, (v) => ed.updateSettings({ pixelPerfect: v }), "pixelPerfect"));
        break;
      case "eraser":
        o.append(name("Eraser"), sep(), ...this.sizeControl(s.eraserSize, (n) => ed.updateSettings({ eraserSize: n })), sep(), ...this.mirrorControls());
        if (s.eraserSize > 2) o.append(this.seg("Tip", s.shape, tips, (v) => ed.updateSettings({ shape: v })));
        break;
      case "fill":
        o.append(
          name("Fill"),
          sep(),
          this.seg("Fill mode", s.fillGlobal ? "global" : "contiguous", [
            { value: "contiguous", text: "Connected", title: "Fill the connected area" },
            { value: "global", text: "All matching", title: "Fill every pixel of that colour" },
          ], (v) => ed.updateSettings({ fillGlobal: v === "global" })),
          sep(),
          ...this.mirrorControls(),
        );
        break;
      case "picker":
        o.append(name("Eyedropper"), hint(ed.isHolding ? "Release to go back" : matchMedia("(pointer: coarse)").matches ? "Tap a pixel to pick its colour" : "Right-click picks the secondary colour"));
        break;
      case "shape":
        o.append(
          name("Shapes"),
          sep(),
          this.seg("Shape", s.shapeKind, [
            { value: "line", icon: "line", title: "Line (L)" },
            { value: "rect", icon: "rect", title: "Rectangle (U)" },
            { value: "ellipse", icon: "ellipse", title: `Ellipse (${shift}U)` },
          ], (v) => ed.updateSettings({ shapeKind: v })),
        );
        if (s.shapeKind !== "line") o.append(sep(), ...this.toggle("Filled", s.shapeFilled, (v) => ed.updateSettings({ shapeFilled: v }), "fill"));
        o.append(sep(), ...this.mirrorControls());
        break;
      case "select":
      case "move":
        o.append(name(ed.tool === "select" ? "Select" : "Move"));
        if (ed.tool === "select") {
          o.append(
            sep(),
            this.seg("Selection mode", s.selectMode, [
              { value: "rect", text: "Rectangle", title: "Rectangle (M)" },
              { value: "wand", text: "By colour", title: "Select by colour (W)" },
            ], (v) => ed.updateSettings({ selectMode: v })),
          );
        }
        if (ed.selection || ed.floating || ed.tool === "move") {
          o.append(
            sep(),
            act("flipH", "Flip horizontally", () => ed.transform("flipH")),
            act("flipV", "Flip vertically", () => ed.transform("flipV")),
            act("rotate", "Rotate 90°", () => ed.transform("rotate")),
          );
          if (ed.selection && !ed.floating) {
            o.append(
              act("crop", "Crop to selection", () => ed.cropToSelection()),
              act("trash", "Delete pixels (Delete)", () => ed.deleteSelection()),
              act("close", `Deselect (${mod}D)`, () => ed.deselect()),
            );
          }
          if (ed.floating) o.append(sep(), h("button", { type: "button", class: "primary", onclick: () => ed.commitFloating() }, "Done"));
        }
        break;
      case "hand":
        o.append(name("Hand"), hint("Drag to pan"));
        break;
    }
  }

  private lastPaletteKey = "";

  private renderColors(): void {
    const ed = this.editor;
    const e = this.els;
    e.wellA.style.setProperty("--c", toHex(ed.primary));
    e.wellB.style.setProperty("--c", toHex(ed.secondary));
    e.well.setAttribute("aria-label", `Colours: primary ${toHex(ed.primary)}, secondary ${toHex(ed.secondary)}`);
    const key = ed.doc.palette.join(",") + "|" + ed.primary + "|" + ed.secondary;
    if (key === this.lastPaletteKey) return;
    this.lastPaletteKey = key;
    this.colorsRefresh?.();
  }

  /** Re-renders the open colour popover, if any. */
  private colorsRefresh: (() => void) | null = null;

  private lastLayersKey = "";

  private renderLayers(): void {
    const ed = this.editor;
    const doc = ed.doc;
    const e = this.els;
    const key = JSON.stringify([doc.layers, ed.activeLayerId, doc.width, doc.height]);
    if (key !== this.lastLayersKey) {
      this.lastLayersKey = key;
      // Keep keyboard focus on the same control across the rebuild.
      const focused = this.root.activeElement as HTMLElement | null;
      const refocus = this.pendingLayerFocus ?? (focused && e.layerList.contains(focused) ? focused.dataset.key : undefined);
      this.pendingLayerFocus = undefined;
      queueMicrotask(() => {
        if (refocus) (e.layerList.querySelector(`[data-key="${refocus}"]`) as HTMLElement | null)?.focus();
      });
      clear(e.layerList);
      [...doc.layers].reverse().forEach((layer) => {
        const thumb = h("canvas", { class: "thumb", width: Math.min(doc.width, 64), height: Math.min(doc.height, 64), "data-layer": layer.id });
        const name = h("span", { class: "name", title: "Double-click to rename" }, layer.name);
        const li = h(
          "li",
          {
            class: `layer${layer.visible ? "" : " hidden-layer"}${layer.id === ed.activeLayerId ? " selected" : ""}`,
            draggable: "true",
            "data-id": layer.id,
          },
          h(
            "button",
            {
              type: "button",
              class: "layer-select",
              "data-key": `${layer.id}:select`,
              "aria-current": layer.id === ed.activeLayerId ? "true" : undefined,
              title: "Enter renames · Alt+↑/↓ reorders",
            },
            thumb,
            h("span", { class: "text" }, name, h("span", { class: "sub" }, layer.locked ? "Locked" : !layer.visible ? "Hidden" : layer.alphaLocked ? "Transparency locked" : layer.opacity < 1 ? `${Math.round(layer.opacity * 100)}%` : "")),
          ),
          h("button", {
            type: "button",
            class: "icon",
            "data-key": `${layer.id}:eye`,
            "aria-label": layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`,
            title: layer.visible ? "Hide" : "Show",
            html: icon(layer.visible ? "eye" : "eyeOff"),
            onclick: (ev: Event) => {
              ev.stopPropagation();
              doc.updateLayer(layer.id, { visible: !layer.visible }, layer.visible ? "Hide layer" : "Show layer");
            },
          }),
          h("button", {
            type: "button",
            class: "icon",
            "data-key": `${layer.id}:lock`,
            "aria-label": layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`,
            title: layer.locked ? "Unlock" : "Lock",
            "aria-pressed": String(layer.locked),
            html: icon(layer.locked ? "lock" : "unlock"),

            onclick: (ev: Event) => {
              ev.stopPropagation();
              doc.updateLayer(layer.id, { locked: !layer.locked }, layer.locked ? "Unlock layer" : "Lock layer");
            },
          }),
        );
        li.addEventListener("click", () => ed.setActiveLayer(layer.id));
        li.querySelector(".layer-select")!.addEventListener("keydown", (rawEv) => {
          const ev = rawEv as KeyboardEvent;
          const idx = doc.layerIndex(layer.id);
          if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
            ev.preventDefault();
            ev.stopPropagation();
            const delta = ev.key === "ArrowUp" ? 1 : -1;
            if (ev.altKey) this.attempt(() => doc.moveLayer(layer.id, idx + delta));
            else {
              const next = doc.layers[idx + delta];
              if (next) ed.setActiveLayer(next.id);
            }
            queueMicrotask(() => (e.layerList.querySelector(".layer.selected .layer-select") as HTMLElement | null)?.focus());
          } else if (ev.key === "F2" || ev.key === "Enter") {
            ev.preventDefault();
            ev.stopPropagation();
            this.renameLayer(name, layer.id);
          }
        });
        name.addEventListener("dblclick", () => this.renameLayer(name, layer.id));
        li.addEventListener("dragstart", (ev) => {
          ev.dataTransfer?.setData("text/x-layer", layer.id);
          if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "move";
        });
        li.addEventListener("dragover", (ev) => {
          if ([...(ev.dataTransfer?.types ?? [])].includes("text/x-layer")) ev.preventDefault();
        });
        li.addEventListener("drop", (ev) => {
          const id = ev.dataTransfer?.getData("text/x-layer");
          if (!id) return;
          ev.preventDefault();
          ev.stopPropagation();
          this.attempt(() => doc.moveLayer(id, doc.layerIndex(layer.id)));
        });
        e.layerList.append(li);
      });
      this.queueThumbs();
    }
    // Opacity of the active layer: mounted once, updated in place so a
    // keyboard or pointer adjustment never loses focus mid-gesture.
    const layer = ed.activeLayer;
    if (!this.opacityRange) {
      const range = h("input", { type: "range", min: 0, max: 100, "aria-label": "Layer opacity" });
      const out = h("output", {});
      let editing: string | null = null;
      const begin = () => (editing ??= this.editor.activeLayerId);
      range.addEventListener("pointerdown", begin);
      range.addEventListener("focus", begin);
      range.addEventListener("blur", () => (editing = null));
      range.addEventListener("input", () => {
        begin();
        out.textContent = `${range.value}%`;
      });
      range.addEventListener("change", () => {
        const id = editing ?? this.editor.activeLayerId;
        this.attempt(() => this.editor.doc.updateLayer(id, { opacity: Number(range.value) / 100 }, "Layer opacity"));
        if (this.root.activeElement !== range) editing = null;
      });
      e.layerProps.append(h("span", { class: "muted" }, "Opacity"), range, out);
      this.opacityRange = range;
      this.opacityOut = out;
    }
    if (this.root.activeElement !== this.opacityRange) this.opacityRange.value = String(Math.round(layer.opacity * 100));
    this.opacityOut!.textContent = `${this.opacityRange.value}%`;
  }

  private opacityRange: HTMLInputElement | null = null;
  private dialogCount = 0;
  /** Last export scale chosen per format (starts at 1×, like the API). */
  private exportScale: Record<string, number> = {};
  /** True while the canvas crosshair is driven by the keyboard (pointer movement clears it). */
  private kbdCursor = false;

  /** Undo or redo, announcing what changed (WCAG 4.1.3 status messages). */
  undoAnnounced(): void {
    const label = this.editor.doc.history.undoLabel;
    this.editor.undo();
    if (label) this.announce(`Undid ${label}`);
  }

  redoAnnounced(): void {
    const label = this.editor.doc.history.redoLabel;
    this.editor.redo();
    if (label) this.announce(`Redid ${label}`);
  }

  private lastAnnouncedTool = "";
  private lastCounts: { doc: PixelDocument; layers: number; frames: number } | null = null;

  /** Polite screen-reader announcement. */
  private announce(text: string): void {
    // A repeated message gets a no-break space so VoiceOver announces it again.
    this.els.live.textContent = this.els.live.textContent === text ? `${text}\u00a0` : text;
  }

  private announceZoom(): void {
    this.announce(`Zoom ${Math.round((this.viewport.zoom * 100) / this.viewport.dpr)}%`);
  }
  /** Cancels an in-flight export (Esc in the export dialog). */
  private exportAbort: AbortController | null = null;
  private lastPressed: HTMLButtonElement | null = null;
  private opacityOut: HTMLOutputElement | null = null;
  private pendingLayerFocus: string | undefined;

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
      this.pendingLayerFocus = `${id}:select`;
      if (commit && v && v !== layer.name) this.attempt(() => doc.updateLayer(id, { name: v }, "Rename layer"));
      else {
        this.lastLayersKey = "";
        this.renderLayers();
      }
    };
    input.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") finish(true);
      if (ev.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
  }

  private lastFramesKey = "";

  private renderFrames(): void {
    const ed = this.editor;
    const doc = ed.doc;
    const e = this.els;
    const key = JSON.stringify([doc.frames.map((f) => f.id), doc.width, doc.height]);
    const active = doc.frame(ed.activeFrameId);
    if (active && this.root.activeElement !== e.frameDuration) e.frameDuration.value = String(active.duration);
    if (key === this.lastFramesKey) {
      // Same frames: only the selection moved. Patch tiles in place.
      for (const t of e.frameList.querySelectorAll<HTMLElement>(".frame")) {
        const on = t.dataset.id === ed.activeFrameId;
        if (t.classList.contains("frame-current") === on) continue;
        t.classList.toggle("frame-current", on);
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        if (on) {
          const list = e.frameList;
          const l = t.offsetLeft;
          if (l < list.scrollLeft || l + t.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollLeft = l - (list.clientWidth - t.offsetWidth) / 2;
          if (list.contains(this.root.activeElement)) t.focus({ preventScroll: true });
        }
      }
      return;
    }
    this.lastFramesKey = key;
    this.staleFrameThumbs.all = true;
    const hadFocus = !!this.root.activeElement && e.frameList.contains(this.root.activeElement);
    if (hadFocus) queueMicrotask(() => (e.frameList.querySelector(".frame-current") as HTMLElement | null)?.focus());
    clear(e.frameList);
    doc.frames.forEach((f, i) => {
      const c = h("canvas", { width: Math.min(doc.width, 64), height: Math.min(doc.height, 64), "data-frame": f.id });
      const btn = h(
        "button",
        {
          type: "button",
          class: `frame${f.id === ed.activeFrameId ? " frame-current" : ""}`,
          role: "option",
          "aria-selected": String(f.id === ed.activeFrameId),
          tabindex: f.id === ed.activeFrameId ? 0 : -1,
          "aria-label": `Frame ${i + 1}`,
          "data-id": f.id,
          onclick: () => ed.setActiveFrame(f.id),
          draggable: "true",
        },
        c,
        h("span", { class: "num" }, String(i + 1)),
      );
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
    const cur = e.frameList.querySelector<HTMLElement>(".frame-current");
    if (cur) e.frameList.scrollLeft = cur.offsetLeft - (e.frameList.clientWidth - cur.offsetWidth) / 2;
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

  private paintThumb(canvas: HTMLCanvasElement, data: Uint8ClampedArray<ArrayBuffer>, tw: number, th: number): void {
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
    canvas.getContext("2d")!.putImageData(new ImageData(data, tw, th), 0, 0);
  }

  private markThumbs(frameId: string, layerId: string | null | undefined, rect: unknown): void {
    if (!rect || !layerId) {
      this.staleLayerThumbs.all = true;
      this.staleFrameThumbs.all = true;
    } else {
      if (frameId === this.editor.activeFrameId) this.staleLayerThumbs.ids.add(layerId);
      this.staleFrameThumbs.ids.add(frameId);
    }
    this.queueThumbs();
  }

  private drawThumbs(): void {
    const doc = this.editor.doc;
    const active = this.editor.activeFrameId;
    const [tw, th] = this.thumbSize();
    // A panel's staleness is cleared only when that panel was actually drawn.
    if (this.drawerOpen) {
      const st = this.staleLayerThumbs;
      for (const c of this.els.layerList.querySelectorAll<HTMLCanvasElement>("canvas[data-layer]")) {
        const id = c.dataset.layer!;
        if (doc.layer(id) && (st.all || st.ids.has(id))) this.paintThumb(c, doc.sample(active, tw, th, id), tw, th);
      }
      this.staleLayerThumbs = { all: false, ids: new Set() };
    }
    if (this.framesOpen) {
      const st = this.staleFrameThumbs;
      for (const c of this.els.frameList.querySelectorAll<HTMLCanvasElement>("canvas[data-frame]")) {
        const id = c.dataset.frame!;
        if (doc.frame(id) && (st.all || st.ids.has(id))) this.paintThumb(c, doc.sample(id, tw, th), tw, th);
      }
      this.staleFrameThumbs = { all: false, ids: new Set() };
    }
  }

  // ================================================================== panels

  /** Small compact hosts have room for one sheet at a time. */
  private get oneSheet(): boolean {
    return this.app.clientWidth <= 640 && this.app.clientHeight < 600;
  }

  toggleDrawer(open = !this.drawerOpen, user = true): void {
    if (user) this.drawerTouched = true;
    if (open && this.framesOpen && this.oneSheet) this.toggleFrames(false);
    this.drawerOpen = open;
    this.els.drawer.hidden = !open;
    queueMicrotask(() => this.viewport.refit());
    this.els.layersBtn.setAttribute("aria-pressed", String(open));
    if (open) {
      this.lastLayersKey = "";
      this.staleLayerThumbs.all = true;
      this.renderLayers();
    }
  }

  toggleFrames(open = !this.framesOpen): void {
    if (open && this.drawerOpen && this.oneSheet) this.toggleDrawer(false, false);
    this.framesOpen = open;
    this.app.classList.toggle("animating", open);
    queueMicrotask(() => this.layoutChrome());
    queueMicrotask(() => this.viewport.refit());
    if (!open) this.framesDismissed = true;
    this.els.frames.hidden = !open;
    this.els.animateBtn.setAttribute("aria-pressed", String(open));
    if (open) {
      this.lastFramesKey = "";
      this.staleFrameThumbs.all = true;
      this.renderFrames();
    } else {
      this.stopPlay();
    }
  }

  togglePlay(): void {
    if (this.playing) return this.stopPlay();
    const ed = this.editor;
    if (ed.doc.frames.length < 2) return;
    ed.commitFloating();
    this.els.playBtn.innerHTML = icon("pause");
    this.els.playBtn.setAttribute("aria-label", "Pause");
    // Deadline-based: each frame is due at a cumulative time; overdue frames are
    // skipped so playback keeps real time even when a frame paints slowly.
    ed.setPlayFrame(ed.activeFrameId);
    const dur = () => ed.doc.frame(ed.displayFrameId)?.duration ?? 100;
    let due = performance.now() + dur();
    const tick = () => {
      const frames = ed.doc.frames;
      let i = ed.doc.frameIndex(ed.displayFrameId);
      const now = performance.now();
      let guard = 0;
      while (now >= due && guard++ < frames.length * 4) {
        i = (i + 1) % frames.length;
        due += frames[i]!.duration;
      }
      if (guard >= frames.length * 4) due = now + frames[i]!.duration;
      if (frames[i]!.id !== ed.displayFrameId) ed.setPlayFrame(frames[i]!.id);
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
  }

  notify(message: string, tone: "info" | "error" = "info"): void {
    const n = this.els.notice;
    n.textContent = message;
    n.dataset.tone = tone;
    n.hidden = false;
    this.els.live.textContent = message;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => (n.hidden = true), tone === "error" ? 6000 : 2600);
  }

  // ================================================================== popovers & menus

  private closePopover(): void {
    this.repositionPopover = null;
    this.app.querySelector('[aria-expanded="true"]')?.setAttribute("aria-expanded", "false");
    this.popoverCleanup?.();
    this.popoverCleanup = null;
    this.popover?.remove();
    this.popover = null;
  }

  private openPopover(anchor: HTMLElement, content: HTMLElement, placement: "below" | "above" | "beside" = "below", keepOpen?: () => boolean): void {
    this.closePopover();
    const pop = h("div", { class: "pop" }, content);
    this.app.append(pop);
    // `.app` is a size container, so it is the containing block for fixed
    // descendants: position relative to it, not the viewport. This keeps
    // popovers correct when the editor is embedded anywhere on a page.
    const place = () => {
    const box = this.app.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const r = { left: a.left - box.left, right: a.right - box.left, top: a.top - box.top, bottom: a.bottom - box.top };
    // Layout size, not the visual size: the entry animation scales the box.
    const pr = { width: pop.offsetWidth, height: pop.offsetHeight };
    const vw = box.width;
    const vh = box.height;
    let left: number;
    let top: number;
    if (placement === "beside") {
      // To the right of a vertical toolbar, centred on the anchor.
      left = Math.min(r.right + 10, vw - pr.width - 8);
      top = Math.min(Math.max(8, (r.top + r.bottom) / 2 - pr.height / 2), vh - pr.height - 8);
    } else {
      left = Math.min(Math.max(8, r.left), vw - pr.width - 8);
      top = placement === "below" ? r.bottom + 6 : r.top - pr.height - 6;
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
    left = Math.max(8, left);
    top = Math.max(8, top);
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
    this.popover = pop;
    const onDown = (ev: PointerEvent) => {
      const path = ev.composedPath();
      if (!path.includes(pop) && !path.includes(anchor) && !keepOpen?.()) this.closePopover();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        this.closePopover();
        anchor.focus();
      }
    };
    const armTimer = setTimeout(() => window.addEventListener("pointerdown", onDown, true));
    pop.addEventListener("keydown", onKey);
    this.popoverCleanup = () => {
      clearTimeout(armTimer);
      window.removeEventListener("pointerdown", onDown, true);
    };
    (pop.querySelector("button, input, [tabindex]") as HTMLElement | null)?.focus();
  }

  private menu(anchor: HTMLElement, items: Array<{ label: string; icon?: IconName; kbd?: string; run: () => void; disabled?: boolean } | "sep">, placement?: "below" | "above"): void {
    const m = h("div", { class: "menu", role: "menu" });
    // Never a leading, trailing or doubled separator.
    items = items.filter((it, i, a) => it !== "sep" || (i > 0 && i < a.length - 1 && a[i - 1] !== "sep"));
    for (const it of items) {
      if (it === "sep") {
        m.append(h("hr"));
        continue;
      }
      m.append(
        h(
          "button",
          {
            type: "button",
            role: "menuitem",
            disabled: it.disabled,
            onclick: () => {
              this.closePopover();
              try {
                it.run();
              } catch (err) {
                if (!(err instanceof EditRefusedError)) this.notify(err instanceof Error ? err.message : String(err), "error");
              }
            },
          },
          it.icon ? h("span", { html: icon(it.icon) }) : h("span", { style: "width:18px;flex:none" }),
          it.label,
          it.kbd ? h("span", { class: "kbd" }, it.kbd) : null,
        ),
      );
    }
    m.addEventListener("keydown", (ev) => {
      if (ev.key === "Tab") {
        ev.preventDefault();
        ev.stopPropagation();
        this.closePopover();
        anchor.focus();
        return;
      }
      const btns = [...m.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      const i = btns.indexOf(this.root.activeElement as HTMLButtonElement);
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        ev.stopPropagation();
        btns[(i + (ev.key === "ArrowDown" ? 1 : -1) + btns.length) % btns.length]?.focus();
      }
    });
    this.openPopover(anchor, m, placement);
  }

  private openDocMenu(): void {
    this.menu(this.els.docBtn, [
      { label: "New…", icon: "plus", kbd: `${mod}${alt}N`, disabled: !this.editor.doc.can("replaceDocument"), run: () => this.openNewDialog() },
      { label: "Open…", icon: "folder", kbd: `${mod}O`, disabled: !this.editor.doc.can("replaceDocument"), run: () => void this.openFromPicker() },
      { label: this.opts.onSave ? (this.opts.saveLabel ?? "Save") : "Save project", icon: "save", kbd: `${mod}S`, run: () => void this.save() },
      ...(this.opts.onSave && this.opts.projectDownload !== false ? [{ label: "Download project file", icon: "download" as IconName, run: () => void this.downloadProject() }] : []),
      "sep",
      { label: "Undo", icon: "undo", kbd: `${mod}Z`, disabled: !this.editor.doc.history.canUndo, run: () => this.undoAnnounced() },
      { label: "Redo", icon: "redo", kbd: `${mod}${shift}Z`, disabled: !this.editor.doc.history.canRedo, run: () => this.redoAnnounced() },
      "sep",
      { label: "Rename…", icon: "pencil", run: () => this.openRenameDialog() },
      { label: "Canvas size…", icon: "crop", disabled: !this.editor.doc.can("canvasSize"), run: () => this.openResizeDialog() },
      { label: "Export…", icon: "share", kbd: `${mod}${shift}E`, disabled: !this.editor.doc.can("export"), run: () => this.openExportDialog() },
      "sep",
      { label: "Fit to window", icon: "fit", kbd: "0", run: () => this.viewport.fit() },
      { label: this.drawerOpen ? "Hide layers" : "Show layers", icon: "layers", run: () => this.toggleDrawer() },
      { label: this.framesOpen ? "Hide timeline" : "Show timeline", icon: "frames", run: () => this.toggleFrames() },
      "sep",
      "sep",
      { label: matchMedia("(pointer: coarse)").matches ? "Gestures & shortcuts" : "Keyboard shortcuts", icon: "keyboard" as IconName, kbd: "?", run: () => this.openShortcuts() },
    ]);
  }

  private openViewMenu(): void {
    const v = this.viewport;
    this.menu(this.els.zoom, [
      { label: "Zoom in", kbd: "+", run: () => v.zoomStep(1) },
      { label: "Zoom out", kbd: "−", run: () => v.zoomStep(-1) },
      { label: "Fit to window", kbd: "0", run: () => v.fit() },
      { label: "Actual size", kbd: "1", run: () => v.actualSize() },
      "sep",
      { label: v.grid ? "Hide pixel grid" : "Show pixel grid", kbd: `${mod}'`, run: () => this.toggleGrid() },
      { label: v.showRulers ? "Hide rulers" : "Show rulers", run: () => { v.showRulers = !v.showRulers; v.center(); } },
      { label: this.editor.onionSkin ? "Hide onion skin" : "Show onion skin", kbd: "O", run: () => this.editor.setOnionSkin(!this.editor.onionSkin) },
      { label: "Focus mode", kbd: "F", run: () => this.setFocusMode(true) },
    ]);
  }

  private openPaletteMenu(anchor: HTMLElement): void {
    const ed = this.editor;
    this.menu(
      anchor,
      [
        { label: "Load palette…", icon: "folder", run: () => void this.loadPalette() },
        { label: "Save palette (.hex)", icon: "download", run: () => downloadBlob(new Blob([paletteToHexText(ed.doc.palette)], { type: "text/plain" }), `${sanitizeFilename(this.title)}.hex`) },
        { label: "Colours used in image", run: () => {
          const datas: Uint32Array[] = [];
          for (const l of ed.doc.layers) for (const f of ed.doc.frames) if (ed.doc.hasCel(l.id, f.id)) datas.push(ed.doc.cel(l.id, f.id).data);
          const colors = collectColors(datas, 256);
          if (colors.length) ed.doc.setPalette(colors, "Palette from image");
          else this.notify("The image has no colours yet.");
        } },
        { label: "Default palette", run: () => ed.doc.setPalette(DEFAULT_PALETTE, "Reset palette") },
      ],
      "above",
    );
  }

  private colorsPinned = false;

  /**
   * The colour popover: primary/secondary targets, the palette, and a picker.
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
        title: `${label} — ${w === "primary" ? "click paints" : "right-click paints"}`,
        onclick: () => {
          which = w;
          sync();
          picker.set(current());
        },
      });
    const tPrimary = target("primary", "Primary");
    const tSecondary = target("secondary", "Secondary");
    const whichLabel = h("span", { class: "which" });
    const pin = h("button", {
      type: "button",
      class: "icon pin",
      html: icon("palette"),
      onclick: () => {
        this.colorsPinned = !this.colorsPinned;
        sync();
      },
    });
    const header = h(
      "div",
      { class: "targets", role: "radiogroup", "aria-label": "Colour to edit" },
      tPrimary,
      tSecondary,
      whichLabel,
      h("span", { class: "grow" }),
      h("button", { type: "button", class: "icon", "aria-label": "Swap colours", title: "Swap (X)", html: icon("swap"), onclick: () => ed.swapColors() }),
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
      ed.doc.palette.forEach((c, i) => {
        const b = h("button", {
          type: "button",
          class: "swatch checks",
          role: "option",
          "data-hex": toHex(c),
          "aria-label": toHex(c),
          title: `${toHex(c)} · ${alt.replace("+", "")}-click removes`,
          style: `--c:${toHex(c)}`,
        });
        b.addEventListener("click", (ev) => {
          if (ev.altKey) ed.doc.setPalette(ed.doc.palette.filter((_, j) => j !== i), "Remove colour");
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
      class: "swatch add",
      "aria-label": "Add this colour to the palette",
      title: "Add to palette",
      html: icon("plus"),
      onclick: () => {
        const c = current();
        if (!ed.doc.palette.includes(c)) ed.doc.setPalette([...ed.doc.palette, c], "Add colour");
      },
    });
    const paletteMenu = h("button", { type: "button", "aria-label": "Palette actions", "aria-haspopup": "menu", html: icon("more") });
    paletteMenu.addEventListener("click", () => this.openPaletteMenu(paletteMenu));

    const picker = createColorPicker(current(), (c) => set(c));
    const scroller = h(
      "div",
      { class: "colors-body" },
      h("div", { class: "section-title" }, h("span", {}, "Palette"), h("span", { class: "title-actions" }, add, paletteMenu)),
      h("div", { class: "palette-row" }, grid),
      picker.el,
    );
    const body = h("div", { class: "colors", role: "dialog", "aria-label": "Colours" }, header, scroller);

    /** Patches everything in place: no element the user is touching is ever replaced. */
    const sync = () => {
      const key = ed.doc.palette.join(",");
      if (key !== paletteKey) {
        paletteKey = key;
        buildSwatches();
      }
      tPrimary.style.setProperty("--c", toHex(ed.primary));
      tSecondary.style.setProperty("--c", toHex(ed.secondary));
      tPrimary.setAttribute("aria-label", `Primary colour ${toHex(ed.primary)}`);
      tSecondary.setAttribute("aria-label", `Secondary colour ${toHex(ed.secondary)}`);
      tPrimary.setAttribute("aria-checked", String(which === "primary"));
      tSecondary.setAttribute("aria-checked", String(which === "secondary"));
      whichLabel.textContent = which === "primary" ? "Primary" : "Secondary";
      pin.setAttribute("aria-pressed", String(this.colorsPinned));
      pin.setAttribute("aria-label", this.colorsPinned ? "Unpin colours" : "Keep colours open");
      pin.title = this.colorsPinned ? "Unpin" : "Keep open";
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
    const compact = this.app.clientWidth <= 640;
    this.openPopover(this.els.well, body, compact ? "above" : "beside", () => this.colorsPinned);
  }

  /** Narrowest hosts: every tool in a popover above the single-tool dock. */
  private openToolsPopover(anchor: HTMLElement): void {
    const box = h("div", { class: "tools-pop", role: "toolbar", "aria-label": "Tools" });
    for (const t of TOOLS.filter((x) => this.editor.toolAllowed(x.id))) {
      box.append(h("button", {
        type: "button",
        "aria-label": t.name,
        "aria-pressed": String(this.editor.tool === t.id),
        title: t.name,
        html: icon(t.icon),
        onclick: () => {
          this.editor.setTool(t.id);
          this.closePopover();
          anchor.isConnected && this.els.rail.querySelector<HTMLElement>(`[data-tool="${t.id}"]`)?.focus();
        },
      }));
    }
    this.openPopover(anchor, box, "above");
  }

  /** Tiny hosts: the active tool's options in a popover instead of a bar. */
  private openOptionsPopover(): void {
    const box = h("div", { class: "options-pop", role: "toolbar", "aria-label": "Tool options" });
    this.fillOptions(box);
    this.optionsPopRefresh = () => {
      if (box.isConnected) this.fillOptions(box);
      else this.optionsPopRefresh = null;
    };
    this.openPopover(this.els.optionsMore, box, "above");
  }

  private openFrameMenu(anchor: HTMLElement): void {
    const ed = this.editor;
    const doc = ed.doc;
    this.menu(anchor, [
      { label: "Previous frame", icon: "prev", kbd: ",", run: () => ed.stepFrame(-1) },
      { label: "Next frame", icon: "next", kbd: ".", run: () => ed.stepFrame(1) },
      { label: ed.onionSkin ? "Hide onion skin" : "Show onion skin", icon: "onion", kbd: "O", run: () => ed.setOnionSkin(!ed.onionSkin) },
      { label: "Duplicate frame", icon: "duplicate", kbd: `${shift}${alt}N`, run: () => ed.addFrame(true) },
      { label: "Frame duration…", icon: "sliders", run: () => this.openDurationDialog() },
      { label: "Move earlier", disabled: doc.frameIndex(ed.activeFrameId) <= 0, run: () => doc.moveFrame(ed.activeFrameId, doc.frameIndex(ed.activeFrameId) - 1) },
      { label: "Move later", disabled: doc.frameIndex(ed.activeFrameId) >= doc.frames.length - 1, run: () => doc.moveFrame(ed.activeFrameId, doc.frameIndex(ed.activeFrameId) + 1) },
      "sep",
      { label: "Delete frame", icon: "trash", disabled: doc.frames.length <= 1, run: () => doc.removeFrame(ed.activeFrameId) },
    ], "above");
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
      { label: "Set", primary: true, run: () => doc.updateLayer(l.id, { opacity: Number(range.value) / 100 }, "Layer opacity") },
    ]);
  }

  private openDurationDialog(): void {
    const f = this.editor.doc.frame(this.editor.activeFrameId);
    if (!f) return;
    const input = h("input", { type: "number", min: 10, max: 10000, step: 10, value: f.duration, "aria-label": "Duration in milliseconds" });
    this.dialog("Frame duration", h("div", { class: "row" }, h("span", {}, "Duration"), input, h("span", { class: "muted" }, "ms")), [
      { label: "Cancel", run: () => {} },
      { label: "Set", primary: true, run: () => {
        const v = Number(input.value);
        if (!Number.isFinite(v) || v < 10 || v > 10000) throw new Error("Enter a duration from 10 to 10000 ms.");
        this.editor.doc.setFrameDuration(f.id, v);
      } },
    ]);
  }

  private openLayerMenu(anchor: HTMLElement): void {
    const ed = this.editor;
    const doc = ed.doc;
    const idx = doc.layerIndex(ed.activeLayerId);
    this.menu(anchor, [
      { label: "Rename", run: () => {
        const el = this.els.layerList.querySelector(".layer.selected .name") as HTMLElement | null;
        if (el) this.renameLayer(el, ed.activeLayerId);
      } },
      { label: "Duplicate", run: () => this.duplicateLayer() },
      { label: "Opacity…", run: () => this.openOpacityDialog() },
      { label: doc.layer(ed.activeLayerId)?.alphaLocked ? "Unlock transparency" : "Lock transparency", run: () => {
        const l = doc.layer(ed.activeLayerId)!;
        doc.updateLayer(l.id, { alphaLocked: !l.alphaLocked }, l.alphaLocked ? "Unlock transparency" : "Lock transparency");
        this.announce(doc.layer(l.id)?.alphaLocked ? "Transparency locked" : "Transparency unlocked");
      } },
      "sep",
      { label: "Move up", disabled: idx >= doc.layers.length - 1, run: () => doc.moveLayer(ed.activeLayerId, idx + 1) },
      { label: "Move down", disabled: idx <= 0, run: () => doc.moveLayer(ed.activeLayerId, idx - 1) },
      { label: "Merge down", disabled: idx <= 0, run: () => doc.mergeDown(ed.activeLayerId) },
      "sep",
      { label: "Delete layer", disabled: doc.layers.length <= 1, run: () => doc.removeLayer(ed.activeLayerId) },
    ]);
  }

  // ================================================================== dialogs

  /** Wraps a native select so it carries the same chevron as the rest of the UI. */
  private selectBox(select: HTMLSelectElement): HTMLElement {
    return h("span", { class: "select-box" }, select, h("span", { class: "chev", html: icon("chevronDown") }));
  }

  private dialog(title: string, body: HTMLElement, actions: Array<{ label: string; primary?: boolean; danger?: boolean; run: () => boolean | void | Promise<boolean | void> }>): HTMLDialogElement {
    this.closePopover();
    const titleId = `pe-dlg-${++this.dialogCount}`;
    const d = h("dialog", { "aria-labelledby": titleId, "aria-modal": "true", tabindex: -1 });
    const form = h("form", { method: "dialog" });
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
            type: a.primary ? "submit" : "button",
            class: a.primary ? "primary" : a.danger ? "danger" : "btn",
            autofocus: a.primary ? true : undefined,
            onclick: async (ev: Event) => {
              ev.preventDefault();
              const btn = ev.currentTarget as HTMLButtonElement;
              if (btn.dataset.busy) return;
              btn.dataset.busy = "1";
              if (a.primary) {
                // No double submits while work is pending. Focus moves to Cancel first, so Escape
                // still reaches the dialog (a disabled focused button drops focus to <body>).
                if (this.root.activeElement === btn) (d.querySelector<HTMLElement>(".actions button:not(.primary)") ?? d).focus();
                btn.disabled = true;
              }
              try {
                const keep = await a.run();
                if (keep !== false) d.close();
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
        const items = [...d.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])")];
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
        this.exportAbort?.abort();
        d.close();
      }
    });
    d.addEventListener("close", () => {
      // Closing the dialog by any route (Cancel, Escape, teardown) cancels its pending work.
      this.exportAbort?.abort();
      scrim.remove();
      for (const el of madeInert) el.inert = false;
      // Return focus to whatever opened the dialog (or the canvas).
      const back = invoker && invoker.isConnected && !invoker.closest("[inert]") ? invoker : this.els.canvas;
      back.focus({ preventScroll: true });
    });
    this.app.append(scrim);
    d.show();
    (d.querySelector("[autofocus]") as HTMLElement | null)?.focus({ preventScroll: true });
    d.scrollTop = 0;
    return d;
  }

  private async confirmDiscard(): Promise<boolean> {
    if (!this.editor.dirty) return true;
    return new Promise((resolve) => {
      let answered = false;
      const d = this.dialog("Discard unsaved changes?", h("p", { style: "margin:0;color:var(--pe-label-2)" }, `“${this.title}” has changes that are not saved.`), [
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
    const bgSel = h("select", { "aria-label": "Background" }, h("option", { value: "transparent" }, "Transparent"), h("option", { value: "white" }, "White"), h("option", { value: "secondary" }, "Secondary colour"));
    this.dialog(
      "New sprite",
      h("div", { style: "display:grid;gap:10px" },
        h("div", { class: "row" }, h("span", {}, "Size"), f.wi, h("span", {}, "×"), f.hi, h("span", { style: "color:var(--pe-label-2)" }, "px")),
        presets,
        h("div", { class: "row" }, h("span", {}, "Background"), this.selectBox(bgSel))),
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
    this.dialog("Rename", input, [
      { label: "Cancel", run: () => {} },
      { label: "Rename", primary: true, run: () => {
        const v = input.value.trim();
        if (!v) throw new Error("Give the sprite a name.");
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
    const names: Record<Anchor, string> = { nw: "Top left", n: "Top", ne: "Top right", w: "Left", c: "Centre", e: "Right", sw: "Bottom left", s: "Bottom", se: "Bottom right" };
    for (const a of anchors) grid.append(h("button", { type: "button", role: "radio", "data-a": a, "aria-label": names[a], title: names[a], onclick: () => { anchor = a; paint(); } }));
    paint();
    this.dialog(
      "Canvas size",
      h("div", { style: "display:grid;gap:10px" },
        h("div", { class: "row" }, h("span", {}, "Size"), f.wi, h("span", {}, "×"), f.hi),
        h("div", { class: "row" }, h("span", {}, "Anchor"), grid),
        h("p", { style: "margin:0;color:var(--pe-label-2)" }, "Adds or trims space around the art. Pixels are never scaled.")),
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

  openExportDialog(): void {
    if (!this.allowed("export")) return;
    const doc = this.editor.doc;
    const multi = doc.frames.length > 1;
    const fmt = h("select", { "aria-label": "Format" },
      h("option", { value: "png" }, multi ? "PNG — current frame" : "PNG"),
      multi ? h("option", { value: "gif" }, "GIF — animation") : null,
      multi ? h("option", { value: "spritesheet" }, "PNG — sprite sheet") : null,
    );
    if (multi) fmt.value = "gif";
    // Scale: 1x, 2x, 4x, 8x or Custom (a number field appears only for Custom).
    const scale = { value: String(this.exportScale[fmt.value] ?? 1), max: "64" };
    let actionBtns: HTMLButtonElement[] = [];
    const scaleNum = h("input", { type: "number", min: 1, max: 64, value: scale.value, "aria-label": "Custom scale", style: "width:64px", hidden: true });
    let custom = ![1, 2, 4, 8].includes(Number(scale.value));
    const name = h("input", { type: "text", value: sanitizeFilename(this.title), "aria-label": "File name", style: "flex:1" });
    const info = h("output", { class: "muted" });
    const presets = h("div", { class: "seg", role: "radiogroup", "aria-label": "Scale" });
    const upd = () => {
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
        : `${doc.width * s * cols} × ${doc.height * s * rows} px${sheet && rows > 1 ? ` · ${cols} × ${rows} frames` : ""}${over ? ` · up to ${max}× for this image` : ""}`;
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
      scale.value = String(this.exportScale[fmt.value] ?? 1);
      custom = ![1, 2, 4, 8].includes(Number(scale.value));
      upd();
    });
    upd();
    const exportDialog = this.dialog(
      "Export",
      h("div", { style: "display:grid;gap:10px" },
        h("div", { class: "row" }, h("span", {}, "Format"), this.selectBox(fmt)),
        h("div", { class: "row" }, h("span", {}, "Scale"), presets, scaleNum),
        h("div", { class: "row" }, h("span", {}, "Size"), info),
        h("div", { class: "row" }, h("span", {}, "File name"), name)),
      [
        { label: "Cancel", run: () => {} },
        { label: doc.frames.length > 1 ? "Copy current frame" : "Copy image", run: async () => {
          const ok = await copyImageToClipboard(flattenFrame(doc, this.editor.activeFrameId, Number(scale.value)));
          this.notify(ok ? "Copied to clipboard" : "This browser does not allow copying images.", ok ? "info" : "error");
        } },
        { label: "Download", primary: true, run: async () => {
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
    actionBtns = [...exportDialog.querySelectorAll<HTMLButtonElement>(".actions button")].slice(1);
  }

  openShortcuts(): void {
    const rows: Array<[string, Array<[string, string]>]> = [
      ["Touch", [["Zoom", "Pinch"], ["Pan", "Two-finger drag"], ["Cancel a stroke", "Second finger"], ["Pen", "Draws; the palm is ignored"]]],
      ["Tools", [["Pencil", "B"], ["Eraser", "E"], ["Fill", "G"], ["Eyedropper", "I"], ["Rectangle / ellipse", `U / ${shift}U`], ["Line", "L"], ["Select", "M"], ["Select by colour", "W"], ["Move", "V"], ["Pan (hold)", "Space"], ["Pick colour (hold)", alt.replace("+", "")]]],
      ["Drawing", [["Mirror left and right", `${shift}S`], ["Move crosshair (canvas focused)", "Arrows (Shift ×8)"], ["Apply tool / place endpoint", "Enter"], ["Brush size", "[ ]"], ["Swap colours", "X"], ["Secondary colour", "Right-click"], ["Constrain shape", `${shift.replace("+", "")} drag`], ["Undo", `${mod}Z`], ["Redo", `${mod}${shift}Z`]]],
      ["Selection", [["Select all", `${mod}A`], ["Deselect", `${mod}D`], ["Invert", `${shift}I`], ["Copy / cut / paste", `${mod}C / X / V`], ["Nudge", "Arrows (Shift ×8)"], ["Place / cancel", "Enter / Esc"], ["Delete pixels", "Delete"]]],
      ["View", [["Zoom", "+ / − / wheel / pinch"], ["Fit", "0"], ["Actual size", "1"], ["Grid", `${mod}'`], ["Focus mode", "F"]]],
      ["Animation", [["New frame", `${alt}N`], ["Duplicate frame", `${shift}${alt}N`], ["Previous / next", ", / ."], ["Play / pause", "Enter"], ["Onion skin", "O"], ["New layer", `${shift}N`]]],
      ["File", [["New", `${mod}${alt}N`], ["Open", `${mod}O`], ["Save", `${mod}S`], ["Export", `${mod}${shift}E`]]],
    ];
    const coarse = matchMedia("(any-pointer: coarse)").matches;
    const sheet = h("div", { class: "sheet" });
    for (const [group, items] of rows) {
      if (group === "Touch" && !coarse) continue;
      sheet.append(h("section", {}, h("h3", {}, group), ...items.map(([a, b]) => h("div", {}, h("span", {}, a), h("kbd", {}, b)))));
    }
    const d = this.dialog(coarse ? "Gestures & shortcuts" : "Keyboard shortcuts", sheet, [{ label: "Done", primary: true, run: () => {} }]);
    d.classList.add("wide");
    d.scrollTop = 0;
  }

  // ================================================================== file operations

  newDocument(width: number, height: number, background?: Color): void {
    this.editor.doc.requireCapability("replaceDocument");
    this.openGeneration++;
    const doc = new PixelDocument({ width, height, palette: this.editor.doc.palette, background, history: this.historyOptions });
    this.title = "Untitled";
    this.framesDismissed = false;
    this.toggleFrames(false);
    this.framesDismissed = false;
    this.editor.setDocument(doc);
  }

  async openFromPicker(): Promise<void> {
    if (!this.allowed("replaceDocument")) return; // checked before the file chooser opens
    const file = await pickFile(`image/png,image/gif,image/jpeg,image/webp,${PROJECT_EXTENSION},application/json,.json`);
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
      this.title = file.name.replace(/\.(pxproj|json|png|gif|jpe?g|webp)$/i, "") || "Untitled";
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
    this.framesDismissed = false;
    this.toggleFrames(false);
    this.framesDismissed = false;
    this.editor.setDocument(doc);
  }

  async loadPalette(): Promise<void> {
    const file = await pickFile(".hex,.gpl,.txt,text/plain");
    if (!file) return;
    const colors = parsePaletteText(await file.text());
    if (!colors.length) return this.notify("No colours found in that file. Use .hex (one colour per line) or GIMP .gpl.", "error");
    this.editor.doc.setPalette(colors, "Load palette");
    this.notify(`Loaded ${colors.length} colours`);
  }

  async exportImage(opts: ExportOptions = {}, source?: PixelDocument, frameId?: string): Promise<Blob> {
    // Reads what is shown (including a floating paste) without placing it.
    const doc = source ?? this.editor.doc;
    // Validate before allocating anything.
    const format = opts.format ?? "png";
    if (format !== "png" && format !== "gif" && format !== "spritesheet") throw new TypeError(`Unknown export format "${String(format)}". Use "png", "gif" or "spritesheet".`);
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
    const snap = this.editor.doc.snapshot();
    const frameId = this.editor.activeFrameId;
    const [png, project] = await Promise.all([this.exportImage({ format: "png" }, snap, frameId), this.projectBlob(snap)]);
    const result: SaveResult = {
      png,
      project,
      // Encoded only if the host asks for it.
      gif: snap.frames.length > 1 ? () => this.exportImage({ format: "gif" }, snap) : null,
      width: snap.width,
      height: snap.height,
      frames: snap.frames.length,
      layers: snap.layers.length,
      title: this.title,
    };
    return { result, revision, doc };
  }

  async save(): Promise<boolean> {
    if (this.saving) return false;
    if (this.editor.doc.host) {
      // Host session: the host owns saving. Settle a floating paste at this gesture boundary,
      // then ask the host (controller event "save-requested"); nothing is downloaded or marked saved here.
      this.editor.commitFloating();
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
      btn.textContent = "Saving…";
    }
    try {
      const { result, revision, doc } = await this.buildSaveResult();
      await this.opts.onSave(result);
      // Only the saved document's saved revision becomes clean.
      if (this.editor.doc === doc) this.editor.markSaved(revision);
      this.notify("Saved");
      return true;
    } catch (e) {
      this.notify(`Could not save: ${e instanceof Error ? e.message : String(e)}. Your work is still here — try again.`, "error");
      return false;
    } finally {
      this.saving = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = this.opts.saveLabel ?? "Save";
      }
    }
  }

  private async copy(): Promise<void> {
    const buf = this.editor.copy();
    if (buf) {
      await copyImageToClipboard(buf);
      this.notify(this.editor.selection ? "Copied selection" : "Copied layer");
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
        this.editor.paste(buf, { x: 0, y: 0 });
        if (buf.width > this.editor.doc.width || buf.height > this.editor.doc.height) {
          this.notify(`Pasted image is ${buf.width}×${buf.height}; parts outside the canvas are cropped when placed.`);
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
    return { width: d.width, height: d.height, layers: d.layers.length, frames: d.frames.length, dirty: this.editor.dirty, title: this.title };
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
    return { tool: ed.tool, shapeKind: s.shapeKind, selectMode: s.selectMode, primary: toHex(ed.primary), secondary: toHex(ed.secondary), brushSize: s.size, mirrorX: s.mirrorX, mirrorY: s.mirrorY };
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
    if (c === null) throw new TypeError(`"${hex}" is not a hex colour.`);
    if (which === "primary") this.editor.setPrimary(c);
    else this.editor.setSecondary(c);
  }

  /** Re-reads theme tokens and repaints (after a theme change at runtime). */
  refreshTheme(): void {
    requestAnimationFrame(() => {
      this.viewport.invalidate(null);
      this.staleLayerThumbs.all = true;
      this.staleFrameThumbs.all = true;
      this.queueThumbs();
    });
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
      });
      // Removed while loading: hand back a disposed controller (its methods throw InvalidStateError).
      if (this.destroyed) ctl.dispose();
      else this.hostController = ctl;
      return ctl;
    });
    return this.hostControllerLoading;
  }

  destroy(): void {
    this.destroyed = true;
    this.hostController?.dispose();
    this.hostController = null;
    this.stopPlay();
    clearTimeout(this.noticeTimer);
    this.closePopover();
    for (const d of this.disposers) d();
    this.viewport.destroy();
    this.editor.destroy();
    clear(this.root);
    if (sharedSheet) this.root.adoptedStyleSheets = this.root.adoptedStyleSheets.filter((s) => s !== sharedSheet);
  }
}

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
    return document.createComment(" pixel-editor styles are adopted ");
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

function canvasLabel(w: number, hgt: number): string {
  return `Canvas, ${w} by ${hgt} pixels. Arrow keys move the crosshair, Enter applies the tool.`;
}
