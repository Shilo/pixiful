/**
 * Host controller: a narrow, supported façade over one mounted editor. Every
 * operation goes through the same document methods, policy checks and undo
 * history as the built-in UI. Loaded when the host requests a controller.
 */
import { PixelDocument } from "../core/index.js";
import { type CelAddress, type EditPolicy } from "../core/session.js";
import type { Editor } from "../editor/editor.js";
import type { Viewport } from "../ui/viewport.js";
import type { HostToolEntry } from "../ui/workspace.js";
import type { ToolAlias, ToolId } from "../types.js";
import type { CommandResult, CommittedSnapshot, DisplaySource, DocumentPoint, ClientPoint, HostEditorCommand, HostEditorController, HostEditorEvent, HostEditorState, HostSessionInput, HostSessionMapping, ParkedView, PassiveOverlay, SaveAcknowledgement, SnapshotToken, SourceCelCopy, ViewportInteraction, Clip, HostTool, HostChrome } from "./types.js";
/** What the controller needs from the workspace that hosts it. */
export interface ControllerHost {
    readonly editor: Editor;
    readonly viewport: Viewport;
    adoptDocument(doc: PixelDocument, title: string): void;
    setTool(tool: string): void;
    undoAnnounced(): void;
    redoAnnounced(): void;
    togglePlay(): void;
    stopPlay(): void;
    readonly isPlaying: boolean;
    setHostSaveControl(control: {
        visible: boolean;
        label: string | null;
        compactLabel: string | null;
        feedback?: "button";
        detail?: string;
    } | null): void;
    setHostSaveState(status: "idle" | "saving" | "saved" | "error", message?: string): void;
    setHostTools(tools: HostToolEntry[]): void;
    setHostChrome(chrome: HostChrome | null, matchesTool: () => boolean): void;
    dismissTransient?(): boolean;
    reservedKey(key: string): boolean;
    historyOptions(): {
        maxBytes: number;
    };
    announce(text: string): void;
}
export declare class HostController implements HostEditorController {
    private readonly host;
    private listeners;
    private queue;
    private flushing;
    private disposers;
    private overlayDisposers;
    private overlaySeq;
    private interaction;
    private hasChrome;
    private display;
    /** True while the controller applies a command (its pixel events are not previews). */
    private applying;
    private lastTarget;
    private disposed;
    constructor(host: ControllerHost);
    get active(): boolean;
    private live;
    /** Called when the workspace is torn down. Idempotent. */
    dispose(): void;
    private bindDocument;
    private onTransition;
    load(input: HostSessionInput): HostSessionMapping;
    mapping(): HostSessionMapping;
    setPolicy(policy: EditPolicy | null): void;
    private token;
    private targetKey;
    private emitTargetIfChanged;
    getState(): HostEditorState;
    private layerInfo;
    private frameInfo;
    /**
     * Listeners receive events in order, in a microtask after the operation that
     * caused them has finished, so the state they read is consistent. A
     * listener that throws is reported (reportError) and the others still run.
     */
    subscribe(listener: (event: HostEditorEvent) => void): () => void;
    private emit;
    setTarget(address: CelAddress): void;
    setTool(tool: ToolId | ToolAlias): void;
    readCel(address: CelAddress): SourceCelCopy | undefined;
    readDisplayCel(address: CelAddress): SourceCelCopy | undefined;
    private readSourceCel;
    private copyCel;
    getDraft(key: string): unknown;
    execute(command: HostEditorCommand, expected?: SnapshotToken): CommandResult;
    private applyOne;
    /** `insert-frame`: validated in full before the document changes. Clip positions are checked by the editor. */
    private insertFrame;
    /** Committed reads wait for an in-flight change (a preflight check reads `proposal.readProposed` instead). */
    private requireSettled;
    undo(): CommandResult;
    redo(): CommandResult;
    private step;
    capture(): CommittedSnapshot;
    acknowledgeSaved(token: SnapshotToken): SaveAcknowledgement;
    sameState(a: SnapshotToken, b: SnapshotToken): boolean;
    setDisplay(source: DisplaySource | null): void;
    private updateDisplayEdit;
    invalidateDisplay(): void;
    play(): void;
    pause(): void;
    setHostChrome(chrome: HostChrome | null): void;
    dismissTransient(): boolean;
    setSaveControl(control: {
        visible?: boolean;
        label?: string;
        compactLabel?: string;
        feedback?: "button";
        detail?: string;
    } | null): void;
    setSaveState(state: {
        status: "idle" | "saving" | "saved" | "error";
        message?: string;
    }): void;
    setOnionSkin(on: boolean): void;
    setClips(clips: readonly Clip[] | null): void;
    setActiveClip(key: string | null, occurrence?: number): void;
    setHostTools(tools: readonly HostTool[]): void;
    private hostToolsSet;
    documentToClient(p: DocumentPoint): ClientPoint;
    clientToDocument(p: ClientPoint): DocumentPoint;
    fit(): void;
    saveView(): ParkedView;
    restoreView(view: ParkedView): void;
    addOverlay(overlay: PassiveOverlay, options?: {
        order?: number;
    }): () => void;
    invalidateOverlays(): void;
    setInteraction(interaction: ViewportInteraction | null): void;
    /** Keys for the active host tool (the workspace asks before its own shortcuts). */
    handleKey(ev: KeyboardEvent): boolean;
    private gestureContext;
    private cancelGesture;
}
