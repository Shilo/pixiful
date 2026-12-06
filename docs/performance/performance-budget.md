# Performance budget

Proposed launch targets, 22 November 2026.

**The bundle sizes are soft targets** (owner decision, 30 November 2026): keep the editor lean within reason, but a feature worth its bytes may go over. `npm run size` reports every target and prints `OVER` with the excess when one is exceeded, without failing the build. Raise a target deliberately when it no longer fits, rather than working around it. `npm run size -- --strict` fails on any target. Keeping the GIF encoder out of the initial graph is always enforced. The [Node microbenchmarks](../research/technology-comparison.md#node-measurements) inform the history budget and fill workload. The browser and bundle targets still need production-build baselines.

**Raised 3 December 2026** from 60 KiB and 80 KiB, which were set before iterations 3 to 6 added layers, animation, the host controller's chrome and the export presets. The editor CSS is now minified at build (comments and whitespace only; `scripts/minify-css.mjs`), which saved 2.9 KiB. That left the editor chunk at 66.95 KiB and first interaction at 87.97 KiB. Loading the rare dialogs (Export, Shortcuts, New, Resize) on demand would save only about 4 KiB, about 3 ms at the reference connection, so they stay in the chunk. The new targets leave about 2 to 3 KiB of headroom, so further growth still shows as `OVER`.

**Tightened 3 December 2026** to 65 KiB and 84 KiB after a size review by two agents. Vite builds ES libraries with whitespace removal off (`codegen: false`), so the package shipped indented code and module comments; `vite.lib.config.ts` now turns codegen back on, with compress, mangle and `/* @__PURE__ */` annotations unchanged. That cut the editor chunk to 62.0 KiB and first interaction to 80.8 KiB (core.js 18.1 to 16.0 KiB, controller 9.1 to 8.2 KiB). Two dead CSS rules went too. Rejected as not worth the risk: native `#private` members (about 1.5 KiB, a large rewrite of the core classes), splitting the GIF codec out of `core.js` (0.35 to 2 KiB measured, fragile chunking and a fetch on first GIF export), lazy dialogs (about 3 KiB, a fetch on first open), icon path rounding (0.2 KiB, visible antialiasing changes) and further CSS work (under 0.15 KiB).

| Metric | Launch budget | Measurement and rationale |
| --- | ---: | --- |
| Loader entry | ≤3 KiB gzip | Sum the minified loader and its static JS imports. The loader covers registration and startup only. Measure the packaged ESM entry and the corresponding app code independently. |
| Editor chunk | ≤65 KiB gzip | Measure the main async editor JS file. All first-interaction editor JS, CSS and required assets reached after the loader must also fit within **84 KiB gzip** in aggregate, including shared chunks. Tool UI and document logic need room, and the aggregate gate prevents moving bytes between chunks to pass. The lazy GIF encoder module (`gif-encode`) stays outside the initial graph and makes zero startup requests. The GIF codec itself (`src/core/gif.ts`) is part of the public `core.js` entry, which the editor imports, so it does load up front; `npm run size` reports this. |
| Time to interactive | ≤1,500 ms p95 cold | Time from navigation start in the standalone app, or from an already-loaded host requesting mount, until a 256×256 document is displayed and accepts a pencil input. Use an empty browser cache, 10 Mbit/s down, 2 Mbit/s up and 80 ms round-trip latency. The 84 KiB editor payload takes about 69 ms to transfer at that rate before protocol overhead. The rest of the budget covers navigation, module round trips, parse, initialization and first presentation. |
| Stroke input to displayed pixel | ≤33.3 ms p95 at 60 Hz | Measure the first changed pixel for each isolated pencil stroke with an input source that timestamps the button press, plus a photodiode or high-speed camera on the target pixel. Two refresh intervals allow for input dispatch, processing and presentation. For daily CI, record event-to-canvas-submission as a separate diagnostic. |
| Full 256×256, eight-layer composite | ≤4 ms p95 per invalidated frame | Use eight visible, nonblank layers with a mix of opaque and translucent pixels. Time blending plus the 1× `ImageData` upload into the detached canvas. Force full invalidation even if dirty updates are available and measure presentation separately. Four milliseconds uses about a quarter of the 16.7 ms frame interval. |
| Undo and redo history | ≤32 MiB (33,554,432 bytes) of retained payload and ≤2,000 retained operations per editor | Count owned history pixel buffers and structural-command payload across both stacks, including retained deleted cels and counting shared buffers once. The entry ceiling also bounds per-command metadata. The 500 compact benchmark strokes held about 1.23 MiB. A full 1024×1024 before/after patch consumes 8 MiB, so four such pixel payloads alone could fill the cap. |

## AI

Set 6 December 2026 from a production build (`npm run build:lib`, then `npm run size`), at what the AI work reaches plus a little headroom, so growth still shows as `OVER`. Every AI byte is lazy except the eager hooks; the size check always enforces (it is not a soft target) that no module under `src/ai/` or `src/ui/ai/` reaches the first-interaction graph and that no `dist/ai*.js` entry loads the editor. Each entry is measured with every chunk it loads.

| Metric | Measured | Target | Rationale |
| --- | ---: | ---: | --- |
| Eager delta (editor chunk, AI hooks only) | ≈1.35 KiB | ≤1.25 KiB (not checked by the script) | The Edit row, the rail button, P, one `import()`, the explicit surface host and destroy. Start-up no longer resolves `providers()` or reads storage (about 0.11 KiB saved); the rest of the round-2 growth is the typed surface host. Measured against the same build without AI (84,172 B → 85,555 B). The live-run UI fixes added about 0.11 KiB more (85,530 B → 85,647 B): the shortcut sheet's Generate keys, Turn off AI going back to the previous tool, Tool options kept above the timeline, and a compact rail that fits the Generate button. |
| AI surface (lazy, with the runtime) | 28.05 KiB | ≤28.5 KiB | The prompt bar, results, styles, runtime, normalization and commit. Loads on first use only. Raised from 25 KiB for the round-3 prompt help (cost on Generate, style words, retry countdown, prompt history, hold to compare, size limits before sending), then to 28.5 KiB for the live-run fixes (each action's own words, the outlined area while a run works, a layer's preview among its layers, actions that can't run disabled with the reason, one-click size fixes) and the runtime's placement rules. The starter examples list (`ai-suggest`, about 0.96 KiB), the result strip (`ai-strip`, about 0.81 KiB) and the key dialog with the first-send notice (below) load on their own the first time they show and are not counted here. |
| AI key dialog and notice (lazy) | 2.99 KiB | ≤3.25 KiB | `ai-dialogs`: "AI providers" and "Send to …?". Split from the surface on 6 December 2026 because a returning user with a saved key never opens either; a first-time user loads it with setup, so the first run of a new user downloads about 38.4 KiB in all (surface, dialogs and PixelLab). |
| `pixiful/ai` (`ai.js`) | 1.39 KiB | ≤1.5 KiB | The three definitions, `AiError` and the base-URL check. Imported by the app inside its `ai` loader. |
| `pixiful/ai/pixellab` | 9.47 KiB | ≤9.5 KiB | Three models and sixteen actions as data (Convert to pixel art per model), plus the shared transport. Raised from 7.5 KiB on 6 December 2026 for every PixelLab action that fits a pixel editor. |
| `pixiful/ai/openai` | 4.83 KiB | ≤5 KiB | GPT Image and OpenAI-compatible services, the ≤1024 px source fit. |
| `pixiful/ai/gemini` | 4.40 KiB | ≤4.6 KiB | Shares `ai-http`, `ai-shared` and `ai-image` with OpenAI. |
| `pixiful/ai/http` | 1.86 KiB | ≤2 KiB | The transport for third-party providers; the same chunk the adapters load. |
| `pixiful/ai/ai-sdk` | 2.20 KiB | ≤2.3 KiB | The bridge plus `ai-image` (common ratios, box downscale) and `ai-error`. |
| First AI use (surface + largest adapter) | 35.40 KiB | ≤35.5 KiB | What the first PixelLab run of a session downloads once a key is saved; about 29 ms at the reference connection. |

Cuts already made: no message table in the transport (the runtime owns every message), shared modules for code the adapters duplicated (`ai-shared.ts`: fetch default, token cost, model-list fallback, prompt wording; `ai-image.ts`: ratios and source fit), PixelLab and OpenAI test helpers moved out of the entries, and `mapError` receiving a ready `init`. Not worth it: splitting PixelLab's action data (about 1.5 KiB, needed on first use anyway) and dropping the bridge's downscale (0.6 KiB, but a 4096² source would otherwise go out whole).

## Check the budgets

- Gzip each emitted resource independently with the same compressor and settings (Node `gzipSync`, level 9). Inspect the emitted static import graph and use a network trace to verify split points for both the Pages-subpath app and an installed package fixture. Count startup styles and shared assets in the editor aggregate when the editor needs them to become interactive.
- Use a plugged-in 60 Hz reference laptop with an Intel Core i5-8250U-class CPU, integrated graphics and 8 GiB RAM for stable Chrome and Firefox. Use an Apple Silicon Mac at 60 Hz for stable Safari. Record hardware, OS and browser versions and report results per browser and device. Use at least 30 cold starts, 100 isolated strokes and 300 recomposites after warmup. Confirm readiness with a successful scripted stroke, and use frame capture for startup presentation. Include a touch smoke test on iOS Safari.
- Assert the history cap after commit, undo, redo and branch creation. Evict whole operations from the oldest end on commit. If a single successful operation exceeds the entire cap, clear the history chain and expose that outcome through the editor state. Track peak in-flight capture separately from retained history.
- Run solid and comb fills in browser traces alongside large-cel, long-diagonal and dense animation edits. Use the same fixtures when deciding whether a worker or a renderer change improves latency.

## Sustained Move

Run `npm run test:e2e -- --config test/perf/playwright.config.ts -g 'sustained Move'` after building the package. The fixture dispatches 20 arrow keydowns in each direction at a target interval of 25 ms against 32 sparse 128 × 128 cels. It verifies exact pixels, silent group clamping, repeated timeline thumbnails, and a separate Undo step for each nudge.

| Chromium headless measurement | Previous | Compact Move |
| --- | ---: | ---: |
| Median right-arrow dispatch | 2.2 ms | 0.6 ms |
| Median left-arrow dispatch | 2.6 ms | 0.6 ms |
| 95th-percentile animation-frame interval | 33.3 ms | 16.7–16.8 ms |

The baseline was the `84e4dce` package. These intervals measure animation callbacks on one workstation. Device refresh rates, OS keyboard repeat, and input-to-displayed-pixel latency require separate measurement.
