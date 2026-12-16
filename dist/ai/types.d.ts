/**
 * The AI provider port. Types only: this module has zero runtime bytes.
 *
 * Core decides WHAT (scope, size, source pixels, mask, background, palette,
 * count); a provider decides HOW (endpoint, padding, mask encoding, prompt
 * wrapping, job polling, cancellation). No vendor is named here.
 * See docs/architecture/ai-providers.md.
 */
import type { Keyed } from "../errors.js";
/**
 * English text with, beside it, the catalog message that says the same (`key`, and `vars` for its
 * placeholders; see `Keyed`). This code has no language: the editor translates where it displays, and
 * text without a key shows as it is. A variable that holds a label which has a catalog key of its own
 * comes with that key as `<name>Key` (`action` and `actionKey`).
 */
export interface AiText extends Keyed {
    readonly message: string;
}
/**
 * The catalog keys of an object's text fields, by field name: `{ label: "Outline", keys: { label:
 * "aiProviderPixellab.option.outline.label" } }`. Each names a message without placeholders that says what
 * the field says in English. Optional everywhere: a provider without `keys` shows its own text.
 */
export type AiKeys = Readonly<Record<string, string>>;
/** Straight (non-premultiplied) RGBA, row-major; the same layout as a cel write. */
export interface AiRaster {
    readonly width: number;
    readonly height: number;
    readonly data: Uint8ClampedArray;
}
/** One byte per pixel, width × height; 1 = may change. Always the same size as the request. */
export interface AiMask {
    readonly width: number;
    readonly height: number;
    readonly data: Uint8Array;
}
export interface AiLimits {
    readonly maxWidth: number;
    readonly maxHeight: number;
    readonly maxArea?: number;
    readonly minSide?: number;
    /** The smallest width × height the provider accepts. */
    readonly minArea?: number;
}
/**
 * Forward compatibility: the editor hides any model, action or option whose
 * enum-typed fields (kind, edit, transparency, palette, input, prompt, output,
 * insert, size, type) hold a value it doesn't recognize, so a provider written for a
 * newer Pixiful degrades to fewer choices instead of breaking an older one.
 */
export interface AiOptionInfo {
    readonly id: string;
    readonly label: string;
    readonly type: "boolean" | "number" | "choice" | "text";
    readonly choices?: readonly {
        readonly value: string;
        readonly label: string; /** `label`. */
        readonly keys?: AiKeys;
    }[];
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    readonly default?: boolean | number | string;
    /** One plain sentence shown under the control. */
    readonly hint?: string;
    /** Shown only while the option `option` (of the same model or action) has one of `values`; an older editor shows it always. */
    readonly when?: {
        readonly option: string;
        readonly values: readonly (boolean | number | string)[];
    };
    /**
     * A model option for only these requests, because only their endpoints take it: "create" (nothing
     * sent to change), "selection" (a box, sent with its mask) or "layer" (a layer or the whole picture
     * sent without a box). Elsewhere it is hidden and not sent. Absent: every request.
     */
    readonly scopes?: readonly AiScope[];
    /** Catalog keys of `label` and `hint`. */
    readonly keys?: AiKeys;
}
/**
 * A one-shot action a model offers beyond create / edit (for example
 * "Remove background", "Animate"). Listed under "More" in the Generate tool's
 * menu. Core never names actions; it reads these fields.
 */
