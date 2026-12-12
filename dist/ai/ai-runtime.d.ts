import type { Editor } from "../editor/editor.js";
import { fitWords } from "./ai-fit-words.js";
export { fitWords };
import type { AiAccount, AiActionInfo, AiEnhanceInfo, AiAttachment, AiCodec, AiCommit, AiCoreRefusal, AiCost, AiErrorCode, AiFailure, AiKeyPersistence, AiLimits, AiModelInfo, AiOptions, AiProgress, AiProvenance, AiProviderDefinition, AiRaster, AiScope, AiText, AiWarning } from "./types.js";
export interface AiRuntimeInit {
    /** The runtime always reads `editor.doc` at call time. */
    editor: Editor;
    /** Already resolved (thunk loaded). */
    options: AiOptions;
    /** The editor's is browserCodec() over src/io/browser.ts (ai-codec.ts); tests use their own. */
    codec: AiCodec;
    /** Default: globalThis.fetch bound to globalThis. */
    fetch?: typeof fetch;
    /** Tests. */
    now?: () => number;
}
export interface AiTarget {
    /** Inferred (selection > layer with pixels > create) unless overridden. */
    readonly scope: AiScope;
    /** Document pixels. */
    readonly window: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    /** The window and mask come from the selection. */
    readonly selection: boolean;
    /** Any visible pixel in the window. */
    readonly hasPixels: boolean;
    readonly frameCount: number;
}
export interface AiStartParams {
    provider: AiProviderDefinition;
    model: AiModelInfo;
    prompt: string;
    action?: AiActionInfo;
    options?: Readonly<Record<string, boolean | number | string>>;
    /** Override the inferred scope (scope menu). */
    scope?: AiScope;
    /** Default 1. */
    count?: number;
    /** Default "document". */
    palette?: "document" | "keep";
    /** Pictures attached beside the prompt; only what the model (or the action) takes for this request is sent (ai-attach.ts). */
    attachments?: readonly AiAttachment[];
}
/** Normalized, already sized to the window (or to the action's option size). */
export interface AiCandidate {
    readonly raster: AiRaster;
}
export interface AiRunOutcome {
    readonly runId: string;
    readonly provider: AiProviderDefinition;
    readonly model: AiModelInfo;
    readonly action?: AiActionInfo;
    /** As captured. */
    readonly target: AiTarget;
    /** Output "frames": one per frame, in order. */
    readonly candidates: readonly AiCandidate[];
    readonly output: "image" | "frames";
    /** Output "frames": how many came back exactly as sent (Copy look's reference) and are left as they were. */
    readonly unchanged?: number;
    readonly cost?: AiCost;
    readonly warnings: readonly AiWarning[];
    /** Allowed now; the first is the default. */
    readonly commitModes: readonly (AiCommit | "frames")[];
    readonly provenance: AiProvenance;
    readonly palette: "document" | "keep";
}
/** An AiFailure whose code may also be a core refusal. */
export interface AiRuntimeFailure extends Omit<AiFailure, "code"> {
    readonly code: AiErrorCode | AiCoreRefusal;
}
/** What the surface hears while a run works: the provider's progress, its preview cleaned up as a result is. */
export interface AiRunProgress extends Omit<AiProgress, "preview"> {
    readonly elapsedMs: number;
    /** The latest picture of the result so far, at the result's size and colors; never kept. */
    readonly preview?: AiRaster;
}
export interface AiRunHandle {
    readonly runId: string;
    /** Rejects with an AiRuntimeFailure (plain-English message). */
    readonly done: Promise<AiRunOutcome>;
    stop(): void;
}
/** An Enhance prompt call: `done` resolves with the words to put in the field; `stop` aborts it. */
export interface AiEnhanceHandle {
    /** Rejects with an AiRuntimeFailure (plain-English message); "cancelled" after stop. */
    readonly done: Promise<AiEnhanced>;
    stop(): void;
}
/** A rewrite as the field takes it. */
export interface AiEnhanced {
    /** At most `max` characters. */
    readonly prompt: string;
    /** The whole rewrite, when it was longer than `max` and `prompt` is it shortened. */
    readonly full?: string;
    /** The most characters the words may have here (the request's limit, less room for caption lines). */
    readonly max: number;
    readonly cost?: AiCost;
}
/**
 * What the provider's `enhance` declares for a request: an action's own `enhance`, else the model's for
 * this kind of request (`scopes`); undefined where it doesn't enhance words.
 */
