# Performance budget

Proposed launch targets, 22 November 2026.

**The bundle sizes are soft targets** (owner decision, 30 November 2026): keep the editor lean within reason, but a feature worth its bytes may go over. `npm run size` reports every target and prints `OVER` with the excess when one is exceeded, without failing the build. Raise a target deliberately when it no longer fits, rather than working around it. `npm run size -- --strict` fails on any target. Keeping the GIF encoder out of the initial graph is always enforced. The [Node microbenchmarks](../research/technology-comparison.md#node-measurements) inform the history budget and fill workload. The browser and bundle targets still need production-build baselines.

**Raised 3 December 2026** from 60 KiB and 80 KiB, which were set before iterations 3 to 6 added layers, animation, the host controller's chrome and the export presets. The editor CSS is now minified at build (comments and whitespace only; `scripts/minify-css.mjs`), which saved 2.9 KiB. That left the editor chunk at 66.95 KiB and first interaction at 87.97 KiB. Loading the rare dialogs (Export, Shortcuts, New, Resize) on demand would save only about 4 KiB, about 3 ms at the reference connection, so they stay in the chunk. The new targets leave about 2 to 3 KiB of headroom, so further growth still shows as `OVER`.

**Tightened 3 December 2026** to 65 KiB and 84 KiB after a size review by two agents. Vite builds ES libraries with whitespace removal off (`codegen: false`), so the package shipped indented code and module comments; `vite.lib.config.ts` now turns codegen back on, with compress, mangle and `/* @__PURE__ */` annotations unchanged. That cut the editor chunk to 62.0 KiB and first interaction to 80.8 KiB (core.js 18.1 to 16.0 KiB, controller 9.1 to 8.2 KiB). Two dead CSS rules went too. Rejected as not worth the risk: native `#private` members (about 1.5 KiB, a large rewrite of the core classes), splitting the GIF codec out of `core.js` (0.35 to 2 KiB measured, fragile chunking and a fetch on first GIF export), lazy dialogs (about 3 KiB, a fetch on first open), icon path rounding (0.2 KiB, visible antialiasing changes) and further CSS work (under 0.15 KiB).

**Render backends, 6 December 2026** (owner: performance outranks bundle size). The WebGL 2 backend ([ADR-0009](../architecture/adr/0009-render-backends.md)) ships in the editor chunk, because it is created synchronously at mount so the first frame is already the exact GPU frame. Measured with `npm run size` on the same tree before and after: editor chunk 92.69 → 97.41 KiB (+4.72 KiB: about 3.9 KiB of backend and shader, the rest selection, the context budget, loss and visibility handling), first interaction 114.11 → 118.83 KiB. The 65 and 84 KiB targets were already exceeded before this change (the module split, the fast compositor and the host features since 3 December; see [07](../research/stack-refactor/07-challenge.md) §6), so they are **raised to 100 KiB and 122 KiB**: the measured sizes plus about 3 KiB of headroom, as in the previous raise, so further growth shows as `OVER` again. The review fixes that followed (screen-size demotion, back-off reservation, release of editors without size, reused lookup and onion uploads) took the editor chunk to 98.54 KiB and first interaction to 119.96 KiB, inside those targets. Lazy render backend chunks are reported on a line of their own by `npm run size`, so bytes moved behind an `import()` cannot hide. The WebGPU backend ([15](../research/stack-refactor/15-webgpu-backend.md)) is one: `chunks/webgpu-*.js`, 4.19 KiB gzip, loaded only when an editor wants WebGPU. Its selection, swap, loss and resume handling stays in the editor chunk (about 0.7 KiB): measured on the same tree with and without it, the editor chunk went from 98.99 to 99.68 KiB and first interaction from 121.84 to 122.53 KiB. The GIF, Aseprite and blend-mode rules are unchanged.

| Metric | Launch budget | Measurement and rationale |
| --- | ---: | --- |
| Loader entry | ≤3 KiB gzip | Sum the minified loader and its static JS imports. The loader covers registration and startup only. Measure the packaged ESM entry and the corresponding app code independently. |
| Editor chunk | ≤100 KiB gzip | Measure the main async editor JS file. All first-interaction editor JS, CSS and required assets reached after the loader must also fit within **122 KiB gzip** in aggregate, including shared chunks. Tool UI and document logic need room, and the aggregate gate prevents moving bytes between chunks to pass. The lazy GIF encoder module (`gif-encode`) stays outside the initial graph and makes zero startup requests. The GIF codec itself (`src/core/gif.ts`) is part of the public `core.js` entry, which the editor imports, so it does load up front; `npm run size` reports this. |
| Time to interactive | ≤1,500 ms p95 cold | Time from navigation start in the standalone app, or from an already-loaded host requesting mount, until a 256×256 document is displayed and accepts a pencil input. Use an empty browser cache, 10 Mbit/s down, 2 Mbit/s up and 80 ms round-trip latency. The 122 KiB editor payload takes about 100 ms to transfer at that rate before protocol overhead. The rest of the budget covers navigation, module round trips, parse, initialization and first presentation. |
| Stroke input to displayed pixel | ≤33.3 ms p95 at 60 Hz | Measure the first changed pixel for each isolated pencil stroke with an input source that timestamps the button press, plus a photodiode or high-speed camera on the target pixel. Two refresh intervals allow for input dispatch, processing and presentation. For daily CI, record event-to-canvas-submission as a separate diagnostic. |
| Full 256×256, eight-layer composite | ≤4 ms p95 per invalidated frame | Use eight visible, nonblank layers with a mix of opaque and translucent pixels. Time blending plus the 1× `ImageData` upload into the detached canvas. Force full invalidation even if dirty updates are available and measure presentation separately. Four milliseconds uses about a quarter of the 16.7 ms frame interval. |
| Undo and redo history | ≤32 MiB (33,554,432 bytes) of retained payload and ≤2,000 retained operations per editor | Count owned history pixel buffers and structural-command payload across both stacks, including retained deleted cels and counting shared buffers once. The entry ceiling also bounds per-command metadata. The 500 compact benchmark strokes held about 1.23 MiB. A full 1024×1024 before/after patch consumes 8 MiB, so four such pixel payloads alone could fill the cap. |

## Check the budgets

- Gzip each emitted resource independently with the same compressor and settings (Node `gzipSync`, level 9). Inspect the emitted static import graph and use a network trace to verify split points for both the Pages-subpath app and an installed package fixture. Count startup styles and shared assets in the editor aggregate when the editor needs them to become interactive.
- Use a plugged-in 60 Hz reference laptop with an Intel Core i5-8250U-class CPU, integrated graphics and 8 GiB RAM for stable Chrome and Firefox. Use an Apple Silicon Mac at 60 Hz for stable Safari. Record hardware, OS and browser versions and report results per browser and device. Use at least 30 cold starts, 100 isolated strokes and 300 recomposites after warmup. Confirm readiness with a successful scripted stroke, and use frame capture for startup presentation. Include a touch smoke test on iOS Safari.
- Assert the history cap after commit, undo, redo and branch creation. Evict whole operations from the oldest end on commit. If a single successful operation exceeds the entire cap, clear the history chain and expose that outcome through the editor state. Track peak in-flight capture separately from retained history.
- Run solid and comb fills in browser traces alongside large-cel, long-diagonal and dense animation edits. Use the same fixtures when deciding whether a worker or a renderer change improves latency.

## Time to interactive, measured

Measured 6 December 2026 with `bench/browser/scenarios/load-app-cold.mjs` and `load-mount-cold.mjs`. Conditions: Chromium 159 headless on a desktop i7-13700K, the reference connection emulated over CDP, gzip-compressed responses, an empty cache, and CPU throttling standing in for slower devices. These are not the reference-laptop measurements the budget calls for. Details and the before build are in [13-load-paths](../research/stack-refactor/13-load-paths.md).

| Path, 256² document | 1x median / p95 | 4x median / p95 | 6x median / p95 |
| --- | ---: | ---: | ---: |
| Standalone app, navigation to first pencil input | 350 / 379 ms | 506 / 629 ms | 626 / 799 ms |
| Embedded element, mount request to first pencil input | 448 / 465 ms | 604 / 687 ms | 761 / 962 ms |

Every case is inside the 1,500 ms p95 budget. Fetching the editor chunk and its imports in parallel (modulepreload in the app; parallel `import()` in the library) cut the medians by 13–21%.

## Sustained Move

Run `npm run test:e2e -- --config test/perf/playwright.config.ts -g 'sustained Move'` after building the package. The fixture dispatches 20 arrow keydowns in each direction at a target interval of 25 ms against 32 sparse 128 × 128 cels. It verifies exact pixels, silent group clamping, repeated timeline thumbnails, and a separate Undo step for each nudge.

| Chromium headless measurement | Previous | Compact Move |
| --- | ---: | ---: |
| Median right-arrow dispatch | 2.2 ms | 0.6 ms |
| Median left-arrow dispatch | 2.6 ms | 0.6 ms |
| 95th-percentile animation-frame interval | 33.3 ms | 16.7–16.8 ms |

The baseline was the `84e4dce` package. These intervals measure animation callbacks on one workstation. Device refresh rates, OS keyboard repeat, and input-to-displayed-pixel latency require separate measurement.