export interface AiActionInfo {
    readonly id: string;
    readonly label: string;
    /** One plain sentence shown in the menu. */
    readonly description?: string;
    /**
     * What the action reads: "none" (prompt only), "image" (the scope's pixels as
     * `source`), or "frames" (the active layer in every frame as `frames`).
     */
    readonly input: "none" | "image" | "frames";
    /** "required", "optional" or "none" (the prompt field is hidden). */
    readonly prompt: "required" | "optional" | "none";
    /** Placeholder for the prompt field while this action is chosen. */
    readonly promptHint?: string;
    /**
     * What comes back: "image" (one picture for the scope; candidates if several)
     * or "frames" (an ordered sequence committed as new frames, or written into
     * the existing frames for input "frames").
     */
    readonly output: "image" | "frames";
    /**
     * Input and output "frames" only. "between": `frames` holds just the current frame and the one
     * after it (keyframes), and the result frames are inserted between them instead of written into
     * the existing frames. Core refuses it on the last frame. An older core ignores this field and
     * sends every frame, so the provider must check that `frames` has exactly two.
     */
    readonly insert?: "between";
    /** Where the editor lists the action under "More". Default: by its id, else "Frames" for frames, else "Redraw". */
    readonly group?: "Fix" | "Redraw" | "Frames";
    /**
     * An action on frames that the provider runs in parts, one after another, when there are more
     * frames than one run takes: at most `frames` changed frames per run while the longer side is at
     * most `side` (the last entry for anything larger). Editors show the price of every part first.
     */
    readonly framesPerRun?: readonly {
        readonly side: number;
        readonly frames: number;
    }[];
    /** "current": the current frame is sent as the look to copy and comes back as it was (`framesPerRun` doesn't count it). */
    readonly reference?: "current";
    /** "new-layer": Keep puts the result on a new layer by default, even when the layer is being changed. */
    readonly commit?: "new-layer";
    /**
     * Pictures the action takes from those attached (`AiRequest.attachments`, the first `max`): `use` says
     * what one is for, in plain words ("the end pose"), and `as` names it on its chip ("Last frame").
     * Absent: an action sends none.
     */
    readonly pictures?: {
        readonly max: number;
        readonly use: string;
        readonly as?: string; /** `use` and `as`. */
        readonly keys?: AiKeys;
    };
    /**
     * Each new frame is its own paid run, one after another (its `frames` option counts them): the price is
     * shown times that many, and the timeout covers them all.
     */
    readonly perFrame?: boolean;
    /**
     * "keep": the result's colors are the point (a normal map, a chosen number of colors), so core never
     * snaps it to the palette and the editor hides its Colors choice. The palette is still sent.
     */
    readonly palette?: "keep";
    /** Overrides the model's `maxPromptLength` while this action is chosen. */
    readonly maxPromptLength?: number;
    /**
     * Output size rule. "same" = the request size; "options" = the action reads
     * `width`/`height` from its options (for example Resize). Default "same".
     */
    readonly size?: "same" | "options";
    readonly limits?: AiLimits;
    readonly options?: readonly AiOptionInfo[];
    readonly costHint?: string;
    /** Overrides the model's timeout. */
    readonly timeoutMs?: number;
    /** The provider's `enhance` rewrites the words for this action (Enhance prompt). Absent: it doesn't. */
    readonly enhance?: AiEnhanceInfo;
    /** Catalog keys of `label`, `description`, `promptHint` and `costHint`. */
    readonly keys?: AiKeys;
}
/**
 * Enhance prompt: the provider's `enhance` rewrites the person's words for this kind of request, with more
 * detail. Data, so the editor can tell before asking; the rewrite replaces the words in the field, in sight
 * and undoable, and is never sent by itself.
 */
