# AI implementation contracts

Status: binding for the implementation team, 6 December 2026. Read with [ai-providers.md](ai-providers.md) (including its "Rulings" section, which wins over the rest of that page) and [ux-decision.md](../research/ai/ux-decision.md). `src/ai/types.ts` is the port. This page fixes the seams between the three work streams so they can be built in parallel. A stream may add to an interface here; it must not remove or rename anything without updating this page.

## File ownership

| Stream | Owns (creates and edits) |
|---|---|
| **Core** | `src/ai/ai-codec.ts`, `src/ai/ai-normalize.ts`, `src/ai/ai-commit.ts`, `src/ai/ai-runtime.ts`, `src/ai/ai-sdk.ts`, `src/types.ts` (the `ai` option), `src/index.ts` (type exports), `src/core/gif.ts` (`nearestColor` export), `src/editor/editor.ts` (`canPaint` public, minimal additions), `vite.lib.config.ts`, `package.json` (exports only), `scripts/size-check.mjs`, `test/unit/ai-normalize.test.ts`, `ai-commit.test.ts`, `ai-runtime.test.ts`, `ai-sdk.test.ts`, `test/types/ai-sdk-bridge.ts`, `test/unit/fixtures/ai/fake-provider.ts` |
| **Providers** | `src/ai/ai-http.ts` (extend; keep `AiError`, `isAiError`, `redact` signatures), `src/ai/http.ts` (entry `pixiful/ai/http`), `src/ai/ai-shared.ts`, `src/ai/ai-image.ts`, `src/ai/providers/*-util.ts`, `src/ai/index.ts`, `src/ai/providers/pixellab.ts`, `openai.ts`, `gemini.ts`, `test/unit/ai-pixellab.test.ts`, `ai-openai.test.ts`, `ai-gemini.test.ts`, `ai-http.test.ts`, `test/unit/fixtures/ai/*` (except the fake provider), `test/live/*`, `vitest.live.config.ts`, the `test:live` script in `package.json` |
| **UI** | `src/ui/ai/*` (surface, dialogs, styles, overlay), the eager hooks in `src/ui/workspace.ts` and `src/ui/icons.ts`, `app/main.ts`, `app/ai-storage.ts`, `app/pwa-worker.js` (cross-origin bail-out), `test/e2e/ai.spec.ts`, AI cases in `test/e2e/a11y.spec.ts` |

Everyone: no `console.` in `src/ai/**` or `src/ui/ai/**`; no eager module imports a value from `src/ai/` or `src/ui/ai/` (type imports are fine); American English; plain words in UI text.

## `src/ai/ai-error.ts` and `src/ai/ai-http.ts` (exist; public as `pixiful/ai/http`)

```ts
// ai-error.ts (also reached by pixiful/ai)
export class AiError extends Error implements AiFailure { constructor(code: AiErrorCode, message: string, init?: { status?: number; retryAfterMs?: number; detail?: string }) }
export function isAiError(e: unknown): e is AiFailure;
export function redact(text: string, key?: string | null): string;
export function baseUrl(url: string): string; // trailing slashes trimmed; throws unless https or http on localhost/127.0.0.1/[::1]

// ai-http.ts — entry src/ai/http.ts re-exports http, poll, sleep, fail, AiError, isAiError, redact and the types
export interface HttpFailure { status: number; detail: string; retryAfterMs?: number }
export interface HttpOptions { fetch: typeof fetch; key?: string | null; mapError?(body: unknown, init: HttpFailure): AiError | undefined }
export function fail(code: AiErrorCode, message?: string, init?: { status?; retryAfterMs?; detail? }): AiError; // "" = standard text
export function http<T>(o: HttpOptions, url: string, r?: HttpRequest): Promise<{ status: number; body: T }>;
export function poll<J>(o: PollOptions<J>): Promise<J>;   // no label: messages come from the runtime
export function sleep(ms: number, signal: AbortSignal): Promise<void>;
export function statusCode(status: number): AiErrorCode; // internal
export function retryAfter(value: string | null | undefined, now?: number): number | undefined; // internal
export function errorText(body: unknown): string;        // internal
```

There is no message table in the transport: adapters throw an empty message for the standard text, or one short curated sentence; raw provider text goes in `detail`. Non-entry helpers that tests import directly: `ai-shared.ts` (`pageFetch`, `tokenCost`, `listOr` model-list fallback, `pixelPrompt`), `ai-image.ts` (`RATIOS`, `chooseRatio`, `fitSource` ≤ 1024 px box-downscale or integer upscale, `fitMask`), `providers/openai-util.ts` (`chooseSize`) and `providers/pixellab-util.ts` (`padSize`, `toCost`). Adapter entries export only their `create…Provider`.

