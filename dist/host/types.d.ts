/**
 * Public types of the host controller and viewport extension API. Type-only:
 * importing them adds nothing to a bundle. The implementation loads with the
 * editor chunk; get a controller with `await editor.getController()`.
 */
import type { Refusal } from "../errors.js";
import type { Capabilities, CelAddress, EditPolicy, EditProposal } from "../core/session.js";
import type { ChangeSummary } from "../core/history.js";
import type { IconName } from "../ui/icons.js";
import type { ToolAlias, ToolId } from "../types.js";
/** A labelled control rendered in the editor's own workspace. IDs are stable and unique within each group. */
export type HostChromeControl = HostChromeButton | HostChromeSelect;
export interface HostChromeButton {
    readonly id: string;
    readonly kind: "button";
    readonly label: string;
    readonly disabled?: boolean;
    /** Optional stock editor icon. The label is always shown. */
    readonly icon?: IconName;
    /** Supplies toggle semantics when present. */
    readonly pressed?: boolean;
    onClick(): void | Promise<void>;
}
export interface HostChromeSelect {
    readonly id: string;
    readonly kind: "select";
    readonly label: string;
    readonly disabled?: boolean;
    readonly value: string;
    readonly options: readonly {
        readonly value: string;
        readonly label: string;
        readonly disabled?: boolean;
    }[];
    onChange(value: string): void | Promise<void>;
}
export interface HostChrome {
    /** Persistent controls in the top chrome, including on compact hosts. */
    readonly controls?: readonly HostChromeControl[];
    /** Controls replacing the clip label and remaining available when playback is hidden. */
    readonly timelineControls?: readonly HostChromeControl[];
    /** Label for a persistent Fit button in the main toolbar. */
    readonly fitLabel?: string;
    /** Localized labels for Enter/Exit full screen in Main → View. */
    readonly fullscreen?: {
        readonly enterLabel: string;
        readonly exitLabel: string;
    };
    /** Native paint colors for the current edit target. Omit to display the document palette. */
    readonly paintPalette?: readonly string[];
    /** Set false when layer names belong to the host. Other layer properties still follow policy. */
    readonly renameLayers?: boolean;
    /** Options for the given built-in tool or interaction. Omit tool to match any active host interaction. */
    readonly toolOptions?: {
        readonly tool?: ViewportInteraction | ToolId;
        /** Hide options that apply only to a whole layer while a pixel selection is active. */
        readonly wholeLayerOnly?: boolean;
        readonly controls?: readonly HostChromeControl[];
        readonly details?: readonly string[];
    };
    /** Persistent, announced text beneath the top chrome. Omit it to clear the status. */
    readonly status?: {
        readonly text: string;
        readonly tone?: "info" | "error";
    };
}
export type { CelAddress, Capabilities, EditPolicy, EditProposal, ChangeSummary, Refusal };
/** A point in CSS pixels relative to the viewport (like `PointerEvent.clientX/Y`). */
export type ClientPoint = Readonly<{
    x: number;
    y: number;
}>;
/**
 * A point in document pixels. Pixel edges are integers: pixel (3, 4) covers
 * x ∈ [3, 4), y ∈ [4, 5); its centre is (3.5, 4.5). Fractions are kept.
 */
export type DocumentPoint = Readonly<{
    x: number;
    y: number;
}>;
declare const snapshotBrand: unique symbol;
/**
 * Opaque identity of one committed state of one session. Never derived from
 * stack depth: undo back to a saved state gives that state's token again,
 * while branching, trimming or reloading gives new ones. Compare tokens with
 * `controller.sameState(a, b)`.
 */
export interface SnapshotToken {
    readonly [snapshotBrand]: true;
    /** The session the token belongs to. */
    readonly sessionId: string;
}
export interface HostLayerInput {
    /** Stable host key (unique, 1–256 characters). */
    key: string;
    name?: string;
    visible?: boolean;
    /** 0..1, default 1. */
    opacity?: number;
}
export interface HostFrameInput {
    key: string;
    /** Milliseconds, 10–10000 (default 100). */
    duration?: number;
}
/**
 * One cel's native pixels, placed in document space. Native (x, y) maps to
 * document (x + this.x, y + this.y). The rectangle is also the cel's write
 * boundary: painting and Move never put pixels outside it.
 */
