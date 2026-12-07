# Benchmark methodology for the rendering and UI refactor

6 December 2026. Covers how to decide between display backends (Canvas 2D, WebGL2, WebGL1, WebGPU) and UI update models (the current manual DOM updates and a reactive or fine-grained alternative), and how to show later that the refactor helped. The harness is in `bench/browser/`; existing measurements stay where they are (`bench/*.mjs` Node microbenchmarks, `test/perf/perf.spec.ts`, `docs/performance/performance-budget.md`, `scripts/size-check.mjs`).

## The problem

The owner's workstation is shared with other work, lags, and gives inconsistent numbers. Running variant A for a minute and then variant B for a minute confounds the variant with whatever the machine was doing during each minute (a build, an indexer, thermal state, a browser update in the background). Most of what looks like a 10 to 20% difference in such runs is drift. The method below makes drift hit every variant equally, measures enough short samples to estimate a distribution rather than a single number, and only claims a difference when the data support it.

## Statistical method

### Design: interleaved, randomized rounds

- **Rounds, not blocks.** One run is R rounds (default 10). Each round runs every variant once, in an order shuffled per round with a seeded PRNG (the order is recorded). Background load that lasts longer than a round then lands on all variants, and order effects (JIT warmth, GPU clocks, caches) are balanced.
- **Fresh page per variant run** (default). Each variant run loads a clean page, so one variant's garbage, compiled shaders and DOM do not affect the next. `--reuse-page` keeps one page per variant when the setup cost would dominate.
- **Within a round:** `setup` (untimed) → warmup trials (untimed, default 5) → timed trials (default 15) → `teardown`. A forced GC (`--js-flags=--expose-gc`) runs before setup and before the timed trials so collection debt from setup does not land in the samples.
- **Many short trials.** A trial repeats the work `iterations` times and records elapsed / iterations. With `--iterations auto` the harness picks a count so one trial takes about 10 ms (`--target-ms`), long enough to beat timer quantization and short enough that one interruption spoils one sample rather than the run. The count is calibrated once per parameter set on the baseline, in a separate discarded page, and then shared by every variant and round. A per-variant count biases the result: per-iteration time includes the fixed per-trial sync cost divided by the count, and an A/A run with per-variant counts (122 and 155) reported a spurious 10% win.
- **A/A runs.** Running the same variant twice (`--variants x,x`) estimates the false-positive rate and the noise floor on the day. Do one whenever the machine seems unusually busy; if A/A reports a difference, discard the session.

### Statistics

All implemented in `bench/browser/stats.mjs` with unit tests in `test/unit/bench-stats.test.ts`.

- **Location and tail.** Median and p95 (Hyndman-Fan type 7 quantiles) per variant, never the mean alone: timing distributions are right-skewed and the mean follows the outliers. Outliers (Tukey 1.5 IQR) are counted and reported, never removed, because a renderer that stalls is a real result.
- **Uncertainty.** Percentile bootstrap 95% confidence intervals (2,000 resamples, seeded) for each variant's median and p95.
- **Comparison.** Every candidate is compared with the first variant (the baseline) as a ratio, candidate / baseline, so results read the same at 0.01 ms and at 10 ms. The CI of the median ratio uses a **clustered bootstrap that resamples whole rounds** when there are at least 5 rounds. Trials within a round share the machine state, so treating them as independent overstates precision; resampling rounds keeps the pairing that interleaving creates. With fewer rounds the report falls back to an unclustered bootstrap and labels it.
- **Significance.** Two-sided Mann-Whitney U (normal approximation with tie and continuity correction), Holm-Bonferroni adjusted across every comparison in the run (all candidates and all parameter sets). With at least 5 rounds it compares **per-round medians**, so the unit of replication is the round; with fewer it uses pooled trials and the report labels the result unclustered. A pooled test is anti-conservative here: in an A/A run (identical code) it gave p = 0.003 while the clustered CI correctly straddled 1. Mann-Whitney makes no normality assumption and reports a probability of superiority as its effect size.
- **Verdict.** `faster` or `slower` only when the adjusted p is below α (0.05) **and** the clustered CI of the median ratio excludes 1. `equivalent` when the CI lies inside the equivalence band (default ±3%, `--equivalence`). Everything else is **`no significant difference`**, printed with the minimum detectable effect so nobody reads it as "the same".
- **Minimum detectable effect (MDE).** From the CI half-width h in log space: MDE ≈ exp(h × (z₀.₉₇₅ + z₀.₈) / z₀.₉₇₅) − 1, the smallest ratio change the run could detect with 80% power. If the MDE is ±12% and the hoped-for gain is 5%, the run cannot answer the question: add rounds, or quiet the machine, rather than reading the point estimate.
- **Paired view.** The report also shows how many rounds the candidate won (per-round median ratio below 1). 10/10 with a wide CI means a consistent but noisy effect; 6/10 means there is not much there.