export interface AiEnhanceInfo {
    /** On a model: the kinds of request it enhances words for (create, a box, a layer). Absent: all. Ignored on an action. */
    readonly scopes?: readonly AiScope[];
    /** Display text only, for example "≈ $0.001"; never a promise. */
    readonly costHint?: string;
    /** Catalog key of `costHint`. */
    readonly keys?: AiKeys;
}
export interface AiModelInfo {
    /** Sent to the provider; unique within the provider. */
    readonly id: string;
    /** "Pixel art", "GPT Image", "Nano Banana". */
    readonly label: string;
    /** One line shown in the picker. */
    readonly description?: string;
    /** "pixel": returns a real pixel grid at (about) the requested size. "image": a general model; core resamples. */
    readonly kind: "pixel" | "image";
    /** Accepts a source image. "mask": also honors a mask natively. Core clips to the mask in every case. */
    readonly edit: "none" | "source" | "mask";
    /** "none" (default) → core keys out a plain background when transparency is wanted. */
    readonly transparency?: "native" | "none";
    /** How the model treats `request.palette`. Default "none". Core snaps to the palette afterwards in every case. */
    readonly palette?: "enforce" | "hint" | "none";
    /** Pixel models: the largest create in document pixels. Core refuses larger before paying. */
    readonly limits?: AiLimits;
    /** Pixel models: the largest edit (source/mask) window, when stricter than `limits`. */
    readonly editLimits?: AiLimits;
    /** Images per call. Default 1. */
    readonly maxCount?: number;
    /** Default 1000. */
    readonly maxPromptLength?: number;
    readonly actions?: readonly AiActionInfo[];
    /** Advanced settings, behind the Options disclosure. */
    readonly options?: readonly AiOptionInfo[];
    /** Display text only, for example "≈ $0.01 per image"; never a promise. */
    readonly costHint?: string;
    /** Default 120 000 (sync); adapters with jobs declare 600 000. */
    readonly timeoutMs?: number;
    /** Pictures the person may attach beside the prompt (`AiRequest.attachments`). Absent: none are sent. */
    readonly attachments?: AiAttachmentInfo;
    /**
     * Up to three tiers, cheapest first (Fast, Better, Best): the one control the editor shows for them.
     * A tier runs another of the provider's models (`model`) or this model with option values (`options`).
     * Adjacent tiers that would run the same thing for a request (the same model, options and action) show
     * as one choice. Absent: no tier control.
     */
    readonly tiers?: readonly AiTierInfo[];
    /** The provider's `enhance` rewrites the words of this model's own requests (no action). Absent: it doesn't. */
    readonly enhance?: AiEnhanceInfo;
    /** Catalog keys of `label`, `description` and `costHint`. */
    readonly keys?: AiKeys;
}
/**
 * Pictures a model takes beside the prompt. The editor reads only this to decide what it sends; pictures a
 * request can't use stay attached, dimmed, with a short reason, and aren't sent.
 */