export interface HostCelInput {
    layer: string;
    frame: string;
    /** Document position of the native top-left pixel (default 0, 0). */
    x?: number;
    y?: number;
    width: number;
    height: number;
    /** Straight-alpha RGBA bytes (R, G, B, A per pixel, row-major), width × height × 4. Omit for an empty cel. */
    data?: Uint8Array | Uint8ClampedArray;
}
export interface HostSessionInput {
    /** Document (common projection) size, 1–4096. */
    width: number;
    height: number;
    /** Bottom to top. At least one. */
    layers: readonly HostLayerInput[];
    /** At least one. */
    frames: readonly HostFrameInput[];
    cels?: readonly HostCelInput[];
    /** Palette as CSS hex strings (default: the editor's current palette). */
    palette?: readonly string[];
    policy?: EditPolicy;
    /** Initial host draft records (JSON data). */
    drafts?: Readonly<Record<string, unknown>>;
    /** Initial edit target by host keys (default: top layer, first frame). */
    target?: Readonly<{
        layer: string;
        frame: string;
    }>;
    title?: string;
}
/** Runtime ids for the host keys of a loaded session. */
export interface HostSessionMapping {
    readonly sessionId: string;
    readonly layers: Readonly<Record<string, string>>;
    readonly frames: Readonly<Record<string, string>>;
}
export interface SourceCelCopy {
    readonly address: CelAddress;
    /** Host keys, or null for layers/frames without one. */
    readonly layerKey: string | null;
    readonly frameKey: string | null;
    /** Native rectangle in document space (the cel's write boundary). */
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** A detached copy: straight-alpha RGBA, row-major, width × height × 4 bytes. */
    readonly data: Uint8ClampedArray;
    /**
     * `content`: has at least one non-zero pixel; `transparent`: allocated but
     * all zero (intentionally empty); `unallocated`: never drawn (data is zeros).
     */
    readonly status: "content" | "transparent" | "unallocated";
    /** False for protected (display-only) cels. */
    readonly writable: boolean;
    readonly protectedReason?: string;
}
export interface HostLayerInfo {
    readonly id: string;
    readonly key: string | null;
    readonly name: string;
    readonly visible: boolean;
    readonly opacity: number;
    readonly locked: boolean;
}
export interface HostFrameInfo {
    readonly id: string;
    readonly key: string | null;
    readonly duration: number;
}
export interface HostEditorState {
    readonly sessionId: string;
    readonly width: number;
    readonly height: number;
    /** Bottom to top. */
    readonly layers: readonly HostLayerInfo[];
    readonly frames: readonly HostFrameInfo[];
    /** The authoritative edit cursor. */
    readonly target: CelAddress;
    /** The frame on screen (differs from `target.frameId` during playback). */
    readonly displayFrameId: string;
    readonly playing: boolean;
    /** Active built-in tool (kept while a host tool is active). */
    readonly tool: ToolId;
    /** Selected built-in tool, excluding temporary keyboard and pen shortcuts. */
    readonly selectedTool: ToolId;
    /** Label of the active host tool, or null. */
    readonly hostTool: string | null;
    /** `source`: the editable source composite; `display`: a host picture (read-only). */
    readonly presentation: "source" | "display";
    readonly capabilities: Readonly<Capabilities>;
    readonly dirty: boolean;
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly undoLabel: string | null;
    readonly redoLabel: string | null;
    /** Token of the current committed state. */
    readonly token: SnapshotToken;
    /** Count of committed transitions (commit, undo, redo) in this session. */
    readonly sequence: number;
    /** CSS pixels per document pixel. */
    readonly zoom: number;
    /** Neighbouring frames shown faintly under the frame being edited. Off by default in host sessions. */
    readonly onionSkin: boolean;
    /** The clips (`setClips`) as frame insertions, deletions, Undo and Redo left them, or null. */
    readonly clips: readonly Clip[] | null;
    /** Key of the active clip (`setClips`), or null. */
    readonly activeClip: string | null;
    /** Position of the edit target in the active clip (a frame the clip repeats has several), or null. */
    readonly activeOccurrence: number | null;
    /** Position in the active clip shown during playback, or null. */
    readonly displayOccurrence: number | null;
}
/** One position in a clip. */
export interface ClipOccurrence {
    /** The source frame shown (a runtime id from `mapping()`). The same frame may appear at several positions. */
    readonly frameId: string;
    /** Optional second native frame for editable layers in the same playback position. */
    readonly alternateFrameId?: string;
    /** Milliseconds for this position in playback (overrides the frame's own duration, for playback only). */
    readonly duration?: number;
    /** Short filmstrip label, e.g. "3" or "3 (mirrored)"; the position number otherwise. */
    readonly label?: string;
}
/**
 * A host-supplied playback sequence. While clips are set, stepping, playback, onion skin and the
 * filmstrip follow the active clip only.
 */
