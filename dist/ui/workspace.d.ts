import { PixelDocument, type Color } from "../core/index.js";
import { Editor, type ToolId } from "../editor/editor.js";
import type { DocumentInfo, ExportOptions, ImageSource, PixelEditorOptions, SaveResult, ToolOptions } from "../types.js";
import { type PanelDefinition } from "./panels.js";
import { Viewport } from "./viewport.js";
import type { HostController } from "../host/controller.js";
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
export declare class Workspace {
    readonly editor: Editor;
    readonly viewport: Viewport;
    readonly root: ShadowRoot;
    title: string;
    private opts;
    private app;
    private els;
    private readonly panels;
    private panelActions;
    private readonly dockablePanels;
    private readonly overflowRestores;
    private panelPopover;
    private drawerTouched;
    private drawerInitialFit;
    private get drawerOpen();
    private get framesOpen();
    private get timelineAvailable();
    private playing;
    private readonly noticeToast;
    private readonly recoveryToast;
    private readonly hostToast;
    private readonly standaloneFeedback;
    private popover;
    /** The control the open popover belongs to. */
    private popoverAnchor;
    private popoverCleanup;
    private popoverKeepOpen;
    private restoreParentPopover;
    private saving;
    private disposers;
    private renderQueued;
    private thumbsQueued;
    constructor(root: ShadowRoot, opts: PixelEditorOptions, panels?: readonly PanelDefinition[]);
    private observeChrome;
    private build;
    private registerPanel;
    private fittedChromeKey;
    /** A chrome change arrived mid-stroke or mid-gesture: refit once it ends (the next render). */
    private refitPending;
    private refitChrome;
    private chromeBounds;
    private floatingGroups;
    /**
     * The rectangles of the floating groups. `visible` is what is on screen now.
     * `layout` also counts groups zen mode hides, which keep their docked places.
     * `artwork` is what the artwork fits around: in zen mode only the controls
     * that stay, measured as they rest, so a peek never moves the artwork.
     */
    private chromeRects;
    private artworkObstacles;
    private measureRoom;
    private panelGap;
    private syncPanelChip;
    private restoreOverflow;
    /** A host shorter than its controls uses a scrollable dock with the same live controls. */
    private useOverflow;
    private openPanelChip;
    /** Resolve preferred docks against the rectangles actually occupying each lane. */
    private layoutPanels;
    private focusZoomControl;
    private layoutChrome;
    private layoutFeedback;
    /** Marks which ends of the swatch strip continue off the edge (CSS fades them). */
    private syncQuickFade;
    private lastCompact;
    private get timelineShown();
    /** Re-places the open popover (host resize, rotation, chrome changes). */
    private repositionPopover;
    private get zenMode();
    /** A host's timeline selector stays on screen in zen mode, so the strip collapses to it. */
    private get timelineCollapsed();
    /** Edges each hideable group is revealed from, from the last layout. */
    private zenGroups;
    /** Edges with a group docked along them: these get touch handles. */
    private zenHandleEdges;
    /** Edges whose groups are showing over the artwork. */
    private readonly zenPeek;
    /** Edges opened by a handle stay until dismissed; the others follow the pointer. */
    private readonly zenSticky;
    private zenDwell;
    private readonly zenHideTimers;
    private zenIdleTimer;
    private zenFreshTimer;
    private zenIntroTimer;
    /** False after a press until the pointer leaves the edges: a stroke never ends in a peek. */
    private zenArmed;
    private zenPointer;
    /** Shown edges the pointer left the editor through: they wait for it to come back. */
    private zenHeld;
    /** The edges the pointer last left the editor through, for an overshoot return. */
    private zenExit;
    /** Touches down on the editor, and a pending close from a one-finger touch on the artwork. */
    private readonly zenTouches;
    private zenTouchClose;
    /** A handle drag in progress, or one that just ended (its click is not a tap). */
    /** Groups on screen before a panel was turned on in zen mode; the next layout shows the new ones briefly. */
    private zenFlashFrom;
    /** Edges showing briefly after a panel was turned on, and until when (counted once menus close). */
    private readonly zenBrief;
    private zenBriefUntil;
    private zenBriefTimer;
    /** The last input was the keyboard: focus in a shown group keeps it (WCAG 1.4.13). */
    private zenKeyboard;
    private zenHandleDrag;
    setZenMode(on: boolean): void;
    /** The Screen button opens its menu, or is the zen mode toggle where there is no full screen. */
    private syncScreenButton;
    private screenItems;
    private zenMenuItem;
    /** True when the element sits in a group zen mode is hiding right now. */
    private zenConcealed;
    /**
     * Maps every hideable group to the edges it docks against, measured while the
     * groups have their full size (during layout): its nearest edge when it
     * touches none, as a second row does.
     */
    private classifyZenGroups;
    private zenEdgeUsed;
    /** Each handle sits mid-way along its edge's groups, clear of the controls that stay. */
    private placeZenHandles;
    /** Marks the groups of the peeking edges, and any group whose menu is open. */
    private applyZenPeek;
    private openZenPeek;
    /** Hides every peeking group. Returns whether anything was showing. */
    private closeZenPeek;
    /** Hides one edge's groups, leaving any other peeking edge alone. */
    private closeZenEdge;
    /** Shows edges for a moment (a panel just turned on), then lets the usual rules hide them. */
    private showZenBriefly;
    /** The brief view counts from now, or from when the open menu closes. */
    private startZenBrief;
    private cancelZenHide;
    /** Each pointer-peeking edge leaves once nothing has kept it for a moment. */
    private updateZenHide;
    /**
     * An edge stays while a menu is open, while keyboard focus is in one of its groups,
     * or while the pointer is in its band: from the edge to just past its deepest group,
     * along the whole edge. A pointer that left the editor through the band holds it.
     */
    private zenKeepsEdge;
    private zenInBand;
    /**
     * The edges whose trigger strip holds this point. The strip is thin only where
     * the editor meets a real wall (true full screen); everywhere else the pointer
     * can overshoot, so it is wider.
     */
    private zenEdgesAt;
    /** The point is on a control zen mode keeps on screen (not one a peek brought back). */
    private zenOverKept;
    private zenPointerMove;
    /** Leaving through a shown band holds it; leaving through an edge arms an overshoot return. */
    private zenPointerLeave;
    /** Reaching for the artwork ends a peek; the stroke itself still draws. */
    private zenPointerDown;
    /** A handle opens or closes its edge on a tap, or on a short drag inward or outward. */
    private zenHandleDown;
    /** Keyboard: opening an edge moves focus to its first control, so Tab continues there. */
    private focusZenEdge;
    private toggleZenEdge;
    private zenHint;
    /** The entry hint leaves early once the controls are found or the mode ends. */
    private dismissZenHint;
    /** Controls that stay rest at low opacity while the pointer is still. */
    private wakeZen;
    private bind;
    /**
     * Tooltips: a control's `data-tip` ("Name|Shortcut|One line") shows beside it
     * after a short hover, or at once on keyboard focus. Touch has no hover, so
     * nothing shows there; every control keeps its accessible name.
     */
    private bindTips;
    /** True once the document holds any pixels (it decides whether Export is the primary action). */
    private hasArt;
    /** True once this document has had something to undo or redo (Undo and Redo are then on screen). */
    private hasHistory;
    private onKey;
    /** Renames the document (the bar, its accessible name and exports follow). */
    setTitle(title: string): void;
    private queueRender;
    private hasFocus;
    /** Puts focus back on the canvas when a re-render removed the focused control. */
    private restoreFocus;
    private render;
    /**
     * Gives assistive technology what a tooltip shows sighted users: each control's shortcut
     * and one-line explanation become its accessible description (its name stays its label).
     */
    private describeTips;
    private framesDismissed;
    private shownTitle;
    private renderStatus;
    /** The pointer position shows only while rulers are on (precision work); otherwise the bar stays quiet. */
    private renderCoords;
    private seg;
    /** Exact stepper for integer brush sizes: − 4 px + */
    private sizeControl;
    /** A pressed/unpressed option in the bar: icon plus label (icon only when space is short). */
    private toggle;
    /** A labeled switch with one plain line of explanation (options popover). */
    private switchRow;
    private hostChrome;
    private matchesHostTool;
    private presentTimeline;
    private hostControls;
    private timelineControls;
    private hostOptionControls;
    private protectedChromeBottom;
    private paintPaletteSession;
    private get activeHostOptions();
    /** Replaces the host's chrome without replacing corresponding controls. */
    private setHostChrome;
    private lastOptionsKey;
    private hostChromeChanged;
    private renderOptions;
    /** Re-renders the tool-options popover, when open. */
    private optionsPopRefresh;
    /**
     * Builds the active tool's options into `o`, keeping keyboard focus on the same control.
     *
     * The bar (`full` false) shows the main option and any option that is
     * switched on. The popover (`full` true) shows
     * every option with a label and a line of explanation.
     */
    private fillOptions;
    private lastPaletteKey;
    private get paintColors();
    private renderColors;
    private quickKey;
    /** The swatch strip in the palette bar: the document palette, with the current color ringed. */
    private renderQuick;
    /** Re-renders the open color popover, if any. */
    private colorsRefresh;
    private lastLayersKey;
    private lastLayerPropertiesKey;
    private lastActiveLayerId;
    private layerRevealFrame;
    private readonly layerRowUpdates;
    private queueLayerReveal;
    private renderLayers;
    private updateOpacityReadout;
    private canRenameLayers;
    private setLayerOpacity;
    private opacityRange;
    private dialogCount;
    private readonly transientDialogs;
    /** Last export scale chosen per format (starts at 1×, like the API). */
    private exportScale;
    /** True while the canvas crosshair is driven by the keyboard (pointer movement clears it). */
    private kbdCursor;
    /** Undo or redo, announcing what changed (WCAG 4.1.3 status messages). */
    /**
     * Undo, with one rule for every route (keyboard, toolbar, menu, element, controller, touch):
     * something live (a host gesture, a stroke or drag, a floating selection) is cancelled first and
     * nothing else changes; only when nothing is live is the last committed step undone. The
     * announcement says what actually happened. Returns the outcome.
     */
    undoAnnounced(): "cancelled" | "undone" | "nothing";
    /** Redo; ignored while something is live (a stroke, a drag or a host gesture comes first). */
    redoAnnounced(): "redone" | "nothing";
    private lastAnnouncedTool;
    private lastCounts;
    /** Polite screen-reader announcement. */
    private announce;
    private announceZoom;
    /** Cancels an in-flight export (Esc in the export dialog). */
    private exportAbort;
    private cancelHostImageDownload;
    private lastPressed;
    private opacityOut;
    private renameLayer;
    private revealFrame;
    private lastFrameListWidth;
    private lastFramesKey;
    private renderFrames;
    private queueThumbs;
    /** Thumbnails needing a redraw, tracked separately for the two panels. */
    private staleLayerThumbs;
    private staleFrameThumbs;
    /** Thumbnail size: at most 64 px on the long side, aspect preserved. */
    private thumbSize;
    private markThumbs;
    private drawThumbs;
    private queuePanelLayout;
    private panelLayoutQueued;
    private syncPanels;
    private setPanelEnabled;
    private fitLayerPanelOnce;
    togglePlay(): void;
    /** Stops playback. `keepShown` (standalone only) leaves the timeline on the frame that was showing. */
    stopPlay(keepShown?: boolean): void;
    private toggleGrid;
    /** Changes only this editor instance's transparency backdrop; artwork, history and saves are untouched. */
    private setBackdrop;
    notify(message: string, tone?: "info" | "error", duration?: number): void;
    private dismissTransient;
    private closePopover;
    private bindPopoverButton;
    private togglePopover;
    private openPopover;
    private placePanelMenu;
    private menu;
    private recoveryNoticeShown;
    refreshRecoveryAttention(): void;
    private openDocMenu;
    /**
     * Enter or exit full screen. Page full screen (Fullscreen API) can be left
     * from here; browser full screen (F11, ⌃⌘F) matches display-mode but cannot
     * be left by script, so the row names the key instead.
     */
    private fullscreenItems;
    private panelVisibilityItems;
    private panelMenus;
    private panelVisible;
    private togglePanel;
    /** Host rows are refreshed each time the main menu opens. */
    private hostMenuItems;
    private zoomItems;
    private backgroundItems;
    private paletteMenuItems;
    private colorsPinned;
    /**
     * The color popover: primary/secondary targets, the palette, and a picker.
     * It can be pinned open for palette work.
     */
    openColors(initial: "primary" | "secondary"): void;
    /** Narrowest hosts: every tool in a popover above the single-tool dock. */
    private toggleToolsPopover;
    private openToolsPopover;
    /** Every option of the active tool, labeled, in a popover (More in the bar; Options on compact hosts). */
    private openOptionsPopover;
    private openFrameMenuLabels;
    private createPanelActions;
    private animatePanelItems;
    private frameMenuItems;
    private openFrameMenu;
    private openOpacityDialog;
    private openDurationDialog;
    private setFrameDuration;
    private layersPanelItems;
    private openLayerMenu;
    private renameActiveLayerFromMenu;
    private dialog;
    private openRecovery;
    private confirmDiscard;
    private sizeFields;
    openNewDialog(): void;
    private openRenameDialog;
    openResizeDialog(): void;
    private get canOpenExport();
    private openHostImageDownload;
    openExportDialog(): void;
    openShortcuts(): void;
    newDocument(width: number, height: number, background?: Color): void;
    openFromPicker(): Promise<void>;
    openFile(file: File): Promise<void>;
    /** Opens an image or project; replaces the current document. */
    private openGeneration;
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
    private setDoc;
    loadPalette(): Promise<void>;
    exportImage(opts?: ExportOptions, source?: PixelDocument, frameId?: string): Promise<Blob>;
    projectBlob(source?: PixelDocument): Promise<Blob>;
    downloadProject(): Promise<void>;
    /** Checks a capability; a refusal is shown as a notice through the refusal event. */
    private allowed;
    /** Runs a host callback; a throwing host never interrupts the editor's own bookkeeping. */
    private callHost;
    /** Runs a UI action; refusals were already shown, other errors become a notice. */
    private attempt;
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
    private hostTools;
    /** True when a letter is one of the editor's own shortcuts (a host tool may not use it). */
    reservedKey(key: string): boolean;
    /**
     * Puts the host's tools in the native tool controls, after the built-in tools: the rail, the compact
     * dock (the same element) and the tools popover. An empty list removes them.
     */
    setHostTools(tools: HostToolEntry[]): void;
    /** Host session Save button: set by controller.setSaveControl(); null leaves the `onSave` default. */
    private hostSaveControl;
    /** Host session Save state: set by controller.setSaveState(). */
    hostSaveStatus: "idle" | "saving" | "saved" | "error";
    private hostSaveMessage;
    private get saveShown();
    private get saveLabel();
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
    private renderSaveButton;
    save(): Promise<boolean>;
    private copy;
    private cut;
    private onPaste;
    info(): DocumentInfo;
    focus(): void;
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
    /** Re-reads theme tokens and repaints (after a theme change at runtime). */
    refreshTheme(): void;
    setChrome(chrome: string): void;
    private hostController;
    private hostControllerLoading;
    private destroyed;
    /** The host controller for this mounted editor, loaded on first use (standalone editors never fetch it). */
    controller(): Promise<HostController>;
    destroy(): void;
}
/** Largest integer scale an export may use without exceeding browser canvas/memory limits. */
export declare function maxExportScale(doc: PixelDocument, format: "png" | "gif" | "spritesheet", columns?: number): number;
/** Zoom as a multiplier of actual size ("20×", "0.5×"): the same words the export scale uses. */
export declare function zoomLabel(cssZoom: number): string;
/**
 * The export scale offered first: the largest of 1×, 2×, 4× and 8× whose longer
 * side stays within 512 px, so a small drawing is not exported as a tiny image.
 */
export declare function defaultExportScale(doc: PixelDocument, format: "png" | "gif" | "spritesheet"): number;