### Deciding

- Decide the metric, the scenarios, and the smallest effect worth acting on before running. A backend change that saves under 5% of a frame budget that is already met is not worth its bytes or risk.
- Report every scenario that was run, including the ones where the favored candidate lost or showed no difference.
- A decision needs the effect in the realistic scenarios (see the catalog), at both 1x and 4x CPU throttle, and on the real GPU. SwiftShader results never decide a GPU question.

## Recording the environment and machine load

Every run records, in the JSON and the markdown summary:

- Host OS, CPU model, logical cores, memory, Node version; browser name, version, channel, headless or headed, and the full flag list.
- Page: user agent, `crossOriginIsolated`, measured `performance.now()` resolution, `hardwareConcurrency`, `devicePixelRatio`, WebGL and WebGL2 unmasked renderer, max texture size, timer-query support, WebGPU adapter vendor, architecture, `isFallbackAdapter` and `timestamp-query` support.
- **Per round:** variant order; the **calibration loop** time (a fixed 300k-step integer hash, median of 7, run in the page before the round); host CPU busy share from `os.cpus()` deltas (it includes the browser under test, so use it for trends, not absolutes); free memory. Rounds whose calibration is over 1.25× the median are listed. They are not dropped automatically, since dropping them after seeing the result is a garden of forking paths; if a session has many, rerun it.
- `os.loadavg()` is always zero on Windows, so it is not used.

## Browser and GPU environment

### CPU throttling

`--cpu-throttle N` sends CDP `Emulation.setCPUThrottlingRate` to each page (Chromium only). 4x approximates a mid-tier phone and 6x a low-end one. Throttling scales main-thread JS and rendering work but not the GPU process or raster threads, so it exaggerates CPU-bound costs relative to GPU-bound ones. Use it to rank UI and upload costs, not to predict absolute phone numbers. Run the important scenarios at 1x and 4x.

### Real Android phones

`--cdp <url>` drives Chrome on a USB-connected Android phone instead of launching a browser. With Chrome in the foreground on a tab of your own:

1. `adb forward tcp:9124 localabstract:chrome_devtools_remote_<pid>` (the Chrome process ID; on the Pixel 8 Pro with Chrome 158, the unsuffixed `chrome_devtools_remote` socket accepted connections but never answered).
2. `adb reverse tcp:<port> tcp:<port>`, so the phone loads the bench page from `127.0.0.1`, a secure context with cross-origin isolation (5 µs timers) and WebGPU.
3. `node bench/browser/run.mjs --cdp http://localhost:9124 --port <port> ...`.