export interface Clip {
    /** Stable host key, unique among the clips. */
    readonly key: string;
    /** Shown as the timeline's title, e.g. "Walk · east". */
    readonly name: string;
    readonly occurrences: readonly ClipOccurrence[];
}
/** A host tool's native button. */
export interface HostToolButton {
    /** Accessible name and tooltip title, e.g. "Joints". */
    readonly label: string;
    /**
     * Icon as SVG path data (`d` strings) on a 24 × 24 grid, stroked with currentColor like the built-in
     * icons. The editor builds the elements itself; no host markup is inserted.
     */
    readonly icon: readonly string[];
    /** Optional one-letter shortcut, e.g. "J". Refused if one of the editor's own shortcuts uses it. */
    readonly key?: string;
    /** Optional one-line tooltip description. */
    readonly about?: string;
}
/** A host tool shown in the editor's own tool controls: selecting it is `setInteraction(interaction)`. */
export interface HostTool {
    readonly button: HostToolButton;
    readonly interaction: ViewportInteraction;
}
/** A synchronous, detached copy of a committed state, for saving. */
export interface CommittedSnapshot {
    readonly token: SnapshotToken;
    readonly sessionId: string;
    readonly sequence: number;
    readonly width: number;
    readonly height: number;
    readonly layers: readonly HostLayerInfo[];
    readonly frames: readonly HostFrameInfo[];
    /** Every cel with pixels or a declared boundary. */
    readonly cels: readonly SourceCelCopy[];
    /** Host draft records at the same state (frozen copies). */
    readonly drafts: Readonly<Record<string, unknown>>;
}
export type SaveAcknowledgement = 
/** The captured state is now the saved checkpoint. `dirty` says whether newer edits remain. */
{
    readonly status: "saved";
    readonly dirty: boolean;
}
/** A newer capture was already acknowledged; nothing changed. */
 | {
    readonly status: "superseded";
    readonly dirty: boolean;
}
/** The token belongs to another (replaced) session; nothing changed. */
 | {
    readonly status: "stale-session";
    readonly dirty: boolean;
}
/** Not a token issued by this editor. */
 | {
    readonly status: "invalid";
    readonly dirty: boolean;
}
/** Called while a change was being checked or applied; nothing changed. Acknowledge again after it settles. */
 | {
    readonly status: "busy";
    readonly dirty: boolean;
};
export interface CelWrite extends CelAddress {
    /** Document-space rectangle inside the cel's boundary. */
    x: number;
    y: number;
    width: number;
    height: number;
    /** Straight-alpha RGBA, width × height × 4 bytes. */
    data: Uint8Array | Uint8ClampedArray;
}
/** One cel of an inserted frame: its native rectangle (the write boundary, as in `load`) and optional pixels. */
export interface NewFrameCel {
    layerId: string;
    /** Document position of the native top-left pixel (default 0, 0). */
    x?: number;
    y?: number;
    width: number;
    height: number;
    /** Straight-alpha RGBA, width × height × 4 bytes. Omit for an empty cel. */
    data?: Uint8Array | Uint8ClampedArray;
}
/** A clip position for an inserted frame: before position `occurrence` of clip `clip`; the clip's length appends. */
export interface ClipPosition {
    clip: string;
    occurrence: number;
}
export type HostEditorCommand = 
/** Moves whole cels by whole document pixels; refuses if any visible pixel would leave its cel's boundary. */
{
    type: "translate";
    cels: readonly CelAddress[];
    dx: number;
    dy: number;
    label?: string;
}
/** Replaces rectangles of cels with RGBA bytes. */
 | {
    type: "write";
    cels: readonly CelWrite[];
    label?: string;
}
/** Sets (or with `undefined`, deletes) host draft records. Values are JSON data. */
 | {
    type: "draft";
    set: Readonly<Record<string, unknown>>;
    label: string;
}
/**
 * Inserts a frame at document index `index` (0 to the frame count). `key`, unique among live frames,
 * is optional; read the new id from `mapping()` or `getState().frames`. `cels` set initial content and
 * boundaries like `load`, not subject to `writable`. `clipPositions` apply in order, each to the clip as
 * the earlier ones left it.
 */
 | {
    type: "insert-frame";
    index: number;
    key?: string;
    /** Milliseconds, 10–10000 (default: the preceding frame's, or 100). */
    duration?: number;
    cels?: readonly NewFrameCel[];
    clipPositions?: readonly ClipPosition[];
    label?: string;
}
/** Deletes a frame and its cels; refused for the last frame. Its clip positions go, and a clip left empty is dropped. */
 | {
    type: "delete-frame";
    frameId: string;
    label?: string;
}
/** Applies several commands as one undo step, all or nothing. */
 | {
    type: "transaction";
    label: string;
    commands: readonly Exclude<HostEditorCommand, {
        type: "transaction";
    }>[];
};
export type CommandResult = {
    readonly ok: true;
    readonly changed: boolean;
    readonly token: SnapshotToken;
    readonly sequence: number;
} | {
    readonly ok: false;
    readonly reason: Refusal;
};
export type HostEditorEvent = 
/** One committed transition: a new edit, an undo or a redo. */
{
    readonly type: "commit";
    readonly origin: "user" | "host" | "undo" | "redo";
    readonly label: string;
    readonly changes: readonly ChangeSummary[];
    readonly token: SnapshotToken;
    readonly sequence: number;
    readonly dirty: boolean;
}
/** Uncommitted pixels changed on screen (a stroke or Move in progress). Not a commit. */
 | {
    readonly type: "preview";
    readonly frameId: string;
    readonly layerId: string | null;
} | {
    readonly type: "target";
    readonly target: CelAddress;
}
/** The displayed frame changed (playback) or playback started/stopped. `occurrence`: the clip position shown, or null. */
 | {
    readonly type: "playback";
    readonly playing: boolean;
    readonly displayFrameId: string;
    readonly occurrence: number | null;
}
/** The active clip or the edit target's position in it changed (`setClips`, `setActiveClip`, stepping, the filmstrip). */
 | {
    readonly type: "clip";
    readonly key: string | null;
    readonly occurrence: number | null;
} | {
    readonly type: "view";
} | {
    readonly type: "tool";
    readonly tool: ToolId;
    readonly hostTool: string | null;
}
/** Onion skin was turned on or off (by the user or `setOnionSkin`). */
 | {
    readonly type: "onion-skin";
    readonly on: boolean;
} | {
    readonly type: "refused";
    readonly reason: Refusal;
}
/** A host gesture ended without committing. */
 | {
    readonly type: "cancelled";
    readonly reason: GestureCancelReason;
} | {
    readonly type: "saved";
    readonly token: SnapshotToken;
    readonly dirty: boolean;
} | {
    readonly type: "dirty";
    readonly dirty: boolean;
}
/** The document was replaced: old ids and tokens no longer apply. */
 | {
    readonly type: "document";
    readonly sessionId: string;
}
/** The user pressed Save (Ctrl/⌘+S or a Save control). Capture and save; the editor itself saves nothing in a host session. */
 | {
    readonly type: "save-requested";
}
/** The controller was disposed (the element was removed); every subscription has ended. */
 | {
    readonly type: "disposed";
};
export type GestureCancelReason = "pointercancel" | "capture-lost" | "escape" | "pinch" | "second-pointer" | "tool-change" | "target-change" | "playback" | "blur" | "document" | "teardown"
/** Undo (any route) cancelled the live gesture instead of undoing a committed step. */
 | "undo";
