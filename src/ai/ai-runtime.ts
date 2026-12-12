/**
 * The AI runtime: provider connections and keys, scope inference, capture,
 * the free guard, one run at a time with Stop/timeout/destroy, error
 * classification, normalization, stale checks and the one-step commit.
 * Loaded lazily with the AI surface; see docs/architecture/ai-implementation-contracts.md.
 */
import { toHex } from "../core/color.js";
import type { PixelDocument } from "../core/document.js";
import type { Editor } from "../editor/editor.js";
import { commitFrames, commitNewLayer, commitReplace, generatedName, undoLabel } from "./ai-commit.js";
import { AiError, isAiError, redact, withKey, type AiErrorInit } from "./ai-error.js";
import { runParts } from "./ai-parts.js";
import { fitWords } from "./ai-fit-words.js";
import { withCaptions } from "./ai-captions.js";

export { fitWords };
import { actionPictures, attachFor, picturesAlone } from "./ai-attach.js";
import { changesOnly, normalize, pixels, snapToPalette } from "./ai-normalize.js";
import type {
  AiAccount, AiActionInfo, AiActivity, AiEnhanceInfo, AiEnhanceResult, AiAttachment, AiCodec, AiCommit, AiCoreRefusal, AiCost, AiErrorCode, AiFailure, AiKeyPersistence, AiKeyProviderDefinition,
  AiLimits, AiMask, AiModelInfo, AiOptions, AiProgress, AiProvenance, AiProvider, AiProviderDefinition, AiRaster, AiReadContext, AiRequest,
  AiOptionInfo, AiOutputImage, AiResult, AiScope, AiText, AiWarning,
} from "./types.js";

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
  readonly window: { x: number; y: number; width: number; height: number };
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
export function enhanceFor(model: AiModelInfo, action: AiActionInfo | null | undefined, kind: AiScope | undefined): AiEnhanceInfo | undefined {
  const e = action ? action.enhance : model.enhance;
  if (!e || typeof e !== "object") return undefined;
  if (!action && kind && Array.isArray(e.scopes) && !e.scopes.includes(kind)) return undefined;
  return e;
}

