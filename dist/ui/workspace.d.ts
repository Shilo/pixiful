/**
 * The editor workspace: builds the shadow-DOM UI around an Editor and a
 * Viewport, wires shortcuts, and implements the host-facing operations
 * (open, export, save) used by the custom element and the JS API.
 */
import { PixelDocument, type Color } from "../core/index.js";
import { Editor, type ToolId } from "../editor/editor.js";
import type { DocumentInfo, ExportOptions, ImageSource, PixelEditorOptions, SaveResult, ToolOptions } from "../types.js";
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
    private drawerOpen;
    private drawerTouched;
    private framesOpen;
    private get timelineAvailable();
    private playing;
    private noticeTimer;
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
    constructor(root: ShadowRoot, opts: PixelEditorOptions);
    private build;
    private fittedChromeKey;
    /** A chrome change arrived mid-stroke or mid-gesture: refit once it ends (the next render). */
    private refitPending;
    private refitChrome;
    /**
     * The floating groups on screen, each with the edge it belongs to (inferring that from position
     * fails on short hosts). Compact Layers is excluded unless `sheet`: it spans the host, so as a
     * band it would leave no room, but the artwork can still be placed clear of it.
     */
    private chromeGroups;
    /**
     * How much of each edge the floating groups occupy, as if each reserved a whole band. Layout
     * uses it to judge whether the chrome leaves the artwork enough room; fitting uses
     * `measureRoom`, which works around the groups instead.
     */
    private measureInsets;
    /**
     * The room the artwork may fill (CSS px, relative to the stage): the host less the same edge
     * gutter the floating groups keep, and each group grown by a small clearance. The artwork is
     * placed among the groups, not inside a band cut off each edge, so it uses the room beside them.
     */
    private measureRoom;
    private layoutZoom;
    private focusZoomControl;
    /**
     * Places the floating groups by measurement rather than fixed breakpoints.
     *
     * Wide hosts: tools in a rail on the left, the palette bar at the bottom
     * center, tool options at the top center. The options slide along the top
     * row while they fit between the side groups, and only then drop to a second
     * row; the side groups shed secondary
     * buttons (still in the Document menu) when they would touch each other.
     * On short wide hosts the palette bar steps back and the color well joins
     * the rail.
     *
     * Compact hosts (640 px wide or less): a bottom stack. The timeline at the
     * bottom, the palette row above it, tools in a dock above that, and
     * selection actions on top while a selection is active. Tool options stay in
     * the top row while they fit between the side groups; otherwise they open
     * from the palette's Options button. When the stack would squeeze the
     * artwork or the dock would wrap, the dock shows only the current tool and
     * shares one row with the palette.
     */
    private layoutChrome;
    /** The open Layers panel comes within the gutter of `top` (a group below it must keep clear of it). */
    private drawerReaches;
    /** Marks which ends of the swatch strip continue off the edge (CSS fades them). */
    private syncQuickFade;
    private lastCompact;
    /** The timeline is open and on screen (not stepped back for lack of room, class tl-off). */
    private get timelineShown();
    /**
     * Animate (the button and the Document menu row). It acts on what the user sees: a timeline that
     * is open but stepped back for lack of room looks closed, so pressing it never closes it for good;
     * it says why it cannot show, and the timeline returns when the host grows.
     */
    private toggleTimelineByUser;
    /** Re-places the open popover (host resize, rotation, chrome changes). */
    private repositionPopover;
    private get focusMode();
    setFocusMode(on: boolean): void;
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
    private syncTimelineBar;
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
    private renderLayers;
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
    private lastPressed;
    private opacityOut;
    private pendingLayerFocus;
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
    private paintThumb;
    private markThumbs;
    private drawThumbs;
    /** Small compact hosts have room for one sheet at a time. */
    private get oneSheet();
    toggleDrawer(open?: boolean, user?: boolean): void;
    toggleFrames(open?: boolean): void;
    togglePlay(): void;
    /** Stops playback. `keepShown` (standalone only) leaves the timeline on the frame that was showing. */
    stopPlay(keepShown?: boolean): void;
    private toggleGrid;
    /** Changes only this editor instance's transparency backdrop; artwork, history and saves are untouched. */
    private setBackdrop;
    notify(message: string, tone?: "info" | "error"): void;
    private dismissTransient;
    private closePopover;
    private bindPopoverButton;
    private togglePopover;
    private openPopover;
    private placePanelMenu;
    private menu;
    private openDocMenu;
    private panelVisibilityItems;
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
    private frameMenuItems;
    private openFrameMenu;
    private openOpacityDialog;
    private openDurationDialog;
    private layerMenuItems;
    private openLayerMenu;
    private dialog;
    private confirmDiscard;
    private sizeFields;
    openNewDialog(): void;
    private openRenameDialog;
    openResizeDialog(): void;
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
