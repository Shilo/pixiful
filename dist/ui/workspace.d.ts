/**
 * The editor workspace: builds the shadow-DOM UI around an Editor and a
 * Viewport, wires shortcuts, and implements the host-facing operations
 * (open, export, save) used by the custom element and the JS API.
 */
import type { DocumentInfo, ExportOptions, ImageSource, PixelEditorOptions, SaveResult, ToolOptions } from "../types.js";
import { PixelDocument, type Color, type Layer } from "../core/index.js";
import { Editor, type ToolId } from "../editor/editor.js";
import { type Live, type Text } from "./dom.js";
import { type I18n, type MessageKey, type T, type Vars } from "./i18n.js";
import type { HostChrome } from "../host/types.js";
import { HostChromeControls } from "./host-chrome.js";
import { PanelRegistration, type PanelDefinition, type PanelSurface, type WorkspacePanel } from "./panels.js";
import { Toast } from "./toast.js";
import { Viewport } from "./viewport.js";
import { KeyedList } from "./keyed.js";
import type { HostController } from "../host/controller.js";
import { type HostToolEntry, type FrameTile } from "./workspace-shared.js";
import * as Zen from "./zen.js";
import * as AiTool from "./ai-tool.js";
export { defaultExportScale, maxExportScale, zoomLabel, type HostToolEntry } from "./workspace-shared.js";
/**
 * The workspace state and its composition root. Its members are internal to src/ui: the UI modules
 * split out of this file (layout, panels, dialogs, file operations and so on) read and call them.
 * The public surface is the custom element and the host controller.
 */