/** The rewrite as one line the field takes: no control characters, Markdown emphasis, "Prompt:" lead or wrapping quotes. */
export function cleanEnhanced(text: unknown): string {
  if (typeof text !== "string") return "";
  let t = text.replace(CONTROL, " ").replace(/[*_`#]+/g, "").replace(/\s+/g, " ").trim();
  t = t.replace(/^(enhanced |improved |rewritten )?prompt\s*:\s*/i, "").trim();
  const q = /^(["'“‘])([\s\S]*)(["'”’])$/.exec(t);
  if (q && q[2] && !/["“”]/.test(q[2])) t = q[2].trim();
  return t;
}

export type AiCommitResult =
  | {
    ok: true; layerId: string; frameIds: readonly string[]; label: string;
    /** Shown to the person: the commit went another way than asked (a changed layer kept as a new layer). */
    warning?: string;
    /** The catalog message that says `warning`. */
    warningKey?: string;
  }
  /** `key` and `vars` (see `Keyed`; set with `withKey`, so not listed) name the catalog message that says `message`. */
  | ({ ok: false; code: AiCoreRefusal; message: string } & Pick<AiText, "key" | "vars">);

/** The catalog group of the runtime's failures and refusals (`aiCoreError` in src/locales/en.json). */
const E = "aiCoreError.";
/** English words with their message in that group. */
const words = (message: string, key: string, vars?: AiText["vars"]): AiText => ({ message, key: E + key, ...(vars && { vars }) });

/** The §10 text for a failure code. */
export function failureMessage(
  f: { code: string; message?: string; retryAfterMs?: number; detail?: string },
  p: string,
  extra: { model?: string; limit?: { width: number; height: number }; keyless?: boolean } = {},
): string {
  return failureText(f, p, extra).message;
}

/**
 * `failureMessage` with the catalog message that says it: `provider` is `p`. A message the failure brought
 * itself (`stale`, `policy`, `memory`) keeps the key it came with, or has none.
 */
export function failureText(
  f: { code: string; message?: string; retryAfterMs?: number; detail?: string; key?: string; vars?: AiText["vars"] },
  p: string,
  extra: { model?: string; limit?: { width: number; height: number }; keyless?: boolean } = {},
): AiText {
  const secs = f.retryAfterMs ? Math.ceil(f.retryAfterMs / 1000) : 0;
  const provider = { provider: p };
  const own = (): AiText => ({ message: f.message!, ...(typeof f.key === "string" && { key: f.key, ...(f.vars && { vars: f.vars }) }) });
  switch (f.code) {
    // A host or keyless provider has no key to check: its own message, else this.
    case "auth": return extra.keyless ? words(`${p} needs you to sign in again.`, "signIn", provider) : words(`${p} didn't accept the key. Check it in AI providers.`, "auth", provider);
    case "forbidden": return words(`Your ${p} account can't use this model yet.`, "forbidden", provider);
    case "quota": return words(`Your ${p} account is out of credit. Add credit in your ${p} account, then try again.`, "quota", provider);
    case "rate-limit":
      return secs
        ? words(`${p} is busy or you've hit its rate limit. Try again in ${secs} seconds.`, "rateLimitWait", { provider: p, count: secs })
        : words(`${p} is busy or you've hit its rate limit. Try again later.`, "rateLimit", provider);
    case "refused": return words(`${p} declined this prompt or image. Try different words.`, "refused", provider);
    case "too-large":
      return extra.limit
        ? words(`${extra.model ?? p} can change up to ${extra.limit.width} × ${extra.limit.height} pixels at once. Select a smaller area.`, "tooLargeLimit", { name: extra.model ?? p, width: extra.limit.width, height: extra.limit.height })
        : words(`${p} can't change an area this large at once. Select a smaller area.`, "tooLarge", provider);
    case "unsupported":
      return extra.model
        ? words(`${extra.model} can't do this. Choose another model.`, "unsupportedModel", { model: extra.model })
        : words("This model can't do this. Choose another model.", "unsupported");
    // The raw reply stays under Details; the person gets something they can act on.
    case "invalid": return words(`${p} couldn't process this request. Try different words or another model.`, "invalid", provider);
    // Only OpenAI answers a bad key without CORS headers, which looks like a dropped connection.
    case "network":
      return /openai/i.test(p)
        ? words(`Couldn't reach ${p}. Check your connection; if this keeps happening, check your key in AI providers.`, "networkKey", provider)
        : words(`Couldn't reach ${p}. Check your connection.`, "network", provider);
    case "timeout": return words(`${p} took too long and Pixiful stopped waiting. ${p} may still bill for this request.`, "timeout", provider);
    case "cancelled": return words(`Stopped. ${p} may still bill for this request.`, "cancelled", provider);
    // The provider's fault, not the words': only a refusal or an empty result asks for other words (round 5).
    case "bad-response": return words(`${p} didn't return a usable image. Try again.`, "badResponse", provider);
    case "stale": return f.message ? own() : words(STALE_DOC, "stale");
    case "policy": return f.message ? own() : words("This app did not allow this change.", "policy");
    case "memory": return f.message ? own() : words("This change would use too much memory.", "memory");
    case "busy": return words("Already generating", "busy");
    case "empty": return words("The result was empty. Try again or rephrase.", "empty");
    default: return words(`${p} didn't finish. Try again in a minute.`, "unavailable", provider);
  }
}

/** The one wording for a result dropped because another drawing is open (round 5). */
export const STALE_DOC = "A different drawing is open, so the AI result was dropped.";
/** Why a result can no longer be kept, each with its catalog message. */
const STALE = {
  doc: words(STALE_DOC, "stale"),
  size: words("The canvas size changed since the AI started.", "staleSize"),
  frame: words("The frame this AI result was for was deleted.", "staleFrame"),
  layer: words("The layer this result was for was deleted.", "layerGone"),
  // "Since the AI started": the change may have come while it worked or while its result waited.
  changed: words("The layer changed since the AI started, so Pixiful didn't replace it.", "layerChanged"),
  gone: words("This result is no longer available.", "resultGone"),
};
const MOVED = "The layer changed since the AI started, so the result went on a new layer.";
/** A Keep that was refused, from English words with their catalog message. */
const refused = (code: AiCoreRefusal, t: AiText): AiCommitResult => withKey({ ok: false as const, code, message: t.message }, t.key, t.vars);
/** Codes whose provider message, when it has one, is shown instead of the standard text (§10). */
const SPECIFIC: readonly string[] = ["unsupported", "too-large", "invalid", "refused", "quota", "forbidden", "unavailable"];
const KNOWN_AUTH: readonly string[] = ["key", "host", "none"];
const DEFAULT_TIMEOUT = 120_000;
/** Enhance prompt waits this long for the rewrite. */
const ENHANCE_TIMEOUT = 60_000;
const CHECK_TIMEOUT = 30_000;

function fail(code: AiErrorCode | AiCoreRefusal, message: string, init: AiErrorInit = {}): AiError {
  return new AiError(code as AiErrorCode, message, init);
}

/** An AiError from English words with their catalog message. */
function failText(code: AiErrorCode | AiCoreRefusal, t: AiText, init: AiErrorInit = {}): AiError {
  return fail(code, t.message, { ...init, ...(t.key && { key: t.key, ...(t.vars && { vars: t.vars }) }) });
}

/** A label as a variable: its English words, and its own catalog key beside it (`<name>Key`) when it has one. */
const labelVar = (name: string, o: { readonly label: string; readonly keys?: Readonly<Record<string, string>> }) =>
  ({ [name]: o.label, ...(typeof o.keys?.label === "string" && { [`${name}Key`]: o.keys.label }) });

/** A provider's `vars` as the editor may show them: a plain record, its texts redacted and bounded; else undefined. */
function safeVars(v: unknown, key: string | null): AiText["vars"] {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" ? bound(redact(x, key), 300) : x]));
}

type Rect = { x: number; y: number; w: number; h: number };
type Window = AiTarget["window"];

/** One axis of the selection window: bounds plus margin, clamped to the document, shrunk to `max` margin first. */
function axis(b0: number, bl: number, docLen: number, margin: number, max?: number): [number, number] {
  let lo = Math.max(0, b0 - margin);
  let hi = Math.min(docLen, b0 + bl + margin);
  if (max && hi - lo > max && bl <= max) {
    lo = Math.max(lo, Math.min(b0 - ((max - bl) >> 1), hi - max));
    hi = lo + max;
  }
  return [lo, hi - lo];
}

function anyPixel(px: Uint32Array, stride: number, r: Rect): boolean {
  for (let y = r.y; y < r.y + r.h; y++) for (let i = y * stride + r.x, end = i + r.w; i < end; i++) if (px[i]! >>> 24) return true;
  return false;
}

/** The opaque colors in the art sent, in order of first use, at most 256. */
function ownColors(list: ReadonlyArray<AiRaster | undefined>): number[] {
  const seen = new Set<number>();
  for (const r of list) {
    if (!r) continue;
    for (const c of pixels(r)) {
      if (c >>> 24 === 0) continue;
      seen.add((c | 0xff000000) >>> 0);
      if (seen.size >= 256) return [...seen];
    }
  }
  return [...seen];
}

const hasClear = (r: AiRaster) => pixels(r).some((c) => c >>> 24 < 255);

interface Plan {
  scope: AiScope;
  /** The layer read and written: the active one, or the art an image action moves to (artLayer). */
  layerId: string;
  target: AiTarget;
  limits?: AiLimits;
  prompt: string;
  count: number;
  needsSource: boolean;
}

/** A model with its provider ("PixelLab Best"), unless its name already says it. */
const named = (provider: string, model: string) => (model.startsWith(provider) ? model : `${provider} ${model}`);

/** What a run captured, kept for repalette and commit; never leaves the runtime. */
interface RunRecord {
  doc: PixelDocument;
  sessionId: string;
  width: number;
  height: number;
  layerId: string;
  frameId: string;
  /** Action input "frames": the frames written back into (insert "between": the two keyframes). */
  frames?: string[];
  /** Insert "between": the results go in as new frames after the captured frame. */
  insert?: boolean;
  scope: AiScope;
  window: Window;
  mask?: AiMask;
  /** Selection scope: the visible pixels the result is compared with for "changes only". */
  source?: AiRaster;
  /** The source was the visible picture (every layer), not one layer. */
  picture: boolean;
  /** The target layer's pixels in the window at submit, per target frame, when a commit may overwrite them. */
  before?: Uint32Array[];
  /** Normalized results before palette snapping. */
  base: AiRaster[];
  /** The colors of the art that was sent: snapping keeps them besides the palette, so the person's own colors never change (L1). */
  own: number[];
  seeds: (number | undefined)[];
  /** Input frames: the results the provider handed back as the very frame it was sent (a reference), left as they were. */
  same: boolean[];
  /** New layers' name base. */
  label: string;
  /** The undo step's label. */
  undo: string;
  resized: boolean;
}

interface Connection {
  key: string | null;
  provider: Promise<AiProvider>;
  models?: Promise<readonly AiModelInfo[]>;
}

export class AiRuntime {
  private readonly editor: Editor;
  private readonly options: AiOptions;
  private readonly codec: AiCodec;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;
  private readonly life = new AbortController();
  private readonly connections = new Map<string, Connection>();
  private readonly memoryKeys = new Map<string, string>();
  private readonly memoryPrefs = new Map<string, string | null>();
  private readonly records = new WeakMap<AiRunOutcome, RunRecord>();
  private readonly tidied = new WeakMap<AiProviderDefinition, AiProviderDefinition>();
  private active: { runId: string; abort(why: "stop" | "timeout" | "destroy"): void } | null = null;
  /** An Enhance prompt call in flight. */
  private enhancing: object | null = null;
  private seq = 0;

  constructor(init: AiRuntimeInit) {
    this.editor = init.editor;
    this.options = init.options;
    this.codec = init.codec;
    this.fetchFn = init.fetch ?? ((input, opts) => globalThis.fetch(input, opts));
    this.now = init.now ?? Date.now;
  }

  get busy(): boolean {
    return this.active !== null;
  }

  /** The host's providers now; a throwing list counts as none. Unknown auth values are hidden (forward compatibility). */
  definitions(): readonly AiProviderDefinition[] {
    let list: unknown;
    try {
      const p = this.options.providers;
      list = typeof p === "function" ? p() : p;
    } catch {
      // A host's list that throws hides AI for now, like [].
    }
    // Entries that aren't objects with a string id and label are dropped, never thrown on.
    return (Array.isArray(list) ? (list as AiProviderDefinition[]) : []).filter((d) => entry(d) && /^[a-z0-9-]{1,32}$/.test(d.id) && KNOWN_AUTH.includes(d.auth)).map((d) => {
      // A view, the same object each time so identity holds: bounded text and https links only, read
      // from the host's object when used (a later change to its label shows), and its own connect
      // called on it, so a class instance keeps its methods and private fields.
      let t = this.tidied.get(d);
      if (!t) {
        const get = (read: () => unknown): PropertyDescriptor => ({ get: read, enumerable: true });
        const text: Record<string, PropertyDescriptor> = {};
        for (const k in LIMITS) text[k] = get(() => { const v = (d as unknown as Record<string, unknown>)[k]; return typeof v === "string" ? bound(v, LIMITS[k]!) : v; });
        this.tidied.set(d, t = Object.create(d, {
          ...text,
          links: get(() => d.links && Object.fromEntries(Object.entries(d.links).filter(([, u]) => https(u)))),
          key: get(() => d.key && { ...d.key, getUrl: https(d.key.getUrl) ? d.key.getUrl : undefined, ...(typeof d.key.label === "string" && { label: bound(d.key.label, 60) }), keys: keysOk(d.key.keys) ? d.key.keys : undefined }),
          notice: get(() => d.notice?.map((n) => bound(n, 300))),
          // The catalog keys of its texts, only as records and lists of texts.
          keys: get(() => (keysOk(d.keys) ? d.keys : undefined)),
          noticeKeys: get(() => (Array.isArray(d.noticeKeys) ? d.noticeKeys.map((k) => (typeof k === "string" ? k : undefined)) : undefined)),
          connect: { value: (key?: string) => (d.connect as (key?: string) => Promise<AiProvider>).call(d, ...(d.auth === "key" ? [key] : [])), enumerable: true },
          // Called on the host's own object too; only a host provider has a sign-in of its own.
          signIn: get(() => d.auth === "host" && typeof d.signIn === "function" ? () => d.signIn!.call(d) : undefined),
        }) as AiProviderDefinition);
      }
      return t;
    });
  }

  /** The provider's free account check, its summary bounded. */
  private async verify(def: AiProviderDefinition, provider: AiProvider, key: string | null): Promise<AiAccount | void> {
    const a = await this.free(def, key, (x) => (provider.verify ? provider.verify(x) : Promise.resolve()));
    return a ? tidy(a) : a;
  }

  // ───────── keys, notice and preferences ─────────

  private async readKey(def: AiProviderDefinition): Promise<string | null> {
    if (def.auth !== "key") return null;
    const s = this.options.storage;
    return (s ? await s.getKey(def.id) : this.memoryKeys.get(def.id)) || null;
  }

  async hasKey(def: AiProviderDefinition): Promise<boolean> {
    return def.auth !== "key" || !!(await this.readKey(def));
  }

  /** Connect and verify, then store the key. Throws an AiFailure. */
  async saveKey(def: AiProviderDefinition, key: string, persistence: AiKeyPersistence): Promise<AiAccount | void> {
    const k = key.trim();
    if (!k) throw failText("auth", words("Paste a key first.", "pasteKey"));
    if (def.key?.format && !def.key.format.test(k)) throw failText("auth", words(`That doesn't look like a ${def.label} key.`, "keyFormat", { provider: def.label }));
    let provider: AiProvider;
    try {
      provider = await (def as AiKeyProviderDefinition).connect(k);
    } catch (e) {
      throw this.failure(e, def, k, null);
    }
    const account = await this.verify(def, provider, k);
    const s = this.options.storage;
    try {
      if (s) await s.setKey(def.id, k, persistence);
      else this.memoryKeys.set(def.id, k);
    } catch (e) {
      throw failText("unavailable", words(`${def.label} accepted the key, but Pixiful couldn't save it here.`, "keyNotSaved", { provider: def.label }), { detail: redact(text(e), k) });
    }
    this.connections.set(def.id, { key: k, provider: Promise.resolve(provider) });
    return account;
  }

  async removeKey(def: AiProviderDefinition): Promise<void> {
    this.connections.delete(def.id);
    this.memoryKeys.delete(def.id);
    await this.options.storage?.removeKey(def.id);
  }

  async account(def: AiProviderDefinition): Promise<AiAccount | void> {
    const { provider, key } = await this.connect(def);
    return this.verify(def, provider, key);
  }

  async models(def: AiProviderDefinition): Promise<readonly AiModelInfo[]> {
    const { provider, key } = await this.connect(def);
    const c = this.connections.get(def.id);
    const list = c?.models ?? this.free(def, key, async (x) => known(await provider.models(x)));
    if (c) c.models = list;
    list.catch(() => c && c.models === list && delete c.models);
    const allow = this.options.allow?.model;
    const models = await list;
    return allow ? models.filter((m) => allow(def.id, m)) : models;
  }

  async needsNotice(def: AiProviderDefinition): Promise<boolean> {
    return this.options.notice !== false && (await this.getPreference(`notice:${def.id}`)) !== "1";
  }

  async acceptNotice(def: AiProviderDefinition): Promise<void> {
    await this.setPreference(`notice:${def.id}`, "1");
  }

  async getPreference(name: string): Promise<string | null> {
    const s = this.options.storage;
    return (s?.getPreference ? await s.getPreference(name) : this.memoryPrefs.get(name)) ?? null;
  }

  async setPreference(name: string, value: string | null): Promise<void> {
    const s = this.options.storage;
    if (s?.setPreference) await s.setPreference(name, value);
    else this.memoryPrefs.set(name, value);
  }

  /**
   * The connected provider. A key provider's is cached per definition id + key; a host or keyless
   * one is connected again for every run and catalog read, so its `connect` always reads the host's
   * credentials as they are now (a sign-out or another account in another tab). Throws "auth" without a key.
   */
  private async connect(def: AiProviderDefinition): Promise<{ provider: AiProvider; key: string | null }> {
    const key = await this.readKey(def);
    if (def.auth === "key" && !key) throw failText("auth", words(`Add a ${def.label} key in AI providers to start.`, "addKey", { provider: def.label }));
    let c = this.connections.get(def.id);
    if (!c || c.key !== key || def.auth !== "key") {
      // A key provider gets its key (checked above); a keyless one is called with no argument, as documented.
      const entry: Connection = {
        key,
        provider: (async () => def.auth === "key" ? (def as AiKeyProviderDefinition).connect(key!) : (def.connect as () => Promise<AiProvider>)())(),
      };
      entry.provider.catch(() => this.connections.get(def.id) === entry && this.connections.delete(def.id));
      this.connections.set(def.id, (c = entry));
    }
    try {
      return { provider: await c.provider, key };
    } catch (e) {
      // Classified here, while the key is known, so a thrown message never carries it.
      throw this.failure(e, def, key, null);
    }
  }

  /** Runs a free read with its own timeout, aborted on destroy; failures are classified. */
  private async free<T>(def: AiProviderDefinition, key: string | null, fn: (x: AiReadContext) => Promise<T>): Promise<T> {
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), CHECK_TIMEOUT);
    const onDestroy = () => c.abort();
    this.life.signal.addEventListener("abort", onDestroy);
    try {
      return await fn({ signal: c.signal, fetch: this.fetchFn });
    } catch (e) {
      throw this.failure(e, def, key, c.signal.aborted ? (this.life.signal.aborted ? "cancelled" : "timeout") : null);
    } finally {
      clearTimeout(timer);
      this.life.signal.removeEventListener("abort", onDestroy);
    }
  }

  /** §10 classification of anything a provider throws (without the verify step). */
  private failure(e: unknown, def: AiProviderDefinition, key: string | null, aborted: "cancelled" | "timeout" | null, extra: Parameters<typeof failureMessage>[2] = {}): AiError {
    const name = (e as { name?: unknown })?.name;
    const keyless = def.auth !== "key";
    let code: AiErrorCode;
    let init: AiErrorInit = {};
    if (aborted) code = aborted;
    else if (isAiError(e)) {
      // An unknown code keeps the onActivity union true; the original goes under Details.
      // A code is known when failureMessage has words for it (an AiErrorCode or a core refusal).
      code = failureMessage(e, "") !== failureMessage({ code: "" }, "") ? e.code : "unavailable";
      const detail = (code !== e.code ? `${e.code}: ` : "") + (e.detail || e.message);
      // What a failed paid request cost, when the provider says (round 5): a number of dollars or units, nothing else.
      const c = e.cost;
      const cost = c && typeof c === "object" && (typeof c.usd === "number" || (typeof c.units?.amount === "number" && typeof c.units.unit === "string")) ? c : undefined;
      init = { ...(e.status !== undefined && { status: e.status }), ...(e.retryAfterMs !== undefined && { retryAfterMs: e.retryAfterMs }), ...(detail && { detail: clip(detail, key) }), ...(cost && { cost }) };
    } else if (name === "AbortError") code = "cancelled";
    else if (e instanceof TypeError || name === "TypeError") code = "network";
    else {
      code = "unavailable";
      init = { detail: clip(text(e), key) };
    }
    // A provider's own short message wins for codes where it can say more than the standard text.
    // For a host provider, so does its sign-in message: there is no key to fix.
    // Its message comes with the catalog key the provider named for it, when it named one.
    const own = (SPECIFIC.includes(code) || (keyless && code === "auth")) && isAiError(e) && code === e.code ? short(redact(e.message, key)) : "";
    const said: AiText = own
      ? { message: own, ...(typeof (e as AiText).key === "string" && { key: (e as AiText).key, vars: safeVars((e as AiText).vars, key) }) }
      : failureText({ code, ...(init.retryAfterMs !== undefined && { retryAfterMs: init.retryAfterMs }) }, def.label, { ...extra, keyless });
    return failText(code, { ...said, message: redact(said.message, key) }, init);
  }

  // ───────── target and guard ─────────

  /**
   * What a request changes. A box over no pixel of the active layer (inside its mask; other layers
   * aren't context) draws something new at the box: a create there, clipped to the mask. An action
   * keeps the box as a box.
   */
  private inferScope(forAction = false): AiScope {
    const ed = this.editor;
    if (ed.selection) return !forAction && this.emptyUnderBox() ? "create" : "selection";
    const cel = ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId);
    return cel && anyPixel(cel.data, cel.width, { x: 0, y: 0, w: cel.width, h: cel.height }) ? "layer" : "create";
  }

  /** No pixel of the active layer inside the box's mask. */
  private emptyUnderBox(): boolean {
    const ed = this.editor;
    const sel = ed.selection;
    const cel = ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId);
    if (!sel || !cel) return !!sel;
    const b = sel.bounds;
    if (sel.rectangular) return !anyPixel(cel.data, cel.width, b);
    const mask = sel.mask;
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) if (mask[y * sel.width + x] && cel.data[y * cel.width + x]! >>> 24) return false;
    }
    return true;
  }

  /**
   * The layer an action that redraws a picture works on when the active layer is empty and there is
   * no box: the visible layer with the most pixels in this frame, the topmost on a tie (ruling 39;
   * round 5: not a small patch a kept box edit left above the drawing). The run makes it the active
   * layer and changes it as a layer. Null when the action keeps to the active layer.
   */
  artLayer(action?: AiActionInfo): string | null {
    const ed = this.editor;
    const doc = ed.doc;
    if (action?.input !== "image" || action.output !== "image" || this.inferScope(true) !== "create") return null;
    let best: string | null = null;
    let most = 0;
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const l = doc.layers[i]!;
      const cel = l.visible && l.opacity > 0 ? doc.peekCel(l.id, ed.activeFrameId) : undefined;
      let n = 0;
      if (cel) for (const c of cel.data) if (c >>> 24) n++;
      if (n > most) (best = l.id), (most = n);
    }
    return best;
  }

  /**
   * The limits `params` are checked against: the action's, else a pixel model's edit or create
   * limits. The size fixes and messages use these, so they always agree with check().
   */
  limits(p: AiStartParams): AiLimits | undefined {
    const m = p.model;
    const scope = p.scope ?? this.inferScope(!!p.action);
    if (p.action) return p.action.limits;
    if (m.kind !== "pixel") return undefined;
    if (scope === "create") return m.limits;
    return m.editLimits ?? m.limits;
  }

  /** The scope and window Generate would use now. Pixel-model limits shrink the selection margin first. */
  target(scope?: AiScope, limits?: AiLimits, forAction = false): AiTarget {
    scope ??= this.inferScope(forAction);
    const ed = this.editor;
    const doc = ed.doc;
    const sel = scope === "layer" ? null : ed.selection;
    let window: Window = { x: 0, y: 0, width: doc.width, height: doc.height };
    if (sel) {
      const b = sel.bounds;
      const m = scope === "selection" ? Math.max(4, Math.min(64, Math.round(0.5 * Math.max(b.w, b.h)))) : 0;
      const [x, width] = axis(b.x, b.w, doc.width, m, limits?.maxWidth);
      const [y, height] = axis(b.y, b.h, doc.height, m, limits?.maxHeight);
      window = { x, y, width, height };
    }
    const r = { x: window.x, y: window.y, w: window.width, h: window.height };
    const hasPixels = doc.layers.some((l) => {
      const cel = l.visible && l.opacity > 0 ? doc.peekCel(l.id, ed.activeFrameId) : undefined;
      return !!cel && anyPixel(cel.data, cel.width, r);
    });
    return { scope, window, selection: !!sel, hasPixels, frameCount: doc.frames.length };
  }

  /** The commit modes a scope allows under the host's options and policy. */
  private modes(scope: AiScope, output: "image" | "frames", action: AiActionInfo | undefined, layerExists: boolean): (AiCommit | "frames")[] {
    const doc = this.editor.doc;
    const allowed = this.options.allow?.commit;
    if (output === "frames") return (!allowed || allowed.includes("frames")) && ((action?.input === "frames" && !action.insert) || doc.can("frames")) ? ["frames"] : [];
    // A create on a blank drawing goes into its one empty layer rather than adding a second (round 5).
    const into = (scope === "layer" && action?.commit !== "new-layer") || (scope === "create" && !action && this.blank());
    const order: AiCommit[] = into ? ["replace", "new-layer"] : ["new-layer", "replace"];
    return order.filter((m) => (!allowed || allowed.includes(m)) && (m === "new-layer" ? doc.can("layers") : layerExists));
  }

  /** A blank drawing: one layer, the active one, visible, unlocked and empty in every frame. */
  private blank(): boolean {
    const ed = this.editor;
    const doc = ed.doc;
    const l = doc.layers.length === 1 ? doc.layers[0]! : null;
    return !!l && l.id === ed.activeLayerId && l.visible && !l.locked && doc.frames.every((f) => {
      const cel = doc.peekCel(l.id, f.id);
      return !cel || !anyPixel(cel.data, cel.width, { x: 0, y: 0, w: cel.width, h: cel.height });
    });
  }

  private prepare(p: AiStartParams): { plan: Plan } | { failure: AiError } {
    const P = p.provider.label;
    // A model is named with its provider ("PixelLab Best"): tier names alone don't say whose they are.
    const M = named(P, p.model.label);
    // Every refusal names its catalog message (group `aiCoreError`) beside the English words.
    const no = (code: AiErrorCode | AiCoreRefusal, message: string, key: string, vars?: AiText["vars"]) => ({ failure: failText(code, words(message, key, vars)) });
    const unsupported = () => ({ failure: failText("unsupported", failureText({ code: "unsupported" }, P, { model: M })) });
    if (this.life.signal.aborted) return no("cancelled", "This editor was closed.", "closed");
    if (this.active) return { failure: failText("busy", failureText({ code: "busy" }, P)) };
    const allow = this.options.allow ?? {};
    if (!this.definitions().some((d) => d.id === p.provider.id)) return no("policy", `${P} isn't available here right now.`, "notAvailable", { provider: P });
    if (!known([p.model]).length) return unsupported();
    if (allow.model && !allow.model(p.provider.id, p.model)) return no("policy", "This app doesn't allow this model.", "modelNotAllowed");
    const action = p.action;
    if (action) {
      if (allow.actions === false) return no("policy", "This app doesn't allow AI actions.", "actionsNotAllowed");
      if (!p.model.actions?.some((a) => a.id === action.id)) return unsupported();
    }
    // A picture action over art on an empty layer changes that art's layer (ruling 39).
    const art = p.scope ? null : this.artLayer(action);
    const scope = art ? "layer" : p.scope ?? this.inferScope(!!action);
    if (allow.scopes && !allow.scopes.includes(scope)) return no("policy", "This app doesn't allow AI to change this area.", "areaNotAllowed");
    // An action without a prompt never sends or records one, whatever the field still holds.
    const prompt = action?.prompt === "none" ? "" : p.prompt.trim();
    // A picture alone is enough where the model restyles with one (AiAttachmentInfo.wordless).
    const wordless = !action && !!p.attachments?.length && picturesAlone(p.model, scope === "selection" && p.model.edit !== "mask" ? "layer" : scope);
    if ((action?.prompt ?? "required") === "required" && !prompt && !wordless) return no("invalid", "Describe what you want first.", "describeFirst");
    const maxLength = action?.maxPromptLength ?? p.model.maxPromptLength ?? 1000;
    if (prompt.length > maxLength) return no("invalid", `Use at most ${maxLength} characters.`, "promptTooLong", { count: maxLength });
    const needsSource = action ? action.input === "image" : scope !== "create";
    if (!action && needsSource && p.model.edit === "none") return unsupported();
    const limits = this.limits({ ...p, scope });
    const target = this.target(scope, limits);
    const { width, height } = target.window;
    // Named after what has the limit (the action, else the model), with one sentence per kind of limit (ruling 40).
    const N = action?.label ?? M;
    // `name` in the catalog messages: an action's label comes with its own key; a model's name is its provider's and its own together.
    const name = action ? labelVar("name", action) : { name: M };
    // The total area first: a canvas over it would still fail it after shrinking to the side limit (round 5).
    if (limits?.maxArea && width * height > limits.maxArea) {
      // `area` is the number as the English sentence writes it; `pixels` is the number itself.
      const area = limits.maxArea.toLocaleString("en-US"), across = Math.floor(Math.sqrt(limits.maxArea));
      return no("too-large", `${N} can change up to ${area} pixels, like ${across} × ${across}, at once. Select a smaller area.`, "tooLargeArea", { ...name, area, pixels: limits.maxArea, side: across });
    }
    if (limits && (width > limits.maxWidth || height > limits.maxHeight)) {
      return no("too-large", `${N} can change up to ${limits.maxWidth} × ${limits.maxHeight} pixels at once. Select a smaller area.`, "tooLargeLimit", { ...name, width: limits.maxWidth, height: limits.maxHeight });
    }
    if (limits && ((limits.minSide && Math.min(width, height) < limits.minSide) || (limits.minArea && width * height < limits.minArea))) {
      const side = limits.minArea ? Math.ceil(Math.sqrt(limits.minArea)) : 0;
      const each = limits.minSide ? `${limits.minSide} pixels on each side` : "";
      // One message per shape of the sentence; `count` is the shortest side.
      return no("too-large", `${N} needs ${side ? `an area of at least ${side} × ${side} pixels${each ? `, and ${each}` : ""}` : `at least ${each}`}. Select a larger area${side ? " or use a bigger canvas" : ""}.`,
        side ? (each ? "tooSmallAreaSide" : "tooSmallArea") : "tooSmallSide", { ...name, ...(side && { side }), ...(limits.minSide && { count: limits.minSide }) });
    }
    if (!action && scope === "create" && Math.min(width, height) < 4) return no("too-large", "Drawing something new needs a canvas of at least 4 × 4 pixels. Make the canvas bigger first.", "createTooSmall");
    if (action?.input === "image" && !target.hasPixels) return no("empty", "There's nothing here to change. Draw something first.", "nothingHere");
    const ed = this.editor;
    if (action?.insert && !this.keyframes(this.ends(action, p.attachments))) return no("empty", "Choose a frame that has another frame after it.", "needsNextFrame");
    const layer = ed.doc.layer(art ?? ed.activeLayerId);
    const modes = this.modes(scope, action?.output ?? "image", action, !!layer);
    if (!modes.length) return no("policy", "This app doesn't allow AI to change this drawing.", "drawingNotAllowed");
    // Keep would refuse a locked layer it writes into, and a hidden one can't show the result: say so before paying.
    // Words can go on a new layer instead; an action works on this layer itself.
    if (layer && (!layer.visible || (layer.locked && modes[0] !== "new-layer"))) {
      const fix = layer.visible ? "Unlock it" : "Show it";
      const orNew = !action && ed.doc.can("layers");
      return no("policy", `“${layer.name}” is ${layer.visible ? "locked" : "hidden"}. ${fix}${orNew ? ", or draw on a new layer." : " to change it."}`,
        `${layer.visible ? "layerLocked" : "layerHidden"}${orNew ? "OrNew" : ""}`, { name: layer.name });
    }
    const n = Math.floor(Number(p.count ?? 1));
    const count = Math.max(1, Math.min(Math.max(1, p.model.maxCount ?? 1), Number.isFinite(n) ? n : 1));
    return { plan: { scope, layerId: art ?? ed.activeLayerId, target, ...(limits && { limits }), prompt, count, needsSource } };
  }

  /** A model's option values without the ones its options declare for other requests (`scopes`). */
  private forScope(model: AiModelInfo, scope: AiScope, values: NonNullable<AiStartParams["options"]>): AiStartParams["options"] {
    return Object.fromEntries(Object.entries(values).filter(([id]) => {
      const s = model.options?.find((o) => o.id === id)?.scopes;
      return !Array.isArray(s) || s.includes(scope);
    }));
  }

  /**
   * The active frame and the one after it (insert "between"), or undefined on the last frame; with an attached
   * picture to end on (`end`), the active frame alone may be the last.
   */
  private keyframes(end = false): string[] | undefined {
    const ed = this.editor;
    const next = ed.doc.frames[ed.doc.frameIndex(ed.activeFrameId) + 1];
    return next ? [ed.activeFrameId, next.id] : end ? [ed.activeFrameId] : undefined;
  }

  /** True when `action` sends an attached picture (the frame it ends on). */
  private ends(action: AiActionInfo, list: readonly AiAttachment[] | undefined): boolean {
    return actionPictures(action, list ?? []).sent.length > 0;
  }

  /** The free guard: null when `start` would send the request. */
  check(params: AiStartParams): AiRuntimeFailure | null {
    const r = this.prepare(params);
    return "failure" in r ? r.failure : null;
  }

  /** True when the provider (connected now; no network) can enhance words: it has `enhance`. */
  async enhancer(def: AiProviderDefinition): Promise<boolean> {
    try {
      return typeof (await this.connect(def)).provider.enhance === "function";
    } catch {
      return false;
    }
  }

  /**
   * Enhance prompt: the provider's `enhance` with the request `start` would send now (the same guard and
   * capture; nothing changes in the drawing). Never sends a run; one at a time, and not while a run works.
   */
  enhance(params: AiStartParams, opts: { max?: number } = {}): AiEnhanceHandle {
    const prep = this.prepare(params);
    if ("failure" in prep) return { done: Promise.reject(prep.failure), stop() {} };
    const { plan } = prep;
    const { provider: def, model, action } = params;
    const P = def.label;
    const no = (code: AiErrorCode | AiCoreRefusal, t: AiText) => ({ done: Promise.reject(failText(code, t)), stop() {} });
    if (this.enhancing) return no("busy", failureText({ code: "busy" }, P));
    const { request } = this.capture(params, plan);
    const kind: AiScope = !request.source ? "create" : request.mask ? "selection" : "layer";
    if (!enhanceFor(model, action, kind)) return no("unsupported", words(`${P} can't enhance the words for this.`, "cantEnhanceThis", { provider: P }));
    // The request's limit (and the field's), less the caption lines a run adds after the words.
    const room = withCaptions("x", request.attachments, Infinity).length - 1;
    const max = Math.max(20, Math.min(action?.maxPromptLength ?? model.maxPromptLength ?? 1000, opts.max ?? Infinity) - (room ? room + 1 : 0));
    const ctrl = new AbortController();
    let why: "stop" | "timeout" | "destroy" | null = null;
    let rejectAbort!: (e: AiError) => void;
    // Settles on Stop, Esc, the timeout or destroy even when a provider (or its connect) never answers.
    const aborted = new Promise<never>((_, reject) => (rejectAbort = reject));
    aborted.catch(() => {});
    const abort = (reason: "stop" | "timeout" | "destroy") => {
      if (why) return;
      why = reason;
      ctrl.abort();
      const code = reason === "timeout" ? "timeout" : "cancelled";
      rejectAbort(failText(code, failureText({ code }, P)));
    };
    const timer = setTimeout(() => abort("timeout"), ENHANCE_TIMEOUT);
    const onDestroy = () => abort("destroy");
    this.life.signal.addEventListener("abort", onDestroy);
    const token = {};
    this.enhancing = token;
    const runId = `ai-${(++this.seq).toString(36)}-${this.now().toString(36)}`;
    this.emit({ type: "start", runId, provider: def.id, model: model.id, scope: kind, ...(action && { action: action.id }), enhance: true });
    /** No usable words: the provider's own sentence when it gave one, else words about words (not an image). */
    const bad = (said?: AiText, detail?: string) => failText("bad-response", said?.message ? said : words(`${P} didn't send back usable words. Try again.`, "noWords", { provider: P }), detail ? { detail } : {});
    let usedKey: string | null = null;
    const work = (async (): Promise<AiEnhanced> => {
      const c = await this.connect(def).catch((e: unknown) => {
        throw isAiError(e) && e.code === "auth" ? e : this.failure(e, def, null, null);
      });
      const key = usedKey = c.key;
      if (typeof c.provider.enhance !== "function") throw failText("unsupported", words(`${P} can't enhance words.`, "cantEnhance", { provider: P }));
      if (why) throw new DOMException("Aborted", "AbortError");
      let out: AiEnhanceResult;
      try {
        out = await c.provider.enhance(request, { signal: ctrl.signal, fetch: this.fetchFn, codec: this.codec, maxLength: max });
      } catch (e) {
        // A provider's bad response keeps its own sentence (Gemini: it ran out of room); anything else is classified.
        throw isAiError(e) && e.code === "bad-response"
          ? bad({ message: short(redact(e.message, key)), ...(typeof e.key === "string" && { key: e.key, vars: safeVars(e.vars, key) }) }, e.detail && clip(e.detail, key))
          : this.failure(e, def, key, null);
      }
      const full = cleanEnhanced(redact(String(out?.prompt ?? ""), key));
      const prompt = fitWords(full, max);
      if (!prompt) throw bad();
      const c2 = out?.cost;
      const cost = c2 && typeof c2 === "object" && (typeof c2.usd === "number" || (typeof c2.units?.amount === "number" && typeof c2.units.unit === "string")) ? c2 : undefined;
      return { prompt, max, ...(prompt !== full && { full }), ...(cost && { cost }) };
    })();
    work.catch(() => {});
    const done = Promise.race([work, aborted]).then(
      (out) => {
        if (why) throw failText(why === "timeout" ? "timeout" : "cancelled", failureText({ code: why === "timeout" ? "timeout" : "cancelled" }, P));
        this.emit({ type: "result", runId, images: 0, ...(out.cost && { cost: out.cost }), warnings: [], enhance: true });
        return out;
      },
      (x: unknown) => {
        const e = why ? failText(why === "timeout" ? "timeout" : "cancelled", failureText({ code: why === "timeout" ? "timeout" : "cancelled" }, P))
          : isAiError(x) ? x : failText("unavailable", failureText({ code: "unavailable" }, P), { detail: clip(text(x), usedKey) });
        this.emit(e.code === "cancelled" ? { type: "cancel", runId, enhance: true } : { type: "error", runId, code: e.code, ...(e.cost && { cost: e.cost }), enhance: true });
        throw e;
      },
    ).finally(() => {
      clearTimeout(timer);
      this.life.signal.removeEventListener("abort", onDestroy);
      if (this.enhancing === token) this.enhancing = null;
    });
    return { done, stop: () => abort("stop") };
  }

  // ───────── run ─────────

  start(params: AiStartParams, onProgress?: (p: AiRunProgress) => void): AiRunHandle {
    const runId = `ai-${(++this.seq).toString(36)}-${this.now().toString(36)}`;
    const ed = this.editor;
    ed.cancelStroke();
    ed.commitFloating();
    const prep = this.prepare(params);
    if ("failure" in prep) return { runId, done: Promise.reject(prep.failure), stop() {} };
    const { plan } = prep;
    const { provider: def, model, action } = params;
    const P = def.label;
    const doc = ed.doc;
    const win = plan.target.window;
    const rect = { x: win.x, y: win.y, w: win.width, h: win.height };
    const frameId = ed.activeFrameId;
    // The art's layer becomes the active one, as if the person had picked it (ruling 39).
    ed.setActiveLayer(plan.layerId);
    const layerId = plan.layerId;

    const { request, mask, source, frames, frameIds } = this.capture(params, plan);
    // What a replace or "Edit all frames" would overwrite, so a Keep can tell whether the person changed it meanwhile.
    const before = (action?.input === "frames" && !action.insert) || this.modes(plan.scope, action?.output ?? "image", action, true).includes("replace")
      ? (frameIds ?? [frameId]).map((f, k) => pixels(frames?.[k] ?? { width: win.width, height: win.height, data: doc.readRect(layerId, f, rect, { committed: true }) }).slice())
      : undefined;
    const paletteMode = params.palette ?? "document";
    // An action that keeps its own colors still gets the palette (My palette), but is never snapped to it.
    const snapMode = action?.palette === "keep" ? "keep" : paletteMode;
    const optSize = action?.size === "options" ? { width: Number(params.options?.width) || 0, height: Number(params.options?.height) || 0 } : null;
    const size = optSize && optSize.width > 0 && optSize.height > 0 ? optSize : request.size;
    const resized = size !== request.size;
    const record: RunRecord = {
      doc, sessionId: doc.sessionId, width: doc.width, height: doc.height, layerId, frameId,
      ...(frameIds && { frames: frameIds }), ...(action?.insert && { insert: true }), scope: plan.scope, window: win,
      ...(mask && !resized && { mask }), ...(plan.scope === "selection" && source && !resized && { source }),
      picture: !!source && plan.scope !== "layer", ...(before && { before }),
      // Without a prompt, the layer is named after the action ("Generated: Remove background").
      base: [], own: ownColors([source, ...(frames ?? [])]), seeds: [], same: [], label: generatedName(plan.prompt || action?.label || ""), undo: undoLabel(plan.prompt, action?.label), resized,
    };

    // Stop ∪ timeout ∪ destroy, composed by hand.
    const ctrl = new AbortController();
    let why: "stop" | "timeout" | "destroy" | null = null;
    let rejectAbort!: (e: unknown) => void;
    const aborted = new Promise<never>((_, reject) => (rejectAbort = reject));
    const abort = (reason: "stop" | "timeout" | "destroy") => {
      if (why) return;
      why = reason;
      ctrl.abort();
      rejectAbort(failText(reason === "timeout" ? "timeout" : "cancelled", failureText({ code: reason === "timeout" ? "timeout" : "cancelled" }, P)));
    };
    // A run in parts (many frames) gets the time of each part.
    const timer = setTimeout(() => abort("timeout"), (action?.timeoutMs ?? model.timeoutMs ?? DEFAULT_TIMEOUT) * runParts(action, request.size, request.frames?.length ?? 1, request.options));
    const onDestroy = () => abort("destroy");
    this.life.signal.addEventListener("abort", onDestroy);
    this.active = { runId, abort };

    const started = this.now();
    // Once the provider has answered, a late preview never shows; a newer one always wins over an older one.
    let answered = false, asked = 0, shown = 0;
    let last: Omit<AiProgress, "preview"> = { stage: "sending" };
    const tell = (p: Omit<AiRunProgress, "elapsedMs">) => {
      try {
        onProgress?.({ ...p, elapsedMs: this.now() - started });
      } catch {
        // The surface's progress callback never stops a run.
      }
    };
    /** A preview is cleaned up as a result is (fit, background, box, palette); one that can't be read is skipped. */
    const preview = async (img: AiOutputImage, n: number) => {
      try {
        const r = img.image instanceof Blob ? await this.codec.decode(img.image) : img.image;
        if (why || answered || n < shown || !(r.width > 0 && r.height > 0 && r.data.length === r.width * r.height * 4)) return;
        const { raster } = normalize(r, {
          width: size.width, height: size.height, fit: img.fit ?? (r.width === size.width && r.height === size.height ? "exact" : "resample"),
          transparent: request.background === "transparent", keyAlways: model.transparency !== "native", ...(record.mask && { mask: record.mask }), label: P,
        });
        shown = n;
        tell({ ...last, preview: snapMode === "document" ? snapToPalette(raster, this.paletteFor(record)) : raster });
      } catch {
        // A preview is a courtesy: a broken one never stops the run.
      }
    };
    const progress = ({ fraction: f, preview: p, ...pr }: AiProgress) => {
      if (why) return;
      // Frames have no one picture to preview.
      if (p) return void (!answered && (action?.output ?? "image") === "image" && preview(p, ++asked));
      // A fraction outside 0–1 (or not a number) never reaches the bar as "350%".
      last = { ...pr, ...(f! >= 0 ? { fraction: Math.min(1, f!) } : f! < 0 ? { fraction: 0 } : {}) };
      tell(last);
    };
    this.emit({ type: "start", runId, provider: def.id, model: model.id, scope: plan.scope, ...(action && { action: action.id }) });
    progress({ stage: "sending" });

    let usedKey: string | null = null;
    const work = (async (): Promise<AiRunOutcome> => {
      let key: string | null = null;
      let provider: AiProvider;
      try {
        ({ provider, key } = await this.connect(def));
        usedKey = key;
      } catch (e) {
        // "Add a key" stays as written; anything else thrown while connecting is classified.
        throw isAiError(e) && e.code === "auth" ? e : this.failure(e, def, key, null);
      }
      if (why) return aborted;
      let result: AiResult;
      try {
        // The one paid call. Never retried.
        result = await provider.run(request, { signal: ctrl.signal, fetch: this.fetchFn, codec: this.codec, progress });
        answered = true;
      } catch (e) {
        answered = true;
        if (why) return aborted;
        const extra = { model: named(P, model.label), ...(plan.limits && { limit: { width: plan.limits.maxWidth, height: plan.limits.maxHeight } }) };
        const f = this.failure(e, def, key, null, extra);
        if (f.code === "network" && provider.verify) {
          try {
            await this.verify(def, provider, key);
          } catch (v) {
            if (isAiError(v) && v.code === "auth") throw v;
          }
        }
        throw f;
      }
      if (why) return aborted;
      progress({ stage: "receiving" });
      const output = action?.output ?? "image";
      const images = result?.images ?? [];
      if (!images.length) throw failText("bad-response", failureText({ code: "bad-response" }, P));
      // Warnings that aren't objects are dropped; anything else is read as plain text. A warning keeps the catalog key it names.
      const warnings: AiWarning[] = (Array.isArray(result.warnings) ? result.warnings : []).flatMap((w: Partial<AiWarning> | null) =>
        w && typeof w === "object" ? [withKey({ code: String(w.code ?? ""), message: bound(redact(String(w.message ?? ""), key), 200) }, typeof w.key === "string" ? w.key : undefined, safeVars(w.vars, key))] : []);
      let tried = 0;
      let keyed = 0;
      // Every image the one call returned is kept (Pro answers small sizes with many at one price).
      for (const img of images) {
        // A frame handed back as it was sent (Copy look's reference) stays exactly as it was: no normalizing, snapping or writing.
        const sent = frames?.[record.base.length];
        if (sent && img.image === request.frames?.[record.base.length]) {
          record.base.push(sent);
          record.seeds.push(img.seed);
          record.same.push(true);
          continue;
        }
        let r: AiRaster;
        try {
          r = img.image instanceof Blob ? await this.codec.decode(img.image) : img.image;
          if (!(r.width > 0 && r.height > 0 && r.data.length === r.width * r.height * 4)) throw new Error("size");
        } catch {
          throw failText("bad-response", failureText({ code: "bad-response" }, P));
        }
        if (why) return aborted;
        const n = normalize(r, {
          width: size.width, height: size.height, fit: img.fit ?? (r.width === size.width && r.height === size.height ? "exact" : "resample"),
          transparent: request.background === "transparent", keyAlways: model.transparency !== "native", ...(record.mask && { mask: record.mask }), label: P,
        });
        if (n.keyed !== undefined) tried++, keyed += +n.keyed;
        for (const w of n.warnings) if (!warnings.some((x) => x.code === w.code)) warnings.push(w);
        record.base.push(n.raster);
        record.seeds.push(img.seed);
        record.same.push(false);
      }
      // A provider's "background" warning says it couldn't make the background transparent; core finishes
      // the sentence with what its own key-out did, so it never claims a removal that didn't happen.
      const bg = warnings.findIndex((w) => w.code === "background");
      if (tried && bg >= 0 && bg < (result.warnings?.length ?? 0)) {
        const how = keyed === tried ? "Pixiful removed it instead" : keyed ? "Pixiful removed it where it could" : "it was kept";
        // The whole sentence has a catalog message of its own: the provider's key with what was done after it (see AiWarning).
        const was = warnings[bg]!;
        warnings[bg] = withKey({ code: "background", message: `${was.message.replace(/(,\s*so\b.*)?\.?$/, "")}, so ${how}.` }, was.key && was.key + (keyed === tried ? "Removed" : keyed ? "RemovedPartly" : "Kept"), was.vars);
      }
      const stale = this.staleReason(record);
      if (stale) throw failText("stale", stale);
      const outcome: AiRunOutcome = {
        runId, provider: def, model, ...(action && { action }), target: plan.target,
        candidates: this.snap(record, snapMode), output, unchanged: record.same.filter(Boolean).length,
        ...(result.cost && { cost: result.cost }), warnings,
        commitModes: this.modes(plan.scope, output, action, !!doc.layer(layerId)),
        provenance: {
          provider: def.id, model: result.model ?? model.id, prompt: plan.prompt,
          ...(result.sentPrompt && { sentPrompt: redact(result.sentPrompt, key) }), ...(action && { action: action.id }),
          ...(record.seeds[0] !== undefined && { seed: record.seeds[0] }), ...(result.cost && { cost: result.cost }),
          createdAt: new Date(this.now()).toISOString(),
        },
        palette: snapMode,
      };
      this.records.set(outcome, record);
      return outcome;
    })();

    const cleanup = () => {
      clearTimeout(timer);
      this.life.signal.removeEventListener("abort", onDestroy);
      if (this.active?.runId === runId) this.active = null;
    };
    const done = Promise.race([work, aborted]).then(
      (outcome) => {
        cleanup();
        this.emit({ type: "result", runId, images: outcome.candidates.length, ...(outcome.cost && { cost: outcome.cost }), warnings: outcome.warnings });
        return outcome;
      },
      (x: unknown) => {
        cleanup();
        // Anything not already classified broke after the provider answered: unavailable, with the text under Details.
        const e = isAiError(x) ? x : failText("unavailable", failureText({ code: "unavailable" }, P), { detail: clip(text(x), usedKey) });
        this.emit(e.code === "cancelled" ? { type: "cancel", runId } : { type: "error", runId, code: e.code, ...(e.cost && { cost: e.cost }) });
        throw e;
      },
    );
    return { runId, done, stop: () => abort("stop") };
  }

  /**
   * Capture: the only pixels that leave the editor, and the request a run (or Enhance prompt) sends for them.
   * Reads the plan's layer in the active frame; changes nothing.
   */
  private capture(params: AiStartParams, plan: Plan) {
    const ed = this.editor;
    const doc = ed.doc;
    const { model, action } = params;
    const win = plan.target.window;
    const rect = { x: win.x, y: win.y, w: win.width, h: win.height };
    const frameId = ed.activeFrameId;
    const layerId = plan.layerId;
    let mask: AiMask | undefined;
    const sel = plan.target.selection ? ed.selection : null;
    if (sel) {
      const data = new Uint8Array(win.width * win.height);
      for (let y = 0; y < win.height; y++) data.set(sel.mask.subarray((win.y + y) * sel.width + win.x, (win.y + y) * sel.width + win.x + win.width), y * win.width);
      mask = { width: win.width, height: win.height, data };
    }
    let source: AiRaster | undefined;
    if (plan.needsSource) {
      source = plan.scope === "layer"
        ? { width: win.width, height: win.height, data: doc.readRect(layerId, frameId, rect, { committed: true }) }
        : { width: win.width, height: win.height, data: new Uint8ClampedArray(doc.composite(frameId).read(rect).buffer) };
    }
    const frameIds = action?.insert ? this.keyframes(this.ends(action, params.attachments)) : action?.input === "frames" ? doc.frames.map((f) => f.id) : undefined;
    const frames = frameIds?.map((id) => ({ width: win.width, height: win.height, data: doc.readRect(layerId, id, rect, { committed: true }) }));
    const opaque = (source && !hasClear(source)) || (frames && !frames.some(hasClear));
    const paletteMode = params.palette ?? "document";
    const colors = [...new Set((ed.paintPalette ?? doc.palette).filter((c) => c >>> 24).map((c) => toHex((c | 0xff000000) >>> 0)))];
    // A whole picture without a box goes out as a layer edit, so it gets a layer edit's options and pictures.
    const kind: AiScope = !source ? "create" : mask && model.edit === "mask" ? "selection" : "layer";
    const attachments = action ? actionPictures(action, params.attachments ?? []).sent : attachFor(model, kind, !!plan.prompt, params.attachments ?? []);
    const request: AiRequest = {
      model: model.id,
      prompt: plan.prompt,
      ...(action && { action: action.id }),
      size: { width: win.width, height: win.height },
      ...(source && { source }),
      ...(source && mask && model.edit === "mask" && { mask }),
      ...(frames && { frames }),
      ...(frameIds && !action?.insert && { current: frameIds.indexOf(frameId) }),
      background: opaque ? "opaque" : "transparent",
      // An action that keeps its own colors decides itself whether to use the palette (Reduce colors' My palette), whatever Colors says.
      ...((paletteMode === "document" || action?.palette === "keep") && colors.length && { palette: { colors, strict: model.palette === "enforce" } }),
      count: plan.count,
      ...(params.options && { options: action ? params.options : this.forScope(model, kind, params.options) }),
      ...(attachments.length && { attachments }),
    };
    return { request, mask, source, frames, frameIds };
  }

  private snap(rec: RunRecord, mode: "document" | "keep"): AiCandidate[] {
    const target = this.paletteFor(rec);
    return rec.base.map((r, i) => ({ raster: mode === "document" && !rec.same[i] ? snapToPalette(r, target) : r }));
  }

  /** The palette, then the sent art's own colors, up to 256. */
  private paletteFor(rec: RunRecord): number[] {
    const ed = this.editor;
    const palette = ed.paintPalette ?? ed.doc.palette;
    return [...new Set([...palette.filter((c) => c >>> 24).map((c) => (c | 0xff000000) >>> 0), ...rec.own])].slice(0, 256);
  }

  private staleReason(rec: RunRecord): AiText | null {
    const doc = this.editor.doc;
    if (doc !== rec.doc || doc.sessionId !== rec.sessionId) return STALE.doc;
    if (doc.width !== rec.width || doc.height !== rec.height) return STALE.size;
    if (!doc.frame(rec.frameId) || rec.frames?.some((id) => !doc.frame(id))) return STALE.frame;
    return null;
  }

  /** Re-snaps the results to the palette (or keeps their colors). No network. */
  async repalette(outcome: AiRunOutcome, palette: "document" | "keep"): Promise<AiRunOutcome> {
    const rec = this.records.get(outcome);
    if (!rec) throw failText("stale", STALE.gone);
    const mode = outcome.action?.palette === "keep" ? "keep" : palette;
    const next: AiRunOutcome = { ...outcome, candidates: this.snap(rec, mode), palette: mode };
    this.records.set(next, rec);
    return next;
  }

  /** Keeps one result (or the frame sequence) as one undo step. */
  commit(outcome: AiRunOutcome, index: number, mode?: AiCommit | "frames"): AiCommitResult {
    const rec = this.records.get(outcome);
    if (!rec) return refused("stale", STALE.gone);
    const stale = this.staleReason(rec);
    if (stale) return refused("stale", stale);
    const ed = this.editor;
    // The target layer may be gone since the result: replace is then unavailable and a new layer is used (§6.3).
    const allowed = this.modes(rec.scope, outcome.output, outcome.action, !!ed.doc.layer(rec.layerId));
    const m = mode ?? outcome.commitModes.find((x) => allowed.includes(x)) ?? allowed[0];
    if (!m || !allowed.includes(m)) {
      // Replace needs the captured layer; with it gone and no other way allowed, say so rather than blame policy.
      if (outcome.output === "image" && !ed.doc.layer(rec.layerId) && (!m || m === "replace")) return refused("stale", STALE.layer);
      return refused("policy", m === "new-layer" && !ed.doc.can("layers") ? words("This app doesn't allow new layers here.", "noNewLayers") : words("This app doesn't allow AI to change this drawing.", "drawingNotAllowed"));
    }
    const c = outcome.candidates[index];
    // A result of another size (Resize) is centered on the window, as the preview shows it.
    const w = rec.window, r = c?.raster;
    const t = { layerId: rec.layerId, frameId: rec.frameId, x: w.x + (r ? (w.width - r.width) >> 1 : 0), y: w.y + (r ? (w.height - r.height) >> 1 : 0), label: rec.undo, name: rec.label };
    // Frames handed back unchanged are left out: only the others are written.
    const into = m === "frames" && !rec.insert ? rec.frames?.filter((_, i) => !rec.same[i]) : undefined;
    const rasters = outcome.candidates.map((x) => x.raster).filter((_, i) => !into || !rec.same[i]);
    // Pixels the person changed on the target since submit are never overwritten: the result goes on a new layer.
    const writeMask = m === "replace" && r ? rec.mask ?? (rec.scope === "create" ? alphaMask(r) : undefined) : rec.mask;
    const moved = !!((m === "replace" && r) || into) && this.moved(rec, writeMask);
    const free = this.options.allow?.commit;
    if (moved && !((!free || free.includes("new-layer")) && ed.doc.can("layers"))) return refused("stale", STALE.changed);
    let res: AiCommitResult;
    if (moved && into) res = commitNewLayer(ed, { ...t, frames: into }, rasters);
    else if (m === "frames") res = commitFrames(ed, t, rasters, { ...(into && { into }), ...(rec.insert && { after: true }), ...(rec.mask && { mask: rec.mask }), ...(rec.picture && { blank: true }) });
    else if (!c) return refused("empty", failureText({ code: "empty" }, ""));
    // A layer of its own kind (a normal map) goes on top of the stack, whole; other new layers sit above their art with the changes only.
    else if (m === "new-layer" || moved) {
      const own = outcome.action?.commit === "new-layer" && !moved;
      res = commitNewLayer(ed, { ...t, layerId: own ? ed.doc.layers[ed.doc.layers.length - 1]!.id : this.coverLayer(rec) }, rec.source && !own ? changesOnly(c.raster, rec.source) : c.raster);
    }
    // A redraw at another size replaces what was there: the whole window is cleared first (L3).
    else res = commitReplace(ed, { ...t, ...(rec.resized && !writeMask && { clear: rec.window }) }, c.raster, writeMask);
    if (res.ok) {
      // The layer the run read from stays the one the next request changes, not a result's new layer (ruling 2).
      if (ed.doc.layer(rec.layerId)) ed.setActiveLayer(rec.layerId);
      if (moved) res = { ...res, warning: MOVED, warningKey: "aiCore.warning.moved" };
      const seed = rec.seeds[m === "frames" ? 0 : index];
      const provenance: AiProvenance = { ...outcome.provenance, ...(seed !== undefined && { seed }) };
      this.emit({ type: "commit", runId: outcome.runId, mode: moved ? "new-layer" : m, layerId: res.layerId, frameIds: res.frameIds, label: res.label, provenance });
    }
    return res;
  }

  /** True when the person changed a pixel of the target layer that the commit would overwrite (inside `mask`). */
  private moved(rec: RunRecord, mask?: AiMask): boolean {
    const doc = this.editor.doc;
    const w = rec.window;
    return !!rec.before && !!doc.layer(rec.layerId) && (rec.frames ?? [rec.frameId]).some((f, k) => {
      const was = rec.before![k]!;
      const now = pixels({ width: w.width, height: w.height, data: doc.readRect(rec.layerId, f, { x: w.x, y: w.y, w: w.width, h: w.height }, { committed: true }) });
      return now.some((c, i) => c !== was[i] && (!mask || !!mask.data[i]));
    });
  }

  /**
   * The layer a new result layer goes above: the captured one, or, for a result made from the
   * picture as seen (a box edit, or an action on the whole picture), the topmost visible layer
   * with pixels in the window, so the result is above every layer it came from and never hidden.
   */
  private coverLayer(rec: RunRecord): string {
    const doc = this.editor.doc;
    if (!rec.picture || !doc.layer(rec.layerId)) return rec.layerId;
    const r = { x: rec.window.x, y: rec.window.y, w: rec.window.width, h: rec.window.height };
    for (let i = doc.layers.length - 1; i > doc.layerIndex(rec.layerId); i--) {
      const l = doc.layers[i]!;
      const cel = l.visible && l.opacity > 0 ? doc.peekCel(l.id, rec.frameId) : undefined;
      if (cel && anyPixel(cel.data, cel.width, r)) return l.id;
    }
    return rec.layerId;
  }

  /** Aborts every run (providers cancel remote jobs), drops providers and in-memory keys. */
  destroy(): void {
    this.life.abort();
    this.active?.abort("destroy");
    this.active = null;
    this.connections.clear();
    this.memoryKeys.clear();
  }

  private emit(e: AiActivity): void {
    try {
      this.options.onActivity?.(e);
    } catch (err) {
      // Reported, never allowed to break the run.
      (globalThis as { reportError?: (e: unknown) => void }).reportError?.(err);
    }
  }
}

