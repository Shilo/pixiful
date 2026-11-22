/**
 * The editor workspace: builds the shadow-DOM UI around an Editor and a
 * Viewport, wires shortcuts, and implements the host-facing operations
 * (open, export, save) used by the custom element and the JS API.
 */
import {
  PixelDocument, deserializeProject, documentToGif, parseHex, parsePaletteText, paletteToHexText,
  projectToJSON, spritesheet, flattenFrame, toHex, collectColors, DEFAULT_PALETTE, PROJECT_EXTENSION, type Color, type Anchor,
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

const TOOLS: ToolDef[] = [
  { id: "pencil", name: "Pencil", key: "B", icon: "pencil" },
  { id: "eraser", name: "Eraser", key: "E", icon: "eraser" },
  { id: "fill", name: "Fill", key: "G", icon: "fill" },
  { id: "picker", name: "Eyedropper", key: "I", icon: "picker" },
  { id: "shape", name: "Shapes", key: "U", icon: "shape" },
  { id: "select", name: "Select", key: "M", icon: "select" },
  { id: "move", name: "Move", key: "V", icon: "move" },
];

const SIZE_PRESETS = [16, 24, 32, 48, 64, 128, 256];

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
    saveBtn: HTMLButtonElement | null;
    rail: HTMLElement;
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
    preview: HTMLCanvasElement;
    fg: HTMLButtonElement;
    bg: HTMLButtonElement;
    palette: HTMLDivElement;
    coords: HTMLSpanElement;
    size: HTMLSpanElement;
    animateBtn: HTMLButtonElement;
    live: HTMLDivElement;
  };
  private drawerOpen = false;
  private drawerTouched = false;
  private framesOpen = false;
  private playing = 0;
  private previewTimer = 0;
  private previewIndex = 0;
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
    this.bind();
    this.render();
  }

  // ================================================================== build

  private build(): void {
    const style = h("style", {}, STYLES);
    const e = this.els;
    const tip = (name: string, key?: string) => (key ? `${name} (${key})` : name);

    e.docName = h("span", { class: "name" }, this.title);
    e.dirtyDot = h("span", { class: "dot", hidden: true, title: "Unsaved changes" });
    e.docBtn = h("button", { type: "button", class: "doc-btn", "aria-haspopup": "menu", title: "Document menu" }, h("span", { class: "narrow-only", html: icon("folder") }), e.docName, e.dirtyDot, h("span", { html: icon("chevronDown") }));
    e.undo = h("button", { type: "button", class: "icon-btn", "aria-label": "Undo", title: tip("Undo", `${mod}Z`), html: icon("undo") });
    e.redo = h("button", { type: "button", class: "icon-btn", "aria-label": "Redo", title: tip("Redo", `${mod}Y`), html: icon("redo") });
    e.options = h("div", { class: "options", role: "toolbar", "aria-label": "Tool options" });
    e.zoom = h("button", { type: "button", class: "zoom-btn", "aria-haspopup": "menu", title: "View" });
    e.layersBtn = h("button", { type: "button", class: "icon-btn", "aria-label": "Layers", title: tip("Layers", "F7"), "aria-pressed": "false", html: icon("layers") });
    const exportBtn = h("button", { type: "button", class: "btn", title: tip("Export", `${mod}${shift}E`), onclick: () => this.openExportDialog() }, h("span", { html: icon("download") }), h("span", { class: "hide-narrow" }, "Export"));
    e.saveBtn = this.opts.onSave
      ? h("button", { type: "button", class: "primary", title: tip(this.opts.saveLabel ?? "Save", `${mod}S`), onclick: () => void this.save() }, this.opts.saveLabel ?? "Save")
      : null;
    const closeBtn = this.opts.onClose
      ? h("button", { type: "button", class: "icon-btn", "aria-label": "Close editor", title: "Close", html: icon("close"), onclick: () => this.opts.onClose?.() })
      : null;
    const top = h(
      "header",
      { class: "top" },
      e.docBtn,
      h("span", { class: "sep" }),
      e.undo,
      e.redo,
      e.options,
      h("div", { class: "end" }, e.zoom, e.layersBtn, h("span", { class: "sep" }), exportBtn, e.saveBtn, closeBtn),
    );

    e.rail = h("nav", { class: "rail", role: "toolbar", "aria-label": "Tools", "aria-orientation": "vertical" });
    for (const t of TOOLS) {
      if (t.id === "shape" || t.id === "select") e.rail.append(h("span", { class: "sep", role: "separator" }));
      e.rail.append(
        h("button", {
          type: "button",
          "data-tool": t.id,
          "aria-label": t.name,
          "aria-pressed": "false",
          title: tip(t.name, t.key),
          html: icon(t.icon),
          onclick: () => this.editor.setTool(t.id),
        }),
      );
    }

    e.canvas = h("canvas", { tabindex: 0, "aria-label": "Canvas. Draw with the pointer; arrow keys move a selection.", role: "img" });
    e.notice = h("div", { class: "notice", role: "status", hidden: true });
    e.stage = h("main", { class: "stage" }, e.canvas, h("div", { class: "drop" }, "Drop an image or project to open it"), e.notice);

    // layers drawer
    e.layerList = h("ul", { class: "layer-list", "aria-label": "Layers" });
    e.layerProps = h("div", { class: "layer-props" });
    e.drawer = h(
      "aside",
      { class: "drawer", "aria-label": "Layers", hidden: true },
      h(
        "header",
        {},
        h("span", { class: "label" }, "Layers"),
        h("button", { type: "button", class: "icon-btn", "aria-label": "New layer", title: tip("New layer", `${shift}N`), html: icon("plus"), onclick: () => this.editor.addLayer() }),
        h("button", { type: "button", class: "icon-btn", "aria-label": "Duplicate layer", title: "Duplicate layer", html: icon("duplicate"), onclick: () => this.duplicateLayer() }),
        h("button", { type: "button", class: "icon-btn", "aria-label": "Hide layers", title: "Hide layers", html: icon("close"), onclick: () => this.toggleDrawer(false) }),
      ),
      e.layerList,
      e.layerProps,
      h(
        "footer",
        {},
        h("button", { type: "button", class: "btn", title: "Merge with the layer below", onclick: () => this.editor.doc.mergeDown(this.editor.activeLayerId) }, h("span", { html: icon("merge") }), "Merge down"),
        h("span", { class: "grow" }),
        h("button", { type: "button", class: "icon-btn danger", "aria-label": "Delete layer", title: "Delete layer", html: icon("trash"), onclick: () => this.editor.doc.removeLayer(this.editor.activeLayerId) }),
      ),
    );

    // frames strip
    e.playBtn = h("button", { type: "button", class: "icon-btn", "aria-label": "Play", title: tip("Play", "Enter"), html: icon("play"), onclick: () => this.togglePlay() });
    e.onionBtn = h("button", { type: "button", class: "icon-btn", "aria-label": "Onion skin", title: tip("Onion skin", "F3"), "aria-pressed": "false", html: icon("onion"), onclick: () => this.editor.setOnionSkin(!this.editor.onionSkin) });
    e.frameList = h("div", { class: "frame-list", role: "listbox", "aria-label": "Frames", "aria-orientation": "horizontal" });
    e.frameDuration = h("input", { type: "number", min: 10, max: 10000, step: 10, "aria-label": "Frame duration in milliseconds", title: "Frame duration (ms)" });
    e.frameDuration.addEventListener("change", () => this.editor.doc.setFrameDuration(this.editor.activeFrameId, Number(e.frameDuration.value)));
    e.preview = h("canvas", { class: "preview", width: 56, height: 56, "aria-label": "Animation preview", role: "img" });
    e.frames = h(
      "section",
      { class: "frames", "aria-label": "Frames", hidden: true },
      e.preview,
      h(
        "div",
        { class: "controls" },
        h("button", { type: "button", class: "icon-btn", "aria-label": "Previous frame", title: tip("Previous frame", ","), html: icon("prev"), onclick: () => this.editor.stepFrame(-1) }),
        e.playBtn,
        h("button", { type: "button", class: "icon-btn", "aria-label": "Next frame", title: tip("Next frame", "."), html: icon("next"), onclick: () => this.editor.stepFrame(1) }),
        e.onionBtn,
      ),
      e.frameList,
      h(
        "div",
        { class: "controls" },
        h("button", { type: "button", class: "icon-btn", "aria-label": "Duplicate frame", title: tip("New frame (copy of current)", `${alt}N`), html: icon("plus"), onclick: () => this.editor.addFrame(true) }),
        h("button", { type: "button", class: "icon-btn danger", "aria-label": "Delete frame", title: "Delete frame", html: icon("trash"), onclick: () => this.editor.doc.removeFrame(this.editor.activeFrameId) }),
        h("label", { class: "label", style: "margin:0 4px 0 6px" }, "ms"),
        e.frameDuration,
        h("button", { type: "button", class: "icon-btn", "aria-label": "Hide frames", title: "Hide frames", html: icon("close"), onclick: () => this.toggleFrames(false) }),
      ),
    );

    // colour key
    e.fg = h("button", { type: "button", class: "fg swatch", "aria-label": "Primary colour", title: "Primary colour (left click)" });
    e.bg = h("button", { type: "button", class: "bg swatch", "aria-label": "Secondary colour", title: "Secondary colour (right click)" });
    e.palette = h("div", { class: "palette", role: "listbox", "aria-label": "Palette", "aria-orientation": "horizontal" });
    e.coords = h("span", { class: "cell", "aria-label": "Pointer position" }, "–");
    e.size = h("span", { class: "cell" });
    e.animateBtn = h("button", { type: "button", class: "btn", title: "Frames and animation", onclick: () => this.toggleFrames() }, h("span", { html: icon("frames") }), h("span", { class: "hide-narrow" }, "Animate"));
    const key = h(
      "footer",
      { class: "key" },
      h("div", { class: "pair" }, e.bg, e.fg),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Swap colours", title: tip("Swap colours", "X"), html: icon("swap"), onclick: () => this.editor.swapColors() }),
      h("span", { class: "sep" }),
      e.palette,
      h("button", { type: "button", class: "icon-btn", "aria-label": "Palette options", title: "Palette", "aria-haspopup": "menu", html: icon("more"), onclick: (ev: Event) => this.openPaletteMenu(ev.currentTarget as HTMLElement) }),
      h("span", { class: "sep" }),
      h("div", { class: "status" }, h("span", { class: "hide-narrow" }, e.coords), h("span", { class: "hide-narrow" }, e.size)),
      e.animateBtn,
    );

    e.live = h("div", { class: "sr-only", "aria-live": "polite" });
    this.app = h("div", { class: "app", "data-chrome": this.opts.chrome ?? "full" }, top, e.rail, e.stage, e.drawer, e.frames, key, e.live);
    this.root.append(style, this.app);
  }

  // ================================================================== binding

  private bind(): void {
    const ed = this.editor;
    const e = this.els;
    const sub = <T>(off: T) => this.disposers.push(off as unknown as () => void);
    sub(ed.events.on("state", () => this.queueRender()));
    sub(ed.events.on("document", () => {
      this.drawerTouched = false;
      this.stopPlay();
      this.queueRender();
    }));
    sub(ed.events.on("pixels", ({ frameId, layerId, rect }) => this.markThumbs(frameId, layerId, rect)));
    sub(ed.events.on("document", () => {
      this.previewCache.clear();
      this.staleThumbs.all = true;
      this.opts.onDocumentChange?.();
    }));
    sub(ed.events.on("overlay", () => this.renderCoords()));
    sub(ed.events.on("history", () => this.opts.onChange?.()));
    sub(ed.events.on("notice", (n) => this.notify(n.message, n.tone)));
    sub(ed.events.on("dirty", (d) => {
      e.dirtyDot.hidden = !d;
      this.opts.onDirtyChange?.(d);
      this.app.dispatchEvent(new CustomEvent("pe-dirty", { detail: d, bubbles: true, composed: true }));
    }));

    roving(e.palette, ".chip");
    roving(e.frameList, ".frame");
    e.undo.addEventListener("click", () => ed.undo());
    e.redo.addEventListener("click", () => ed.redo());
    e.docBtn.addEventListener("click", () => this.openDocMenu());
    e.zoom.addEventListener("click", () => this.openViewMenu());
    e.layersBtn.addEventListener("click", () => this.toggleDrawer());
    e.fg.addEventListener("click", () => this.openPicker(e.fg, "primary"));
    e.bg.addEventListener("click", () => this.openPicker(e.bg, "secondary"));
    e.bg.addEventListener("contextmenu", (ev) => ev.preventDefault());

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
    // stroking dims the chrome a little so attention stays on the art
    st.addEventListener("pointerdown", () => queueMicrotask(() => this.app.classList.toggle("stroking", ed.stroking)));
    window.addEventListener("pointerup", this.endStrokeClass);
    this.disposers.push(() => window.removeEventListener("pointerup", this.endStrokeClass));
  }

  private endStrokeClass = () => this.app?.classList.remove("stroking");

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
      fn();
    };
    if (this.popover && ev.key === "Escape") return handled(() => this.closePopover());
    if (cmd) {
      if (k === "z" && !ev.shiftKey) return handled(() => ed.undo());
      if ((k === "z" && ev.shiftKey) || k === "y") return handled(() => ed.redo());
      if (k === "s") return handled(() => void this.save());
      if (k === "e" && ev.shiftKey) return handled(() => this.openExportDialog());
      if (k === "o") return handled(() => void this.openFromPicker());
      if (k === "n" && !ev.shiftKey && !ev.altKey) return handled(() => this.openNewDialog());
      if (k === "a") return handled(() => ed.selectAll());
      if (k === "d") return handled(() => ed.deselect());
      if (k === "i" && ev.shiftKey) return handled(() => ed.invertSelection());
      if (k === "c") return handled(() => void this.copy());
      if (k === "x") return handled(() => void this.cut());
      if (k === "0") return handled(() => this.viewport.fit());
      if (k === "'") return handled(() => this.toggleGrid());
      // Ctrl+V falls through to the paste event so system images arrive.
      return;
    }
    if (ev.altKey && k === "n") return handled(() => ed.addFrame(true));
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
    if (k === "+" || k === "=") return handled(() => this.viewport.zoomStep(1));
    if (k === "-" || k === "_") return handled(() => this.viewport.zoomStep(-1));
    if (k === "0") return handled(() => this.viewport.fit());
    if (k === "1") return handled(() => this.viewport.actualSize());
    if (k === ",") return handled(() => ed.stepFrame(-1));
    if (k === ".") return handled(() => ed.stepFrame(1));
    if (ev.key === "Enter") {
      if (ed.floating) return handled(() => ed.commitFloating());
      if (ed.doc.frames.length > 1) return handled(() => this.togglePlay());
      return;
    }
    if (ev.key === "Escape") {
      if (ed.stroking) return handled(() => ed.cancelStroke());
      if (ed.floating) return handled(() => ed.cancelFloating());
      if (ed.selection) return handled(() => ed.deselect());
      if (this.app.classList.contains("focus-mode")) return handled(() => this.app.classList.remove("focus-mode"));
      return;
    }
    if (ev.key === "Delete" || ev.key === "Backspace") return handled(() => ed.deleteSelection());
    if (ev.key.startsWith("Arrow") && (ed.selection || ed.tool === "move")) {
      const step = ev.shiftKey ? 8 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key as "ArrowLeft"]!;
      return handled(() => ed.nudge(d[0]!, d[1]!));
    }
    // Focus mode hides all chrome. (Not on Tab: that would trap keyboard users.)
    if (k === "f" && !ev.shiftKey && !ev.altKey) return handled(() => this.app.classList.toggle("focus-mode"));
    if (ev.key === "F3") return handled(() => ed.setOnionSkin(!ed.onionSkin));
    if (ev.key === "F7") return handled(() => this.toggleDrawer());
    if (ev.key === "?" || (ev.shiftKey && k === "/")) return handled(() => this.openShortcuts());
  }

  // ================================================================== render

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
    const ed = this.editor;
    const doc = ed.doc;
    const e = this.els;
    e.undo.disabled = !doc.history.canUndo && !ed.floating;
    e.redo.disabled = !doc.history.canRedo;
    e.undo.title = doc.history.undoLabel ? `Undo ${doc.history.undoLabel} (${mod}Z)` : `Undo (${mod}Z)`;
    e.redo.title = doc.history.redoLabel ? `Redo ${doc.history.redoLabel} (${mod}Y)` : `Redo (${mod}Y)`;
    e.dirtyDot.hidden = !doc.history.dirty;
    e.docName.textContent = this.title;
    e.docBtn.setAttribute("aria-label", `Document menu: ${this.title}${doc.history.dirty ? " (unsaved changes)" : ""}`);
    for (const b of e.rail.querySelectorAll<HTMLButtonElement>("button[data-tool]")) {
      b.setAttribute("aria-pressed", String(b.dataset.tool === ed.tool));
    }
    this.els.stage.dataset.tool = ed.tool;
    this.els.canvas.style.cursor = ed.tool === "hand" ? "grab" : ed.tool === "move" ? "move" : "crosshair";
    this.renderOptions();
    this.renderColors();
    this.renderLayers();
    this.renderFrames();
    this.renderStatus();
    // Layers drawer appears by itself the first time a second layer exists.
    if (!this.drawerTouched && doc.layers.length > 1 && !this.drawerOpen && this.app.clientWidth >= 900) this.toggleDrawer(true, false);
    if (doc.frames.length > 1 && !this.framesOpen && !this.framesDismissed) this.toggleFrames(true);
    e.layersBtn.setAttribute("aria-pressed", String(this.drawerOpen));
    e.layersBtn.title = `Layers (${doc.layers.length}) (F7)`;
    e.animateBtn.setAttribute("aria-pressed", String(this.framesOpen));
    e.onionBtn.setAttribute("aria-pressed", String(ed.onionSkin));
  }

  private framesDismissed = false;

  private renderStatus(): void {
    const doc = this.editor.doc;
    this.els.size.textContent = `${doc.width}×${doc.height}`;
    this.els.zoom.textContent = `${Math.round(this.viewport.cssZoom * 100)}%`;
    this.renderCoords();
  }

  private renderCoords(): void {
    const h = this.editor.hover;
    const doc = this.editor.doc;
    const inside = h && h.x >= 0 && h.y >= 0 && h.x < doc.width && h.y < doc.height;
    this.els.coords.textContent = inside ? `${h.x}, ${h.y}` : "–";
  }

  private seg<T extends string>(label: string, value: T, items: Array<{ value: T; icon: IconName; title: string }>, set: (v: T) => void): HTMLElement {
    return h(
      "div",
      { class: "group", role: "radiogroup", "aria-label": label },
      h("span", { class: "label" }, label),
      ...items.map((it) =>
        h("button", {
          type: "button",
          class: "icon-btn",
          role: "radio",
          "aria-checked": String(it.value === value),
          "aria-label": it.title,
          title: it.title,
          html: icon(it.icon),
          onclick: () => set(it.value),
        }),
      ),
    );
  }

  private sizeControl(value: number, set: (n: number) => void): HTMLElement {
    const input = h("input", { type: "number", min: 1, max: 64, value, "aria-label": "Brush size", style: "width:52px" });
    input.addEventListener("change", () => set(Number(input.value)));
    return h(
      "div",
      { class: "group" },
      h("span", { class: "label" }, "Size"),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Smaller brush", title: "Smaller ([)", html: icon("minus"), onclick: () => set(value - 1) }),
      input,
      h("button", { type: "button", class: "icon-btn", "aria-label": "Larger brush", title: "Larger (])", html: icon("plus"), onclick: () => set(value + 1) }),
    );
  }

  private lastOptionsKey = "";

  private renderOptions(): void {
    const ed = this.editor;
    const s = ed.settings;
    const key = JSON.stringify([ed.tool, s, !!ed.selection, !!ed.floating, ed.isHolding]);
    if (key === this.lastOptionsKey) return;
    this.lastOptionsKey = key;
    const o = this.els.options;
    clear(o);
    const hint = (text: string) => h("span", { class: "hint" }, text);
    const shapeItems = [
      { value: "square" as const, icon: "square" as const, title: "Square brush" },
      { value: "round" as const, icon: "round" as const, title: "Round brush" },
    ];
    switch (ed.tool) {
      case "pencil":
        o.append(this.sizeControl(s.size, (n) => ed.updateSettings({ size: n })));
        if (s.size > 2) o.append(this.seg("Tip", s.shape, shapeItems, (v) => ed.updateSettings({ shape: v })));
        if (s.size === 1) {
          o.append(
            h("button", {
              type: "button",
              class: "icon-btn",
              "aria-pressed": String(s.pixelPerfect),
              "aria-label": "Pixel-perfect strokes",
              title: "Pixel-perfect: removes doubled corners from 1px strokes",
              html: icon("pixelPerfect"),
              onclick: () => ed.updateSettings({ pixelPerfect: !s.pixelPerfect }),
            }),
          );
        }
        o.append(hint(`Right-click paints the second colour · ${alt.replace("+", "")} picks`));
        break;
      case "eraser":
        o.append(this.sizeControl(s.eraserSize, (n) => ed.updateSettings({ eraserSize: n })));
        if (s.eraserSize > 2) o.append(this.seg("Tip", s.shape, shapeItems, (v) => ed.updateSettings({ shape: v })));
        break;
      case "fill":
        o.append(
          this.seg("Fill", s.fillGlobal ? "global" : "contiguous", [
            { value: "contiguous", icon: "contiguous", title: "Connected area" },
            { value: "global", icon: "global", title: "Every pixel of that colour" },
          ], (v) => ed.updateSettings({ fillGlobal: v === "global" })),
          hint("Shift-click fills every matching pixel"),
        );
        break;
      case "picker":
        o.append(hint(ed.isHolding ? "Release to return to your tool" : "Click: first colour · Right-click: second colour"));
        break;
      case "shape":
        o.append(
          this.seg("Shape", s.shapeKind, [
            { value: "line", icon: "line", title: "Line (L)" },
            { value: "rect", icon: "rect", title: "Rectangle (U)" },
            { value: "ellipse", icon: "ellipse", title: `Ellipse (${shift}U)` },
          ], (v) => ed.updateSettings({ shapeKind: v })),
        );
        if (s.shapeKind !== "line") {
          o.append(
            h("button", {
              type: "button",
              class: "icon-btn",
              "aria-pressed": String(s.shapeFilled),
              "aria-label": "Filled",
              title: "Filled shape",
              html: icon(s.shapeKind === "rect" ? "rectFilled" : "ellipseFilled"),
              onclick: () => ed.updateSettings({ shapeFilled: !s.shapeFilled }),
            }),
          );
        }
        o.append(hint(s.shapeKind === "line" ? "Shift snaps to 45°" : `Shift: square · ${alt.replace("+", "")}: from centre`));
        break;
      case "select":
      case "move":
        if (ed.tool === "select") {
          o.append(
            this.seg("Select", s.selectMode, [
              { value: "rect", icon: "select", title: "Rectangle (M)" },
              { value: "wand", icon: "wand", title: "Same colour (W)" },
            ], (v) => ed.updateSettings({ selectMode: v })),
          );
        }
        if (ed.selection || ed.floating || ed.tool === "move") {
          const act = (name: IconName, title: string, fn: () => void, cls = "icon-btn") =>
            h("button", { type: "button", class: cls, "aria-label": title, title, html: icon(name), onclick: fn });
          o.append(
            h("span", { class: "sep" }),
            act("flipH", "Flip horizontally", () => ed.transform("flipH")),
            act("flipV", "Flip vertically", () => ed.transform("flipV")),
            act("rotate", "Rotate 90°", () => ed.transform("rotate")),
          );
          if (ed.selection && !ed.floating) {
            o.append(
              act("crop", "Crop canvas to selection", () => ed.cropToSelection()),
              act("trash", "Clear selected pixels (Delete)", () => ed.deleteSelection(), "icon-btn danger"),
              act("close", `Deselect (${mod}D)`, () => ed.deselect()),
            );
          }
          if (ed.floating) {
            o.append(act("check", "Place (Enter)", () => ed.commitFloating()), hint("Drag or use arrow keys · Enter places · Esc cancels"));
          } else if (ed.tool === "move" && !ed.selection) {
            o.append(hint("Drag to move the whole layer"));
          }
        } else {
          o.append(hint(s.selectMode === "wand" ? "Click a colour to select it · Shift: everywhere" : `Drag to select · ${mod}A selects all`));
        }
        break;
      case "hand":
        o.append(hint("Drag to pan · wheel zooms"));
        break;
    }
  }

  private lastPaletteKey = "";

  private renderColors(): void {
    const ed = this.editor;
    const e = this.els;
    e.fg.style.setProperty("--c", toHex(ed.primary));
    e.bg.style.setProperty("--c", toHex(ed.secondary));
    e.fg.title = `Primary colour ${toHex(ed.primary)} (left click)`;
    e.bg.title = `Secondary colour ${toHex(ed.secondary)} (right click)`;
    const key = ed.doc.palette.join(",") + "|" + ed.primary;
    if (key === this.lastPaletteKey) return;
    this.lastPaletteKey = key;
    clear(e.palette);
    ed.doc.palette.forEach((c, i) => {
      const chip = h("button", {
        type: "button",
        class: `chip swatch${c === ed.primary ? " is-fg" : ""}`,
        role: "option",
        "aria-selected": String(c === ed.primary),
        tabindex: c === ed.primary || (i === 0 && !ed.doc.palette.includes(ed.primary)) ? 0 : -1,
        "aria-label": `Palette colour ${i + 1}, ${toHex(c)}`,
        title: `${toHex(c)} — click: primary · right-click: secondary · ${alt.replace("+", "")}click: remove`,
        style: `--c:${toHex(c)}`,
      });
      chip.addEventListener("click", (ev) => {
        if (ev.altKey) {
          ed.doc.setPalette(ed.doc.palette.filter((_, j) => j !== i), "Remove colour");
          return;
        }
        ed.setPrimary(c);
      });
      chip.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ed.setSecondary(c);
      });
      e.palette.append(chip);
    });
    this.paletteAdd ??= h("button", {
        type: "button",
        class: "icon-btn",
        "aria-label": "Add primary colour to palette",
        title: "Add the primary colour to the palette",
        html: icon("plus"),
        onclick: () => {
          if (!ed.doc.palette.includes(ed.primary)) ed.doc.setPalette([...ed.doc.palette, ed.primary], "Add colour");
        },
      });
    // Lives beside the listbox, not inside it: a listbox may only hold options.
    if (!this.paletteAdd.isConnected) e.palette.after(this.paletteAdd);
  }

  private paletteAdd: HTMLButtonElement | null = null;

  private lastLayersKey = "";

  private renderLayers(): void {
    const ed = this.editor;
    const doc = ed.doc;
    const e = this.els;
    const key = JSON.stringify([doc.layers, ed.activeLayerId, doc.width, doc.height]);
    if (key !== this.lastLayersKey) {
      this.lastLayersKey = key;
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
          h("button", {
            type: "button",
            class: "icon-btn",
            "aria-label": layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`,
            title: layer.visible ? "Hide" : "Show",
            html: icon(layer.visible ? "eye" : "eyeOff"),
            onclick: (ev: Event) => {
              ev.stopPropagation();
              doc.updateLayer(layer.id, { visible: !layer.visible }, layer.visible ? "Hide layer" : "Show layer");
            },
          }),
          h(
            "button",
            {
              type: "button",
              class: "layer-select",
              "aria-current": layer.id === ed.activeLayerId ? "true" : undefined,
              "aria-label": `${layer.name}${layer.id === ed.activeLayerId ? ", active layer" : ""}. Enter to rename, Alt+arrows to reorder`,
            },
            thumb,
            name,
          ),
          h("button", {
            type: "button",
            class: "icon-btn",
            "aria-label": layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`,
            title: layer.locked ? "Unlock" : "Lock",
            "aria-pressed": String(layer.locked),
            html: icon(layer.locked ? "lock" : "unlock"),
            style: layer.locked ? "" : "opacity:.55",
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
            if (ev.altKey) doc.moveLayer(layer.id, idx + delta);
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
          doc.moveLayer(id, doc.layerIndex(layer.id));
        });
        e.layerList.append(li);
      });
      this.queueThumbs();
    }
    // properties of the active layer
    const layer = ed.activeLayer;
    clear(e.layerProps);
    const range = h("input", { type: "range", min: 0, max: 100, value: Math.round(layer.opacity * 100), "aria-label": "Layer opacity" });
    const out = h("span", { class: "cell" }, `${Math.round(layer.opacity * 100)}%`);
    range.addEventListener("input", () => {
      out.textContent = `${range.value}%`;
    });
    range.addEventListener("change", () => doc.updateLayer(layer.id, { opacity: Number(range.value) / 100 }, "Layer opacity"));
    e.layerProps.append(h("span", { class: "label" }, "Opacity"), range, out);
  }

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
      if (commit && v && v !== layer.name) doc.updateLayer(id, { name: v }, "Rename layer");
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
    const key = JSON.stringify([doc.frames.map((f) => f.id), ed.activeFrameId, doc.width, doc.height]);
    const active = doc.frame(ed.activeFrameId);
    if (active && document.activeElement !== e.frameDuration) e.frameDuration.value = String(active.duration);
    if (key === this.lastFramesKey) return;
    this.lastFramesKey = key;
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
        if (id) doc.moveFrame(id, i);
      });
      e.frameList.append(btn);
    });
    e.frameList.querySelector(".frame-current")?.scrollIntoView({ block: "nearest", inline: "nearest" });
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

  /** Thumbnails needing a redraw; `all` after structural changes. */
  private staleThumbs = { all: true, layers: new Set<string>(), frames: new Set<string>() };
  private scratch: HTMLCanvasElement | null = null;

  /** Draws pixels scaled into a thumbnail canvas through one reusable scratch canvas. */
  private paintThumb(canvas: HTMLCanvasElement, data: Uint8ClampedArray<ArrayBuffer> | null): void {
    const doc = this.editor.doc;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!data) return;
    const s = (this.scratch ??= document.createElement("canvas"));
    if (s.width !== doc.width || s.height !== doc.height) {
      s.width = doc.width;
      s.height = doc.height;
    }
    s.getContext("2d")!.putImageData(new ImageData(data, doc.width, doc.height), 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(s, 0, 0, canvas.width, canvas.height);
  }

  private markThumbs(frameId: string, layerId: string | null | undefined, rect: unknown): void {
    if (!rect || !layerId) this.staleThumbs.all = true;
    else {
      this.staleThumbs.layers.add(layerId);
      this.staleThumbs.frames.add(frameId);
    }
    this.previewCache.delete(frameId);
    if (!rect) this.previewCache.clear();
    this.queueThumbs();
  }

  private drawThumbs(): void {
    const doc = this.editor.doc;
    const st = this.staleThumbs;
    const active = this.editor.activeFrameId;
    if (this.drawerOpen) {
      for (const c of this.els.layerList.querySelectorAll<HTMLCanvasElement>("canvas[data-layer]")) {
        const id = c.dataset.layer!;
        if (!doc.layer(id) || !(st.all || (st.layers.has(id) && st.frames.has(active)))) continue;
        // peekCel never allocates: blank layers stay blank in memory too.
        const cel = doc.peekCel(id, active);
        this.paintThumb(c, cel ? cel.bytes() : null);
      }
    }
    if (this.framesOpen) {
      for (const c of this.els.frameList.querySelectorAll<HTMLCanvasElement>("canvas[data-frame]")) {
        const id = c.dataset.frame!;
        if (!doc.frame(id) || !(st.all || st.frames.has(id))) continue;
        this.paintThumb(c, doc.composite(id).bytes());
      }
    }
    this.staleThumbs = { all: false, layers: new Set(), frames: new Set() };
  }

  // ================================================================== panels

  toggleDrawer(open = !this.drawerOpen, user = true): void {
    if (user) this.drawerTouched = true;
    this.drawerOpen = open;
    this.els.drawer.hidden = !open;
    this.els.layersBtn.setAttribute("aria-pressed", String(open));
    if (open) {
      this.lastLayersKey = "";
      this.renderLayers();
    }
  }

  toggleFrames(open = !this.framesOpen): void {
    this.framesOpen = open;
    if (!open) this.framesDismissed = true;
    this.els.frames.hidden = !open;
    this.els.animateBtn.setAttribute("aria-pressed", String(open));
    if (open) {
      this.lastFramesKey = "";
      this.renderFrames();
      this.startPreview();
    } else {
      this.stopPlay();
      clearTimeout(this.previewTimer);
    }
  }

  private previewCache = new Map<string, HTMLCanvasElement>();

  private startPreview(): void {
    clearTimeout(this.previewTimer);
    const tick = () => {
      const doc = this.editor.doc;
      if (!this.framesOpen) return;
      const f = doc.frames[this.previewIndex % doc.frames.length]!;
      const c = this.els.preview;
      const ctx = c.getContext("2d")!;
      // Composites are cached per frame and invalidated by edits to that frame.
      let tmp = this.previewCache.get(f.id);
      if (!tmp) {
        tmp = document.createElement("canvas");
        tmp.width = doc.width;
        tmp.height = doc.height;
        tmp.getContext("2d")!.putImageData(new ImageData(doc.composite(f.id).bytes(), doc.width, doc.height), 0, 0);
        this.previewCache.set(f.id, tmp);
      }
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, c.width, c.height);
      const s = Math.min(c.width / doc.width, c.height / doc.height);
      const w = doc.width * s;
      const hh = doc.height * s;
      ctx.drawImage(tmp, (c.width - w) / 2, (c.height - hh) / 2, w, hh);
      this.previewIndex = (this.previewIndex + 1) % doc.frames.length;
      this.previewTimer = window.setTimeout(tick, doc.frames.length > 1 ? f.duration : 500);
    };
    tick();
  }

  togglePlay(): void {
    if (this.playing) return this.stopPlay();
    const ed = this.editor;
    if (ed.doc.frames.length < 2) return;
    ed.commitFloating();
    this.els.playBtn.innerHTML = icon("pause");
    this.els.playBtn.setAttribute("aria-label", "Pause");
    const step = () => {
      ed.stepFrame(1);
      this.playing = window.setTimeout(step, ed.doc.frame(ed.activeFrameId)?.duration ?? 100);
    };
    this.playing = window.setTimeout(step, ed.doc.frame(ed.activeFrameId)?.duration ?? 100);
    const stop = () => this.stopPlay();
    this.els.canvas.addEventListener("pointerdown", stop, { once: true });
  }

  stopPlay(): void {
    if (!this.playing) return;
    clearTimeout(this.playing);
    this.playing = 0;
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
    this.popoverCleanup?.();
    this.popoverCleanup = null;
    this.popover?.remove();
    this.popover = null;
  }

  private openPopover(anchor: HTMLElement, content: HTMLElement, placement: "below" | "above" = "below"): void {
    this.closePopover();
    const pop = h("div", { class: "pop" }, content);
    this.app.append(pop);
    // `.app` is a size container, so it is the containing block for fixed
    // descendants: position relative to it, not the viewport. This keeps
    // popovers correct when the editor is embedded anywhere on a page.
    const box = this.app.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const r = { left: a.left - box.left, right: a.right - box.left, top: a.top - box.top, bottom: a.bottom - box.top };
    const pr = pop.getBoundingClientRect();
    const vw = box.width;
    const vh = box.height;
    let left = Math.min(Math.max(8, r.left), vw - pr.width - 8);
    let top = placement === "below" ? r.bottom + 4 : r.top - pr.height - 4;
    if (top + pr.height > vh - 8) top = r.top - pr.height - 4;
    if (top < 8) top = Math.min(vh - pr.height - 8, r.bottom + 4);
    left = Math.max(8, left);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    this.popover = pop;
    const onDown = (ev: PointerEvent) => {
      const path = ev.composedPath();
      if (!path.includes(pop) && !path.includes(anchor)) this.closePopover();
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
              it.run();
            },
          },
          it.icon ? h("span", { html: icon(it.icon) }) : h("span", { style: "width:16px" }),
          it.label,
          it.kbd ? h("span", { class: "kbd" }, it.kbd) : null,
        ),
      );
    }
    m.addEventListener("keydown", (ev) => {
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
      { label: "New…", icon: "plus", kbd: `${mod}N`, run: () => this.openNewDialog() },
      { label: "Open…", icon: "folder", kbd: `${mod}O`, run: () => void this.openFromPicker() },
      { label: this.opts.onSave ? (this.opts.saveLabel ?? "Save") : "Save project", icon: "save", kbd: `${mod}S`, run: () => void this.save() },
      ...(this.opts.onSave ? [{ label: "Download project file", icon: "download" as IconName, run: () => void this.downloadProject() }] : []),
      "sep",
      { label: "Rename…", run: () => this.openRenameDialog() },
      { label: "Canvas size…", icon: "crop", run: () => this.openResizeDialog() },
      { label: "Export…", icon: "download", kbd: `${mod}${shift}E`, run: () => this.openExportDialog() },
      "sep",
      { label: "Keyboard shortcuts", icon: "help", kbd: "?", run: () => this.openShortcuts() },
    ]);
  }

  private openViewMenu(): void {
    const v = this.viewport;
    this.menu(this.els.zoom, [
      { label: "Zoom in", icon: "plus", kbd: "+", run: () => v.zoomStep(1) },
      { label: "Zoom out", icon: "minus", kbd: "−", run: () => v.zoomStep(-1) },
      { label: "Fit to screen", icon: "fit", kbd: "0", run: () => v.fit() },
      { label: "Actual size", kbd: "1", run: () => v.actualSize() },
      "sep",
      { label: v.grid ? "Hide pixel grid" : "Show pixel grid", icon: "grid", kbd: `${mod}'`, run: () => this.toggleGrid() },
      { label: v.showRulers ? "Hide rulers" : "Show rulers", run: () => { v.showRulers = !v.showRulers; v.center(); } },
      { label: this.editor.onionSkin ? "Hide onion skin" : "Show onion skin", icon: "onion", kbd: "F3", run: () => this.editor.setOnionSkin(!this.editor.onionSkin) },
      { label: "Focus mode", kbd: "F", run: () => this.app.classList.add("focus-mode") },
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

  private openPicker(anchor: HTMLElement, which: "primary" | "secondary"): void {
    const ed = this.editor;
    const set = (c: Color) => (which === "primary" ? ed.setPrimary(c) : ed.setSecondary(c));
    const picker = createColorPicker(which === "primary" ? ed.primary : ed.secondary, set, (c) => {
      if (!ed.doc.palette.includes(c)) ed.doc.setPalette([...ed.doc.palette, c], "Add colour");
    });
    this.openPopover(anchor, picker, "above");
  }

  // ================================================================== dialogs

  private dialog(title: string, body: HTMLElement, actions: Array<{ label: string; primary?: boolean; danger?: boolean; run: () => boolean | void | Promise<boolean | void> }>): HTMLDialogElement {
    this.closePopover();
    const d = h("dialog", { "aria-label": title });
    const form = h("form", { method: "dialog" });
    const err = h("div", { class: "error-text", role: "alert" });
    form.append(
      h("h2", {}, title),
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
              try {
                const keep = await a.run();
                if (keep !== false) d.close();
              } catch (e) {
                err.textContent = e instanceof Error ? e.message : String(e);
              }
            },
          }, a.label),
        ),
      ),
    );
    d.append(form);
    d.addEventListener("keydown", (ev) => ev.stopPropagation());
    d.addEventListener("close", () => {
      d.remove();
      this.els.canvas.focus({ preventScroll: true });
    });
    this.app.append(d);
    d.showModal();
    return d;
  }

  private async confirmDiscard(): Promise<boolean> {
    if (!this.editor.dirty) return true;
    return new Promise((resolve) => {
      let answered = false;
      const d = this.dialog("Discard unsaved changes?", h("p", { style: "margin:0;color:var(--pe-ink-2)" }, `“${this.title}” has changes that are not saved.`), [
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
    const doc = this.editor.doc;
    const f = this.sizeFields(doc.width, doc.height);
    const presets = h("div", { class: "presets" }, ...SIZE_PRESETS.map((n) => h("button", { type: "button", onclick: () => { f.wi.value = String(n); f.hi.value = String(n); } }, `${n}²`)));
    const bgSel = h("select", { "aria-label": "Background" }, h("option", { value: "transparent" }, "Transparent"), h("option", { value: "white" }, "White"), h("option", { value: "secondary" }, "Second colour"));
    this.dialog(
      "New sprite",
      h("div", { style: "display:grid;gap:10px" },
        h("div", { class: "row" }, h("span", {}, "Size"), f.wi, h("span", {}, "×"), f.hi, h("span", { style: "color:var(--pe-ink-3)" }, "px")),
        presets,
        h("div", { class: "row" }, h("span", {}, "Background"), bgSel)),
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
      } },
    ]);
    queueMicrotask(() => input.select());
  }

  openResizeDialog(): void {
    const doc = this.editor.doc;
    const f = this.sizeFields(doc.width, doc.height);
    let anchor: Anchor = "c";
    const anchors: Anchor[] = ["nw", "n", "ne", "w", "c", "e", "sw", "s", "se"];
    const grid = h("div", { class: "anchor-grid", role: "radiogroup", "aria-label": "Anchor" });
    const paint = () => grid.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.a === anchor)));
    for (const a of anchors) grid.append(h("button", { type: "button", role: "radio", "data-a": a, "aria-label": `Anchor ${a}`, onclick: () => { anchor = a; paint(); } }));
    paint();
    this.dialog(
      "Canvas size",
      h("div", { style: "display:grid;gap:10px" },
        h("div", { class: "row" }, h("span", {}, "Size"), f.wi, h("span", {}, "×"), f.hi),
        h("div", { class: "row" }, h("span", {}, "Anchor"), grid),
        h("p", { style: "margin:0;color:var(--pe-ink-3)" }, "Adds or trims space around the art. Pixels are never scaled.")),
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
    const doc = this.editor.doc;
    const multi = doc.frames.length > 1;
    const fmt = h("select", { "aria-label": "Format" },
      h("option", { value: "png" }, multi ? "PNG — current frame" : "PNG"),
      multi ? h("option", { value: "gif" }, "GIF — animation") : null,
      multi ? h("option", { value: "spritesheet" }, "PNG — sprite sheet") : null,
    );
    if (multi) fmt.value = "gif";
    const scale = h("input", { type: "range", min: 1, max: 16, value: doc.width <= 64 ? 8 : doc.width <= 256 ? 2 : 1, "aria-label": "Scale" });
    const name = h("input", { type: "text", value: sanitizeFilename(this.title), "aria-label": "File name", style: "flex:1" });
    const info = h("span", { class: "cell", style: "min-width:12ch;text-align:left" });
    const upd = () => {
      const s = Number(scale.value);
      const cols = fmt.value === "spritesheet" ? doc.frames.length : 1;
      info.textContent = `${s}× · ${doc.width * s * cols}×${doc.height * s}px`;
    };
    scale.addEventListener("input", upd);
    fmt.addEventListener("change", upd);
    upd();
    this.dialog(
      "Export",
      h("div", { style: "display:grid;gap:10px" },
        h("div", { class: "row" }, h("span", {}, "Format"), fmt),
        h("div", { class: "row" }, h("span", {}, "Scale"), scale, info),
        h("div", { class: "row" }, h("span", {}, "File name"), name)),
      [
        { label: "Copy image", run: async () => {
          const ok = await copyImageToClipboard(flattenFrame(doc, this.editor.activeFrameId, Number(scale.value)));
          this.notify(ok ? "Copied to clipboard" : "This browser does not allow copying images.", ok ? "info" : "error");
        } },
        { label: "Download", primary: true, run: async () => {
          const format = fmt.value as "png" | "gif" | "spritesheet";
          const blob = await this.exportImage({ format, scale: Number(scale.value) });
          const ext = format === "gif" ? "gif" : "png";
          downloadBlob(blob, `${sanitizeFilename(name.value)}${format === "spritesheet" ? "-sheet" : ""}.${ext}`);
        } },
      ],
    );
  }

  openShortcuts(): void {
    const rows: Array<[string, Array<[string, string]>]> = [
      ["Tools", [["Pencil", "B"], ["Eraser", "E"], ["Fill", "G"], ["Eyedropper", "I"], ["Rectangle / ellipse", `U / ${shift}U`], ["Line", "L"], ["Select", "M"], ["Same-colour select", "W"], ["Move", "V"], ["Pan (hold)", "Space"], ["Pick colour (hold)", alt.replace("+", "")]]],
      ["Drawing", [["Brush size", "[ ]"], ["Swap colours", "X"], ["Second colour", "Right-click"], ["Constrain shape", `${shift.replace("+", "")} drag`], ["Undo", `${mod}Z`], ["Redo", `${mod}Y`]]],
      ["Selection", [["Select all", `${mod}A`], ["Deselect", `${mod}D`], ["Invert", `${mod}${shift}I`], ["Copy / cut / paste", `${mod}C / X / V`], ["Nudge", "Arrows (Shift ×8)"], ["Place / cancel", "Enter / Esc"], ["Clear", "Delete"]]],
      ["View", [["Zoom", "+ / − / wheel"], ["Fit", "0"], ["Actual size", "1"], ["Grid", `${mod}'`], ["Focus mode (Esc exits)", "F"], ["Layers", "F7"]]],
      ["Animation", [["New frame", `${alt}N`], ["Previous / next", ", / ."], ["Play / pause", "Enter"], ["Onion skin", "F3"], ["New layer", `${shift}N`]]],
      ["File", [["New", `${mod}N`], ["Open", `${mod}O`], ["Save", `${mod}S`], ["Export", `${mod}${shift}E`]]],
    ];
    const sheet = h("div", { class: "sheet" });
    for (const [group, items] of rows) {
      sheet.append(h("h3", {}, group));
      for (const [a, b] of items) sheet.append(h("div", {}, h("span", {}, a), h("kbd", {}, b)));
    }
    const d = this.dialog("Keyboard shortcuts", sheet, [{ label: "Close", primary: true, run: () => {} }]);
    d.style.maxWidth = "min(640px, calc(100% - 24px))";
  }

  // ================================================================== file operations

  newDocument(width: number, height: number, background?: Color): void {
    this.openGeneration++;
    const doc = new PixelDocument({ width, height, palette: this.editor.doc.palette, background, history: this.historyOptions });
    this.title = "Untitled";
    this.framesDismissed = false;
    this.toggleFrames(false);
    this.framesDismissed = false;
    this.editor.setDocument(doc);
  }

  async openFromPicker(): Promise<void> {
    const file = await pickFile(`image/png,image/gif,image/jpeg,image/webp,${PROJECT_EXTENSION},application/json,.json`);
    if (file) await this.openFile(file);
  }

  async openFile(file: File): Promise<void> {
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

  private get historyOptions() {
    return { maxBytes: (this.opts.historyLimitMB ?? 128) * 1024 * 1024 };
  }

  /**
   * Opens an image or project; replaces the current document. When opens
   * overlap, only the most recent request is applied.
   */
  async open(source: ImageSource | { project: unknown }): Promise<void> {
    const gen = ++this.openGeneration;
    const apply = (doc: PixelDocument) => {
      if (gen === this.openGeneration) this.setDoc(doc);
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
    if (!source) this.editor.commitFloating();
    const doc = source ?? this.editor.doc;
    const scale = Math.max(1, Math.floor(opts.scale ?? 1));
    const format = opts.format ?? "png";
    const max = maxExportScale(doc, format, opts.columns);
    if (scale > max) throw new RangeError(`That export would be too large for the browser. The largest scale for this ${format === "gif" ? "animation" : "image"} is ${max}×.`);
    if (format === "gif") return new Blob([documentToGif(doc, { scale }) as Uint8Array<ArrayBuffer>], { type: "image/gif" });
    if (format === "spritesheet") return encodePng(spritesheet(doc, { scale, columns: opts.columns }).image);
    const frame = opts.frame !== undefined ? doc.frames[opts.frame] : doc.frame(frameId ?? this.editor.activeFrameId);
    if (!frame) throw new RangeError("No such frame");
    return encodePng(flattenFrame(doc, frame.id, scale));
  }

  async projectBlob(source?: PixelDocument): Promise<Blob> {
    if (!source) this.editor.commitFloating();
    return new Blob([await projectToJSON(source ?? this.editor.doc)], { type: "application/json" });
  }

  async downloadProject(): Promise<void> {
    downloadBlob(await this.projectBlob(), `${sanitizeFilename(this.title)}${PROJECT_EXTENSION}`);
    if (!this.opts.onSave) this.editor.markSaved();
  }

  /**
   * Builds the save payload from one frozen copy of the document, so every
   * format describes the same revision even if the user keeps drawing.
   */
  async buildSaveResult(): Promise<{ result: SaveResult; revision: number }> {
    this.editor.commitFloating();
    const revision = this.editor.doc.history.revision;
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
    return { result, revision };
  }

  async save(): Promise<boolean> {
    if (this.saving) return false;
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
      const { result, revision } = await this.buildSaveResult();
      await this.opts.onSave(result);
      this.editor.markSaved(revision);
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
    return { width: d.width, height: d.height, layers: d.layers.length, frames: d.frames.length, dirty: d.history.dirty, title: this.title };
  }

  focus(): void {
    this.els.canvas.focus({ preventScroll: true });
  }

  duplicateLayer(): void {
    const l = this.editor.doc.duplicateLayer(this.editor.activeLayerId);
    if (l) this.editor.setActiveLayer(l.id);
  }

  setChrome(chrome: string): void {
    this.app.dataset.chrome = chrome;
  }

  destroy(): void {
    this.stopPlay();
    clearTimeout(this.previewTimer);
    clearTimeout(this.noticeTimer);
    this.closePopover();
    for (const d of this.disposers) d();
    this.viewport.destroy();
    this.editor.destroy();
    clear(this.root);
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
  const MAX_AXIS = 16384;
  const MAX_PIXELS = 64 * 1024 * 1024; // one 256 MB RGBA image
  const n = doc.frames.length;
  const cols = format === "spritesheet" ? Math.max(1, Math.min(n, columns ?? n)) : 1;
  const rows = format === "spritesheet" ? Math.ceil(n / cols) : 1;
  const w = doc.width * cols;
  const h = doc.height * rows;
  let s = Math.floor(Math.min(MAX_AXIS / w, MAX_AXIS / h, Math.sqrt(MAX_PIXELS / (w * h))));
  if (format === "gif") s = Math.min(s, Math.floor(Math.sqrt((512 * 1024 * 1024) / (doc.width * doc.height * n))));
  return Math.max(0, Math.min(64, s));
}