export interface PointerSample {
    /** Fractional document position (pixel edges are integers). */
    readonly document: DocumentPoint;
    readonly client: ClientPoint;
    readonly pointerId: number;
    readonly pointerType: string;
    readonly button: number;
    readonly buttons: number;
    readonly pressure: number;
    readonly shiftKey: boolean;
    readonly altKey: boolean;
    readonly ctrlKey: boolean;
    readonly metaKey: boolean;
    readonly timeStamp: number;
}
export interface GestureContext {
    readonly target: CelAddress;
    readonly displayFrameId: string;
    /** CSS pixels per document pixel (size hit targets in screen space). */
    readonly zoom: number;
    documentToClient(p: DocumentPoint): ClientPoint;
    clientToDocument(p: ClientPoint): DocumentPoint;
    /** The controller's checked command entry. */
    execute(command: HostEditorCommand, expected?: SnapshotToken): CommandResult;
}
/** A gesture claimed by a host interaction. Exactly one of `commit` or `cancel` is called. */
export interface Gesture {
    /** Coalesced samples since the last update, oldest first. */
    update(samples: readonly PointerSample[]): void;
    commit(sample: PointerSample): void;
    cancel(reason: GestureCancelReason): void;
}
/**
 * The active host tool. It owns primary-button input on the canvas while
 * active; wheel zoom, middle-button pan, Space-pan and pinch keep priority.
 */
