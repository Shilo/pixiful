# Testing strategy

Four layers, each run against real code paths; nothing is mocked except time in a few unit tests and, for AI, the providers' network responses.

| Layer | Tool | Command | What it proves |
|---|---|---|---|
| Unit | Vitest (Node) | `npm test` | Raster algorithms, document/history semantics, project round-trip, GIF bytes (decoded by an independent reference decoder), selection, editor tool behaviour. |
| End-to-end | Playwright, Chromium + Firefox + WebKit | `npm run test:e2e` | The production build of the standalone app served under a GitHub-Pages-style sub-path (`/pixiful/`), driven with real mouse and keyboard: drawing, undo/redo, tools and temporary tools, shapes, selection/move, layers, frames and GIF, export download, project round-trip, autosave restore, zoom, locked layers, shortcuts sheet. Pixel assertions read the flattened image through the public `exportImage()` API. |
| Integration (clean install) | `scripts/integration.mjs` + Playwright | `npm run test:integration` | `npm pack` → fresh temp dir → install the tarball into vanilla JS, TypeScript (strict, `skipLibCheck: false`), React 19 and a no-build static page → each app's own production build → browser tests under sub-paths: lazy loading, `editImage` resolve/cancel, host-owned persistence across reload, React StrictMode, declarative `save` event, style isolation. |
| Performance | Playwright | `npx playwright test --config test/perf/playwright.config.ts` | Startup, script bytes, compositor and fill timings, GIF encode, project size, frame intervals while stroking a 1024²×8 document, long-session history memory. Results in `docs/performance/results-<browser>.json`. |

Design review captures: `npx playwright test screens --project=chromium` writes `docs/testing/screenshots/`.

## AI providers

Every provider request in the automated suites is mocked, so they never reach the network or spend money. The plan behind these layers is [ai-providers.md §12](../architecture/ai-providers.md#12-testing-plan).

| Layer | Files | What it proves |
|---|---|---|
| Unit | `test/unit/ai-pixellab.test.ts`, `ai-openai.test.ts`, `ai-gemini.test.ts`, `ai-http.test.ts`, `ai-sdk.test.ts` | Each adapter with an injected `fetch` and a fake codec: endpoint choice per input, golden request bodies, result parsing, cost, the error table, job polling and cancellation, and that the key never appears in a URL, message, detail or warning. |
| Unit | `ai-runtime.test.ts`, `ai-normalize.test.ts`, `ai-commit.test.ts` | Guards before any paid call, timeouts and Stop, error classification, background keying, fitting, palette snap, mask clipping, one undo step per commit, policy refusals and stale results. |
| Types | `test/types/ai-sdk-bridge.ts` (`npm run typecheck`) | Local copies of the AI SDK `ImageModelV2`–`V4` shapes are assignable to the bridge's structural type. |
| End-to-end | `test/e2e/ai.spec.ts` with `ai-helpers.ts` (needs `npm run build:app`) | The Generate tool in the built app against routed PixelLab, OpenAI and Gemini responses, CORS preflights included: no AI without the option, key setup, the first-send notice, create, box edit, actions and frames, job queue and Stop, error messages, the compact layout, and that keys stay out of projects, exports and URLs. |
| Size | `npm run size` (needs `npm run build:lib`) | No AI module reaches the first-interaction graph, and no `dist/ai*.js` entry loads the editor. |
| Live (opt-in) | `test/live/pixellab.live.test.ts` via `npm run test:live` | Real PixelLab calls: the key check, a 32×32 create, a 32×32 inpaint and a rejected bad key. Never part of `npm test` or CI. |

**Running the live test safely.** It spends real credit (about $0.014 a run) on the key you supply, so run it only when you mean to.

It reads `PIXELLAB_API_KEY_AGENT_DEV` from the git-ignored repo-root `.env`, the same entry PixelDoll and pixellab-gallery use. A worktree without its own `.env` uses the main checkout's. The value is the literal key or exactly `${NAME}`, a reference to an inherited environment variable:

```sh
# .env
PIXELLAB_API_KEY_AGENT_DEV=${PIXELLAB_SECRET}
```

```sh
npm run test:live
```

- Without a `.env` or with an empty entry the suite is skipped. A malformed reference, or one naming a missing or blank variable, fails with a setup error that never shows the value. After changing a Windows environment variable, restart the terminal or editor.
- Never commit the key or `.env`, and never put the key in a script, a test title, a snapshot or a log.
- The test reads the key once and never prints it. On failure it reports only the error code and HTTP status.
- Node does not enforce CORS, so a passing live test does not prove that a provider accepts browser requests. The release checklist's keyed smoke test covers that ([releasing.md](../project/releasing.md#keyed-ai-smoke-test)).

## Results (2026-11-22, Windows 11, Playwright 1.65 browsers: Chromium, Firefox, WebKit)

See [test-results.md](test-results.md) for the latest run log.

## Honest limits

- WebKit is Playwright's WebKit build on Windows, not Safari on macOS/iOS. Real Safari and iPad touch input have not been tested.
- Headless WebKit throttles `requestAnimationFrame`, so its stroke frame-interval numbers are not reported.
- Performance numbers are from one developer machine, not the reference hardware in the budget.
- No real-pen (pressure/tilt) hardware was available; pen input is treated as pointer input.
- Screen-reader behaviour was checked through the accessibility tree (roles, names, live region), not with NVDA/VoiceOver sessions.