## `src/ai/index.ts` (entry `pixiful/ai`, Providers stream)

```ts
export function pixelLab(opts?: { baseURL?: string }): AiProviderDefinition;   // id "pixellab", auth "key"
export function openAi(opts?: { baseURL?: string; id?: string; label?: string; models?: (string | Partial<AiModelInfo> & { id: string })[]; auth?: "key" | "none" }): AiProviderDefinition; // id "openai"
export function gemini(opts?: { baseURL?: string }): AiProviderDefinition;     // id "gemini"
export { AiError, isAiError } from "./ai-error.js";
export type * from "./types.js";
// connect(key) = (await import("./providers/pixellab.js")).createPixelLabProvider(key, opts)
```

Provider modules export `createPixelLabProvider(key: string, opts?: { baseURL?: string }): AiProvider`, `createOpenAiProvider(key: string | null, opts?: OpenAiOptions)` (`baseURL?`, `label?`, `models?`; a null key sends no `Authorization`, for `openAi({ auth: "none" })`) and `createGeminiProvider(key, opts?)`. Every `baseURL` goes through `baseUrl()`: https (http only on localhost), no query, fragment or credentials, normalized to origin and path without a trailing slash. `openAi({ baseURL })` without a `label` uses the base URL's host as its label.

OpenAI with `baseURL` (a compatible service): `models()` returns every id from `GET /models`, or `opts.models`, and never the GPT Image seeds; a failed list is thrown. With `opts.models`, `verify()` ignores a list failure coded `unsupported`, `invalid` or `bad-response` (a service without `GET /models`) and rethrows the rest. Gemini's `models()` falls back to its seeds on `forbidden`, and its `verify()` accepts `forbidden`. `gpt-image-*` ids get `quality`, `output_format`, `background` (native-transparency models only) and `image[]`; other ids get `size: "1024x1024"`, `response_format: "b64_json"`, `image`, and `edit: "source"`. OpenAI and Gemini box-downscale sources over 1024 px (`fitSource`) before the integer upscale; the mask is shrunk the same way (`fitMask`).

## `src/ai/ai-codec.ts` (Core)

```ts
export function createCodec(io: { encodePng(buf: PixelBuffer | AiRaster): Promise<Blob>; decodeImage(b: Blob): Promise<AiRaster> }): AiCodec;
```

## `src/ai/ai-runtime.ts` (Core; consumed by UI)