export declare function enhanceFor(model: AiModelInfo, action: AiActionInfo | null | undefined, kind: AiScope | undefined): AiEnhanceInfo | undefined;
/** The rewrite as one line the field takes: no control characters, Markdown emphasis, "Prompt:" lead or wrapping quotes. */
export declare function cleanEnhanced(text: unknown): string;
export type AiCommitResult = {
    ok: true;
    layerId: string;
    frameIds: readonly string[];
    label: string;
    /** Shown to the person: the commit went another way than asked (a changed layer kept as a new layer). */
    warning?: string;
    /** The catalog message that says `warning`. */
    warningKey?: string;
}
/** `key` and `vars` (see `Keyed`; set with `withKey`, so not listed) name the catalog message that says `message`. */
 | ({
    ok: false;
    code: AiCoreRefusal;
    message: string;
} & Pick<AiText, "key" | "vars">);
/** The §10 text for a failure code. */
export declare function failureMessage(f: {
    code: string;
    message?: string;
    retryAfterMs?: number;
    detail?: string;
}, p: string, extra?: {
    model?: string;
    limit?: {
        width: number;
        height: number;
    };
    keyless?: boolean;
}): string;
/**
 * `failureMessage` with the catalog message that says it: `provider` is `p`. A message the failure brought
 * itself (`stale`, `policy`, `memory`) keeps the key it came with, or has none.
 */