export interface AiAttachmentInfo {
    /** The most pictures one request of each kind takes with words (see AiOptionInfo.scopes for the kinds); absent or 0: none. */
    readonly max: Readonly<Partial<Record<AiScope, number>>>;
    /** The most it takes when the prompt is empty, by kind, where that differs (a restyle after one picture). */
    readonly wordless?: Readonly<Partial<Record<AiScope, number>>>;
    /** Kinds where each picture is a "look" (its style is copied) or "content" (what it shows is drawn), with the most of each (by kind where it differs). */
    readonly roles?: {
        readonly scopes: readonly AiScope[];
        readonly look: number;
        readonly content: number | Readonly<Partial<Record<AiScope, number>>>;
        /** On an edit (layer, selection), roles apply from this many pictures (fewer go to a reference edit); default 1. Then the first is a look and the rest content unless chosen. */
        readonly editsFrom?: number;
    };
    /**
     * What each sent picture is used as, shown on its chip in a word or two: `look` and `content` where roles apply;
     * else the kind's label (`wordless` with an empty prompt where it differs), else `all`.
     */
    readonly as?: {
        readonly all?: string;
        readonly look?: string;
        readonly content?: string;
        readonly kinds?: Readonly<Partial<Record<AiScope, string>>>;
        readonly wordless?: Readonly<Partial<Record<AiScope, string>>>;
        /** Catalog keys of these words, by path: `all`, `look`, `content`, `kinds.layer`, `wordless.layer`. */
        readonly keys?: AiKeys;
    };
    /** One short, plain sentence shown on pictures an edit can't use. */
    readonly note?: string;
    /**
     * This provider's models are efforts of one family, in their listed order: when the chosen one can't use the
     * pictures attached, the editor moves up to the first later one that can, for as long as they stay attached.
     */
    readonly efforts?: boolean;
    /** Catalog key of `note`. */
    readonly keys?: AiKeys;
}
/** One tier of `AiModelInfo.tiers`. */
export interface AiTierInfo {
    readonly label: string;
    /** Another model of the same provider that runs this tier (a family whose models are its tiers). */
    readonly model?: string;
    /** Option values this tier sends, over the model's own (an API quality). */
    readonly options?: Readonly<Record<string, boolean | number | string>>;
    /** The tier's price, where it differs from the model's `costHint`. */
    readonly costHint?: string;
    /** Catalog keys of `label` and `costHint`. */
    readonly keys?: AiKeys;
}
/** A picture the person attached: session-only, never saved with the drawing, its history or storage. */
export interface AiAttachment {
    /** Already sized by the editor: at most 512 px on its longer side, small pixel art scaled up whole. */
    readonly image: AiRaster;
    /** Where the model has roles (`AiAttachmentInfo.roles`): "look" (the default) or "content"; else absent. */
    readonly role?: "look" | "content";
    /** The person's caption ("use this sword"), at most 120 characters; empty or absent: none. Session-only like the picture. */
    readonly note?: string;
}
export interface AiRequest {
    readonly model: string;
    /** The user's words, trimmed, ≤ maxPromptLength. May be empty for actions whose prompt is "none"/"optional". */
    readonly prompt: string;
    /** An AiActionInfo.id. */
    readonly action?: string;
    /** Target in document pixels. `source` and `mask` match it exactly. */
    readonly size: {
        readonly width: number;
        readonly height: number;
    };
    readonly source?: AiRaster;
    readonly mask?: AiMask;
    /** Action input "frames": the active layer in each frame, in order, each `size` (insert "between": the current and next frame only). */
    readonly frames?: readonly AiRaster[];
    /** Action input "frames" without insert "between": the index in `frames` of the frame the person is on. */
    readonly current?: number;
    /** "transparent": empty pixels wanted around the subject. "opaque": fill the frame. */
    readonly background: "transparent" | "opaque";
    /** #rrggbb. strict = the document palette must win (core snaps afterwards in any case). */
    readonly palette?: {
        readonly colors: readonly string[];
        readonly strict: boolean;
    };
    /** 1 ≤ count ≤ maxCount. */
    readonly count: number;
    readonly options?: Readonly<Record<string, boolean | number | string>>;
    /** Pictures attached beside the prompt, at most the model's `attachments.max` for this kind of request (an action: its `pictures.max`). */
    readonly attachments?: readonly AiAttachment[];
}
export interface AiOutputImage {
    /** PNG/WebP/JPEG blob or raw pixels. */
    readonly image: Blob | AiRaster;
    /**
     * "exact": already the target size. "resample": any size; core fits it.
     * "subject": something new drawn on a larger canvas than asked for; core keys out its
     * background first, then fits it around what was drawn instead of cutting out the center.
     * Default: "exact" when the image is the target size, else "resample".
     */
    readonly fit?: "exact" | "resample" | "subject";
    /** The seed the provider used, when it reports one; recorded in the commit's provenance. */
    readonly seed?: number;
}
export interface AiCost {
    /** Only when the provider reports money. */
    readonly usd?: number;
    /** "generations", "tokens". */
    readonly units?: {
        readonly amount: number;
        readonly unit: string;
    };
    readonly estimated?: boolean;
    /** "Billed by OpenAI". */
    readonly note?: string;
}
/**
 * Plain English; shown with the result. `key` and `vars` (optional) name the same sentence in the editor's
 * catalogs. Code "background": a provider states only its limit ("X can't make the background transparent at
 * this size."), and core finishes the sentence with what its own key-out did; the key it then reports is the
 * provider's with `Removed`, `RemovedPartly` or `Kept` after it, so a catalog holds the three whole sentences.
 */