Each page opens as a new tab in Chrome's default context and closes after use, and holds a screen wake lock while it runs. CPU throttling, GPU flags and viewport emulation are skipped: the phone's own CPU, GPU, viewport and DPR apply (the bench page has a device-width viewport). `bench/browser/device-suite.sh` runs the real-device campaign, and `bench/browser/device-stress.mjs` the stress tests with real touch input (CDP `Input.dispatchTouchEvent`) and phone-side memory and thermal samples from `adb`. The phone's calibration loop varies more than a desktop's (0.8–2.3 ms within one run on the Pixel 8 Pro, from core and frequency scheduling), so A/A checks matter more there. The phone's CPU clock also follows the load: a backend that leaves the CPU idler runs the same main-thread code at a lower clock (on the Pixel 8 Pro, WebGL 2 pans ran a fixed loop about 3 times slower than Canvas 2D pans), so compare main-thread times between backends with `ui/vp-backend`'s `clock=1` control and Chrome's process CPU time. `bench/browser/variant-profile.mjs --cdp <url> --port <port>` profiles one variant on the phone.

### What headless Chromium gives you on Windows

Measured on the owner's machine (Windows 11, i7-13700K, RTX 3070 Ti, Playwright 1.65.1, Chromium 159.0.8154.6) with `node bench/browser/run.mjs --probe`:

| Launch | WebGL / WebGL2 | WebGPU | Timer queries |
| --- | --- | --- | --- |
| Default Playwright headless (`chromium-headless-shell`), `--gpu default` | SwiftShader (ANGLE on Vulkan, CPU) | no adapter | none |
| Headless shell, `--gpu hardware` (`--enable-gpu --ignore-gpu-blocklist --enable-unsafe-webgpu --use-angle=d3d11`) | RTX 3070 Ti via ANGLE D3D11, max texture 16384 | NVIDIA Ampere, `timestamp-query` | `EXT_disjoint_timer_query(_webgl2)` |
| Headless shell, `--gpu swiftshader` | SwiftShader | SwiftShader fallback adapter | yes (CPU timings, not meaningful) |
| New headless (`--channel chromium`), any preset | RTX 3070 Ti via ANGLE D3D11 | NVIDIA Ampere, `timestamp-query` | yes |

Consequences:

- **Always check the renderer line in the report.** The default headless run silently measures SwiftShader, which makes WebGL look slow and Canvas 2D look relatively good; it is wrong for a backend decision. For GPU questions use `--gpu hardware` or `--channel chromium`, or `--headed`.
- **Headless has no real display.** rAF is driven by a virtual begin-frame source at about 60 Hz, there is no vsync with a monitor and no OS compositor. Frame-interval scenarios must be repeated `--headed` (with the window visible and not occluded) before they decide anything. Headed runs on this machine run at the monitor's refresh rate, which may not be 60 Hz.
- Canvas 2D acceleration in Chromium also follows the GPU process: in SwiftShader mode, "GPU" canvases are CPU-rasterized. Repeated `getImageData` readbacks and `willReadFrequently` move a canvas to CPU; never read back the canvas under test (see `sync2d` below).
- Firefox and WebKit run through Playwright without CDP, so throttling, CDP metrics and GPU flags do not apply. Use them to confirm a decision holds, not to make it.

### Timer resolution and cross-origin isolation

