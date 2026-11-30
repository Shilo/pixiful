# Test results

Latest full run: 2026-11-30, on `fix/pixeldoll-dogfood-00200d2` after the PixelDoll dogfood fixes (bounded transforms, short-host layout, one Undo rule, host Save control) the recheck of `3539fb3` (Escape inside a host dialog; standalone recovery after New) and the recheck of `943de09` (the ResizeObserver loop). Earlier records: (which also carries host-controller review rounds 1 and 2 and the hidden source maps; see [host-controller.md](../architecture/host-controller.md)). Iteration 6 records: ([decisions](../iterations/iteration-6/decisions.md), [engineering](../iterations/iteration-6/engineering.md), [review](../iterations/iteration-6/review.md)). Environment: Windows 11, Node 25, and Playwright with Chromium, Firefox and WebKit. One command ran everything in the table: `npm run test:all` (with `PE_TEST_PORT_BASE=4417`, so the run could not meet another checkout's test server).

| Layer | Command | Result |
|---|---|---|
| Typecheck (strict) | `npm run typecheck` | clean |
| Unit (Vitest) | `npm test` | 146 passed (10 files) |
| Build (library and app) | `npm run build` | ok |
| Size budget | `npm run size` | Loader 2.91 KiB of 3 KiB. Editor chunk 59.45 KiB of 60 KiB. First interaction 79.33 KiB of 80 KiB (soft targets). GIF encoder not in the initial graph. |
| End-to-end, 3 engines, including axe | `npm run test:e2e` | 322 passed, 26 skipped |
| Device matrix (profiles × base, panels and rotation × 3 engines) | `npm run test:devices` | 261 passed, 36 skipped, **retries: 0** |
| Clean-install integration | `npm run test:integration` | 21 passed, plus the Node import check of the root and `/core` entries and a check that no packaged file carries a `sourceMappingURL` comment. |

New in iteration 6: `test/e2e/iteration6.spec.ts` (21 tests per engine; 2 are Chromium-only) and `test/unit/iteration6.test.ts` (20 tests). Thirteen of the unit tests fail on the engine as it was before the iteration; they are the regression tests for the bug hunt.

Tests that encoded a decision this iteration changed, and were updated:
- `editor.spec.ts`: the zoom readout is a multiplier ("20×", was "2000%"); the canvas size is read from the Document menu; the shortcuts dialog is "Shortcuts and gestures"; the oval shape is "Oval".
- `review-r3.spec.ts`: the New dialog is "New drawing".
- `a11y.spec.ts`: Fit is not a Tab stop on a fitted first screen (it appears after a zoom); the View button is checked instead.
- `screens.spec.ts`: the README screenshot duplicates frames so the sample sprite is visible.

One Firefox test (`iteration3.spec.ts`, "an over-budget frame duplication is refused with a message") failed once in an earlier run of this iteration while a second browser session was running on the same machine. It allocates about 512 MiB. It passed 4 of 4 when repeated and passed in the final run.

Skipped tests:
- **End-to-end:** checks that run in one engine only, such as axe, and the Chromium-only multi-touch tests, which are driven through CDP.
- **Device matrix:** rotation on square hosts, and touch-only steps on Firefox.

The clean-install run covers these consumers:
- vanilla JS;
- TypeScript;
- React;
- the host-controller example (bundled TypeScript with `checkJs`);
- a static page;
- the same host logic as a no-build page with an import map.

## PixelDoll dogfood fixes

`test/unit/pixeldoll-fixes.test.ts` and `test/e2e/pixeldoll-fixes.spec.ts` (three engines) cover the four regressions from PixelDoll's dogfood of `00200d2`. The compact-embed cases check every visible control as a real click target, the artwork at least 95% clear of controls, and no group outside the editor, at 425 × 142, 273 × 221, 320 × 240, 280 × 280 and 665 × 420, cold and after live resizes.

**ResizeObserver loop (PixelDoll's recheck of `943de09`).** Chromium and Firefox report "ResizeObserver loop completed with undelivered notifications" only as a window `error` event: no console message and no Playwright page error. The earlier compact tests listened to the console, so they could not see it. The tests now collect the window event. The new case puts the editor in a modal `<dialog>` sized from the window, resizes the window 1440×900 → 844×390 → 320×568 → 1440×900 → 844×390, and presses the host Save twice at each size (Saving…, an aborted write, a retry, Saved). On `943de09` it reported the error four times in Chromium and four in Firefox, matching PixelDoll's count; WebKit reported none. With the fix it reports none in any engine. In the full run before the final one, one WebKit test (`iteration6.spec.ts`, "the browser tab names the drawing") failed when the browser closed during a click; it passed 10 of 10 when repeated, and the final end-to-end run passed in full.

## Host controller coverage

| File | Covers |
|---|---|
| `test/unit/host-probe.test.ts` | The feasibility probe: source and display, Move of offset parts, and one timeline across tools. |
| `test/unit/host-controller.test.ts` | Review-round regressions (see host-controller.md §6), revision identity, save and acknowledgement ordering, policy at every boundary, command validation, transactions, session load validation, listener isolation and disposal. |
| `test/e2e/host.spec.ts` | The example in a real browser: display parity through one transform; guide drag, inert empty taps and Escape; overlapping guides at zoom; playback cursor and tap-to-pause; reference visit and return; one Undo timeline; refusals from keyboard, drop and element methods; save during an edit; reconnect; blur and tool-switch cancellation; second-finger takeover. |
| `test/integration/hosts.spec.ts` | The host example from the packed tarball, both bundled and with no build step. |

The performance suite (`npx playwright test --config test/perf/playwright.config.ts`) runs separately. Its latest numbers are in `docs/performance/results-*.json`. In iteration 6 it was re-run in Chromium only (4 passed) after the drawing path changed; the Firefox and WebKit numbers are from the earlier run.

For what these runs do not cover (real Safari, real pens, real screen readers), see [known issues](../project/known-issues.md).
