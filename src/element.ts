/**
 * `<pixel-editor>` custom element. This file is deliberately tiny: the
 * editor engine and UI are fetched with a dynamic import the first time an
 * element connects, so hosts pay nothing until the editor is shown.
 */
import type { DocumentInfo, ExportOptions, ImageSource, PixelEditorOptions, SaveResult } from "./types.js";
import type { Workspace } from "./ui/mount.js";

type SaveDetail = SaveResult & { waitUntil(promise: Promise<unknown>): void };

const SSRSafeHTMLElement: typeof HTMLElement = typeof HTMLElement === "undefined" ? (class {} as unknown as typeof HTMLElement) : HTMLElement;

export class PixelEditorElement extends SSRSafeHTMLElement {
  static observedAttributes = ["src", "theme", "chrome", "name"];

  private _options: PixelEditorOptions = {};
  private ws: Workspace | null = null;
  private loading: Promise<Workspace> | null = null;
  private resolveReady!: () => void;
  private rejectReady!: (e: unknown) => void;
  /** Resolves once the editor UI has loaded and the initial document is open. */
  readonly ready: Promise<void>;

  constructor() {
    super();
    this.ready = new Promise((res, rej) => {
      this.resolveReady = res;
      this.rejectReady = rej;
    });
    this.ready.catch(() => {});
  }

  /** Options must be set before the element is connected (or call `reload`). */
  get options(): PixelEditorOptions {
    return this._options;
  }
  set options(v: PixelEditorOptions) {
    this._options = { ...v };
  }

  connectedCallback(): void {
    if (!this.hasAttribute("tabindex")) this.tabIndex = -1;
    if (!this.hasAttribute("theme")) this.setAttribute("theme", this._options.theme ?? "dark");
    if (this.loading) return;
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    this.loading = import("./ui/mount.js").then(async ({ mount }) => {
      const opts = this.effectiveOptions();
      const ws = mount(root, opts);
      this.ws = ws;
      try {
        if (opts.project) await ws.open({ project: opts.project });
        else if (opts.image) await ws.open(opts.image);
      } catch (e) {
        ws.notify(e instanceof Error ? e.message : "Could not open the image.", "error");
      }
      this.resolveReady();
      this.dispatchEvent(new CustomEvent("ready"));
      return ws;
    });
    this.loading.catch((e) => {
      this.rejectReady(e);
      this.dispatchEvent(new CustomEvent("error", { detail: e }));
    });
  }

  disconnectedCallback(): void {
    // Defer so moving the element in the DOM does not tear it down.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.ws?.destroy();
      this.ws = null;
      this.loading = null;
    });
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (!this.ws) return;
    if (name === "src" && value) void this.open(value);
    if (name === "chrome") this.ws.setChrome(value ?? "full");
    if (name === "name" && value) this.ws.title = value;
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
    if (!o.saveLabel && this.hasAttribute("save-label")) o.saveLabel = this.getAttribute("save-label") || "Save";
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
    return o;
  }

  private async workspace(): Promise<Workspace> {
    if (this.ws) return this.ws;
    if (!this.loading) throw new Error("<pixel-editor> must be connected to the document first.");
    return this.loading;
  }

  /** Opens an image (Blob, File, URL, ImageData, <img>, canvas…) as a new document. */
  async open(source: ImageSource): Promise<void> {
    await (await this.workspace()).open(source);
  }

  /** Opens a project saved by `getProject()` or the editor's Save. */
  async loadProject(project: Blob | string | object): Promise<void> {
    await (await this.workspace()).open({ project });
  }

  /** Starts a blank document. */
  async newDocument(width = 32, height = 32): Promise<void> {
    (await this.workspace()).newDocument(width, height);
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

  /** Clears the unsaved-changes flag, e.g. after the host persisted `getProject()`. */
  markSaved(): void {
    this.ws?.editor.markSaved();
  }

  get dirty(): boolean {
    return this.ws?.editor.dirty ?? false;
  }

  /** Width, height, layer/frame counts, title and dirty flag. */
  get info(): DocumentInfo | null {
    return this.ws?.info() ?? null;
  }

  undo(): void {
    this.ws?.editor.undo();
  }

  redo(): void {
    this.ws?.editor.redo();
  }

  override focus(options?: FocusOptions): void {
    if (this.ws) this.ws.focus();
    else super.focus(options);
  }
}