The harness server sends `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, so `crossOriginIsolated` is true and Chromium's `performance.now()` resolution is 5 µs (measured) instead of 100 µs. Firefox isolates to 20 µs (1 ms without isolation) and Safari to about 1 ms. Auto-sized 10 ms trials keep quantization under 1% even at 1 ms resolution. Isolation also enables `performance.measureUserAgentSpecificMemory()` and `SharedArrayBuffer`.

### Timing GPU work

The wall clock around a draw call measures command submission, not GPU execution. Options, from simplest to most precise:

1. **Readback sync (default).** Each variant may export `sync(ctx)`, which the harness calls inside the timed region after `run`. `helpers.mjs` provides `sync2d` (copies one pixel into a 1×1 probe canvas and reads that back; calling `getImageData` on the canvas under test makes Chromium demote it to a software canvas after a few readbacks, which changed the smoke results by an order of magnitude before this was fixed), `syncGl` (1×1 `readPixels`, which stalls until all prior GL work is done; `gl.finish()` is not reliable in Chromium because the GPU process is separate) and `syncGpu` (`device.queue.onSubmittedWorkDone()`). This measures end-to-end latency including the pipeline drain and IPC, which is what a stroke-to-pixel budget cares about. It inflates throughput costs, so sync once per trial (the harness does), not per iteration.
2. **`EXT_disjoint_timer_query_webgl2`.** Measures GPU execution of a range of commands. Results arrive a few frames later and must be discarded when `GPU_DISJOINT_EXT` is set. Chromium quantizes them (100 µs by default without isolation) and it is unavailable on SwiftShader by default and on many mobile browsers. A variant can return them as `{ samples }` from `run`.
3. **WebGPU `timestamp-query`.** Per-pass begin and end timestamps written to a query set and resolved to a buffer. Chromium quantizes them unless started with `--enable-dawn-features=allow_unsafe_apis`, which is fine for local comparisons. Available here only with hardware WebGPU.

Use (1) for the decision because it is comparable across all four backends; use (2) and (3) to explain where time goes.

### Frame time and jank

- `helpers.rafIntervals(n, perFrame)` runs work inside n animation frames and returns rAF-to-rAF intervals; return them from `run` as `{ samples }`. Intervals are quantized to the refresh period, so report the p95 and the share of intervals over 1.5 frame budgets (dropped frames), not the median.
- The driver observes **Long Animation Frames** (`long-animation-frame`, Chromium 123+) during the timed trials and records count, total duration, blocking duration and the longest frame. LoAF entries include script attribution, useful for the UI scenarios.

### Layout, style and memory

- The runner reads CDP `Performance.getMetrics` before and after the timed trials and reports deltas of `LayoutCount`, `RecalcStyleCount`, `LayoutDuration`, `RecalcStyleDuration`, `ScriptDuration`, `TaskDuration` plus `JSHeapUsedSize` and `Nodes`. The **counts** are the useful part for UI comparisons (a fine-grained update model should cut style recalcs and layouts per state change). The durations are sampled at task boundaries and under-report long synchronous tasks (in the smoke run `ScriptDuration` showed well under a millisecond for about 150 ms of script); for durations use a DevTools trace instead.
- `--memory` calls `performance.measureUserAgentSpecificMemory()` after the trials. It forces a GC and can take seconds, so it is off by default. `JSHeapUsedSize` from CDP is cheaper but excludes GPU and canvas backing memory; compare WebGL and WebGPU texture memory by computing it from texture sizes.

## Scenario catalog

Each scenario becomes a file in `bench/browser/scenarios/` and one or more variants per candidate in `bench/browser/variants/`. Unless noted, run at 1x and 4x CPU throttle, on the real GPU, Chromium first.

| ID | Measures | Parameters | Primary metric |
| --- | --- | --- | --- |
| `init` | Create the editor or renderer, upload the document, first presented frame | backend; doc 64², 256², 1024², 2048² | `setupMs` and time to first rAF after setup (cold page per round) |
| `present-full` | Full re-present of an unchanged document | doc 64² to 2048²; zoom fit, 1x, 8x, 32x | ms per present with sync |
| `stroke-dirty` | Pencil stroke updating a small dirty rect then presenting | doc size; brush 1, 8, 32 px; zoom | ms per stroke segment, p95 |
| `pan-zoom` | Continuous pan and zoom at 60 Hz | doc size; zoom range | rAF interval p95, dropped-frame share, LoAF |
| `onion-skin` | Present with previous and next frames tinted | doc size; 1 and 3 neighbors | ms per present |
| `grid` | Present with the pixel grid on | zoom 8x, 32x | ms per present |
| `selection-ants` | Animated marching ants over a large selection | selection size; zoom | rAF interval p95, LoAF |
| `overlays` | Many overlays (brush cursor, selection, guides, symmetry, tile preview) | overlay count | ms per present |
| `multi-instance` | Several editors on one page (WebGL context limit is 16 in Chromium) | 2, 8, 20 instances | init per instance, frame p95 with all visible, context loss count |
| `ui-state-render` | Cost of rendering one state change (tool, color, zoom label) | update model | ms per change, style recalcs and layouts per change |
| `ui-pointermove-stroke` | DOM writes caused by pointermove during a stroke (coordinates, status) | update model | ms per event, layouts per event |
| `ui-panel-toggle` | Opening and closing side panels and dialogs | update model | ms per toggle, layouts |
| `ui-layer-list` | Render and reorder a 100-layer list; toggle visibility | update model | ms per update, DOM nodes |
| `ui-timeline` | Render and scroll a 200-frame timeline with thumbnails | update model | ms per update, rAF p95 while scrolling |
| `bundle-size` | gzip size of the loader, editor chunk and first-interaction total | build per candidate | `npm run size` deltas against `docs/performance/performance-budget.md` (no statistics needed; it is deterministic) |

Use the same documents everywhere: the deterministic noise image from `helpers.noiseImageData` (about a quarter of pixels set, some translucent), and for multi-layer tests eight layers built the same way as `test/perf/perf.spec.ts`.

## The harness

### Running

```sh
npm run bench:browser -- --scenario blit-smoke                    # smoke test, headless shell (SwiftShader)
npm run bench:browser -- --scenario blit-smoke --gpu hardware      # real GPU in headless
npm run bench:browser -- --variants a,b --param size=64,256,1024 --rounds 12 --cpu-throttle 4
npm run bench:browser -- --variants a,a --rounds 10                # A/A noise check
npm run bench:browser -- --probe --channel chromium                # environment only
npm run bench:browser -- --list                                    # scenarios and variants
npm run bench:browser -- --help
```

Results go to `bench/results/<scenario>-<timestamp>[-label].json` (raw samples, gitignored) and `.md` (summary, kept). The server binds a free port on 127.0.0.1 (override with `--port` or `PE_BENCH_PORT`), so concurrent runs do not collide with each other or with the Playwright suites. Close other heavy applications, plug the laptop in, and do not use the machine during a run.

### Adding a variant

A variant is a browser ES module in `bench/browser/variants/<name>.mjs`:

```js
import { makeCanvas, noiseImageData, syncGl } from "/bench/browser/page/helpers.mjs";