export declare class Workspace {
    readonly editor: Editor;
    readonly viewport: Viewport;
    readonly root: ShadowRoot;
    title: string;
    opts: PixelEditorOptions;
    app: HTMLDivElement;
    els: {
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
    readonly panels: Map<string, PanelRegistration>;
    panelActions: ReturnType<Workspace["createPanelActions"]>;
    readonly dockablePanels: Array<{
        panel: PanelRegistration;
        surface: PanelSurface;
        chip: HTMLButtonElement;
    }>;
    readonly overflowRestores: Array<() => void>;
    panelPopover: {
        panel: PanelRegistration;
        size: string;
    } | null;
    drawerTouched: boolean;
    drawerInitialFit: boolean;
    get drawerOpen(): boolean;
    get framesOpen(): boolean;
    get timelineAvailable(): boolean;
    playing: number;
    readonly noticeToast: Toast;
    readonly recoveryToast: Toast;
    readonly hostToast: Toast;
    readonly standaloneFeedback: HTMLElement | undefined;
    blankCanvas: "starter" | "new" | null;
    canAutoOpenImage(requiresChoice: boolean): boolean;
    popover: HTMLElement | null;
    /** The control the open popover belongs to. */
    popoverAnchor: HTMLElement | null;
    popoverCleanup: (() => void) | null;
    popoverKeepOpen: (() => boolean) | undefined;
    restoreParentPopover: (() => void) | null;
    saving: boolean;
    disposers: Array<() => void>;
    renderQueued: boolean;
    thumbsQueued: boolean;
    /** The Generate (AI) tool (ai-tool.ts). */
    readonly aiTool: AiTool.AiToolState;
    /** The Generate tool is the current tool. */
    get aiOn(): boolean;
    /** This editor's language: an instance of its own (see i18n.ts). */
    readonly i18n: I18n;
    /** The message in the editor's language, now. For text written on every render. */
    readonly t: T;
    /** The message as text that follows the language, for `h()`: chrome that is built once. */
    readonly l: (key: MessageKey, vars?: Vars) => Live;
    /** The language asked for (the `locale` option, `setLocale()`, the language menu), or null: follow the browser. */
    localeChoice: string | null;
    private localeRequest;
    constructor(root: ShadowRoot, opts: PixelEditorOptions, panels?: readonly PanelDefinition[], i18n?: I18n);
    build(panels: readonly PanelDefinition[]): void;
    registerPanel(definition: WorkspacePanel): void;
    fittedChromeKey: string;
    /** A chrome change arrived mid-stroke or mid-gesture: refit once it ends (the next render). */
    refitPending: boolean;
    /** Runs before every refit of the artwork to the chrome (the AI bar measures its room there). */
    beforeRefit: (() => void) | null;
    /** Asks for a coalesced chrome frame (layout, then refit); set by Layout.observeChrome. */
    requestChromeFrame: () => void;
    layoutChrome(reconsiderLauncher?: boolean): void;
    lastCompact: boolean | null;
    get timelineShown(): boolean;
    /** Re-places the open popover (host resize, rotation, chrome changes). */
    repositionPopover: (() => void) | null;
    readonly zen: Zen.ZenState;
    get zenMode(): boolean;
    /** A host's timeline selector stays on screen in zen mode, so the strip collapses to it. */
    get timelineCollapsed(): boolean;
    setZenMode(on: boolean): void;
    bind(): void;
    /** True once the document holds any pixels (the first-run cue then steps back). */
    hasArt: boolean;
    /** True once this document has had something to undo or redo (Undo and Redo are then on screen). */
    hasHistory: boolean;
    /** Renames the document (the bar, its accessible name and exports follow). */
    setTitle(title: string): void;
    /** Asks for a render at the end of this task; `parts` (render-plan.ts) narrows what it updates. */
    queueRender(parts?: number): void;
    /** Parts asked for by queueRender since the queued render last ran. */
    renderParts: number;
    hasFocus: boolean;
    /** Puts focus back on the canvas when a re-render removed the focused control. */
    restoreFocus(): void;
    /** Layout work asked for in this task. One microtask runs it, however many changes asked. */
    layoutRequest: {
        always: boolean;
        refit: boolean;
        refitIfPending: boolean;
        reconsiderLauncher: boolean;
    } | null;
    /** The layout inputs the chrome was last laid out with (see layoutKey). */
    lastLayoutKey: string;
    /** The chrome as the last layout pass left it (see layoutSignature). */
    layoutSignature: string;
    /**
     * Brings the UI up to date with the editor. The chrome always follows; `parts` (render-plan.ts)
     * says which of the rest may have changed. A value that is already shown is not written again.
     */
    render(parts?: number): void;
    framesDismissed: boolean;
    shownTitle: string;
    hostChrome: HostChrome | null;
    matchesHostTool: () => boolean;
    hostControls: HostChromeControls;
    timelineControls: HostChromeControls;
    hostOptionControls: HostChromeControls;
    protectedChromeBottom: number;
    paintPaletteSession: string | undefined;
    get activeHostOptions(): HostChrome["toolOptions"];
    lastOptionsKey: string;
    /** The icon the tool options buttons show (a tool icon name or a host tool's icon). */
    shownToolGlyph: unknown;
    hostChromeChanged: boolean;
    /** Re-renders the tool-options popover, when open. */
    optionsPopRefresh: (() => void) | null;
    lastPaletteKey: string;
    get paintColors(): readonly Color[];
    quickKey: string;
    /** Re-renders the open color popover, if any. */
    colorsRefresh: (() => void) | null;
    lastLayersKey: string;
    lastLayerPropertiesKey: string;
    lastActiveLayerId: string;
    layerRevealFrame: number;
    /** The layer rows (newest on top), keyed by layer: a row and its thumbnail live as long as its layer. */
    layerRows: KeyedList<Layer> | null;
    opacityRange: HTMLInputElement | null;
    dialogCount: number;
    readonly transientDialogs: Set<(force: boolean) => void>;
    /** Last export scale chosen per format (starts at 1×, like the API). */
    exportScale: Record<string, number>;
    /** True while the canvas crosshair is driven by the keyboard (pointer movement clears it). */
    kbdCursor: boolean;
    /** Undo or redo, announcing what changed (WCAG 4.1.3 status messages). */
    /**
     * Undo, with one rule for every route (keyboard, toolbar, menu, element, controller, touch):
     * something live (a host gesture, a stroke or drag, a floating selection) is cancelled first and
     * nothing else changes; only when nothing is live is the last committed step undone. The
     * announcement says what actually happened. Returns the outcome.
     */
    undoAnnounced(): "cancelled" | "undone" | "restored" | "nothing";
    /** Redo; ignored while something is live (a stroke, a drag or a host gesture comes first). */
    redoAnnounced(): "redone" | "nothing";
    lastAnnouncedTool: string;
    lastCounts: {
        doc: PixelDocument;
        layers: number;
        frames: number;
    } | null;
    /** Polite screen-reader announcement. */
    announce(text: string): void;
    /** Cancels an in-flight export (Esc in the export dialog). */
    exportAbort: AbortController | null;
    cancelHostImageDownload: (() => void) | null;
    lastPressed: HTMLButtonElement | null;
    opacityOut: HTMLOutputElement | null;
    lastFrameListWidth: number;
    lastFramesKey: string;
    /** The frame tiles, keyed by position and frame: a tile and its thumbnail live as long as both stay. */
    frameTiles: KeyedList<FrameTile> | null;
    lastTilesKey: string;
    /** Thumbnails needing a redraw, tracked separately for the two panels. */
    staleLayerThumbs: {
        all: boolean;
        ids: Set<string>;
    };
    staleFrameThumbs: {
        all: boolean;
        ids: Set<string>;
    };
    queuePanelLayout(): void;
    syncPanels(): boolean;
    setPanelEnabled(id: string, enabled: boolean, user?: boolean): void;
    togglePlay(): void;
    /** Stops playback. `keepShown` (standalone only) leaves the timeline on the frame that was showing. */
    stopPlay(keepShown?: boolean): void;
    /** `message` may name a place in the menus as `{ path: [...] }`: it shows as one chip, "Main menu › AI › Use AI". */
    notify(message: string | ReadonlyArray<string | {
        path: readonly string[];
    }>, tone?: "info" | "error", duration?: number): void;
    recoveryNoticeShown: boolean;
    /** The Main menu description while recoverable work waits (it replaces the tooltip line). */
    recoveryAttention: Text | null;
    refreshRecoveryAttention(): void;
    panelVisible(id: string): boolean;
    togglePanel(id: string): void;
    colorsPinned: boolean;
    /**
     * The color popover: primary/secondary targets, the palette, and a picker.
     * It can be pinned open for palette work.
     */
    openColors(initial: "primary" | "secondary"): void;
    openFrameMenuLabels: string;
    createPanelActions(): {
        newLayer: {
            button: HTMLButtonElement;
            sync: () => void;
            items: (overflowOnly?: boolean) => Extract<import("./menu.js").MenuItem, {
                run: () => unknown;
            }>[];
        };
        newFrame: {
            button: HTMLButtonElement;
            sync: () => void;
            items: (overflowOnly?: boolean) => Extract<import("./menu.js").MenuItem, {
                run: () => unknown;
            }>[];
        };
        duplicateFrame: {
            button: HTMLButtonElement;
            sync: () => void;
            items: (overflowOnly?: boolean) => Extract<import("./menu.js").MenuItem, {
                run: () => unknown;
            }>[];
        };
        deleteFrame: {
            button: HTMLButtonElement;
            sync: () => void;
            items: (overflowOnly?: boolean) => Extract<import("./menu.js").MenuItem, {
                run: () => unknown;
            }>[];
        };
        previousFrame: {
            button: HTMLButtonElement;
            sync: () => void;
            items: (overflowOnly?: boolean) => Extract<import("./menu.js").MenuItem, {
                run: () => unknown;
            }>[];
        };
        nextFrame: {
            button: HTMLButtonElement;
            sync: () => void;
            items: (overflowOnly?: boolean) => Extract<import("./menu.js").MenuItem, {
                run: () => unknown;
            }>[];
        };
        onion: {
            button: HTMLButtonElement;
            sync: () => void;
            items: (overflowOnly?: boolean) => Extract<import("./menu.js").MenuItem, {
                run: () => unknown;
            }>[];
        };
    };
    openNewDialog(): void;
    openResizeDialog(): void;
    get canOpenExport(): boolean;
    openExportDialog(): void;
    openShortcuts(): void;
    newDocument(width: number, height: number, background?: Color): void;
    openFromPicker(): Promise<void>;
    openFile(file: File): Promise<void>;
    /** Opens an image or project; replaces the current document. */
    openGeneration: number;
    transferGeneration: number;
    dropDownload: AbortController | null;
    get historyOptions(): {
        maxBytes: number;
    };
    /**
     * Opens an image or project; replaces the current document. When opens
     * overlap, only the most recent request is applied.
     */
    open(source: ImageSource | {
        project: unknown;
    }): Promise<void>;
    /** Re-attaches a document kept across an element disconnect. */
    adoptDocument(doc: PixelDocument, title: string): void;
    loadPalette(): Promise<void>;
    exportImage(opts?: ExportOptions, source?: PixelDocument, frameId?: string): Promise<Blob>;
    projectBlob(source?: PixelDocument): Promise<Blob>;
    downloadProject(): Promise<void>;
    /** Checks a capability; a refusal is shown as a notice through the refusal event. */
    allowed(cap: Parameters<PixelDocument["can"]>[0]): boolean;
    /** Runs a host callback; a throwing host never interrupts the editor's own bookkeeping. */
    callHost(fn: () => void): void;
    /** Runs a UI action; refusals were already shown, other errors become a notice. */
    attempt(fn: () => void): void;
    /**
     * Builds the save payload from one frozen copy of the document, so every
     * format describes the same revision even if the user keeps drawing.
     */
    buildSaveResult(): Promise<{
        result: SaveResult;
        revision: number;
        doc: PixelDocument;
    }>;
    /** Host tools with native buttons (controller.setHostTools), in rail order. */
    hostTools: HostToolEntry[];
    /** True when a letter is one of the editor's own shortcuts (a host tool may not use it). */
    reservedKey(key: string): boolean;
    /**
     * Puts the host's tools in the native tool controls, after the built-in tools: the rail, the compact
     * dock (the same element) and the tools popover. An empty list removes them.
     */
    setHostTools(tools: HostToolEntry[]): void;
    /** Host session Save button: set by controller.setSaveControl(); null leaves the `onSave` default. */
    hostSaveControl: {
        visible: boolean;
        label: string | null;
        compactLabel: string | null;
        feedback?: "button";
        detail?: string;
    } | null;
    /** Host session Save state: set by controller.setSaveState(). */
    hostSaveStatus: "idle" | "saving" | "saved" | "error";
    /** The host's own message for its save state, or "" (HostTools.hostSaveText adds the editor's words). */
    hostSaveMessage: string;
    /**
     * Save is always offered unless turned off (`saveButton: false`, setSaveControl({ visible: false })):
     * a host session's Save requests the host's save, `onSave` hands over the result, and otherwise
     * Save downloads the project file unless the host turned project files off (`projectDownload: false`).
     */
    get saveShown(): boolean;
    /** Whether saving is possible at all (a host session, onSave or a project download), shown or not. */
    get canSave(): boolean;
    /** The open "Save changes before closing?" prompt, if any (close.ts). */
    closePrompt: Promise<boolean> | null;
    /** Told each host save state (setSaveState), e.g. by a close waiting for the host's save. */
    readonly hostSaveListeners: Set<(status: "idle" | "saving" | "saved" | "error") => void>;
    /** Closes through `onClose`, first asking to save unsaved work. Resolves true when it closed. */
    requestClose(): Promise<boolean>;
    get saveLabel(): string;
    /** What the host said about its save, else the editor's words for the save state. */
    get hostSaveText(): string;
    /** Shows or hides the native Save button and sets its label (host controller). */
    setHostSaveControl(control: {
        visible: boolean;
        label: string | null;
        compactLabel: string | null;
        feedback?: "button";
        detail?: string;
    } | null): void;
    /** Reflects the host's save in the native Save button: pending, saved or failed (host controller). */
    setHostSaveState(status: "idle" | "saving" | "saved" | "error", message?: string): void;
    save(): Promise<boolean>;
    info(): DocumentInfo;
    focus(options?: FocusOptions): void;
    duplicateLayer(): void;
    state(): {
        tool: ToolId;
        shapeKind: import("../editor/editor.js").ShapeKind;
        selectMode: import("../editor/editor.js").SelectMode;
        primary: string;
        secondary: string;
        brushSize: number;
        mirrorX: boolean;
        mirrorY: boolean;
        pixelPerfect: boolean;
        fillMode: "area" | "everywhere";
        shapeFilled: boolean;
        brushShape: "round" | "square";
    };
    /** Sets drawing-tool options from the embed API. Every key is checked before anything changes. */
    setToolOptions(options: Partial<ToolOptions>): void;
    setTool(tool: string): void;
    setColor(hex: string, which: "primary" | "secondary"): void;
    /** The language the editor shows. */
    get locale(): string;
    /**
     * Shows another language without rebuilding the editor. `requested` is a language tag, or null to follow
     * the browser. True once it shows; false when its catalog could not be loaded or a newer call won.
     */
    setLocale(requested: string | null): Promise<boolean>;
    private languageFailed;
    /** Every word on screen again, in the language of the moment. Nothing else changes: not the document, the view or the focus. */
    relocalize(): void;
    /** Extra work on a change of language, for a module that keeps words outside `h()` and `render()`. */
    readonly relocalizers: Set<() => void>;
    /** Whether this editor has the message, in its language or in English: for text named by data. */
    private has;
    /**
     * The words for an error, a refusal or a notice from code that has no language (see `Keyed`): its
     * catalog message when it names one, else its own text.
     */
    say(value: unknown): string;
    /** An undo step's label in the editor's language. A label the catalogs do not know (a host's) shows as it is. */
    historyLabel(label: string): string;
    /** The drawing's name as shown: a drawing nobody named is "Untitled" in the editor's language. The name itself is data. */
    get shownName(): string;
    /**
     * A text field of display data from code without a language, such as an AI provider's option: the
     * catalog message its `keys` name for that field, else the field's own text.
     */
    field<F extends string>(data: {
        readonly keys?: Readonly<Record<string, string>>;
    } & Readonly<Partial<Record<F, string>>>, name: F): string;
    /** Re-reads theme tokens and repaints (after a theme change at runtime). */
    refreshTheme(): void;
    setChrome(chrome: string): void;
    hostController: HostController | null;
    hostControllerLoading: Promise<HostController> | null;
    destroyed: boolean;
    /** The host controller for this mounted editor, loaded on first use (standalone editors never fetch it). */
    controller(): Promise<HostController>;
    destroy(): void;
}
