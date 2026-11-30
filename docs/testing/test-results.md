# Test results

Latest full run: 2026-11-30, after review rounds 1 and 2 and the PixelDoll Studio dogfood packaging fix of the host controller and viewport extension API ([host-controller.md](../architecture/host-controller.md)). Environment: Windows 11, Node 25, and Playwright with Chromium, Firefox and WebKit.

| Layer | Command | Result |
|---|---|---|
| Typecheck (strict) | `npm run typecheck` | clean |
| Unit (Vitest) | `npm test` | 113 passed (8 files) |
| Build (library and app) | `npm run build` | ok |
| Size budget | `npm run size` | Loader 2.90 KiB of 3 KiB. Editor chunk 51.67 KiB of 60 KiB. First interaction 71.46 KiB of 80 KiB. GIF encoder not in the initial graph. |
| End-to-end, 3 engines, including axe | `npm run test:e2e` | 187 passed, 20 skipped |
| Device matrix (profiles × base, panels and rotation × 3 engines) | `npm run test:devices` | 261 passed, 36 skipped, **retries: 0** |
| Clean-install integration | `npm run test:integration` | 21 passed, plus the Node import check of the root and `/core` entries and a check that no packaged file carries a `sourceMappingURL` comment. |

Skipped tests:
- **End-to-end:** checks that run in one engine only, such as axe, and the two Chromium-only multi-touch tests, which are driven through CDP.
- **Device matrix:** rotation on square hosts, and touch-only steps on Firefox.

The clean-install run covers these consumers:
- vanilla JS;
- TypeScript;
- React;
- the host-controller example (bundled TypeScript with `checkJs`);
- a static page;
- the same host logic as a no-build page with an import map.

## Host controller coverage

| File | Covers |
|---|---|
| `test/unit/host-probe.test.ts` | The feasibility probe: source and display, Move of offset parts, and one timeline across tools. |
| `test/unit/host-controller.test.ts` | Review-round regressions (see host-controller.md §6), revision identity, save and acknowledgement ordering, policy at every boundary, command validation, transactions, session load validation, listener isolation and disposal. |
| `test/e2e/host.spec.ts` | The example in a real browser: display parity through one transform; guide drag, inert empty taps and Escape; overlapping guides at zoom; playback cursor and tap-to-pause; reference visit and return; one Undo timeline; refusals from keyboard, drop and element methods; save during an edit; reconnect; blur and tool-switch cancellation; second-finger takeover. |
| `test/integration/hosts.spec.ts` | The host example from the packed tarball, both bundled and with no build step. |

The performance suite (`npx playwright test --config test/perf/playwright.config.ts`) runs separately. Its latest numbers are in `docs/performance/results-*.json`; it was not re-run for this change.

For what these runs do not cover (real Safari, real pens, real screen readers), see [known issues](../project/known-issues.md).