/** Create scope written into an existing layer: only where the result has pixels. */
function alphaMask(r: AiRaster): AiMask {
  const px = pixels(r);
  const data = new Uint8Array(px.length);
  for (let i = 0; i < px.length; i++) data[i] = px[i]! >>> 24 ? 1 : 0;
  return { width: r.width, height: r.height, data };
}

/** Raw provider text for Details: redacted first, then clipped to 500 characters. */
const clip = (s: string, key: string | null) => redact(s, key).slice(0, 500);

/**
 * A provider's message as one short line: its first line, at most about 200 characters (cut at a
 * word, with an ellipsis), or "" when it is empty or looks like markup (an HTML error page).
 */
function short(s: string): string {
  const line = s.trim().split(/\r?\n/, 1)[0]!.replace(CONTROL, " ").trim();
  if (!line || /<[a-z!\/]/i.test(line)) return "";
  if (line.length <= 200) return line;
  const cut = line.slice(0, 200);
  const at = cut.lastIndexOf(" ");
  return `${(at > 100 ? cut.slice(0, at) : cut).trimEnd()}…`;
}

/** Text for anything thrown, even an object without a prototype or with a throwing toString. */
function text(e: unknown): string {
  try {
    return String(e);
  } catch {
    return "Unknown error";
  }
}