```ts
import type { Editor } from "../editor/editor.js";

export interface AiRuntimeInit {
  editor: Editor;                // runtime always reads editor.doc at call time
  options: AiOptions;            // already resolved (thunk loaded)
  codec?: AiCodec;               // default: createCodec over src/io/browser.ts
  fetch?: typeof fetch;          // default: globalThis.fetch bound to globalThis
  now?: () => number;            // tests
}

export interface AiTarget {
  readonly scope: AiScope;                                   // inferred (selection > layer with pixels > create)
  readonly window: { x: number; y: number; width: number; height: number }; // document pixels
  readonly selection: boolean;
  readonly hasPixels: boolean;   // any visible pixel in the window
  readonly frameCount: number;
}

export interface AiStartParams {
  provider: AiProviderDefinition;
  model: AiModelInfo;
  prompt: string;
  action?: AiActionInfo;
  options?: Readonly<Record<string, boolean | number | string>>;
  scope?: AiScope;               // override the inferred scope (scope menu)
  count?: number;                // default 1
  palette?: "document" | "keep"; // default: "document"
}

export interface AiCandidate { readonly raster: AiRaster }   // normalized, already window-sized

export interface AiRunOutcome {
  readonly runId: string;
  readonly provider: AiProviderDefinition;
  readonly model: AiModelInfo;
  readonly action?: AiActionInfo;
  readonly target: AiTarget;                     // as captured
  readonly candidates: readonly AiCandidate[];   // output "frames": one per frame, in order
  readonly output: "image" | "frames";
  readonly cost?: AiCost;
  readonly warnings: readonly AiWarning[];
  readonly commitModes: readonly (AiCommit | "frames")[]; // allowed now; first is the default
  readonly provenance: AiProvenance;
  readonly palette: "document" | "keep";
}

export interface AiRunHandle {
  readonly runId: string;
  readonly done: Promise<AiRunOutcome>;  // rejects with an AiFailure-shaped object (code: AiErrorCode | AiCoreRefusal, message: plain English)
  stop(): void;
}

export type AiCommitResult =
  | { ok: true; layerId: string; frameIds: readonly string[]; label: string; warning?: string } // warning: shown once (a changed target kept as a new layer)
  | { ok: false; code: AiCoreRefusal; message: string };

export class AiRuntime {
  constructor(init: AiRuntimeInit);
  readonly busy: boolean;
  definitions(): readonly AiProviderDefinition[];          // options.providers resolved now; a throw or non-array → []; entries without a string id and label, a bad id or an unknown auth hidden
  hasKey(def: AiProviderDefinition): Promise<boolean>;     // auth "host" or "none" → true
  saveKey(def: AiProviderDefinition, key: string, persistence: AiKeyPersistence): Promise<AiAccount | void>; // connect(key) + verify({ signal, fetch }), store on success (no "ready" preference since 8 December 2026); throws AiFailure (a throwing storage.setKey → "unavailable", "… accepted the key, but Pixiful couldn't save it here.")
  removeKey(def: AiProviderDefinition): Promise<void>;
  account(def: AiProviderDefinition): Promise<AiAccount | void>;  // verify with the saved key
  models(def: AiProviderDefinition): Promise<readonly AiModelInfo[]>; // provider.models({ signal, fetch }), unknown enum values hidden (known()), allow.model applied
  needsNotice(def: AiProviderDefinition): Promise<boolean>; // false when options.notice === false or already accepted
  acceptNotice(def: AiProviderDefinition): Promise<void>;
  getPreference(name: string): Promise<string | null>;     // storage or in-memory fallback
  setPreference(name: string, value: string | null): Promise<void>;
  target(scope?: AiScope): AiTarget;
  check(params: AiStartParams): AiFailure | null;          // free guard: empty prompt, length, too-large, busy, unsupported, allow
  start(params: AiStartParams, onProgress?: (p: AiRunProgress) => void): AiRunHandle;  // AiRunProgress: AiProgress with elapsedMs, its preview cleaned up to an AiRaster
  repalette(outcome: AiRunOutcome, palette: "document" | "keep"): Promise<AiRunOutcome>; // no network
  commit(outcome: AiRunOutcome, index: number, mode?: AiCommit | "frames"): AiCommitResult; // one undo step; without a mode, the first of outcome.commitModes still allowed now (a deleted target layer falls back to new-layer; with no mode left, `stale` "The layer this result was for was deleted."). A replace or Edit all frames whose target pixels changed since submit goes on a new layer with `warning`, or is refused as `stale` without new layers (ai-providers.md ruling 24)
  destroy(): void;                                         // aborts runs (remote DELETE), drops providers and keys
}

export function failureMessage(f: { code: string; message?: string; retryAfterMs?: number }, providerLabel: string, extra?: { model?: string; limit?: { width: number; height: number } }): string; // §10 text
export function known(models: readonly AiModelInfo[]): AiModelInfo[]; // forward compatibility filter
```

Failure messages: for `unsupported`, `too-large`, `invalid`, `refused`, `quota`, `forbidden` and `unavailable`, a provider `AiError` with a non-empty message shows that message, redacted, then cut to its first line and at most about 200 characters (at a word, with "…"); a message that is empty or looks like markup (`/<[a-z!\/]/i`) gets `failureMessage()` instead, as does every other code. `detail` keeps the provider's raw text (its message when it has no detail), redacted and then clipped to 500 characters. Anything thrown is turned into text safely (a prototype-less object or a throwing `toString` becomes "Unknown error").

Defaults the runtime applies: `maxCount` 1, `transparency` "none" (core keys out the background), `palette` "none" (not strict), `fit` "exact" when the image is the target size, else "resample"; a non-finite `count` is 1. Forward compatibility: models, actions and options with unknown enum values, and definitions with an unknown `auth`, are hidden; malformed entries (no string `id` and `label`) are dropped and `actions` or `options` that are not arrays read as empty, so `models()` never fails with a `TypeError` (which would read as `network`); `check()` refuses an unknown model as `unsupported`. `allow.commit` may list `"frames"`; a list without it makes frame-output actions refused (`policy`) before any request.

Commit placement and names (ai-providers.md rulings 22–25): a new layer from the visible picture goes above the topmost visible layer with pixels in the window, one from a single layer directly above it; added frames are appended after the last frame (blank when made from the visible picture) and the first is selected; an action whose `prompt` is `"none"` sends and records `""`, and without words the layer and undo step take the action's label. A provider `background` warning is finished by core with what key-out did (ruling 21).

`stop()` and `destroy()` reject `done` with code `cancelled`. A stale result (§6.3) rejects with `stale` and the §6.3 message. The runtime calls `options.onActivity` for start, result, error, cancel and commit.

## Workspace ↔ surface (UI stream, internal)

`src/ui/ai/ai-surface.ts` exports `createAiSurface(host: AiHost): AiSurface`, loaded by `import()` from `workspace.ts`. The UI stream defines `AiHost` (editor, viewport, root, notify, announce, dialog, popover helpers, options) the way `ControllerHost` is defined, and keeps the eager delta at or under about 0.5 KiB gzip.
