/**
 * `<pixiful-editor>` custom element. This file is deliberately tiny: the
 * editor engine and UI are fetched with a dynamic import the first time an
 * element connects, so hosts pay nothing until the editor is shown.
 */
import type { PixelDocument } from "./core/document.js";
import type { DocumentInfo, EditorState, ExportOptions, ImageSource, PixelEditorOptions, SaveResult, ToolAlias, ToolId, ToolOptions } from "./types.js";
import type { Workspace } from "./ui/mount.js";
import type { HostEditorController } from "./host/types.js";
import type { PersistReason } from "./types.js";

export type SaveDetail = SaveResult & { waitUntil(promise: Promise<unknown>): void };

/** True in the library build (vite.lib.config.ts); false in the standalone app, which preloads from index.html. */
declare const __PIXIFUL_LIB__: boolean | undefined;

/**
 * Loads the editor chunk. In the library build the chunk imports `core.js`, which the browser would
 * request only after the editor chunk had arrived: one more round trip on a cold mount. Requesting it
 * together with the editor chunk loads both at once. (The GIF codec chunk `core.js` imports still follows
 * `core.js`, which arrives before the larger editor chunk: importing it here would make it build a module
 * namespace, 0.14 KiB more for the editor and the PixelLab entry, for about 40 ms.)
 * A failed request here only loses the head start: the editor chunk's own import reports the error.
 */
function loadEditorChunk(): Promise<typeof import("./ui/mount.js")> {
  if (typeof __PIXIFUL_LIB__ !== "undefined" && __PIXIFUL_LIB__) {
    void import("./core/index.js").catch(() => {});
    void import("./core/project.js").catch(() => {});
  }
  return import("./ui/mount.js");
}

/** Events dispatched by `<pixiful-editor>`. */
export interface PixelEditorEventMap {
  ready: CustomEvent<void>;
  save: CustomEvent<SaveDetail>;
  dirtychange: CustomEvent<{ dirty: boolean }>;
  documentchange: CustomEvent<void>;
  /** The page is being hidden, unloaded or frozen with unsaved work: store it now. */
  persistrequest: CustomEvent<{ reason: PersistReason }>;
  close: CustomEvent<void>;
  /** The editor's language changed. `choice` is the language asked for, or null when it follows the browser. */
  localechange: CustomEvent<{ locale: string; choice: string | null }>;
  error: CustomEvent<unknown>;
}

const SSRSafeHTMLElement: typeof HTMLElement = typeof HTMLElement === "undefined" ? (class {} as unknown as typeof HTMLElement) : HTMLElement;

export class PixelEditorElement extends SSRSafeHTMLElement {
  static observedAttributes = ["src", "theme", "chrome", "name", "locale"];

  private _options: PixelEditorOptions = {};
  private ws: Workspace | null = null;
  private loading: Promise<Workspace | null> | null = null;
  /** Bumped on every connect/disconnect so stale async work is discarded. */
  private generation = 0;
  /** Document kept across a disconnect, so re-inserting the element keeps the work. */
  private preserved: { doc: PixelDocument; title: string } | null = null;
  declare private _ready: Promise<void>;
  private readySettled = false;
  /** True once the initial load has settled for the current connection (setters are allowed). */
  private initialized = false;
  declare private resolveReady: () => void;
  declare private rejectReady: (e: unknown) => void;

  constructor() {
    super();
    this.resetReady();
  }

  private resetReady(): void {
    this.readySettled = false;
    this._ready = new Promise((res, rej) => {
      this.resolveReady = () => {
        this.readySettled = true;
        res();
      };
      this.rejectReady = (e) => {
        this.readySettled = true;
        rej(e);
      };
    });
    this._ready.catch(() => {});
  }

  /** Resolves once the editor UI has loaded and the initial document is open. */
  get ready(): Promise<void> {
    return this._ready;
  }

  /** Options must be set before the element is connected. */
  get options(): PixelEditorOptions {
    return this._options;
  }
  set options(v: PixelEditorOptions) {
    this._options = { ...v };
  }