export declare function failureText(f: {
    code: string;
    message?: string;
    retryAfterMs?: number;
    detail?: string;
    key?: string;
    vars?: AiText["vars"];
}, p: string, extra?: {
    model?: string;
    limit?: {
        width: number;
        height: number;
    };
    keyless?: boolean;
}): AiText;
/** The one wording for a result dropped because another drawing is open (round 5). */
export declare const STALE_DOC = "A different drawing is open, so the AI result was dropped.";
export declare class AiRuntime {
    private readonly editor;
    private readonly options;
    private readonly codec;
    private readonly fetchFn;
    private readonly now;
    private readonly life;
    private readonly connections;
    private readonly memoryKeys;
    private readonly memoryPrefs;
    private readonly records;
    private readonly tidied;
    private active;
    /** An Enhance prompt call in flight. */
    private enhancing;
    private seq;
    constructor(init: AiRuntimeInit);
    get busy(): boolean;
    /** The host's providers now; a throwing list counts as none. Unknown auth values are hidden (forward compatibility). */
    definitions(): readonly AiProviderDefinition[];
    /** The provider's free account check, its summary bounded. */
    private verify;
    private readKey;
    hasKey(def: AiProviderDefinition): Promise<boolean>;
    /** Connect and verify, then store the key. Throws an AiFailure. */
    saveKey(def: AiProviderDefinition, key: string, persistence: AiKeyPersistence): Promise<AiAccount | void>;
    removeKey(def: AiProviderDefinition): Promise<void>;
    account(def: AiProviderDefinition): Promise<AiAccount | void>;
    models(def: AiProviderDefinition): Promise<readonly AiModelInfo[]>;
    needsNotice(def: AiProviderDefinition): Promise<boolean>;
    acceptNotice(def: AiProviderDefinition): Promise<void>;
    getPreference(name: string): Promise<string | null>;
    setPreference(name: string, value: string | null): Promise<void>;
    /**
     * The connected provider. A key provider's is cached per definition id + key; a host or keyless
     * one is connected again for every run and catalog read, so its `connect` always reads the host's
     * credentials as they are now (a sign-out or another account in another tab). Throws "auth" without a key.
     */
    private connect;
    /** Runs a free read with its own timeout, aborted on destroy; failures are classified. */
    private free;
    /** §10 classification of anything a provider throws (without the verify step). */
    private failure;
    /**
     * What a request changes. A box over no pixel of the active layer (inside its mask; other layers
     * aren't context) draws something new at the box: a create there, clipped to the mask. An action
     * keeps the box as a box.
     */
    private inferScope;
    /** No pixel of the active layer inside the box's mask. */
    private emptyUnderBox;
    /**
     * The layer an action that redraws a picture works on when the active layer is empty and there is
     * no box: the visible layer with the most pixels in this frame, the topmost on a tie (ruling 39;
     * round 5: not a small patch a kept box edit left above the drawing). The run makes it the active
     * layer and changes it as a layer. Null when the action keeps to the active layer.
     */
    artLayer(action?: AiActionInfo): string | null;
    /**
     * The limits `params` are checked against: the action's, else a pixel model's edit or create
     * limits. The size fixes and messages use these, so they always agree with check().
     */
    limits(p: AiStartParams): AiLimits | undefined;
    /** The scope and window Generate would use now. Pixel-model limits shrink the selection margin first. */
    target(scope?: AiScope, limits?: AiLimits, forAction?: boolean): AiTarget;
    /** The commit modes a scope allows under the host's options and policy. */
    private modes;
    /** A blank drawing: one layer, the active one, visible, unlocked and empty in every frame. */
    private blank;
    private prepare;
    /** A model's option values without the ones its options declare for other requests (`scopes`). */
    private forScope;
    /**
     * The active frame and the one after it (insert "between"), or undefined on the last frame; with an attached
     * picture to end on (`end`), the active frame alone may be the last.
     */
    private keyframes;
    /** True when `action` sends an attached picture (the frame it ends on). */
    private ends;
    /** The free guard: null when `start` would send the request. */
    check(params: AiStartParams): AiRuntimeFailure | null;
    /** True when the provider (connected now; no network) can enhance words: it has `enhance`. */
    enhancer(def: AiProviderDefinition): Promise<boolean>;
    /**
     * Enhance prompt: the provider's `enhance` with the request `start` would send now (the same guard and
     * capture; nothing changes in the drawing). Never sends a run; one at a time, and not while a run works.
     */
    enhance(params: AiStartParams, opts?: {
        max?: number;
    }): AiEnhanceHandle;
    start(params: AiStartParams, onProgress?: (p: AiRunProgress) => void): AiRunHandle;
    /**
     * Capture: the only pixels that leave the editor, and the request a run (or Enhance prompt) sends for them.
     * Reads the plan's layer in the active frame; changes nothing.
     */
    private capture;
    private snap;
    /** The palette, then the sent art's own colors, up to 256. */
    private paletteFor;
    private staleReason;
    /** Re-snaps the results to the palette (or keeps their colors). No network. */
    repalette(outcome: AiRunOutcome, palette: "document" | "keep"): Promise<AiRunOutcome>;
    /** Keeps one result (or the frame sequence) as one undo step. */
    commit(outcome: AiRunOutcome, index: number, mode?: AiCommit | "frames"): AiCommitResult;
    /** True when the person changed a pixel of the target layer that the commit would overwrite (inside `mask`). */
    private moved;
    /**
     * The layer a new result layer goes above: the captured one, or, for a result made from the
     * picture as seen (a box edit, or an action on the whole picture), the topmost visible layer
     * with pixels in the window, so the result is above every layer it came from and never hidden.
     */
    private coverLayer;
    /** Aborts every run (providers cancel remote jobs), drops providers and in-memory keys. */
    destroy(): void;
    private emit;
}
/**
 * Forward compatibility: models, actions and options with an enum value this version doesn't
 * recognize are hidden, so a provider written for a newer Pixiful offers fewer choices instead of
 * breaking. Malformed entries and lists are dropped the same way, so a broken list never reads as
 * a crash (or a network error). Text is bounded (`tidy`). Unchanged models keep their identity.
 */
export declare function known(models: readonly AiModelInfo[]): AiModelInfo[];