const ENUMS: Record<string, readonly (string | undefined)[]> = {
  kind: ["pixel", "image"],
  edit: ["none", "source", "mask"],
  transparency: [undefined, "native", "none"],
  palette: [undefined, "enforce", "hint", "none"],
  input: ["none", "image", "frames"],
  prompt: ["required", "optional", "none"],
  output: ["image", "frames"],
  insert: [undefined, "between"],
  size: [undefined, "same", "options"],
  type: ["boolean", "number", "choice", "text"],
};

/** True when every enum-typed field `o` has holds a value this version knows. */
const fits = (o: object, keys: readonly string[]) => keys.every((k) => ENUMS[k]!.includes((o as Record<string, string | undefined>)[k]));

/** A well-formed entry: an object with a string id and label. */
const entry = (o: unknown): boolean =>
  !!o && typeof o === "object" && typeof (o as { id?: unknown }).id === "string" && typeof (o as { label?: unknown }).label === "string";

/** Control characters, and bidirectional overrides and isolates that could reorder the editor's own words. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g;

/** Provider text as one bounded line: control and bidi characters as spaces, at most `max` characters. */
function bound(s: string, max: number): string {
  const t = s.replace(CONTROL, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** The longest text each provider-written field may show. */
const LIMITS: Record<string, number> = { label: 60, origin: 100, tagline: 100, costLabel: 100, costHint: 100, summary: 100, description: 300, promptHint: 300, hint: 300 };

/** `o` with its text fields bounded; `o` itself when none changed. */
function tidy<T>(o: T): T {
  let out = o;
  for (const k in LIMITS) {
    const v = (o as Record<string, unknown>)[k];
    const t = typeof v === "string" ? bound(v, LIMITS[k]!) : v;
    if (t !== v) out = { ...out, [k]: t };
  }
  // `keys` names catalog messages by field: anything but a record of texts is dropped, so the editor never reads a broken one.
  const keys = (o as { keys?: unknown } | null)?.keys;
  if (keys !== undefined && !keysOk(keys)) out = { ...out, keys: undefined };
  return out;
}

const keysOk = (k: unknown): boolean => !!k && typeof k === "object" && Object.values(k).every((v) => typeof v === "string");

const https = (u: unknown): u is string => typeof u === "string" && /^https:\/\//i.test(u);

/**
 * `o` with its list `k` filtered by `ok` and each kept entry passed through `fix`; `o` itself when
 * nothing changed. A list that isn't an array becomes empty, so a broken list never reads as a crash.
 */
function sub<T, I>(o: T, k: keyof T, ok: (x: I) => boolean, fix: (x: I) => I): T {
  const list = o[k] as unknown;
  if (list === undefined) return o;
  const kept = Array.isArray(list) ? (list as I[]).filter(ok).map(fix) : [];
  return Array.isArray(list) && kept.length === list.length && kept.every((x, i) => x === list[i]) ? o : { ...o, [k]: kept };
}

const option = (o: AiOptionInfo) => entry(o) && fits(o, ["type"]);
/** A choice with a string value and label; others are dropped. */
const choiceOk = (c: unknown) => !!c && typeof c === "object" && typeof (c as { value?: unknown }).value === "string" && typeof (c as { label?: unknown }).label === "string";
const tidyOption = (o: AiOptionInfo) => sub(tidy(o), "choices", choiceOk, tidy);

/**
 * Forward compatibility: models, actions and options with an enum value this version doesn't
 * recognize are hidden, so a provider written for a newer Pixiful offers fewer choices instead of
 * breaking. Malformed entries and lists are dropped the same way, so a broken list never reads as
 * a crash (or a network error). Text is bounded (`tidy`). Unchanged models keep their identity.
 */
export function known(models: readonly AiModelInfo[]): AiModelInfo[] {
  return (Array.isArray(models) ? models : []).filter((m) => entry(m) && fits(m, ["kind", "edit", "transparency", "palette"])).map((m) =>
    sub(sub(tidy(m), "actions", (a: AiActionInfo) => entry(a) && fits(a, ["input", "prompt", "output", "insert", "size"]) && [undefined, "keep"].includes(a.palette), (a) => sub(tidy(a), "options", option, tidyOption)),
      "options", option, tidyOption));
}
