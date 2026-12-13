/**
 * Editor controller: owns the document, tool state, selection and actions.
 * It is UI-agnostic — the viewport feeds it pointer input in document
 * coordinates, and the UI renders from its state and events.
 */
import { PixelBuffer, PixelDocument, Selection, type Color, type Rect, type CelAddress, type LayerPropertyChange } from "../core/index.js";
import { type Keyed, type Refusal } from "../index.js";
import { type BrushRow } from "../core/raster.js";
import { Emitter } from "./emitter.js";
export type { ToolId } from "../types.js";
import type { ToolId } from "../types.js";
export type ShapeKind = "line" | "rect" | "ellipse";
export type SelectMode = "rect" | "wand";
export interface ToolSettings {
    size: number;
    shape: "square" | "round";
    pixelPerfect: boolean;
    eraserSize: number;
    fillGlobal: boolean;
    shapeKind: ShapeKind;
    shapeFilled: boolean;
    selectMode: SelectMode;
    /** Symmetry: mirror painting across the document's vertical and/or horizontal centre line. */
    mirrorX: boolean;
    mirrorY: boolean;
}
export interface Floating {
    buffer: PixelBuffer;
    /** Null for a rectangle; otherwise 1 where the floating block owns the pixel. */
    mask: Uint8Array | null;
    /** Every pixel in the buffer replaces its destination, including translucent pixels. */
    coversBounds: boolean;
    x: number;
    y: number;
    /** True when lifted from the canvas (move), false when pasted. */
    lifted: boolean;
}
export interface PointerInput {
    /** Document coordinates (fractional). */
    x: number;
    y: number;
    button: number;
    shift: boolean;
    alt: boolean;
    ctrl: boolean;
}
/**
 * What a `state` event changed, so a listener can skip work for state it does not show. Advisory:
 * a `state` event without one (hosts and the controller emit those) means anything may have
 * changed, and a listener that ignores the payload keeps working.
 *
 * - document: a new document (setDocument)
 * - structure: layers or frames added, removed, reordered, or the document resized
 * - layer-properties: a layer's visibility, opacity, lock or name
 * - palette: the document palette
 * - history: an edit, undo or redo; the saved state
 * - tool: the tool, a held tool or the host tool
 * - settings: tool settings
 * - colors: the primary or secondary color
 * - layer / frame / clip: the active layer, frame, or host clip position
 * - onion: onion skin
 * - stroke: a stroke or drag started or ended
 * - selection: the selection or floating pixels
 */