  /** Picks up `options` assigned before the element was upgraded (it shadows the accessor). */
  private adoptPreUpgradeOptions(): void {
    if (Object.hasOwn(this, "options")) {
      const value = (this as unknown as { options: PixelEditorOptions }).options;
      delete (this as unknown as { options?: unknown }).options;
      this.options = value;
    }
  }

  connectedCallback(): void {
    this.adoptPreUpgradeOptions();
    if (!this.hasAttribute("theme")) this.setAttribute("theme", this._options.theme ?? "dark");
    if (this.ws || this.loading) return; // reconnected before teardown, or already loading
    if (this.readySettled) this.resetReady();
    const gen = ++this.generation;
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    this.loading = loadEditorChunk().then(async ({ mount, prepareLanguage }) => {
      if (gen !== this.generation || !this.isConnected) return null; // detached while loading
      const opts = this.effectiveOptions();
      // The catalog of the first language arrives before the editor is built: no flash of English.
      const i18n = await prepareLanguage(opts);
      if (gen !== this.generation || !this.isConnected) return null;
      const ws = mount(root, opts, i18n);
      this.ws = ws;
      let loadError: unknown = null;
      if (this.preserved) {
        ws.adoptDocument(this.preserved.doc, this.preserved.title);
        this.preserved = null;
      } else {
        try {
          if (opts.project) await ws.open({ project: opts.project });
          else if (opts.image) await ws.open(opts.image);
        } catch (e) {
          loadError = e;
          ws.notify(e instanceof Error ? ws.say(e) : ws.t("chrome.openFailed"), "error");
        }
      }
      if (gen !== this.generation) return null;
      // The editor is usable from here on, with the requested content or a blank document.
      this.initialized = true;
      if (loadError) {
        // The editor is usable (blank document), but the requested content is not open:
        // `ready` rejects with the typed error and an `error` event carries it.
        this.rejectReady(loadError);
        this.dispatchEvent(new CustomEvent("error", { detail: loadError }));
        return ws;
      }
      this.resolveReady();
      this.dispatchEvent(new CustomEvent("ready"));
      return ws;
    });
    this.loading.catch((e) => {
      this.loading = null;
      this.rejectReady(e);
      this.dispatchEvent(new CustomEvent("error", { detail: e }));
    });
  }

