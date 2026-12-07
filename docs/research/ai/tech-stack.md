# AI image generation: technology stack

6 December 2026. This page answers one question from the owner: should Pixiful use the Vercel AI SDK, or a similar library, to call image models? It covers OpenAI, Google Gemini and PixelLab, which must all work in v1. Every call is BYOK: it uses the user's own key, or a host app supplies its own provider. Pixiful never runs a relay, proxy or backend. The page re-measures the claims on the "Let the host choose the AI provider" card, and some of them were wrong.

**Recommendation in one line:** don't ship the AI SDK runtime. Ship Pixiful's own small provider port. Built-in adapters for PixelLab, OpenAI and Gemini load lazily, cost about 1–1.5 KiB gzip each, and call `fetch` directly. Pixiful also provides a zero-byte structural bridge that accepts any AI SDK `ImageModel` object a host passes in. So hosts that already use the AI SDK can plug in any of its image models, and Pixiful still bundles none of it.

## 1. Bundle measurements

### Method

- Scratch project: `C:\Users\shilo\AppData\Local\Temp\claude\s\927977167862\scratchpad\stack\`, outside the repo.
- Versions installed on 6 December 2026: `ai@7.1.1`, `@ai-sdk/provider@4.0.40`, `@ai-sdk/provider-utils@5.0.88`, `@ai-sdk/openai@4.0.130`, `@ai-sdk/google@4.0.133`, `@ai-sdk/fal@3.0.91`, `@ai-sdk/replicate@3.0.91`, `@ai-sdk/openai-compatible@3.0.100`, `zod@4.6.7` (peer dependency), `@tanstack/ai@1.11.0` and `@tanstack/ai-openai@1.2.1`.
- Each entry file imports only what it needs, for example `generateImage` plus one provider factory.
- Bundlers:
  - **Rolldown**, the bundler inside Pixiful's Vite 8, run from the repo's `node_modules`. This is the number that matters for Pixiful.
  - **esbuild 0.28** as a second opinion. Both used `minify`, `platform: 'browser'` and ESM output.
- Gzip: Node `gzipSync` at level 9, the same settings as `scripts/size-check.mjs`.
- Scripts: `measure-rolldown.mjs`, `measure.mjs`, `measure-split.mjs` and `measure-proto.mjs` in the scratch folder.

### Results

| Entry (what is imported) | Rolldown gzip | esbuild gzip | Notes |
|---|---:|---:|---|
| `generateImage` + `@ai-sdk/openai` | **136.1 KiB** | 207.1 KiB | Rolldown tree-shakes zod far better than esbuild |
| `generateImage` + `@ai-sdk/google` | 128.2 KiB | 199.2 KiB | |
| `generateImage` + OpenAI + Google | **181.5 KiB** | 254.5 KiB | The v1 core set |
| `generateImage` alone, with the model passed in by the host | 73.1 KiB | 80.4 KiB | Still pulls in `@ai-sdk/gateway`, zod and provider-utils |
| `@ai-sdk/openai` alone, calling `doGenerate` with no `ai` | 105.2 KiB | 172.4 KiB | |
| `@ai-sdk/google` alone | 93.0 KiB | 160.2 KiB | |
| OpenAI + Google providers, no `ai` | 150.5 KiB | 219.6 KiB | |
| `@ai-sdk/openai-compatible` alone | 50.3 KiB | 116.4 KiB | |
| `@ai-sdk/fal` / `@ai-sdk/replicate` alone | 45.0 / 41.5 KiB | 111.4 / 108.3 KiB | |
| TanStack AI `generateImage` + `@tanstack/ai-openai` | 106.6 KiB | 110.2 KiB | Wraps the official `openai` SDK (433 KiB minified) |
| `import type { ImageModelV4 } from '@ai-sdk/provider'` | **0.2 KiB** | 0.2 KiB | Types are erased: only the caller's own code remains |
| Raw `fetch` to OpenAI images | 0.4 KiB | 0.4 KiB | |
| **Prototype Pixiful adapters** (below): OpenAI / Gemini / PixelLab chunk + shared util | **0.76 / 0.76 / 0.98 + 0.46 KiB** | – | Registry chunk 0.62 KiB |

**Lazy-chunk cost on first AI use.** This is Rolldown with real code splitting. Each provider is a dynamic import and they share the SDK core.

| Lazy chunk | gzip |
|---|---:|
| Shared AI SDK core (`ai`, gateway, zod, provider-utils) | 79.7 KiB |
| Shared extraction helper | 8.1 KiB |
| OpenAI provider chunk | 51.2 KiB |
| Google provider chunk | 46.3 KiB |
| **First OpenAI generation** | **≈139 KiB** |
| **First Gemini generation** | **≈134 KiB** |
| **Both providers** | **≈185 KiB** |
| **Pixiful's own adapters for the same first generation** | **≈1.2–1.5 KiB** |

So the card was roughly right about the size ("119–142 KiB"), but for the wrong reason. Lazy loading keeps the SDK outside the 84 KiB first-interaction budget, so the budget is not the issue. The issue is that the first AI request downloads about 100 times more code than it needs. On the budget's 10 Mbit/s reference link, 139 KiB adds about 115 ms of transfer plus parse time. That cost is noticeable but not fatal. The stronger arguments against the SDK are the fit, the churn and the dependency rules, below.

## 2. The Vercel AI SDK, re-evaluated

### What it offers now (v7)

- **Spec.** `@ai-sdk/provider` exports `ImageModelV4` (v7, June 2026), `ImageModelV3` (v6, December 2025) and `ImageModelV2` (v5, July 2025).
  - The call options are: `prompt`, `n`, `size: "WxH"`, `aspectRatio: "W:H"`, `seed`, `files[]` (the edit sources), `mask`, `providerOptions` (per-provider passthrough), `abortSignal` and `headers`.
  - V4 adds `supportsFileInputs` and `supportsMaskInputs` capability flags.
  - Results are `images: (base64 | Uint8Array)[]`, plus `warnings`, `providerMetadata`, `response.modelId` and an optional `usage`.
  - Source: [`ai-sdk.dev/docs/ai-sdk-core/image-generation`](https://ai-sdk.dev/docs/ai-sdk-core/image-generation), and `node_modules/@ai-sdk/provider/dist/index.d.ts` (ImageModelV4 around line 998).
- **Version churn.** Each major `ai` release, roughly every six months, brings a new image spec version: 4.0 on 18 November 2024, 5.0 on 31 July 2025, 6.0 on 22 December 2025 and 7.0 on 25 June 2026 (npm `time`). `ai@7` still accepts V2 and V3 models through a Proxy shim, `resolveImageModel` → `asImageModelV4`. npm lists 1,696 published versions of `ai`.
- **OpenAI** (`@ai-sdk/openai`).
  - Routes to `/images/edits` when `files` are present and sends `mask` as a multipart blob.
  - Passes `quality`, `background` (including `transparent`) and `output_format` through `providerOptions.openai`.
  - `n` is batched against `maxImagesPerCall`, which is 10 for `gpt-image-*`.
  - The built-in model table lists `gpt-image-1`, `-1-mini`, `-1.5`, `-2`, `-2.5-*` and `-2.6-*`, all with `maskInput: true`.
- **Google** (`@ai-sdk/google`).
  - Gemini image models (`gemini-2.5-flash-image`, `gemini-3.1-flash-image-preview`, `gemini-3-pro-image-preview`) support `files` (editing by reference image).
  - They **throw on `mask`** ("Gemini image models do not support mask-based image editing").
  - They ignore `size` with a warning and accept only `aspectRatio` and `imageConfig.imageSize`.
  - **Imagen support was removed**, which the provider attributes to Google shutting down that API. The CHANGELOG says "drop support for Imagen models … following API shutdown".
- **Browser readiness.**
  - Neither provider has a `dangerouslyAllowBrowser` gate.
  - The key is passed as `apiKey`, and `loadApiKey` only falls back to `process.env` when no key is given.
  - Requests use global `fetch` and `FormData`. Node-only code paths are guarded.
  - The providers add a `user-agent` header suffix, so Firefox sends `user-agent` in the preflight. All three core endpoints allow it (tested below).
  - Auth headers are `Authorization: Bearer` for OpenAI and `x-goog-api-key` for Google.
  - **Verdict: it runs in a browser with a user key.**
- **Provider ecosystem.** Official image-capable providers measured here include fal, Replicate and OpenAI-compatible; the AI SDK provider list has more. The community `@openrouter/ai-sdk-provider` exists.
  - **There is no PixelLab or Retro Diffusion AI SDK provider** on npm. PixelLab has its own JS client (`@pixellab-code/pixellab`) and MCP servers.
- **Behavior Pixiful would inherit.**
  - Default `maxRetries: 2`, so a paid generation can be retried automatically.
  - Parallel batching for `n`.
  - The Vercel AI Gateway client (`@ai-sdk/gateway`, about 90 KiB minified) is always bundled with `generateImage`, because a string model ID resolves to the gateway.

### Re-weighing the three options for the core set (OpenAI + Gemini + PixelLab)

| | A. AI SDK runtime in a lazy chunk, plus a custom PixelLab `ImageModelV4` | B. Own port + own fetch adapters | C. Own port + zero-byte AI SDK bridge (B plus the bridge) |
|---|---|---|---|
| First-use download | ≈139 KiB (OpenAI) / ≈134 KiB (Gemini) / ≈185 KiB both | ≈1.2–1.5 KiB | Same as B. A host using the bridge pays for its own SDK. |
| Runtime dependencies | `ai`, `@ai-sdk/*`, `zod`, `@ai-sdk/gateway`, `@vercel/oidc`, `eventsource-parser`, `@workflow/serde`. This breaks "no runtime dependencies" and the license audit. | None | None (types are mirrored, not imported) |
| OpenAI mask edit, transparent background, quality, n | Yes, via `providerOptions.openai` | Yes, about 20 lines | Yes |
| Gemini edit with a reference image | Yes. Masks are refused, as with B. | Yes | Yes |
| PixelLab | Custom model needed anyway. The spec has no progress, palette, cost or job concepts, so they all go into `providerOptions` and `providerMetadata` side channels. | Native: palette, `no_background`, exact size, job polling, progress, `/balance` and cost | Native |
| Exact pixel size | `size: "WxH"` is passed as given. Gemini ignores it with a warning. | The adapter normalizes to the nearest supported size; core then crops, scales and quantizes. | Same |
| Progress for async jobs | Not in the spec | `onProgress` | `onProgress` (bridged models report none) |
| Cancellation | `abortSignal` | `AbortSignal` | Both |
| Spec churn | New spec version every major, about every six months | Pixiful owns it | The bridge mirrors about 20 lines. V2, V3 and V4 all typecheck today (below). |
| "Any provider" for hosts | Host passes any AI SDK model | Host implements `AiProvider` | Both: `AiProvider`, or any AI SDK model through `fromAiSdkImageModel` |
| Key custody | The same in every option: the key stays in the page, in memory or in `sessionStorage` if the user chooses. | | |

**Conclusion:** option C. The AI SDK only does the easy 10 % for Pixiful, which is building a JSON or multipart body and decoding base64.

- It does not do Pixiful's hard parts: exact sizes, palettes, transparency, masks in each provider's convention, polling, progress and cost.
- It cannot do the provider Pixiful most wants, PixelLab, without a custom adapter anyway.
- It costs about 100 times the bytes and adds seven transitive runtime packages to a project whose identity is zero dependencies.

Adopting its **interface** structurally keeps the one real benefit, interoperability with hosts that already use it, at zero cost.

**When to revisit:**

- Pixiful needs more than about six first-party adapters.
- Text and tool-calling LLM features arrive, where the SDK's value (streaming, tool loops, structured output) is far larger.
- The SDK ships a split `ai/image` entry without the gateway and zod.

### TanStack AI

[`@tanstack/ai`](https://www.npmjs.com/package/@tanstack/ai) 1.11 exists. It has `generateImage` plus OpenAI and Gemini image adapters, and even an `openaiByok` helper. The OpenAI adapter wraps the official `openai` SDK (`dangerouslyAllowBrowser`) and measures **106.6 KiB gzip**. It has no PixelLab adapter. It is rejected for the same reasons as the AI SDK, and it has a smaller ecosystem.

## 3. Can each provider be called directly from the browser?

### Method

1. A `curl` preflight (`OPTIONS`) from `Origin: https://pixiful.app` and from `Origin: http://localhost:5173`. It requests `POST` and each provider's real auth header. For OpenAI, Gemini and PixelLab, it also adds `user-agent`, which the AI SDK sends.
2. A `curl` `POST` with a deliberately invalid key, to see whether *error* responses carry `Access-Control-Allow-Origin`.
3. **A real browser:** `fetch()` run in the page at `https://pixiful.app` in the Claude browser pane (Chromium 156) with invalid keys. "Readable" means the browser let the page read the provider's JSON error, which proves CORS passes end to end.

No real keys were used. Script: `scratchpad\cors.sh`.

| Endpoint | Auth header | Preflight (pixiful.app / localhost) | Invalid-key error in a real browser | Direct BYOK from the browser? |
|---|---|---|---|---|
| OpenAI `POST /v1/images/generations` | `Authorization: Bearer` | 200, `ACAO: *`, echoes the requested headers | **`TypeError: Failed to fetch`**: the 401 has no ACAO | **Yes, with a caveat.** Preflight passes. Successful responses are not tested here because there was no key. Invalid-key errors arrive as an opaque network error, so the UI must say "check your key". |
| OpenAI `POST /v1/images/edits` (multipart, mask) | `Authorization: Bearer` | 200 / 200 | Same opaque 401 | Same caveat |
| OpenAI `POST /v1/responses` (image tool) | `Authorization: Bearer` | 200 / 200 | Same opaque 401 | Same caveat |
| OpenAI `GET /v1/models` (key check) | `Authorization: Bearer` | – | **401 readable** | **Use it to validate a key before the first generation** |
| Gemini `POST /v1beta/models/gemini-2.5-flash-image:generateContent` | `x-goog-api-key` | 200, reflects the origin | **400 readable** ("API key not valid") | **Yes** |
| Imagen `…:predict` | `x-goog-api-key` | 200 / 200 | 400 readable | CORS passes, but Imagen is shut down (see §2) |
| PixelLab `POST /v2/create-image-pixflux` (and v1) | `Authorization: Bearer` | 200, reflects the origin | **401 readable** | **Yes**, including job polling |
| Retro Diffusion `POST /v1/inferences` | `X-RD-Token` | **400 "Disallowed CORS origin" for pixiful.app**; 200 for localhost | Failed to fetch | **No, until Retro Diffusion adds `https://pixiful.app` to its allowlist.** Their server has an origin allowlist, so this is a one-email fix. |
| OpenRouter `POST /api/v1/chat/completions` (image output) | `Authorization: Bearer` | 204, `*` | 401 readable | Yes |
| fal `queue.fal.run` / `fal.run` | `Authorization: Key` | 200, reflects the origin | 401 readable | Yes, technically (fal recommends a server proxy for its client; not re-checked here). |
| Replicate `POST /v1/predictions` | `Authorization: Bearer` | 200 but **no ACAO** | Failed to fetch | **No.** It needs a proxy. |
| Together `POST /v1/images/generations` | `Authorization: Bearer` | 200, `*` | 401 has ACAO (curl) | Yes |
| Hugging Face router (`hf-inference`) | `Authorization: Bearer` | 200, `*` | 401 has ACAO (curl) | Yes |
| Stability `POST /v2beta/stable-image/generate/core` | `Authorization: Bearer` | 204, `*` | 400 has ACAO (curl) | Yes |
| xAI `POST /v1/images/generations` | `Authorization: Bearer` | 200, `*` | 400 has ACAO (curl) | Yes |
| Black Forest Labs `api.bfl.ai` | `x-key` | 400 "Disallowed CORS origin" for both origins | – | No |
| Cloudflare Workers AI REST | `Authorization: Bearer` | 405, no ACAO | – | No |

### The definitive answer for the v1 core set

- **Gemini and PixelLab: yes.** They are verified end to end in a real browser on `https://pixiful.app`, and the preflight also passes for `http://localhost`.
  - Use the `x-goog-api-key` header, not `?key=`, so the key stays out of URLs and logs.
- **OpenAI: yes for preflight on all three endpoints (`/images/generations`, `/images/edits`, `/responses`), from both origins.**
  - The success path cannot be observed without a key. Error responses for a bad key carry no CORS header, so a browser reports `TypeError: Failed to fetch` instead of 401.
  - The evidence that the success path works is OpenAI's own behavior. When browser CORS broke on `/responses` and `/images/edits` in January 2026, staff called it a bug and rolled out a fix the same day ([community thread](https://community.openai.com/t/has-the-cors-policy-changed-responses-api/1372791)). The same happened for `/chat/completions` in October 2025 ([thread](https://community.openai.com/t/chat-completions-api-endpoint-down-blocked-any-web-browser-request/1362527)). The official SDK also supports browsers behind `dangerouslyAllowBrowser`.
  - There is no contractual guarantee, and regressions have happened twice. So the adapter should:
    1. validate the key with `GET /v1/models`, whose 401 is readable;
    2. map `TypeError` from the POST to "OpenAI refused the request; check the key, or the service may be blocking browsers";
    3. include a 60-second keyed smoke test in the release checklist.
  - **Needs key:** one real call with the owner's key, from the pixiful.app console, to close the success-path question:

```js
const k = prompt('OpenAI key'); // run in DevTools on https://pixiful.app
const r = await fetch('https://api.openai.com/v1/images/generations', { method: 'POST', headers: { authorization: `Bearer ${k}`, 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gpt-image-1-mini', prompt: 'a 32x32 pixel art apple', size: '1024x1024', quality: 'low', background: 'transparent' }) });
console.log(r.status, r.headers.get('access-control-allow-origin'), (await r.json()).data?.[0]?.b64_json?.length);
```

The card's matrix said "OpenAI no, Gemini disputed, PixelLab untested". All three are now **browser-callable without a relay**. The "OpenAI last because it needs a relay" ordering no longer holds.

### What each core provider can do

| | OpenAI `gpt-image-*` | Gemini image ("Nano Banana") | PixelLab v2 |
|---|---|---|---|
| Generate | Yes, `n` ≤ 10 | Yes, 1 per call | Yes |
| Edit with a reference image | `/images/edits`, multiple `image[]` | Image parts in `contents` | `init_image`, `style_image` |
| Mask inpaint | Yes. The mask is a PNG where alpha 0 marks the area to repaint. | **No**. It edits by prompt only. | Yes, `/inpaint` and `/inpaint-image-pro-flash`. White in the mask marks the area to repaint, at 16–200 px. |
| Exact pixel size | No. Only 1024², 1536×1024 and 1024×1536, so downscale and quantize. | No. Aspect ratio plus a 1K/2K/4K size; downscale. | **Yes**. Pixflux takes 16–400 px; Pro Flash has fixed native sizes from 16 to 128. |
| Transparency | `background: "transparent"` | No, so key the background out locally | `no_background` |
| Palette | Prompt only | Prompt only | **`color_image` or `target_palette`** |
| Sync or async | Sync, often 10–60 s | Sync | Pixflux and Bitforge are sync; Pro Flash returns `background_job_id` and is polled at `GET /background-jobs/{id}`, cancelled with `DELETE` |
| Cost signal | Token `usage` | `usageMetadata` | `usage.usd` in the response, plus `GET /balance` and `/pro-flash/cost` |

Sources: the [OpenAI Images API](https://platform.openai.com/docs/api-reference/images), the [Gemini image generation guide](https://ai.google.dev/gemini-api/docs/image-generation), the [PixelLab v2 llms.txt](https://api.pixellab.ai/v2/llms.txt), the [PixelLab OpenAPI spec](https://api.pixellab.ai/v2/openapi.json) (149 paths; `ImageSize`, `Base64Image` and `ProFlashImageResponse` schemas), and the provider source code in `node_modules/@ai-sdk/openai` and `@ai-sdk/google`.

## 4. MCP and agents

- **WebMCP (`navigator.modelContext`).** Chrome approved an origin trial for M149–M156, with shipping estimated at M157 ([blink-dev Intent to Experiment](https://groups.google.com/a/chromium.org/g/blink-dev/c/gmYffo5WOE8)). The API was `undefined` in the Chromium 156 used here without the trial token. It is promising, because Pixiful's host-controller verbs (read cel, write pixels, select, add layer) map cleanly to tools. But it is experimental and Chromium-only.
  - **Recommendation:** don't build it now. Keep the controller's methods serializable (plain data in and out, refusals as codes), so that a later `registerTool` wrapper of about 2 KiB, or a host's own MCP server, can expose them.
- **PixelDoll already has an MCP server** (`pixeldoll_*` tools). Agent control of Pixiful should therefore come through the host first. The host's MCP tools call the controller, which matches "a guest in someone else's app".
- **Exposing Pixiful as tools is complementary, not an alternative.** An LLM agent still needs an image model to make pixels. The provider port is needed either way.

## 5. Recommended architecture

1. **The port lives in core, as types only.** No vendor names appear in core.
2. **Built-in adapters** for PixelLab, OpenAI and Gemini. Each is one file of about 50–150 lines with no dependencies, loaded by `import()` when the user picks that provider. Together they measure about 3 KiB gzip.
3. **`fromAiSdkImageModel(model)`** is a structural bridge of about 0.3 KiB with no import from the SDK. A host writes `controller.ai.addProvider(fromAiSdkImageModel(openai.image('gpt-image-1')))`, and any AI SDK image provider (official or community) works, with the SDK in the host's own bundle.
4. **Host providers are equals.** PixelDoll can register a provider (`auth: 'host'`) that uses the PixelLab key it already saved in the browser, through Pixiful's adapter or its own client, with its own sign-in, activity log and cost records. No server is needed, and the editor shows no key dialog.
5. **Model lists are data,** returned from `listModels()`, and can be overridden by the host or a user's "custom model ID" field.
6. **Core owns normalization** and does it once, not per adapter:
   - snap to supported sizes, then downscale to the document size with nearest-neighbor or a box filter;
   - alpha keying when `transparent` is unsupported;
   - palette requantization with `medianCut`, or mapping to the document palette;
   - mask conversion: Pixiful stores a selection bitmap, and each adapter turns it into OpenAI alpha or PixelLab black and white;
   - commit as one undo step.
7. **Generic "OpenAI-compatible images" adapter.** This is the OpenAI adapter with `baseURL`, key and model ID fields. It should cover OpenAI-shaped image APIs such as Together and xAI (CORS verified above; request shapes not tested).

### Interface sketch

The prototype below typechecks under `tsc --strict`, and the claim that hosts can pass real AI SDK models was checked by compiling them against the bridge.

```ts
// src/ai/port.ts — types only, 0 bytes at runtime
export type AiOperation = 'generate' | 'edit' | 'inpaint';

export interface AiModelInfo {
  id: string;
  label: string;
  operations: readonly AiOperation[];
  sizes?: { min: number; max: number; step?: number } | readonly `${number}x${number}`[];
  aspectRatios?: readonly `${number}:${number}`[];
  transparent?: boolean;                    // native transparent output
  palette?: 'native' | 'hint' | 'none';     // does the model honor a palette?
  pixelNative?: boolean;                    // outputs a real pixel grid (no downscale)
  maxImages?: number;
  costHint?: string;                        // display text only, never a promise
}

export interface AiImage { bytes: Uint8Array; mediaType: string }

export interface AiRequest {
  operation: AiOperation;
  modelId: string;
  prompt: string;
  width: number; height: number;            // the document's target; the adapter snaps, core rescales
  n: number;
  seed?: number;
  transparent?: boolean;
  palette?: readonly number[];              // 0xRRGGBB
  image?: AiImage;                          // PNG of the target cel (edit/inpaint)
  mask?: AiImage;                           // PNG, white = repaint (adapters convert)
  options?: Record<string, unknown>;        // provider-specific passthrough (quality, style…)
}

export interface AiProgress { phase: 'queued' | 'running' | 'downloading'; fraction?: number; message?: string }

export interface AiResult {
  images: AiImage[];
  modelId: string;                          // the model that actually answered
  costUsd?: number;
  warnings?: string[];                      // e.g. "size ignored; used 1:1"
}

export interface AiCallContext {
  signal: AbortSignal;                      // Cancel button; adapters also cancel remote jobs
  onProgress?(p: AiProgress): void;
  fetch?: typeof fetch;                     // tests and hosts can inject
}

export interface AiProvider {
  readonly id: string;
  readonly label: string;
  readonly origin?: string;                 // shown before the first send ("Sends to api.openai.com")
  readonly auth: 'user-key' | 'host';
  listModels(signal?: AbortSignal): readonly AiModelInfo[] | Promise<readonly AiModelInfo[]>;
  run(req: AiRequest, ctx: AiCallContext): Promise<AiResult>;
  estimateCost?(req: AiRequest, signal?: AbortSignal): Promise<{ usd?: number; credits?: number } | undefined>;
  validateKey?(signal?: AbortSignal): Promise<boolean>;
}

/** A built-in adapter is a lazily imported factory. */
export type AiProviderFactory = (config: { apiKey: string; baseURL?: string }) => AiProvider;
export interface AiProviderEntry {
  id: string; label: string; origin: string;
  load(): Promise<{ default: AiProviderFactory }>;   // () => import('./providers/pixellab')
}
```

```ts
// src/ai/ai-sdk-bridge.ts — structural mirror of ImageModelV2/V3/V4; never imports 'ai'
type SdkFile = { type: 'file'; mediaType: string; data: string | Uint8Array } | { type: 'url'; url: string };
export interface AiSdkImageModelLike {
  readonly specificationVersion: 'v2' | 'v3' | 'v4';
  readonly provider: string;
  readonly modelId: string;
  readonly supportsFileInputs?: PromiseLike<boolean | undefined> | boolean;
  readonly supportsMaskInputs?: PromiseLike<boolean | undefined> | boolean;
  doGenerate(o: {
    prompt: string; n: number;
    size: `${number}x${number}` | undefined; aspectRatio: `${number}:${number}` | undefined;
    seed: number | undefined; files: SdkFile[] | undefined; mask: SdkFile | undefined;
    providerOptions: Record<string, Record<string, any>>;
    abortSignal?: AbortSignal; headers?: Record<string, string | undefined>;
  }): PromiseLike<{ images: string[] | Uint8Array[]; warnings: unknown[]; response: { modelId: string } }>;
}
export function fromAiSdkImageModel(model: AiSdkImageModelLike, info?: Partial<AiModelInfo>): AiProvider;
// Host: controller.ai.addProvider(fromAiSdkImageModel(createOpenAI({ apiKey }).image('gpt-image-1')));
// V2 models have no files/mask: the bridge reports operations ['generate'] for them.
```

**Verified with `tsc --strict`** (`scratchpad\stack\proto\check-host.ts`). These are all assignable to `AiSdkImageModelLike` without importing anything from the SDK into Pixiful:

- `createOpenAI().image('gpt-image-1')`;
- `createGoogleGenerativeAI().image('gemini-2.5-flash-image')`;
- `createFal().image('fal-ai/flux/dev')`;
- declared `ImageModelV3` and `ImageModelV2` values.

One finding from that check: the mirror must declare `prompt: string`, not `string | undefined`, or V2 models are rejected.

**Prototype adapters** are in `scratchpad\stack\proto\`: `openai.ts`, `gemini.ts`, `pixellab.ts` with Pro Flash job polling, abort-to-`DELETE`, palette and `no_background`, `util.ts` and `registry.ts`. Their measured lazy chunks are 0.76, 0.76 and 0.98 KiB gzip, plus a 0.46 KiB shared util.

### Guardrails, as on the card, with corrections

- An adapter is a protocol client only. No automatic retries, because paid calls should never be retried silently, unlike the AI SDK's default `maxRetries: 2`.
- Show the destination `origin` and require confirmation before the first send to each origin.
- Keep the key in memory, or in `sessionStorage` if the user opts in. Never put it in a URL. Use `x-goog-api-key`, not `?key=`.
- **Card correction:** OpenAI does not need a relay. Imagen is dropped from the AI SDK (reported API shutdown). The "Browser callable" row is now settled: Gemini yes, PixelLab yes, OpenAI yes (preflight verified; the success path needs one keyed test), Retro Diffusion only on localhost until it allowlists pixiful.app, Replicate and BFL no.

## Sources

- AI SDK: https://ai-sdk.dev/docs/ai-sdk-core/image-generation, https://ai-sdk.dev/providers/ai-sdk-providers/openai, https://ai-sdk.dev/providers/ai-sdk-providers/google-generative-ai, and https://github.com/vercel/ai (`packages/provider/src/image-model/v4`). npm release dates are from `npm view ai time`.
- TanStack AI: https://www.npmjs.com/package/@tanstack/ai, https://www.npmjs.com/package/@tanstack/ai-openai
- OpenAI: https://platform.openai.com/docs/api-reference/images, https://community.openai.com/t/has-the-cors-policy-changed-responses-api/1372791, https://community.openai.com/t/chat-completions-api-endpoint-down-blocked-any-web-browser-request/1362527, https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety
- Gemini: https://ai.google.dev/gemini-api/docs/image-generation, https://ai.google.dev/gemini-api/docs/api-key
- PixelLab: https://api.pixellab.ai/v2/llms.txt, https://api.pixellab.ai/v2/openapi.json
- Retro Diffusion: https://www.retrodiffusion.ai/ (API docs linked from there)
- fal: https://docs.fal.ai/model-apis/client (proxy guidance); Replicate: https://replicate.com/docs/reference/http
- WebMCP: https://groups.google.com/a/chromium.org/g/blink-dev/c/gmYffo5WOE8, https://github.com/webmachinelearning/webmcp
- Pixiful: `docs/performance/performance-budget.md`, `scripts/size-check.mjs`, `docs/architecture/host-controller.md`, `docs/design/design-principles.md` (principle 7: "no network", which AI opt-in must amend explicitly).