export type StateChange = "document" | "structure" | "layer-properties" | "palette" | "history" | "tool" | "settings" | "colors" | "layer" | "frame" | "clip" | "onion" | "stroke" | "selection";
export interface EditorEvents extends Record<string, unknown> {
    /** Any state the UI shows changed (tool, colors, layers, history...); the payload says what, when known. */
    state: StateChange | undefined;
    /** Pixels changed in a region of a frame (layerId null = whole frame/structure). */
    pixels: {
        frameId: string;
        rect: Rect | null;
        layerId?: string | null;
        layerProperties?: LayerPropertyChange;
    };
    /** The document object was replaced (new / open). */
    document: PixelDocument;
    /** Unsaved-changes flag flipped. */
    dirty: boolean;
    /** Short user-facing message (e.g. "Layer is locked"). */
    notice: {
        message: string;
        tone: "info" | "error";
    } & Keyed;
    /** Overlay (selection, preview cursor, floating) needs a redraw. */
    overlay: void;
    /** The undo history changed (an edit was made, undone or redone). */
    history: void;
    /** The active frame changed (navigation, not an edit). */
    frame: string;
    /** The displayed frame changed (playback), independent of the edit target. */
    display: string;
    /** An edit was refused by policy or validation; nothing changed. */
    refused: Refusal;
    /** A host tool was activated (label) or deactivated (null). */
    hosttool: string | null;
    /** Host draft records changed (commit, undo or redo). */
    draft: string[];
    /** The user asked to save (Ctrl/⌘+S, Save) in a host session: the host saves. */
    saverequest: void;
    /** Host clips, the active clip or its position changed. */
    clip: void;
}
/** One position in a host clip: the source frame it shows (repeats allowed), with playback overrides. */
export interface ClipOccurrence {
    readonly frameId: string;
    readonly alternateFrameId?: string;
    /** Milliseconds for this position in playback (the frame's own duration otherwise). */
    readonly duration?: number;
    /** Short filmstrip label (the position number otherwise). */
    readonly label?: string;
}
/** A host-supplied playback sequence (controller.setClips). */
export interface Clip {
    readonly key: string;
    readonly name: string;
    readonly occurrences: readonly ClipOccurrence[];
}
/** One step of playback: the frame shown, for how long, and its clip position (null without clips). */
export interface PlayStep {
    frameId: string;
    duration: number;
    occurrence: number | null;
}
export declare class Editor {
    readonly events: Emitter<EditorEvents>;
    doc: PixelDocument;
    tool: ToolId;
    /** Tool restored after a temporary switch (Space for hand, Alt for picker). */
    private heldTool;
    settings: ToolSettings;
    primary: Color;
    secondary: Color;
    activeLayerId: string;
    activeFrameId: string;
    selection: Selection | null;
    floating: Floating | null;
    /** Pixel under the pointer, or null when outside the canvas. */
    hover: {
        x: number;
        y: number;
    } | null;
    /**
     * Off by default (as in other pixel editors): a ghost the user did not ask for can be taken for
     * real pixels. O, the timeline button and the View menu turn it on; host sessions keep their own choice.
     */
    onionSkin: boolean;
    /** Drawing in progress (UI recedes). */
    stroking: boolean;
    private edit;
    private start;
    private last;
    /** Point before the last retained pencil stamp, for Clean lines. */
    private previous?;
    private spans?;
    /** Pixel-perfect bookkeeping: how many retained stamps of this stroke cover each destination pixel. */
    private ink;
    private strokeColor;
    private paintRefused;
    get paintRejected(): boolean;
    private dragOffset;
    /** The selection before a rectangle marquee started: a cancelled marquee (a second finger landing) puts it back. */
    private marqueeFrom;
    private clipboard;
    private unsubscribe;
    private wasDirty;
    /** Frame shown during playback; the edit target (`activeFrameId`) does not move. */
    playFrameId: string | null;
    /** Set while a host-supplied composite is displayed: painting is refused, picking samples source pixels. */
    displayReadOnly: string | null;
    /** Native horizontal interval reflected in an editable host display. Raster history stays in source coordinates. */
    displayReflection: Readonly<{
        x: number;
        width: number;
    }> | null;
    /** Converts a horizontal pixel edge between the source and its displayed position. */
    rasterEdgeX(x: number): number;
    /** Converts a column between the source and its displayed position. */
    rasterPixelX(x: number): number;
    rasterDeltaX(dx: number): number;
    /** Label of the active host tool, or null when a built-in tool is active. */
    hostTool: string | null;
    /**
     * Host clips (controller.setClips). While set, stepping, playback, onion skin and the filmstrip follow
     * the active clip only; with none active they do nothing. Null: the whole document, as before.
     */
    clips: readonly Clip[] | null;
    activeClip: Clip | null;
    /** Position in the active clip of the edit target (a source frame can appear more than once). */
    activeOccurrence: number | null;
    /** Position in the active clip shown during playback. */
    playOccurrence: number | null;
    /** While true, refusals are reported to the controller but not shown as notices (the host presents them). */
    quietRefusals: boolean;
    /** Whole-cel Move in progress (host sessions): one preview edit per moved cel. */
    private celMove;
    constructor(doc?: PixelDocument);
    setDocument(doc: PixelDocument): void;
    private onDocChange;
    private onHistory;
    /** Emits `dirty` when the combined unsaved state flips. */
    private syncDirty;
    /** Unsaved changes, including pixels that are moved or pasted but not yet placed. */
    get dirty(): boolean;
    /** Marks the given history revision (default: current) as saved. */
    markSaved(revision?: number): void;
    markUnsaved(): void;
    get activeLayer(): import("../core/document.js").Layer;
    /** Whether the host policy lets the user pick a built-in tool. */
    toolAllowed(tool: ToolId): boolean;
    /** The frame on screen: the playback frame while playing, otherwise the edit target. */
    get displayFrameId(): string;
    get playing(): boolean;
    /**
     * Shows a frame without moving the edit target (playback). Pass null to show the edit target again.
     * `occurrence` is the clip position shown (a repeated source frame has several).
     */
    setPlayFrame(id: string | null, occurrence?: number | null): void;
    /** What playback steps through: the active clip's positions, or every frame without clips. */
    playSequence(): PlayStep[];
    /** Where playback starts in a sequence: the edit target's position. */
    playStart(seq: readonly PlayStep[]): number;
    /** Replaces the host clips (already validated). The active clip is kept when its key remains and still holds the target. */
    setClips(clips: readonly Clip[] | null): void;
    /** Makes a clip active (null: none) and moves the edit target to one of its positions. */
    setActiveClip(clip: Clip | null, occurrence?: number): void;
    /** Edits the source frame at a position of the active clip. */
    selectOccurrence(i: number): void;
    /** The position of a frame in a clip, preferring `prefer` when it shows that frame. */
    private occurrenceOf;
    /**
     * The clip side of a frame insertion or removal (`PixelDocument.frameStructureHook`): the clips, the
     * active clip and position and the edit target before and after it, applied and reverted with the frame
     * in the same Undo step. Removing a frame drops its positions and clears it as an alternate; a clip left
     * empty is dropped, as `setClips` refuses empty clips. Inserting adds the frame at the given positions.
     * Without clips there is nothing to carry.
     */
    private clipStep;
    /** Restores clips, the active clip and position, and the edit target when its frame exists. */
    private showClipView;
    /** One synchronous pass. Use a known position count, or count lookups while pruning. */
    clipFrameLookup(): (id: string, positions?: number) => boolean;
    /**
     * Drops positions whose primary frame was removed, then clips left empty. Frame insertions and removals
     * carry their clips (`clipStep`), so this only acts when clips were set after a frame change that is
     * then undone or redone.
     */
    private pruneClips;
    private clipChanged;
    /**
     * Frames drawn faintly under the edit target, with their opacity: the previous and next positions of
     * the active clip (or of the document without clips). The target's own frame is never ghosted, and a
     * frame both before and after is drawn once. Clips set but none active: none.
     */
    onionNeighbours(): Array<[string, number]>;
    /** Activates (label) or deactivates (null) a host tool; built-in tool choice is kept for later. */
    setHostTool(label: string | null): void;
    /** Selects a built-in tool. Returns false (and reports why) when the host policy does not allow it. */
    setTool(tool: ToolId): boolean;
    /** Temporarily switch tools while a key is held. */
    holdTool(tool: ToolId): boolean;
    releaseTool(): void;
    /** A held tool whose key was released during a drag (applied when the drag ends). */
    private releasePending;
    get isHolding(): boolean;
    /** The tool selected in the workspace, before any held shortcut. */
    get selectedTool(): ToolId;
    /** Applies a settings patch. A patch that changes nothing (after clamping) emits nothing. */
    updateSettings(patch: Partial<ToolSettings>): void;
    setPrimary(c: Color): void;
    setSecondary(c: Color): void;
    swapColors(): void;
    setActiveLayer(id: string): void;
    setActiveFrame(id: string): void;
    stepFrame(delta: number): void;
    setOnionSkin(on: boolean): void;
    setHover(p: {
        x: number;
        y: number;
    } | null): void;
    /** True when the canvas shows a brush cursor (the footprint preview) for the current tool. */
    get brushCursor(): boolean;
    private tip?;
    private get tipSize();
    /** Stamps and cursor share solid rows, with an exclusive right edge. */
    brushRows(): BrushRow[];
    /** Built-in input is inert while a host tool owns the canvas or playback runs, and for disallowed tools. */
    private builtInInputAllowed;
    private refuseTool;
    selectionAllowed(): boolean;
    /**
     * After a policy or document change: a current tool the policy no longer
     * allows is replaced by its first allowed tool, or Hand (navigation only)
     * when the allowlist is empty.
     */
    enforceToolPolicy(): void;
    canPaint(): boolean;
    /**
     * Why a cel (the active one by default) can't be painted now, or null. Reports nothing:
     * a `Refusal` comes from playback, a preview display or policy; a bare message means a locked or hidden layer.
     */
    paintRefusal(layerId?: string, frameId?: string): Refusal | ({
        message: string;
    } & Keyed) | null;
    pointerDown(p: PointerInput): void;
    pointerMove(p: PointerInput): void;
    pointerUp(p?: PointerInput): void;
    private lastShapeInput;
    /**
     * The active cel for reading. A cel that was never drawn on is not allocated
     * (that would use memory outside the undo history): an empty buffer stands in.
     */
    private readCel;
    /** Re-draws an in-progress shape when Shift/Alt change without pointer movement. */
    updateModifiers(mods: {
        shift: boolean;
        alt: boolean;
    }): void;
    private previewShape;
    private previewPaint;
    private fill;
    /** Abandon an in-progress stroke (Escape, pointer cancel). */
    cancelStroke(): void;
    private paintSample;
    /** A Bresenham segment visits adjacent columns and moves monotonically in y.
     * Each tip row includes its center, so the covered pixels on any given row
     * form one span. Zero as the exclusive end means the row is empty. */
    private sweep;
    /** Distinct in-bounds, unmasked destination indices of a 1px stamp at (x, y), with symmetry. */
    private destinations;
    /** True where painting is not allowed: outside the selection, or a transparent pixel of a transparency-locked layer. */
    private selectionBlocks;
    private get paintLocked();
    private get alphaLocked();
    /** The point plus its mirror images under the current symmetry settings. */
    mirrored(x: number, y: number): Array<[number, number]>;
    /** Mirror a whole raster operation without building a point list for each pixel. */
    private symmetricPlot;
    private get mirroring();
    private drawShape;
    private pickSecondary;
    /** Host choices use source colors for the active cel, including recolorable layers. */
    paintPalette: readonly Color[] | null;
    private pick;
    /** The edit target plus the host's move group for it (deduplicated, existing cels only). */
    moveTargets(): CelAddress[];
    private beginCelMove;
    /** Shows the moved cels at an offset; the original pixels stay in each edit, so dragging back loses nothing. */
    private previewCelMove;
    /** Release: put the originals back, then apply one checked translation (or nothing, if refused). */
    private finishCelMove;
    setSelection(sel: Selection | null, notify?: boolean): void;
    selectAll(): void;
    deselect(): void;
    invertSelection(): void;
    /** Lift the selected pixels (or the whole layer) into a floating buffer. */
    private lift;
    private clearLiftSource;
    private floatingSource;
    private floatingDestination;
    private floatingCanonicalAlpha;
    private readonly floatingWords;
    private implicitTransformSelection;
    private renderFloating;
    private moveFloating;
    nudge(dx: number, dy: number): void;
    /** Drop the floating pixels onto the layer as one undo step. */
    /**
     * True when, in a host session, a visible floating pixel lies outside the target cel's write
     * boundary (placing the block would clip it). Ordinary documents clip at the canvas edge as before.
     */
    get floatingOverhangs(): boolean;
    /** The write boundary of the cel the floating block belongs to (its open edit's own address). */
    floatingBounds(): Rect;
    /** Host sessions: the floating block's visible pixels span more than its piece, so no position fits. */
    private get floatingNeverFits();
    /** Says at once when a floating block can never be placed in its piece (it can only be cancelled). */
    private warnIfNeverFits;
    /**
     * Places the floating block on purpose (Enter, Done). In a host session a block that would
     * clip outside its piece is refused and keeps floating, so the user can reposition or cancel it.
     * Returns whether it was placed.
     */
    placeFloating(): boolean;
    /**
     * Settles the floating block. Called implicitly by tool, target, frame and document changes and
     * by host commands. A block that would clip outside its piece (host sessions) is never placed
     * clipped: it is put back where it came from, so no pixel is lost.
     */
    commitFloating(): boolean;
    cancelFloating(): void;
    /** Transforms the selection (or whole layer) in place. */
    transform(kind: "flipH" | "flipV" | "rotate"): void;
    deleteSelection(): void;
    cropToSelection(): void;
    /** True once something was copied or cut in this editor (Paste then has pixels to place). */
    get hasClipboard(): boolean;
    /** Copies selection (or whole layer) pixels; returns the copied buffer. */
    copy(): PixelBuffer | null;
    /** Cuts the selected pixels. With nothing selected it does nothing (and says so): it never empties a layer by surprise. */
    cut(): PixelBuffer | null;
    /** Pastes a buffer as a floating selection at the top-left of the view or the original spot. */
    paste(buf?: PixelBuffer | null, at?: {
        x: number;
        y: number;
    }): void;
    /** Selection to restore if a paste is cancelled. */
    private preFloatSelection;
    undo(): void;
    redo(): void;
    addLayer(): void;
    addFrame(duplicate?: boolean): void;
    destroy(): void;
}