  disconnectedCallback(): void {
    // Defer so moving the element within the DOM does not tear it down.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.generation++;
      this.initialized = false;
      // A mount or initial load that never finished settles its readiness instead of hanging.
      const finished = this.readySettled;
      if (!finished) this.rejectReady(new DOMException("The editor was removed before it finished loading.", "AbortError"));
      if (this.ws) {
        // Keep the work across a re-insert, but never a transient blank document
        // from an interrupted initial load (the next connect loads the source again).
        if (finished || this.ws.editor.dirty) this.preserved = { doc: this.ws.editor.doc, title: this.ws.title };
        this.ws.destroy();
      }
      this.ws = null;
      this.loading = null;
    });
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (!this.ws) return;
    if (name === "src" && value) {
      this.open(value).catch((e) => this.ws?.notify(e instanceof Error ? this.ws.say(e) : this.ws.t("chrome.openFailed"), "error"));
    }
    if (name === "chrome") this.ws.setChrome(value ?? "full");
    if (name === "theme") this.ws.refreshTheme();
    if (name === "name") this.ws.setTitle(value || "Untitled");
    if (name === "locale" && (value || null) !== this.ws.localeChoice) void this.ws.setLocale(value || null);
  }

  private effectiveOptions(): PixelEditorOptions {
    const o = { ...this._options };
    const src = this.getAttribute("src");
    if (src && !o.image && !o.project) o.image = src;
    const w = Number(this.getAttribute("width"));
    const hgt = Number(this.getAttribute("height"));
    if (w > 0 && !o.width) o.width = w;
    if (hgt > 0 && !o.height) o.height = hgt;
    const chrome = this.getAttribute("chrome");
    if (chrome === "full" || chrome === "minimal" || chrome === "none") o.chrome ??= chrome;
    o.title ??= this.getAttribute("name") ?? undefined;
    o.locale ??= this.getAttribute("locale") || undefined;
    const userLocale = o.onLocaleChange;
    o.onLocaleChange = (locale, choice) => {
      const following = userLocale?.(locale, choice);
      this.dispatchEvent(new CustomEvent("localechange", { detail: { locale, choice } }));
      return following;
    };
    if (!o.saveLabel && this.hasAttribute("save-label")) o.saveLabel = this.getAttribute("save-label") || undefined; // empty: the editor's own "Save", in its language
    // Declarative save: a `save` event whose listeners may call waitUntil(promise).
    if (!o.onSave && this.hasAttribute("save-label")) {
      o.onSave = async (result) => {
        const pending: Array<Promise<unknown>> = [];
        const detail: SaveDetail = { ...result, waitUntil: (p) => void pending.push(p) };
        this.dispatchEvent(new CustomEvent("save", { detail }));
        await Promise.all(pending);
      };
    }
    if (!o.onClose && this.hasAttribute("closable")) o.onClose = () => this.dispatchEvent(new CustomEvent("close"));
    const userDirty = o.onDirtyChange;
    o.onDirtyChange = (d) => {
      userDirty?.(d);
      this.dispatchEvent(new CustomEvent("dirtychange", { detail: { dirty: d } }));
    };
    const userDoc = o.onDocumentChange;
    o.onDocumentChange = () => {
      userDoc?.();
      this.dispatchEvent(new CustomEvent("documentchange"));
    };
    return o;
  }

  private async workspace(): Promise<Workspace> {
    if (this.ws) return this.ws;
    const ws = this.loading ? await this.loading : null;
    if (!ws) throw new Error("<pixiful-editor> must be connected to the document first.");
    return ws;
  }

  /** Opens an image (Blob, File, URL, ImageData, <img>, canvas…) as a new document. */
  async open(source: ImageSource): Promise<void> {
    await (await this.workspace()).open(source, true);
  }

  /** Opens a project saved by `getProject()` or the editor's Save. */
  async loadProject(project: Blob | string | object): Promise<void> {
    await (await this.workspace()).open({ project }, true);
  }

  /** Starts a blank document. */
  async newDocument(width = 32, height = 32): Promise<void> {
    await (await this.workspace()).newDocument(width, height);
  }

  /** Renders the artwork to an image Blob (PNG, animated GIF or sprite sheet). */
  async exportImage(options?: ExportOptions): Promise<Blob> {
    return (await this.workspace()).exportImage(options);
  }

  /** The editable project (layers, frames, palette) as JSON. */
  async getProject(): Promise<Blob> {
    return (await this.workspace()).projectBlob();
  }

  /** Runs the save flow (calls `onSave` / fires `save`). Resolves true on success. */
  async save(): Promise<boolean> {
    return (await this.workspace()).save();
  }

  /**
   * Closes the editor through `onClose` (or the `close` event of `closable`), first asking to save
   * when there are unsaved changes, exactly like the Close button. Use it for the host's own exits,
   * such as Escape on a modal. Resolves true when it closed, false when the user kept editing.
   */
  async requestClose(): Promise<boolean> {
    return (await this.workspace()).requestClose();
  }

  /**
   * Changes the editor's language without remounting it: the document, its history, the selection and
   * the view stay as they are. Pass a language tag (the closest of the editor's languages is shown, English
   * when there is none) or null to follow the browser. Resolves true once the language is shown, false if
   * its catalog could not be loaded (the editor keeps its language and says so) or a newer call won.
   */
  async setLocale(locale: string | null): Promise<boolean> {
    return (await this.workspace()).setLocale(locale);
  }

  /** The language the editor shows ("en", "pt-BR", …), or "" before it is mounted. */
  get locale(): string {
    return this.ws?.locale ?? "";
  }

  /** @internal What to call the editor as a whole (a dialog that holds it), in its language; "" before it is mounted. */
  get editorName(): string {
    return this.ws?.t("chrome.editorName") ?? "";
  }

  /** Clears the unsaved-changes flag, e.g. after the host persisted `getProject()`. */
  markSaved(): void {
    this.ws?.editor.markSaved();
  }

  /** Mark recovered work as needing a save without creating an undo step. */
  markUnsaved(): void {
    this.ws?.editor.markUnsaved();
  }

  /** Refresh badges and the passive notice after host recovery metadata changes. */
  refreshRecoveryAttention(): void {
    this.ws?.refreshRecoveryAttention();
  }

  get dirty(): boolean {
    return this.ws?.editor.dirty ?? false;
  }

  /** Width, height, layer/frame counts, title and dirty flag. */
  get info(): DocumentInfo | null {
    return this.ws?.info() ?? null;
  }

  undo(): void {
    this.ws?.undoAnnounced();
  }

  /** Current tool, colors, brush size and tool options (for hosts driving `chrome="none"`), or `null` before `ready`. */
  getState(): EditorState | null {
    return this.initialized ? (this.ws?.state() ?? null) : null;
  }

  /** The workspace, or an InvalidStateError when called before `ready` resolves. */
  private live(): Workspace {
    if (!this.ws || !this.initialized) throw new DOMException("Await editor.ready before setting editor state.", "InvalidStateError");
    return this.ws;
  }

  /** Selects a tool. Throws RangeError for an unknown id and InvalidStateError before `ready`. */
  setTool(tool: ToolId | ToolAlias): void {
    this.live().setTool(tool);
  }

  /** Sets the primary (default) or secondary color from a hex string (#rgb, #rrggbb or #rrggbbaa). */
  setColor(hex: string, which: "primary" | "secondary" = "primary"): void {
    if (which !== "primary" && which !== "secondary") throw new RangeError(`Color target must be "primary" or "secondary", not "${String(which)}".`);
    this.live().setColor(hex, which);
  }

  /** Sets the pencil and eraser size: a whole number of pixels from 1 to 64. */
  setBrushSize(size: number): void {
    if (!Number.isInteger(size) || size < 1 || size > 64) throw new RangeError(`Brush size must be a whole number from 1 to 64, not ${String(size)}.`);
    this.live().editor.updateSettings({ size, eraserSize: size });
  }

  /**
   * Sets options of the drawing tools: `mirrorX`, `mirrorY`, `pixelPerfect`, `fillMode` ("area" or
   * "everywhere"), `shapeFilled`, `brushShape` ("square" or "round"). Keys left out keep their value.
   * Throws RangeError for an unknown key or value, TypeError for a wrong type, InvalidStateError before `ready`.
   */
  setToolOptions(options: Partial<ToolOptions>): void {
    this.live().setToolOptions(options);
  }

  redo(): void {
    this.ws?.redoAnnounced();
  }

  /**
   * The host controller for this mounted editor: typed state, checked edits,
   * one Undo history, save tokens and viewport hooks. Resolves after `ready`
   * (and rejects when `ready` rejects). The controller belongs to the current
   * mount: removing the element disposes it; after re-inserting, call this again.
   */
  async getController(): Promise<HostEditorController> {
    await this.ready;
    return await this.live().controller();
  }

  /**
   * Focuses the canvas, so shortcuts work at once. Like a page focusing its main area, this
   * shows no keyboard focus ring unless `options.focusVisible` asks for one; the ring still
   * appears when a person tabs to the canvas.
   */
  override focus(options?: FocusOptions): void {
    if (this.ws) this.ws.focus({ focusVisible: false, ...options });
    else super.focus(options);
  }
}

/** Typed `addEventListener` for the element's events (declaration only: no runtime code). */
export interface PixelEditorElement {
  addEventListener<K extends keyof PixelEditorEventMap>(type: K, listener: (this: PixelEditorElement, ev: PixelEditorEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
}