export interface AiWarning extends Keyed {
    readonly code: string;
    readonly message: string;
}
export interface AiResult {
    /** ≥ 1 image (candidates, or ordered frames for output "frames"), or the provider throws "bad-response". */
    readonly images: readonly AiOutputImage[];
    /** The model that actually answered. */
    readonly model?: string;
    readonly cost?: AiCost;
    readonly warnings?: readonly AiWarning[];
    /** The exact text sent, when the adapter wrapped the prompt. */
    readonly sentPrompt?: string;
}
/** What `AiProvider.enhance` answers: the person's words, rewritten. */
export interface AiEnhanceResult {
    /** Plain text; core makes it one line, drops wrapping quotes and shortens it to `ctx.maxLength` at a sentence, clause or word. */
    readonly prompt: string;
    readonly cost?: AiCost;
}
export interface AiProgress {
    readonly stage: "sending" | "queued" | "running" | "receiving";
    readonly queuePosition?: number;
    readonly etaSeconds?: number;
    /** 0–1, only when trustworthy. Core clamps it and drops a value that isn't a number. */
    readonly fraction?: number;
    /**
     * A picture of the result so far, when the provider sends one mid-run. Core cleans it up as it
     * does a result (fit, background, box, palette) and shows it faintly in place; it is never kept.
     */
    readonly preview?: AiOutputImage;
}
export interface AiCodec {
    /** Nearest-neighbor ×scale, then centered on a transparent pad when given. */
    png(r: AiRaster, o?: {
        scale?: number;
        pad?: {
            width: number;
            height: number;
        };
    }): Promise<Blob>;
    maskPng(m: AiMask, o: {
        change: "white" | "transparent";
        scale?: number;
        pad?: {
            width: number;
            height: number;
        };
    }): Promise<Blob>;
    /** Raw base64, no data: prefix. */
    base64(b: Blob): Promise<string>;
    blob(base64: string, type?: string): Blob;
    decode(b: Blob): Promise<AiRaster>;
    crop(r: AiRaster, x: number, y: number, w: number, h: number): AiRaster;
}
/** What the runtime passes to every provider call. */
export interface AiReadContext {
    /** A run: user Stop ∪ timeout ∪ workspace destroy. A free read: its own timeout ∪ destroy. */
    readonly signal: AbortSignal;
    /** The editor's fetch. Always set; use it, never the global one (hosts and tests inject one). */
    readonly fetch: typeof fetch;
}
/** What the runtime passes to `enhance`: the read context plus the codec (to send a frame as a picture). */
export interface AiEnhanceContext extends AiReadContext {
    readonly codec: AiCodec;
    /** The most characters the rewrite may have (the request's limit, less room for caption lines): ask for no more. Core shortens a longer one. */
    readonly maxLength: number;
}
/** What the runtime passes to `run`: the read context plus the codec and progress. */
export interface AiRunContext extends AiReadContext {
    readonly codec: AiCodec;
    progress(p: AiProgress): void;
}
/** For example "$24.21 credits" — shown in the key dialog. `key` and `vars` (optional) name the catalog message that says `summary`. */
export interface AiAccount extends Keyed {
    readonly summary?: string;
}
export interface AiProvider {
    /** Static data, or a free read. Must not bill. */
    models(ctx: AiReadContext): readonly AiModelInfo[] | Promise<readonly AiModelInfo[]>;
    /** Free key check. Resolves with account info or throws an AiFailure with code "auth". */
    verify?(ctx: AiReadContext): Promise<AiAccount | void>;
    /** The paid call. Must honor ctx.signal, cancel remote jobs on abort, never retry a submit. */
    run(request: AiRequest, ctx: AiRunContext): Promise<AiResult>;
    /**
     * Enhance prompt (optional; without it the editor shows no Enhance button): rewrites `request.prompt` with
     * more detail for the request `run` would get now (the same fields: model, action, size, background, options,
     * source, frames, attachments with their captions), offered where the model or action declares `enhance`.
     * A small paid call that must honor ctx.signal and never retry. Answer the words only: the editor puts them in
     * the field for the person to read, change or undo, and never sends them by itself.
     */
    enhance?(request: AiRequest, ctx: AiEnhanceContext): Promise<AiEnhanceResult>;
}
/** What every provider definition has, whatever its `auth`. */
export interface AiProviderDefinitionBase {
    /** Stable, /^[a-z0-9-]{1,32}$/. */
    readonly id: string;
    /** "PixelLab", "PixelLab via PixelDoll". */
    readonly label: string;
    /** Shown in the key dialog's notice: "api.pixellab.ai", or the host's name. */
    readonly origin: string;
    /** https only; any other link is dropped. */
    readonly links?: {
        readonly terms?: string;
        readonly privacy?: string;
        readonly console?: string;
    };
    /** Provider-specific lines for the key dialog's notice. */
    readonly notice?: readonly string[];
    /** "Uses Studio credits"; overrides cost display. */
    readonly costLabel?: string;
    /**
     * What a picture costs on the model the first run uses ("≈ $0.006–0.02 per image"), known before any
     * key: the key dialog that Generate opens shows it on "Save and generate". Absent: no price there.
     */
    readonly costHint?: string;
    /** One line for the setup dialog, for example "Made for pixel art". */
    readonly tagline?: string;
    /** Catalog keys of `tagline`, `costLabel` and `costHint` (a `label` that is a sentence, too; a product's name needs none). */
    readonly keys?: AiKeys;
    /** Catalog keys of the `notice` lines, in their order; a line without one has `undefined` (or the list ends before it). */
    readonly noticeKeys?: readonly (string | undefined)[];
}
/** The user pastes a key, which the editor checks (`verify`) and keeps through `AiStorage`. */
export interface AiKeyProviderDefinition extends AiProviderDefinitionBase {
    readonly auth: "key";
    /** `getUrl` must be https. */
    readonly key?: {
        readonly label?: string;
        readonly getUrl?: string;
        readonly format?: RegExp; /** `label`. */
        readonly keys?: AiKeys;
    };
    /** The key dialog is this provider's sign-in. */
    readonly signIn?: undefined;
    /** Lazily import and construct with the user's key. Must not make network requests. */
    connect(key: string): Promise<AiProvider>;
}
/**
 * "host": the host app holds the credentials. "none": no key at all (for example a local server).
 * Such a provider is used as soon as the Generate tool opens; signed out, return none (or fail with "auth").
 */
