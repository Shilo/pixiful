# Testing strategy

Four layers, each run against real code paths; nothing is mocked except time in a few unit tests.

| Layer | Tool | Command | What it proves |
|---|---|---|---|
| Unit | Vitest (Node) | `npm test` | Raster algorithms, document/history semantics, project round-trip, GIF bytes (decoded by an independent reference decoder), selection, editor tool behaviour. |
| End-to-end | Playwright, Chromium + Firefox + WebKit | `npm run test:e2e` | The production build of the standalone app served under a GitHub-Pages-style sub-path (`/pixel-editor/`), driven with real mouse and keyboard: drawing, undo/redo, tools and temporary tools, shapes, selection/move, layers, frames and GIF, export download, project round-trip, autosave restore, zoom, locked layers, shortcuts sheet. Pixel assertions read the flattened image through the public `exportImage()` API. |
| Integration (clean install) | `scripts/integration.mjs` + Playwright | `npm run test:integration` | `npm pack` → fresh temp dir → install the tarball into vanilla JS, TypeScript (strict, `skipLibCheck: false`), React 19 and a no-build static page → each app's own production build → browser tests under sub-paths: lazy loading, `editImage` resolve/cancel, host-owned persistence across reload, React StrictMode, declarative `save` event, style isolation. |
| Performance | Playwright | `npx playwright test --config test/perf/playwright.config.ts` | Startup, script bytes, compositor and fill timings, GIF encode, project size, frame intervals while stroking a 1024²×8 document, long-session history memory. Results in `docs/performance/results-<browser>.json`. |

Design review captures: `npx playwright test screens --project=chromium` writes `docs/testing/screenshots/`.

## Results (2026-11-22, Windows 11, Playwright 1.65 browsers: Chromium, Firefox, WebKit)

See [test-results.md](test-results.md) for the latest run log.

## Honest limits

- WebKit is Playwright's WebKit build on Windows, not Safari on macOS/iOS. Real Safari and iPad touch input have not been tested.
- Headless WebKit throttles `requestAnimationFrame`, so its stroke frame-interval numbers are not reported.
- Performance numbers are from one developer machine, not the reference hardware in the budget.
- No real-pen (pressure/tilt) hardware was available; pen input is treated as pointer input.
- Screen-reader behaviour was checked through the accessibility tree (roles, names, live region), not with NVDA/VoiceOver sessions.
