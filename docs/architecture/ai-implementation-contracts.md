# AI implementation contracts

Status: binding for the implementation team, 6 December 2026. Read with [ai-providers.md](ai-providers.md) (including its "Rulings" section, which wins over the rest of that page) and [ux-decision.md](../research/ai/ux-decision.md). `src/ai/types.ts` is the port. This page fixes the seams between the three work streams so they can be built in parallel. A stream may add to an interface here; it must not remove or rename anything without updating this page.

## File ownership

| Stream | Owns (creates and edits) |
|---|---|
| **Core** | `src/ai/ai-codec.ts`, `src/ai/ai-normalize.ts`, `src/ai/ai-commit.ts`, `src/ai/ai-runtime.ts`, `src/ai/ai-sdk.ts`, `src/types.ts` (the `ai` option), `src/index.ts` (type exports), `src/core/gif.ts` (`nearestColor` export), `src/editor/editor.ts` (`canPaint` public, minimal additions), `vite.lib.config.ts`, `package.json` (exports only), `scripts/size-check.mjs`, `test/unit/ai-normalize.test.ts`, `ai-commit.test.ts`, `ai-runtime.test.ts`, `ai-sdk.test.ts`, `test/types/ai-sdk-bridge.ts`, `test/unit/fixtures/ai/fake-provider.ts` |
| **Providers** | `src/ai/ai-http.ts` (extend; keep `AiError`, `isAiError`, `redact` signatures), `src/ai/index.ts`, `src/ai/providers/pixellab.ts`, `openai.ts`, `gemini.ts`, `test/unit/ai-pixellab.test.ts`, `ai-openai.test.ts`, `ai-gemini.test.ts`, `ai-http.test.ts`, `test/unit/fixtures/ai/*` (except the fake provider), `test/live/*`, `vitest.live.config.ts`, the `test:live` script in `package.json` |
| **UI** | `src/ui/ai/*` (surface, dialogs, styles, overlay), the eager hooks in `src/ui/workspace.ts` and `src/ui/icons.ts`, `app/main.ts`, `app/ai-storage.ts`, `app/pwa-worker.js` (cross-origin bail-out), `test/e2e/ai.spec.ts`, AI cases in `test/e2e/a11y.spec.ts` |

Everyone: no `console.` in `src/ai/**` or `src/ui/ai/**`; no eager module imports a value from `src/ai/` or `src/ui/ai/` (type imports are fine); American English; plain words in UI text.

## `src/ai/ai-http.ts` (exists)

```ts
export class AiError extends Error implements AiFailure { constructor(code: AiErrorCode, message: string, init?: { status?: number; retryAfterMs?: number; detail?: string }) }
export function isAiError(e: unknown): e is AiFailure;
export function redact(text: string, key?: string | null): string;
// Providers stream adds its transport helper here.
```

## `src/ai/index.ts` (entry `pixiful/ai`, Providers stream)

```ts
export function pixelLab(opts?: { baseURL?: string }): AiProviderDefinition;   // id "pixellab", auth "key"
export function openAi(opts?: { baseURL?: string; id?: string; label?: string }): AiProviderDefinition; // id "openai"
export function gemini(opts?: { baseURL?: string }): AiProviderDefinition;     // id "gemini"
export { AiError, isAiError } from "./ai-http.js";
export type * from "./types.js";
// connect(key) = (await import("./providers/pixellab.js")).createPixelLabProvider(key!, opts)
```

Provider modules export `createPixelLabProvider(key: string, opts?: { baseURL?: string }): AiProvider`, `createOpenAiProvider(key, opts?)` and `createGeminiProvider(key, opts?)`.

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
  | { ok: true; layerId: string; frameIds: readonly string[]; label: string }
  | { ok: false; code: AiCoreRefusal; message: string };

export class AiRuntime {
  constructor(init: AiRuntimeInit);
  readonly busy: boolean;
  definitions(): readonly AiProviderDefinition[];          // options.providers resolved now
  hasKey(def: AiProviderDefinition): Promise<boolean>;     // auth "host" → true
  saveKey(def: AiProviderDefinition, key: string, persistence: AiKeyPersistence): Promise<AiAccount | void>; // connect + verify, store on success, set preference "ready" = "1"; throws AiFailure
  removeKey(def: AiProviderDefinition): Promise<void>;
  account(def: AiProviderDefinition): Promise<AiAccount | void>;  // verify with the saved key
  models(def: AiProviderDefinition): Promise<readonly AiModelInfo[]>; // allow.model applied
  needsNotice(def: AiProviderDefinition): Promise<boolean>; // false when options.notice === false or already accepted
  acceptNotice(def: AiProviderDefinition): Promise<void>;
  getPreference(name: string): Promise<string | null>;     // storage or in-memory fallback
  setPreference(name: string, value: string | null): Promise<void>;
  target(scope?: AiScope): AiTarget;
  check(params: AiStartParams): AiFailure | null;          // free guard: empty prompt, length, too-large, busy, unsupported, allow
  start(params: AiStartParams, onProgress?: (p: AiProgress & { elapsedMs: number }) => void): AiRunHandle;
  repalette(outcome: AiRunOutcome, palette: "document" | "keep"): Promise<AiRunOutcome>; // no network
  commit(outcome: AiRunOutcome, index: number, mode?: AiCommit | "frames"): AiCommitResult; // one undo step
  destroy(): void;                                         // aborts runs (remote DELETE), drops providers and keys
}

export function failureMessage(f: { code: string; message?: string; retryAfterMs?: number }, providerLabel: string, extra?: { model?: string; limit?: { width: number; height: number } }): string; // §10 text
```

`stop()` and `destroy()` reject `done` with code `cancelled`. A stale result (§6.3) rejects with `stale` and the §6.3 message. The runtime calls `options.onActivity` for start, result, error, cancel and commit.

## Workspace ↔ surface (UI stream, internal)

`src/ui/ai/ai-surface.ts` exports `createAiSurface(host: AiHost): AiSurface`, loaded by `import()` from `workspace.ts`. The UI stream defines `AiHost` (editor, viewport, root, notify, announce, dialog, popover helpers, options) the way `ControllerHost` is defined, and keeps the eager delta at or under about 0.5 KiB gzip.
