# Test results

Latest full run: 2026-11-22, end of iteration 5 (final). Windows 11, Node 25, Playwright browsers Chromium, Firefox and WebKit. Command: `npm run test:all`, exit code 0.

| Layer | Command | Result |
|---|---|---|
| Typecheck (strict) | `npm run typecheck` | clean |
| Unit (Vitest) | `npm test` | 72 passed (6 files) |
| Build (library and app) | `npm run build` | ok |
| End-to-end, 3 engines, includes axe | `npm run test:e2e` | 128 passed, 16 skipped (single-engine checks such as axe run once) |
| Device matrix: profiles × base, panels and rotation × 3 engines | `npm run test:devices` | 261 passed, 36 skipped (rotation on square hosts, touch-only steps on Firefox), **retries: 0** |
| Clean-install integration (vanilla JS, TypeScript, React, static page) | `npm run test:integration` | 15 passed |

The performance suite (`npx playwright test --config test/perf/playwright.config.ts`) runs separately; its latest numbers are in `docs/performance/results-*.json`.

Iteration 5 regression tests live in `test/e2e/iteration5.spec.ts`. They cover:

- state and setters before the editor is ready;
- the paste preview staying out of projects;
- export presets and the Custom scale limit;
- `name` repaint, adopted styles and `chrome="minimal"`;
- blank versus duplicated frames;
- layer opacity from the menu;
- loading under a strict CSP with no `unsafe-inline`.

For what these runs do not cover (real Safari, real pens, real screen readers), see [known issues](../project/known-issues.md).
