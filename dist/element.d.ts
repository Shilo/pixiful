import type { DocumentInfo, EditorState, ExportOptions, ImageSource, PixelEditorOptions, SaveResult, ToolAlias, ToolId, ToolOptions } from "./types.js";
import type { HostEditorController } from "./host/types.js";
import type { PersistReason } from "./types.js";
export type SaveDetail = SaveResult & {
    waitUntil(promise: Promise<unknown>): void;
};
/** Events dispatched by `<pixiful-editor>`. */
export interface PixelEditorEventMap {
    ready: CustomEvent<void>;
    save: CustomEvent<SaveDetail>;
    dirtychange: CustomEvent<{
        dirty: boolean;
    }>;
    documentchange: CustomEvent<void>;
    /** The page is being hidden, unloaded or frozen with unsaved work: store it now. */
    persistrequest: CustomEvent<{
        reason: PersistReason;
    }>;
    close: CustomEvent<void>;
    error: CustomEvent<unknown>;
}
declare const SSRSafeHTMLElement: typeof HTMLElement;
export declare class PixelEditorElement extends SSRSafeHTMLElement {
    static observedAttributes: string[];
    private _options;
    private ws;
    private loading;
    /** Bumped on every connect/disconnect so stale async work is discarded. */
    private generation;
    /** Document kept across a disconnect, so re-inserting the element keeps the work. */
    private preserved;
    private _ready;
    private readySettled;
    /** True once the initial load has settled for the current connection (setters are allowed). */
    private initialized;
    private resolveReady;
    private rejectReady;
    constructor();
    private resetReady;
    /** Resolves once the editor UI has loaded and the initial document is open. */
    get ready(): Promise<void>;
    /** Options must be set before the element is connected. */
    get options(): PixelEditorOptions;
    set options(v: PixelEditorOptions);
    /** Picks up `options` assigned before the element was upgraded (it shadows the accessor). */
    private adoptPreUpgradeOptions;
    connectedCallback(): void;
    disconnectedCallback(): void;
    attributeChangedCallback(name: string, _old: string | null, value: string | null): void;
    private effectiveOptions;
    private workspace;
    /** Opens an image (Blob, File, URL, ImageData, <img>, canvas…) as a new document. */
    open(source: ImageSource): Promise<void>;
    /** Opens a project saved by `getProject()` or the editor's Save. */
    loadProject(project: Blob | string | object): Promise<void>;
    /** Starts a blank document. */
    newDocument(width?: number, height?: number): Promise<void>;
    /** Renders the artwork to an image Blob (PNG, animated GIF or sprite sheet). */
    exportImage(options?: ExportOptions): Promise<Blob>;
    /** The editable project (layers, frames, palette) as JSON. */
    getProject(): Promise<Blob>;
    /** Runs the save flow (calls `onSave` / fires `save`). Resolves true on success. */
    save(): Promise<boolean>;
    /**
     * Closes the editor through `onClose` (or the `close` event of `closable`), first asking to save
     * when there are unsaved changes, exactly like the Close button. Use it for the host's own exits,
     * such as Escape on a modal. Resolves true when it closed, false when the user kept editing.
     */
    requestClose(): Promise<boolean>;
    /** Clears the unsaved-changes flag, e.g. after the host persisted `getProject()`. */
    markSaved(): void;
    /** Mark recovered work as needing a save without creating an undo step. */
    markUnsaved(): void;
    /** Refresh badges and the passive notice after host recovery metadata changes. */
    refreshRecoveryAttention(): void;
    get dirty(): boolean;
    /** Width, height, layer/frame counts, title and dirty flag. */
    get info(): DocumentInfo | null;
    undo(): void;
    /** Current tool, colors, brush size and tool options (for hosts driving `chrome="none"`), or `null` before `ready`. */
    getState(): EditorState | null;
    /** The workspace, or an InvalidStateError when called before `ready` resolves. */
    private live;
    /** Selects a tool. Throws RangeError for an unknown id and InvalidStateError before `ready`. */
    setTool(tool: ToolId | ToolAlias): void;
    /** Sets the primary (default) or secondary color from a hex string (#rgb, #rrggbb or #rrggbbaa). */
    setColor(hex: string, which?: "primary" | "secondary"): void;
    /** Sets the pencil and eraser size: a whole number of pixels from 1 to 64. */
    setBrushSize(size: number): void;
    /**
     * Sets options of the drawing tools: `mirrorX`, `mirrorY`, `pixelPerfect`, `fillMode` ("area" or
     * "everywhere"), `shapeFilled`, `brushShape` ("square" or "round"). Keys left out keep their value.
     * Throws RangeError for an unknown key or value, TypeError for a wrong type, InvalidStateError before `ready`.
     */
    setToolOptions(options: Partial<ToolOptions>): void;
    redo(): void;
    /**
     * The host controller for this mounted editor: typed state, checked edits,
     * one Undo history, save tokens and viewport hooks. Resolves after `ready`
     * (and rejects when `ready` rejects). The controller belongs to the current
     * mount: removing the element disposes it; after re-inserting, call this again.
     */
    getController(): Promise<HostEditorController>;
    /**
     * Focuses the canvas, so shortcuts work at once. Like a page focusing its main area, this
     * shows no keyboard focus ring unless `options.focusVisible` asks for one; the ring still
     * appears when a person tabs to the canvas.
     */
    focus(options?: FocusOptions): void;
}
/** Typed `addEventListener` for the element's events (declaration only: no runtime code). */
export interface PixelEditorElement {
    addEventListener<K extends keyof PixelEditorEventMap>(type: K, listener: (this: PixelEditorElement, ev: PixelEditorEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
    addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
}
export {};