export const meta = { description: "WebGL2 textured quad present" };
export async function setup(params, ctx) { /* untimed: build ctx.state in ctx.root */ }
export function run(iterations, ctx) { /* timed: do the work `iterations` times */ }
export function sync(ctx) { /* timed, once per trial: wait for the GPU, e.g. syncGl(ctx.state.gl) */ }
export async function teardown(ctx) { /* untimed: release contexts and listeners */ }
```

- `ctx` is `{ root, params, state, round }`. `root` is a fresh element filling the viewport. Only `run` is required.
- `run` may return `{ samples: number[] }` to report its own times in ms (frame intervals, timer queries) instead of wall time, and `{ metrics: {...} }` for extra per-trial numbers stored in the JSON.
- Throw from `setup` when the backend is unavailable (no WebGPU adapter); the runner reports the error and continues with the other variants.
- Variants are served from the repository root, so they can import the built library (`/dist/core.js` after `npm run build:lib`). With `--vite` the server runs Vite in middleware mode, so variants can import TypeScript from `/src/...` directly; prefer the built library for final numbers, since Vite serves unbundled and unminified code.
- Keep the work equal between candidates: same document, same dirty region, same zoom, same sync. A variant that skips work the other does is a different scenario.

A scenario file in `bench/browser/scenarios/<name>.mjs` supplies defaults (`variants`, `params`, `rounds`, `trials`, `warmup`, `iterations`, `targetTrialMs`, `equivalence`, `cpuThrottle`, `gpu`, `viewport`); command-line flags override them, and `--param` values form a cartesian product.

## Smoke results

6 December 2026 on the owner's workstation (Windows 11, i7-13700K, RTX 3070 Ti, Chromium 159.0.8154.6 via Playwright 1.65.1, headless shell). The smoke pair compares `blit-putimagedata` (putImageData straight into the visible canvas) with `blit-drawimage` (putImageData into a detached canvas, then drawImage into the visible one). One pixel changes per iteration and each trial ends with `sync2d`. Defaults: 12 rounds, 5 warmup and 15 timed trials per variant per round. Summaries are in `bench/results/*.md`.

| Run | Size | Iterations per trial | putImageData median ms [95% CI] | drawImage / putImageData median ratio [95% CI] | Rounds drawImage won | MDE | Verdict |
| --- | ---: | ---: | --- | --- | ---: | ---: | --- |
| A/A, hardware GPU | 256² | 217 | 0.0480 [0.0472, 0.0492] | 1.02 [0.950, 1.07] (A vs A) | 5/10 | ±8.6% | no significant difference |
| A/A, SwiftShader | 256² | 1,335 | 0.00760 [0.00756, 0.00763] | 1.00 [0.992, 1.01] (A vs A) | 3/10 | ±1.4% | equivalent |
| SwiftShader (default headless) | 256² | 1,340 | 0.00753 [0.00750, 0.00757] | 1.55 [1.53, 1.57] | 0/12 | ±1.8% | slower |
| Hardware GPU (`--gpu hardware`) | 64² | 1,061 | 0.00932 [0.00925, 0.00943] | 2.87 [2.82, 2.91] | 0/12 | ±2.5% | slower |
| Hardware GPU | 256² | 180 | 0.0484 [0.0473, 0.0494] | 1.21 [1.16, 1.30] | 0/12 | ±8.1% | slower |
| Hardware GPU | 1024² | 9 | 1.06 [1.05, 1.07] | 0.858 [0.843, 0.882] | 11/12 | ±3.3% | faster |

What the smoke runs show:

- The harness works end to end: interleaved rounds, shared iteration counts, CIs, Holm-adjusted tests, verdicts, CDP and LoAF metrics, load tracking, JSON and markdown output.
- **SwiftShader and the hardware GPU disagree in size and even sign.** On SwiftShader the 2D canvas is CPU-backed, so putImageData costs about 7.5 µs at 256²; on the GPU it is a texture upload, about 48 µs. The ranking at 1024² flips on the GPU. Never decide a rendering question in the default headless mode.
- Two harness flaws were found by A/A runs and fixed before these numbers: per-variant iteration counts (a spurious 10% "win" for identical code) and a pooled-trial Mann-Whitney test (p = 0.003 for identical code). Run an A/A check whenever the harness or the machine changes.
- Reading back the canvas under test inside the timed loop (the first version of `sync2d`) lets Chromium demote it to a software canvas; an early hardware run that did so (together with the iteration-count flaw) reported 5 µs for putImageData at 64² against 9 to 12 µs after both fixes. The probe-canvas sync avoids the readback.
- Noise on this machine during the runs: calibration loop median 0.445 to 0.46 ms, with single rounds up to 0.65 ms; host CPU 18 to 35% busy at the median. The MDE was ±1.4 to ±3.3% for cheap CPU-bound work and ±8 to ±9% for GPU uploads at 256², so effects under about 10% on GPU paths need more rounds (the CI narrows roughly with the square root of the round count).
- CDP `ScriptDuration` read about 0.1 ms for each variant run although the trials ran about 150 ms of script, so treat CDP durations as unreliable and use the counts. LoAF recorded one or two long frames per variant run (the timed trials run as one long task), as expected.