export interface AiKeylessProviderDefinition extends AiProviderDefinitionBase {
    readonly auth: "host" | "none";
    readonly key?: undefined;
    /**
     * Lazily import and construct. Must not make network requests. Called again for every run and
     * every time the editor lists models, so read the host's credentials here, as they are now; a
     * run keeps the provider it started with (its job polls and cancel). Signed out: throw an
     * `AiError("auth", "<what to do>")`, or return no definition from `providers`.
     */
    connect(): Promise<AiProvider>;
    /**
     * `auth: "host"` only: opens the host's own sign-in. The editor offers it as **Sign in** on an
     * `auth` failure and when `connect` fails with `auth`, where the person would otherwise be stuck.
     * Return a promise that settles when the host's sign-in closes, signed in or not: the editor then
     * reads the providers again.
     */
    signIn?(): void | Promise<unknown>;
}
/** How a host or app offers a provider; `connect` takes the key only when `auth` is "key". */
export type AiProviderDefinition = AiKeyProviderDefinition | AiKeylessProviderDefinition;
export type AiScope = "create" | "selection" | "layer";
export type AiCommit = "new-layer" | "replace";
export type AiKeyPersistence = "session" | "device";
export interface AiStorage {
    getKey(providerId: string): string | null | Promise<string | null>;
    setKey(providerId: string, key: string, persistence: AiKeyPersistence): void | Promise<void>;
    removeKey(providerId: string): void | Promise<void>;
    /** Choices offered in the key dialog; the first is the default. Default ["session"]. */
    readonly persistence?: readonly AiKeyPersistence[];
    /**
     * Names: "model", "notice:<providerId>", "palette", "tier:<providerId>" and "prompts": the person's
     * last 20 sent prompts, as a JSON array of strings (↑ and Recent). "prompts" holds user text: store it
     * no more durably than the key, or not at all.
     */
    getPreference?(name: string): string | null | Promise<string | null>;
    setPreference?(name: string, value: string | null): void | Promise<void>;
}
export interface AiProvenance {
    readonly provider: string;
    readonly model: string;
    readonly prompt: string;
    readonly sentPrompt?: string;
    readonly action?: string;
    readonly seed?: number;
    readonly cost?: AiCost;
    /** ISO 8601. */
    readonly createdAt: string;
}
export type AiErrorCode = "auth" | "forbidden" | "quota" | "rate-limit" | "refused" | "too-large" | "unsupported" | "invalid" | "network" | "timeout" | "cancelled" | "unavailable" | "bad-response";
export type AiCoreRefusal = "stale" | "policy" | "memory" | "busy" | "empty";
/** `key` and `vars` (optional, see `Keyed`) name the catalog message that says `message` in the editor's language. */
export interface AiFailure extends Keyed {
    readonly code: AiErrorCode;
    /** User-facing English, already redacted. */
    readonly message: string;
    readonly status?: number;
    readonly retryAfterMs?: number;
    /** Redacted provider text for "Details"; never shown by default. */
    readonly detail?: string;
    /** What the provider says the failed request cost, when it says (a paid job that failed). */
    readonly cost?: AiCost;
}
export type AiActivity = {
    readonly type: "start";
    readonly runId: string;
    readonly provider: string;
    readonly model: string;
    readonly scope: AiScope;
    readonly action?: string;
    readonly enhance?: true;
} | {
    readonly type: "result";
    readonly runId: string;
    readonly images: number;
    readonly cost?: AiCost;
    readonly warnings: readonly AiWarning[];
    readonly enhance?: true;
} | {
    readonly type: "error";
    readonly runId: string;
    readonly code: AiErrorCode | AiCoreRefusal;
    readonly cost?: AiCost;
    readonly enhance?: true;
} | {
    readonly type: "cancel";
    readonly runId: string;
    readonly enhance?: true;
} | {
    readonly type: "commit";
    readonly runId: string;
    readonly mode: AiCommit | "frames";
    readonly layerId: string;
    readonly frameIds: readonly string[];
    readonly label: string;
    readonly provenance: AiProvenance;
};
export interface AiOptions {
    /** Read each time the AI surface opens or the menu renders. Return [] to hide AI for now. */
    readonly providers: readonly AiProviderDefinition[] | (() => readonly AiProviderDefinition[]);
    /** Where keys and AI preferences persist. Absent → memory only, for the life of this editor. */
    readonly storage?: AiStorage;
    readonly allow?: {
        /** Default all. */
        readonly scopes?: readonly AiScope[];
        /**
         * How results may be kept. Default all three. A list without "frames" hides and refuses
         * actions whose output is frames, before any request.
         */
        readonly commit?: readonly (AiCommit | "frames")[];
        /** Provider-declared actions (the "More" list). Default true. */
        readonly actions?: boolean;
        model?(providerId: string, model: AiModelInfo): boolean;
    };
    readonly defaultModel?: {
        readonly provider: string;
        readonly model: string;
    };
    /**
     * The first-run notice: information, never a question. false: the host shows its own notice and
     * terms, and Pixiful shows none. A string replaces Pixiful's paragraph in the key dialog and follows
     * "Generating with {label}." in the first-run toast.
     */
    readonly notice?: false | string;
    /** Lifecycle and provenance. Never receives keys or pixels. A throw is reported and ignored. */
    onActivity?(event: AiActivity): void;
    /** @deprecated Ignored: the Generate tool shows whenever `ai` is given (ruling 61). Kept so typed hosts still compile. */
    readonly ready?: unknown;
}
/** The lazy form of `PixelEditorOptions.ai`: no `providers`, a `load` function. */
export interface AiOptionsLoader {
    readonly load: () => Promise<AiOptions>;
    readonly providers?: undefined;
    /** @deprecated Ignored: the Generate tool shows whenever `ai` is given (ruling 61). Kept so typed hosts still compile. */
    readonly ready?: unknown;
}
/**
 * `PixelEditorOptions.ai`: the options, or a loader (no `providers`, a `load`
 * function) so the app loads provider code lazily. Either form shows the
 * Generate tool from the start, unless the person turned off Main menu › AI ›
 * Use AI on this device; with no provider ready, Generate asks for a key or
 * the host's sign-in first. (The `ready` hint of earlier builds is ignored.)
 */
export type AiEditorOption = AiOptions | AiOptionsLoader;