export interface ViewportInteraction {
    /** Short name, e.g. "Guides"; announced and reported in state. */
    readonly label: string;
    /** CSS cursor over the canvas (default "default"). */
    readonly cursor?: string;
    /** Return a Gesture to claim the pointer, or nothing to leave it inert (it never falls through to a built-in tool). */
    begin(sample: PointerSample, context: GestureContext): Gesture | undefined | void;
    /** Hover position while no button is down (null when the pointer leaves). */
    hover?(sample: PointerSample | null, context: GestureContext): void;
    /** Keys pressed while the canvas has focus. Return true to claim the key. */
    keydown?(event: KeyboardEvent, context: GestureContext): boolean | void;
}
export interface OverlayRenderContext {
    /** Canvas 2D context, saved before and restored after this overlay; identity transform in device pixels. */
    readonly ctx: CanvasRenderingContext2D;
    readonly dpr: number;
    /** Device pixels per document pixel. */
    readonly scale: number;
    /** Canvas size in device pixels. */
    readonly width: number;
    readonly height: number;
    readonly displayFrameId: string;
    readonly target: CelAddress;
    readonly playing: boolean;
    /** Document point → canvas device pixels (the same transform as the artwork and hit testing). */
    documentToCanvas(p: DocumentPoint): Readonly<{
        x: number;
        y: number;
    }>;
    documentToClient(p: DocumentPoint): ClientPoint;
}
export interface PassiveOverlay {
    render(context: OverlayRenderContext): void;
}
/** A host-supplied picture shown instead of the default source composite. */
export interface DisplaySource {
    /** Shown when the user tries to paint (default: "This view is a preview. Switch to the source artwork to draw."). */
    readonly readOnlyMessage?: string;
    /**
     * Opts the active target into built-in raster editing. Return null to keep the view read-only,
     * {} for source coordinates, or reflectX for a horizontally reflected native cel. The interval
     * must match the target cel's document-space x and width. Called on installation and target changes.
     */
    editable?(target: CelAddress): {
        readonly reflectX?: {
            readonly x: number;
            readonly width: number;
        };
    } | null;
    /** Straight-alpha RGBA of the document size for a frame. Use `readDisplayCel()` to include live raster edits. */
    render(frameId: string): Readonly<{
        width: number;
        height: number;
        data: Uint8Array | Uint8ClampedArray;
    }>;
}
/** A parked edit context (target and view), from `saveView()`. */
export interface ParkedView {
    readonly target: CelAddress;
    readonly sessionId: string;
}
export interface HostEditorController {
    /** False after the element was removed; every method then throws InvalidStateError. */
    readonly active: boolean;
    /** Replaces the document with a host session. Throws EditRefusedError on invalid input (nothing changes). */
    load(input: HostSessionInput): HostSessionMapping;
    /** Runtime ids for host keys in the current session. */
    mapping(): HostSessionMapping;
    /** Replaces the edit policy of the current document (null for no restrictions). */
    setPolicy(policy: EditPolicy | null): void;
    getState(): HostEditorState;
    subscribe(listener: (event: HostEditorEvent) => void): () => void;
    setTarget(address: CelAddress): void;
    setTool(tool: ToolId | ToolAlias): void;
    readCel(address: CelAddress): SourceCelCopy | undefined;
    /** Detached canonical cel pixels for display, including any live raster preview. */
    readDisplayCel(address: CelAddress): SourceCelCopy | undefined;
    getDraft(key: string): unknown;
    execute(command: HostEditorCommand, expected?: SnapshotToken): CommandResult;
    undo(): CommandResult;
    redo(): CommandResult;
    capture(): CommittedSnapshot;
    acknowledgeSaved(token: SnapshotToken): SaveAcknowledgement;
    sameState(a: SnapshotToken, b: SnapshotToken): boolean;
    /** Replaces the declarative host chrome. Pass null to remove it. */
    setHostChrome(chrome: HostChrome | null): void;
    /** Dismisses the editor's active dialog or popover and restores focus. Returns false when none is open. */
    dismissTransient(): boolean;
    setDisplay(source: DisplaySource | null): void;
    invalidateDisplay(): void;
    play(): void;
    pause(): void;
    /** Shows (or hides) neighbouring frames faintly under the frame being edited. Host sessions start with it off. */
    setOnionSkin(on: boolean): void;
    /**
     * Customizes the editor's own Save button, shown by default (`visible: false` hides it; null
     * restores the default). In a host session it sends `save-requested`, exactly like Ctrl/⌘+S and
     * the Document menu's Save row.
     * Save is an icon button: `label` (up to 160 characters) is its accessible name and tooltip.
     * `compactLabel` (up to 40) is still accepted for compatibility but is no longer shown.
     * Use feedback: "button" to display save status on the control and announce it without a toast.
     * The optional detail appears in the Save tooltip, accessible description, and Document menu.
     */
    setSaveControl(control: {
        visible?: boolean;
        label?: string;
        compactLabel?: string;
        feedback?: "button";
        detail?: string;
    } | null): void;
    /**
     * Reflects the host's save in the editor: "saving" disables Save (and further requests) and shows
     * pending feedback. Saved and error states disclose the message and enable Save again.
     * A successful `acknowledgeSaved()`, a `load()` and disposal also return the state to "idle", so a
     * forgotten "saving" can never disable Save for the next session. Pass null to `setSaveControl` to
     * return to the `onSave` default.
     */
    setSaveState(state: {
        status: "idle" | "saving" | "saved" | "error";
        message?: string;
    }): void;
    documentToClient(p: DocumentPoint): ClientPoint;
    clientToDocument(p: ClientPoint): DocumentPoint;
    fit(): void;
    saveView(): ParkedView;
    restoreView(view: ParkedView): void;
    addOverlay(overlay: PassiveOverlay, options?: {
        order?: number;
    }): () => void;
    invalidateOverlays(): void;
    /** Activates a host tool (or with null, deactivates it). Selecting a built-in tool deactivates it too. */
    setInteraction(interaction: ViewportInteraction | null): void;
    /**
     * Adds the host's tools to the editor's own tool controls, after the built-in tools: the rail, the
     * compact dock and the tools popover. Pressing one (or its shortcut) is `setInteraction(interaction)`;
     * it shows as pressed while that interaction is active. Replaces any earlier list; `[]` removes them.
     * Throws TypeError on malformed input and EditRefusedError (`invalid-input`) for a shortcut the editor
     * uses or two tools with one shortcut; nothing changes then.
     */
    setHostTools(tools: readonly HostTool[]): void;
    /**
     * Scopes the timeline to host clips: the filmstrip, stepping (`,` and `.`), playback and the onion
     * neighbours follow the active clip only. With clips set and none active they do nothing. `null`
     * restores whole-document behaviour. Clips are view state: not in history, kept by `restoreView`,
     * cleared by `load`. Throws EditRefusedError on invalid input (nothing changes).
     */
    setClips(clips: readonly Clip[] | null): void;
    /**
     * Makes a clip active and moves the edit target to one of its positions (`occurrence`; by default the
     * target's own position in it, or the first). `null`: no clip. `setTarget()` to a frame outside the
     * active clip also ends it. Throws EditRefusedError for an unknown key or position.
     */
    setActiveClip(key: string | null, occurrence?: number): void;
}
