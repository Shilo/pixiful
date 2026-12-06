# UI benchmarks: current-code baselines

6 December 2026. Baselines for the UI update refactor proposed in [02](02-ui-update-model.md), measured with the harness from [04](04-benchmark-methodology.md). No source was changed. Every number is for the library built from `ca0823c` (0.1.45-dev). That build is frozen in `bench/browser/builds/ca0823c/` (gitignored) so a later session can compare it with the refactored build in the same interleaved run.

## Summary

- **`layoutChrome()` dominates state events.** It is 71% of script time on a tool switch (1.61 of 2.26 ms in the profile run), 71% on a layer visibility toggle and 53% on a frame step. It runs again in the observer frame on 85% of tool switches. The rest of `render()` is 0.40 to 0.79 ms, and `describeTips` is 0.05 to 0.08 ms (2 to 4%). 02's first threshold is met: **build the layout scheduler (step 8) first.**
- **Today's per-event costs (1x):** tool switch 1.63 ms script (p95 2.21), 3.75 ms frame work, 96 DOM mutation records, 5.6 layouts, 9.3 style recalcs. Layer toggle (32 layers) 1.94 ms. Frame step (64 frames) 2.17 ms. Host status update 0.74 ms, with no `render()` but one forced layout from `layoutFeedback` (76% of its script). Pencil move 0.12 ms. At 4x the same events take 27 to 35 ms.
- **Picker drag:** the challenger was right. `Editor.pick` returns early on an unchanged color, so only color changes render (450 of 3,600 moves, at 0.92 ms each). The other moves cost 0.09 ms with no DOM writes.
- **DOM writes are mostly rewrites of unchanged values:** about 35 of 96 per tool switch come from `layoutChrome` churn, and most of `render()`'s 51 rewrite unchanged attributes. A write-if-changed helper and step 8 would cut them by more than 50% without signals. Measure the signals criteria against a post-step-8 baseline.
- **Reactive core:** all candidates cost under 9 µs per write, under 1% of an event, so speed does not decide. The 02 prototype is the slowest in 5 of 6 cases (0.58 µs for 1 dependent, against 0.054 for the memo key and 0.038 for Preact) and uses 552 B per signal (Preact 96 B). It wins only for 1 changed dependent out of 100.
- **HD (owner request):** 4K strokes, pans and zooms hold 60 Hz on desktop, and 85 to 89% of frames at 6x. Layer visibility toggles and frame steps recomposite the whole document: up to 1.3 s per toggle at 4K x 8 translucent layers at 1x, and 6 to 13 s at 4x and 6x. 80 to 91% of that time is `PixelDocument.composite` (about 150 ms per translucent 4K layer). A 4K x 8 document holds 285 MiB of buffers. This is a render-track problem, not a UI-model one.
- **No leaks** over 50 mount/unmount cycles. Warm mount to first input is 20 ms (cold 67 ms, 238 ms at 4x).
- **Noise:** the machine was shared with other agents. One A/A check failed in a loaded period (that data was discarded); the reruns passed with an MDE of ±6% at 1x. Decide before/after only from interleaved runs against the frozen build.

## How to rerun

Build the library (`npm run build:lib`) and run the same commands. The variants load `/dist/index.js` by default, so they measure whatever is built. For a before/after comparison, run both builds in one session, so machine drift affects both equally (04, "Design"). A query on the variant name selects the build:

```sh
# Git Bash on Windows rewrites "/bench/..." arguments into Windows paths; disable that first.
export MSYS_NO_PATHCONV=1
npm run build:lib
# Interleaved before/after, same rounds, same page setup:
node bench/browser/run.mjs --scenario ui-tool-switch --out bench/results/ui \
  --variants "ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js,ui/tool-switch"
# The same for every scenario, at 1x and 4x (HD scenarios also at 6x, with --gpu hardware):
for s in tool-switch pencil-stroke picker-drag layer-visibility frame-step host-status first-input mount-unmount; do
  for t in 1 4; do node bench/browser/run.mjs --scenario ui-$s --cpu-throttle $t --out bench/results/ui --label ${t}x; done
done
for s in hd-stroke hd-pan hd-zoom hd-layer-toggle hd-frame-step; do
  for t in 1 4 6; do node bench/browser/run.mjs --scenario ui-$s --gpu hardware --cpu-throttle $t --out bench/results/ui --label hw-${t}x; done
done
# Method breakdown (current code only: it wraps Workspace methods by name):
node bench/browser/run.mjs --scenario ui-tool-switch --param profile=1 --rounds 5 --out bench/results/ui --label profile-1x
# Leaks, HD memory, reactive core:
node bench/browser/ui-leaks.mjs --cycles 50 --repeats 3 --out bench/results/ui
node bench/browser/ui-hd-memory.mjs --out bench/results/ui
node bench/browser/run.mjs --scenario reactive-core --out bench/results/ui
node --expose-gc bench/browser/reactive-memory.mjs
# Per-event tables (frame work, DOM writes, layouts per event, pacing, breakdown):
node bench/browser/ui-report.mjs bench/results/ui/*.json
```

A frozen build is made by copying `dist/index.js`, `dist/core.js`, `dist/version.js` and `dist/chunks/` into `bench/browser/builds/<name>/`. The A/A check is `--variants ui/tool-switch,ui/tool-switch` (or three copies).

What the variants depend on, which the refactor may rename (each throws a clear error if it is gone): the element's `ws` field (TypeScript-private), `ws.viewport.toClient`/`toDoc`/`cssZoom` for pointer coordinates, and `ws.adoptDocument` for the HD documents (a 3840x2160x8 project takes about 37 s to serialize for `loadProject`, so the HD setup hands a `PixelDocument` to the workspace directly). The breakdown (`profile=1`) wraps the methods listed in `PROFILED` in `bench/browser/variants/ui/_editor.mjs` and reports any that are missing. Everything else uses the public API: `createPixelEditor`-style mounting, `loadProject`, `setTool`, `setColor`, `getState`, `markSaved`, `getController().setHostChrome`, keyboard shortcuts and synthetic pointer events on the stage canvas.

## Method

Files: scenarios in `bench/browser/scenarios/ui-*.mjs` and `reactive-core.mjs`; variants in `bench/browser/variants/ui/` and `bench/browser/variants/reactive/`; shared code in `variants/ui/_editor.mjs` (mounting, event measurement, profiler), `_stroke.mjs` (pointer drags) and `_hd.mjs` (HD documents, rAF-paced drags); scripts `ui-leaks.mjs`, `ui-hd-memory.mjs`, `reactive-memory.mjs`, `ui-report.mjs`. Harness changes: a variant name may carry a `?query` (the build URL), and CDP `JSEventListeners` is recorded.

Each variant mounts the real `<pixiful-editor>` from the built library in the harness page (1440x900 CSS px, DPR 1, headless Chromium 159), loads a document through `loadProject` (64x64 with 8 layers unless stated) and waits for layout to settle. Each event is measured in the page:

- **Script ms (the harness sample):** `performance.now()` from just before the synchronous dispatch to a `MessageChannel` task posted right after it. That task runs after the microtask checkpoint, so it includes `render()` (queued as a microtask) and the microtask `layoutChrome()`. The empty-event cost of this scaffolding is 0.005 ms.
- **Frame ms:** main-thread work in the next two animation frames (one for pointer moves): from a rAF callback registered before the event, which therefore runs first in its frame, to a `MessageChannel` task after the frame. It includes the canvas draw, other rAF callbacks (the chrome observer's layout pass), style, layout, ResizeObserver callbacks and paint recording. Idle time waiting for vsync is not included.
- **DOM writes:** `MutationObserver` records on the shadow root (subtree, attributes, child list, character data), split between the script window and the frames.
- **Layouts and style recalcs per event:** CDP `Performance.getMetrics` `LayoutCount` and `RecalcStyleCount` deltas over the timed trials divided by the events. They count forced and rendering-pipeline layouts together.
- **Long animation frames:** the harness's `long-animation-frame` observer during the timed trials. CDP `ScriptDuration` is not used (04 found it under-reports).
- **Correctness checks** run untimed after every event: the tool is the expected one, the eye button's label flipped, the current frame tile moved, the status text is shown, the stroke made the document dirty, the picker changed the primary color. A variant that stops doing its job fails instead of getting faster.

HD scenarios (owner request) open a 1920x1080 or 3840x2160 document in which every pixel is set: layer 0 is an opaque gradient-plus-noise field with 1 pixel in 5 translucent, layers above are noise, half opaque and half at alpha 96. Strokes and pans are **rAF-paced**: a self-chaining rAF callback dispatches one pointermove per frame, like a real pointer, and records the rAF-to-rAF interval, the dispatch time (the sample) and the frame's main-thread work. Layer toggles, frame steps and zoom steps use the per-event measurement above. HD runs use `--gpu hardware` (RTX 3070 Ti through ANGLE D3D11); the others use the default headless shell (SwiftShader), which does not affect main-thread script and layout numbers.

Design: 10 interleaved rounds for the 64x64 scenarios and 5 for HD and profile runs (the clustered bootstrap needs 5), a fresh page per variant run, 1 warmup trial. The CPU throttle is CDP `Emulation.setCPUThrottlingRate`.

**Caveats.**

- The workstation was shared with other agents during every run (Playwright suites on three workers, Vitest stress tests and the render benchmarks). The calibration loop varied from 0.44 to 0.80 ms at 1x, and host CPU was 36 to 69% busy. Absolute numbers are this machine on this day. Only interleaved comparisons in one session should decide anything.
- CDP throttling slows multi-task sequences by more than its factor. At 4x the calibration loop ran 2.3 times slower, but per-event script times rose 7 to 15 times, because every event spans several tasks and the throttler inserts pauses between them. Use 4x and 6x to rank costs and to find what breaks, not to predict phone timings.
- Headless rAF runs on a virtual 60 Hz clock, so intervals are quantized at 16.7 ms. Repeat pacing questions headed before deciding anything.
- The profiler wraps methods. It adds about 0.1 ms per event, so profile runs are kept apart from the timing runs, and their shares are used rather than their absolute times.
## Results: 64x64 editor scenarios (B1 to B8)

Script time is the harness sample (median and p95 with 95% bootstrap CIs; n = events). Frame is the median and p95 main-thread work in the two frames after the event (one frame for pointer moves). DOM writes, layouts and style recalcs are per event. LoAF is long animation frames per 100 events. Default headless shell, 1440x900, DPR 1.

| # | Scenario | Throttle | n | Script median ms [95% CI] | Script p95 [95% CI] | Frame median / p95 ms | DOM writes | Layouts | Style recalcs | LoAF /100 |
|---|---|---:|---:|---|---|---|---:|---:|---:|---:|
| B1 | Tool switch (B E G I U M V), 8 layers | 1x | 800 | 1.63 [1.62, 1.65] | 2.21 [2.12, 2.32] | 3.75 / 4.77 | 96 | 5.6 | 9.3 | 0 |
| B1 | | 4x | 800 | 27.1 [26.2, 27.7] | 43.6 [42.1, 44.9] | 35.4 / 74.3 | 96 | 5.6 | 10.6 | 0.5 |
| B2 | Pencil stroke, per move (120 moves), 8 layers | 1x | 3600 | 0.120 [0.120, 0.120] | 0.260 [0.245, 0.265] | 2.16 / 3.03 | 1.0 | 0.09 | 0.36 | 0 |
| B2 | | 4x | 3600 | 0.810 [0.805, 0.810] | 18.3 [17.4, 18.8] | 14.0 / 25.8 | 1.0 | 0.09 | 0.41 | 0.6 |
| B3 | Picker drag, per move (120 moves) | 1x | 3600 | 0.090 [0.090, 0.090] | 0.975 [0.940, 1.02] | 1.45 / 2.63 | 11.6 | 0.47 | 1.3 | 0 |
| B3 | | 4x | 3600 | 0.605 [0.600, 0.605] | 7.94 [7.54, 8.23] | 6.54 / 18.8 | 11.6 | 0.47 | 1.4 | 0.1 |
| B4 | Layer visibility (eye click), 32 layers | 1x | 640 | 1.94 [1.93, 1.96] | 2.77 [2.65, 2.90] | 3.41 / 4.61 | 92 | 3.0 | 5.0 | 0 |
| B4 | | 4x | 640 | 35.0 [34.1, 35.9] | 46.8 [45.1, 48.1] | 26.5 / 35.7 | 92 | 3.0 | 5.0 | 1.3 |
| B5 | Next frame ("."), 64 frames | 1x | 640 | 2.17 [2.13, 2.21] | 3.37 [3.30, 3.45] | 3.93 / 6.07 | 63 | 8.0 | 11.0 | 0 |
| B5 | | 4x | 640 | 31.7 [30.1, 32.7] | 51.5 [50.0, 52.6] | 23.9 / 39.0 | 63 | 8.0 | 11.0 | 0.8 |
| B6 | Host `setHostChrome`, status text only | 1x | 800 | 0.740 [0.735, 0.750] | 1.10 [1.06, 1.15] | 1.51 / 2.23 | 12 | 1.0 | 4.0 | 0 |
| B6 | | 4x | 800 | 5.66 [5.48, 5.73] | 7.36 [7.30, 7.53] | 8.15 / 10.6 | 12 | 1.0 | 4.0 | 0.1 |

Stroke ends and picker moves:

| Scenario | Throttle | Pointer down script ms | Pointer up script ms | DOM writes at down / up | Moves that wrote to the DOM in the script window | Their median ms | Other moves median ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| B2 pencil | 1x | 0.75 | 3.54 | 38 / 58 | 0 of 3600 | | 0.120 |
| B2 pencil | 4x | 40.2 | 57.6 | 38 / 58 | 541 of 3600 (throttled frames land in the window) | 16.1 | 0.79 |
| B3 picker | 1x | 1.78 | 2.15 | 92 / 54 | 450 of 3600 (exactly the color changes) | 0.92 | 0.090 |
| B3 picker | 4x | 33.0 | 31.8 | 92 / 54 | 478 of 3600 | 6.91 | 0.585 |

Mount and teardown (B7, B8):

| Scenario | Throttle | Median ms [95% CI] | p95 [95% CI] | Parts (median) |
|---|---:|---|---|---|
| B7 mount to first pencil input, chunk cached | 1x | 20.1 [19.4, 21.0] | 26.6 [24.3, 31.6] | ready 11.3, first input script 3.1, first frame 5.0; cold first mount of the page 66.5 |
| B7 | 4x | 238 [199, 266] | 362 [299, 408] | ready 109, input 66, frame 45; cold 513 |
| B8 mount/unmount cycle | 1x | 12.3 [12.1, 12.5] | 16.9 [16.2, 17.5] | |
| B8 | 4x | 115 [111, 119] | 229 [215, 243] | |

**Leaks (B8, `ui-leaks.mjs`, 50 cycles, 3 pages, values after 3 forced GCs relative to cycle 1):** no growth. DOM nodes, JS event listeners, `window` and `document` listeners, documents and live `PixelEditorElement` and Workspace instances (counted with `Runtime.queryObjects`) are flat through cycle 25. The JS heap rises 0.3 to 0.6 MiB over the first 10 cycles and then plateaus, which looks like compiled code and inline caches. One editor's worth of DOM (564 nodes, 209 listeners) is still counted right after each removal while no Workspace instance is alive. It is gone by cycle 50, so it is delayed collection, not an accumulating leak. Cycle time is 15.2 ms median (68 ms for the first, cold cycle). Rerun the check after the refactor: per-binding effects and scopes are exactly what could start to leak.

**A/A checks.** The first B1 A/A at 1x (09:33 local, while three other agents ran Playwright suites) reported identical code as "faster" (ratio 0.852 [0.766, 0.927], p = 0.008, MDE ±14.6%). That session's B1 numbers were discarded. A three-way A/A rerun once my batch was idle passed: ratios 1.01 [0.974, 1.06] and 0.988 [0.955, 1.05], MDE ±6.1 to ±6.8%. Those are the B1 1x numbers above. The 4x A/A passed with a wide MDE (±27.8%), the HD stroke A/A (1080p, 8 layers, hardware GPU) passed with ±5.4%, and the reactive-core A/A passed with ±12.4%. The other scenarios ran once per throttle, so their CIs describe within-session spread only. Treat a later difference under about 15% at 1x (30% at 4x) as unproven unless it is reproduced in an interleaved run.

## Where a state-event render goes (breakdown)

Profile runs (`profile=1`, 5 rounds, 1x) wrap the Workspace methods by name and attribute their time to the script window (dispatch and microtasks) or to the measured frames. Times are inclusive ms per event, and shares are of script time and of script plus frame time.

| Scenario | Script ms | Frame ms | `layoutChrome` (script) | `layoutChrome` (frame, observer pass) | `render()` without layout | Largest render part | `describeTips` |
|---|---:|---:|---|---|---|---|---|
| B1 tool switch | 2.26 | 4.46 | 1.61 (**71%** of script) | 0.93 on 85% of events | 0.45 (20%) | `renderOptions` 0.19 | 0.067 (3.0%) |
| B4 layer visibility | 2.01 | 3.46 | 1.43 (**71%**) | none | 0.40 (20%) | `renderLayers` 0.16 | 0.076 (3.8%) |
| B5 frame step | 2.20 | 3.78 | 1.16 (**53%**) | none | 0.79 (36%) | `renderFrames` 0.54, of which `revealFrame` 0.47 | 0.048 (2.2%) |
| B3 picker, color-change moves (1 in 8) | 0.33 per move | 2.20 | skipped while stroking | | 1.32 per render | `renderColors` 0.91 per render | 0.075 per render |
| B6 host status | 0.91 | 1.76 | not called (key unchanged) | none | no `render()` | `layoutFeedback` **0.69 (76%)**, from the toast show | |
| B2 pencil move | 0.18 | 3.04 | only at stroke end | | | `drawThumbs` 0.02 | |

Combining script and frame, `layoutChrome` is 38% of B1's measured main-thread time (2.54 of 6.72 ms), 26% of B4's and 19% of B5's. The rest of the frame is style, layout and paint, which follow from the class churn that `layoutChrome` causes but are not attributed to it here.

DOM writes per tool switch, attributed by method (an ad hoc run of 70 switches; MutationObserver records an attribute set even when the value is unchanged): `render()` 51 records, `layoutChrome()` 35 and `refitChrome()` 3.4. Nothing else writes. The largest kinds are `layoutChrome` toggling `data-docked` off and on (14.6, which ends in the same state), `render` rewriting `aria-pressed` on every rail button (9.9, of which 2 change), the options-bar rebuild (9.3 child-list records, a legitimate change on a tool switch), `data-tip` rewrites (7.9), `layoutChrome` `style` writes (7.3), and `hidden` (5.9 + 5.5). Most of the 96 writes per event are rewrites of an unchanged value.

The picker question raised by the challenger is answered. `Editor.pick` returns early when the color is unchanged (`editor.ts:1063`), so a drag emits `state` only when the picked color changes. In B3, exactly the 450 color-change moves (1 in 8 on 4 px stripes) wrote to the DOM, at 0.92 ms median, and the other 3,150 moves cost 0.090 ms with no DOM writes. Pain point 6 in 02 ("full render per move, even for the same color") is wrong. The real cost is one full `render()` (about 1.3 ms, mostly `renderColors`) per color change, with `layoutChrome` skipped while stroking.

## Results: HD real-editor scenarios

Full-coverage 1920x1080 and 3840x2160 documents, hardware GPU (`--gpu hardware`), 5 rounds. Strokes and pans are rAF-paced (one move per frame): the sample is the pointermove dispatch, "work" is the frame's main-thread time, and intervals are rAF-to-rAF on the headless 60 Hz clock.

**Strokes and pans (pacing):**

| Scenario | Doc | Throttle | Move dispatch median [95% CI] / p95 ms | Frame work p50 / p95 ms | rAF interval p50 / p95 ms | Intervals > 25 ms | LoAF /100 moves (longest ms) |
|---|---|---:|---|---|---|---:|---|
| Pencil stroke | 1080p, 1 layer | 1x | 0.130 [0.130, 0.130] / 0.29 | 0.74 / 1.84 | 16.6 / 17.8 | 0% | 0 |
| | 1080p, 8 layers | 1x | 0.135 [0.135, 0.140] / 0.35 | 1.19 / 2.90 | 16.6 / 17.9 | 0.1% | 0 |
| | 2160p, 1 layer | 1x | 0.155 [0.150, 0.155] / 0.40 | 1.19 / 3.47 | 16.7 / 18.0 | 0% | 0.08 (52) |
| | 2160p, 8 layers | 1x | 0.170 [0.165, 0.175] / 0.42 | 1.39 / 4.04 | 16.6 / 18.0 | 0.1% | 0.17 (91) |
| | 1080p, 1 layer | 4x | 0.435 [0.430, 0.445] / 1.34 | 3.01 / 9.81 | 16.6 / 18.0 | 0.3% | 0.3 (76) |
| | 1080p, 8 layers | 4x | 0.330 [0.300, 0.390] / 4.93 | 2.88 / 26.5 | 17.0 / 39.1 | 13.2% | 4.4 (307) |
| | 2160p, 1 layer | 4x | 0.640 [0.630, 0.675] / 2.61 | 3.76 / 19.5 | 16.7 / 21.7 | 1.8% | 1.5 (117) |
| | 2160p, 8 layers | 4x | 0.605 [0.605, 0.610] / 1.22 | 4.13 / 11.1 | 16.7 / 18.0 | 0% | 1.3 (111) |
| | 1080p, 1 layer | 6x | 1.23 [1.22, 1.24] / 3.25 | 8.73 / 22.4 | 16.7 / 23.4 | 3.9% | 2.3 (236) |
| | 1080p, 8 layers | 6x | 1.23 [1.22, 1.23] / 3.24 | 8.57 / 21.8 | 16.7 / 22.6 | 2.8% | 2.7 (191) |
| | 2160p, 1 layer | 6x | 1.19 [1.04, 1.21] / 3.86 | 5.88 / 30.7 | 16.7 / 31.4 | 14.9% | 1.9 (242) |
| | 2160p, 8 layers | 6x | 1.03 [1.02, 1.09] / 4.63 | 5.51 / 28.1 | 16.9 / 29.5 | 11.0% | 4.4 (178) |
| Pencil, phone viewport 390x844 at DPR 3 | 1080p, 8 layers | 4x | 0.470 [0.445, 0.580] / 1.22 | 1.70 / 5.61 | 16.7 / 18.1 | 0.2% | 0.9 (95) |
| | 2160p, 8 layers | 4x | 0.405 [0.400, 0.410] / 1.20 | 1.99 / 8.44 | 16.6 / 18.0 | 0.3% | 0.8 (138) |
| Hand-tool pan, 3 zoom steps in | 1080p, 8 layers | 1x | 0.065 [0.060, 0.065] / 0.29 | 0.56 / 1.33 | 16.6 / 18.1 | 0% | 0 |
| | 2160p, 8 layers | 1x | 0.050 [0.050, 0.050] / 0.075 | 0.34 / 1.06 | 16.6 / 17.8 | 0% | 0 |
| | 1080p, 8 layers | 4x | 0.210 [0.205, 0.210] / 0.40 | 1.46 / 4.48 | 16.6 / 17.9 | 0% | 0 |
| | 2160p, 8 layers | 4x | 0.220 [0.220, 0.225] / 0.65 | 2.01 / 10.3 | 16.7 / 18.6 | 0.2% | 0 |
| | 1080p, 8 layers | 6x | 0.410 [0.405, 0.410] / 1.20 | 2.84 / 10.7 | 16.7 / 18.2 | 0% | 0.08 (73) |
| | 2160p, 8 layers | 6x | 0.420 [0.415, 0.422] / 1.23 | 4.04 / 17.0 | 16.7 / 18.6 | 0.3% | 0.25 (94) |

The stroke A/A (1080p, 8 layers, 1x) gave a ratio of 1.02 [0.964, 1.04] with an MDE of ±5.4%. Strokes and pans hold 60 Hz on desktop at every size, because stroke redraws use dirty rectangles and pans do not recomposite. At 6x the 4K strokes miss 11 to 15% of frames. The 4x 1080p 8-layer run missed 13%, more than the 4K runs, which points at machine load during that run, so rerun it before relying on it.

**Whole-document changes (per event, script + frame):**

| Scenario | Doc | Throttle | Script median [95% CI] / p95 ms | Frame median / p95 ms | DOM writes | LoAF /100 (longest ms) |
|---|---|---:|---|---|---:|---|
| Layer visibility toggle | 1080p, 8 layers | 1x | 2.46 [2.30, 2.58] / 228 | 143 / 277 | 68 | 81 (320) |
| | 2160p, 8 layers | 1x | 2.62 [2.45, 2.85] / 644 | 570 / 1119 | 68 | 94 (1259) |
| | 1080p, 8 layers | 4x | 627 [519, 843] / 1516 | 765 / 1563 | 68 | 95 (1714) |
| | 2160p, 8 layers | 4x | 1504 [608, 2362] / 5619 | 2660 / 5600 | 68 | 101 (6300) |
| | 1080p, 8 layers | 6x | 218 [5.7, 631] / 1922 | 848 / 2051 | 68 | 93 (2606) |
| | 2160p, 8 layers | 6x | 2732 [1886, 3710] / 8006 | 3615 / 8808 | 68 | 101 (12828) |
| Frame step (".") | 1080p, 4 frames | 1x | 2.79 [2.65, 2.96] / 19.5 | 16.5 / 23.3 | 58 | 0 |
| | 2160p, 4 frames | 1x | 2.77 [2.51, 3.04] / 96.4 | 61.1 / 94.5 | 58 | 89 (112) |
| | 1080p, 4 frames | 4x | 8.26 [7.89, 8.86] / 78.7 | 51.3 / 72.1 | 58 | 106 (97) |
| | 2160p, 4 frames | 4x | 352 [345, 378] / 530 | 347 / 513 | 58 | 106 (663) |
| | 1080p, 4 frames | 6x | 93.9 [55.6, 115] / 171 | 93.5 / 145 | 58 | 91 (225) |
| | 2160p, 4 frames | 6x | 410 [342, 460] / 649 | 424 / 663 | 58 | 105 (1059) |
| Zoom step (+/-) | 1080p, 8 layers | 1x | 0.140 [0.130, 0.150] / 0.21 | 1.74 / 3.21 | 9.3 | 0 |
| | 2160p, 8 layers | 1x | 0.170 [0.160, 0.178] / 0.53 | 2.83 / 4.22 | 9.3 | 0 |
| | 1080p, 8 layers | 4x | 0.577 [0.425, 0.605] / 9.73 | 6.94 / 17.5 | 9.3 | 0 |
| | 2160p, 8 layers | 4x | 0.277 [0.170, 0.800] / 13.1 | 15.9 / 36.1 | 9.3 | 1.3 (55) |
| | 1080p, 8 layers | 6x | 1.81 [1.44, 2.04] / 32.6 | 19.2 / 44.1 | 9.3 | 7.5 (93) |
| | 2160p, 8 layers | 6x | 0.910 [0.347, 1.41] / 7.51 | 22.6 / 56.4 | 9.3 | 8.8 (103) |

At 4x and 6x the recomposite often lands inside the script window, because throttling delays the `MessageChannel` task past the next frame. For these rows, read script and frame together. The toggle's cost also depends on how many layers are visible (see below), so its medians mix states and its CIs are wide.

**Where the HD toggle time goes** (`profile=2`, which wraps every Workspace, Viewport, Editor and PixelDocument method, 2 rounds, 1x): 91% of script plus frame time at 4K (473 of 519 ms per event) and 80% at 1080p (114 of 142 ms) is `PixelDocument.composite`, called from `Viewport.draw` → `updateComposite`. Workspace UI work is about 1.5 ms of it: `layoutChrome` 1.1 ms, `render` 0.3 ms. Layer and frame thumbnails (`drawThumbs`) cost 0.04 ms per event. The composite is a full-document per-pixel blend whose cost grows with the number of visible translucent layers. Reproduced in Node on the frozen `core.js`: a 3840x2160 composite takes 1,032 ms with 7 visible translucent layers, 461 ms with 3 and 77 ms with 1, about 150 ms per translucent 4K layer, or 18 ns per blended pixel. Every visibility toggle and frame step recomposites the whole document. This belongs to the render track (01, 03), but it is the largest UI-visible stall in the editor: up to 1.3 s on this desktop and 6 to 13 s at 4x and 6x.

**HD memory** (`ui-hd-memory.mjs`, MiB above a blank editor after 3 forced GCs, CDP `Runtime.getHeapUsage`):

| Document | Cel data | JS heap after open | ArrayBuffers after open | After one stroke | After a visibility toggle |
|---|---:|---:|---:|---:|---:|
| 1920x1080, 1 layer | 7.9 | 0.1 | 15.8 | 16.2 | 16.2 |
| 1920x1080, 8 layers | 63.3 | 0.2 | 71.2 | 71.6 | 71.6 |
| 1920x1080, 4 frames | 31.6 | 0.2 | 39.6 | 39.9 | 39.9 |
| 3840x2160, 1 layer | 31.6 | 0.1 | 63.3 | 64.0 | 64.0 |
| 3840x2160, 8 layers | 253.1 | 0.2 | 284.8 | 285.5 | 285.5 |
| 3840x2160, 4 frames | 126.6 | 0.2 | 158.2 | 159.0 | 159.0 |

Memory is cel data plus one full-size composite buffer (one cel's size) and a few hundred KiB of history per stroke. Thumbnails and UI state are negligible. Canvas backing stores are not included (the stage canvas is viewport-sized). A 4K x 8 document needs about 285 MiB of ArrayBuffers, which is over the budget of many phones before history.

## Reactive core in isolation

`reactive-core` scenario: one state write plus the flush of its dependents, with no DOM. Each dependent derives a string and writes it to a plain slot only when it changed. Baseline: today's model, an event that runs a full `render()` with a `JSON.stringify` memo key per region. Candidates: the in-house prototype from 02, copied into `bench/browser/variants/reactive/_proto-reactive.mjs` with types stripped, and `@preact/signals-core` 1.14.5. The prototype flushes in a microtask, so `flush()` is called directly. The no-op microtask its scheduler still queues on each write is included in its time. 10 rounds, 15 trials, auto iterations, 1x. Times are in microseconds per write.

| Dependents | Who reads the written value | Memo key median µs | In-house prototype µs (ratio [95% CI]) | Preact signals-core µs (ratio [95% CI]) |
|---:|---|---:|---|---|
| 1 | all | 0.054 | 0.580 (10.8 [10.6, 10.9]) slower | 0.038 (0.70 [0.69, 0.71]) faster |
| 1 | one | 0.054 | 0.587 (10.8 [10.7, 11.1]) slower | 0.038 (0.70 [0.69, 0.71]) faster |
| 10 | all | 0.49 | 1.40 (2.84 [2.72, 3.05]) slower | 0.27 (0.54 [0.53, 0.58]) faster |
| 10 | one | 0.34 | 0.61 (1.80 [1.74, 1.86]) slower | 0.044 (0.13 [0.13, 0.13]) faster |
| 100 | all | 4.53 | 8.86 (1.96 [1.93, 1.99]) slower | 2.35 (0.52 [0.51, 0.53]) faster |
| 100 | one | 2.92 | 0.55 (0.19 [0.19, 0.19]) faster | 0.058 (0.020 [0.019, 0.020]) faster |

All 15 comparisons were significant after the Holm adjustment (p = 0.002, 10/10 rounds), with MDEs of ±1.7 to ±8.5%. The prototype A/A (10 dependents, all) gave 0.937 [0.875, 1.03], no significant difference.

Memory per signal and per binding (signal plus effect), from `node --expose-gc bench/browser/reactive-memory.mjs` with 20,000 objects:

| Implementation | Bytes per signal | Bytes per binding |
|---|---:|---:|
| Memo key (closure + last key) | 40 | 220 |
| In-house prototype | 552 | 1,081 |
| `@preact/signals-core` | 96 | 360 |

What this means:

- **The reactive core's speed does not matter at this scale.** The worst case, the prototype with 100 dependents that all change, costs 8.9 µs per write. A tool switch costs 1,630 µs. Any of the three cores is under 1% of an event. Choose the core on correctness, size and API, not on speed.
- **The prototype as written is the slowest candidate in 5 of 6 cases.** It allocates on every write (`[...n.subs]`, `[...queue]`, a `queueMicrotask` per write) and uses about 550 B per signal (a function plus three closure properties and a `Set`). It wins only where fine-grained updates are meant to win: 1 of 100 dependents changing, 5 times faster than the memo key. Preact is 2 to 50 times faster than the prototype and uses a sixth of the memory per signal. If the in-house core is kept, make it class-based with linked or array dependency lists, and check it against this scenario: matching Preact within 2x is a reasonable bar. With about 500 bindings the prototype costs about 0.5 MB, against 0.18 MB for Preact.

## Decision implications (against the thresholds in 02)

**Threshold 1: "If B1 shows `layoutChrome` at 60% or more of per-event main-thread time, the layout scheduler (step 8) goes first."** Met, as far as it is measurable here. `layoutChrome` is 71% of B1's script time (B4 71%, B5 53%), and it runs a second time in the observer frame on 85% of tool switches. Counting all frame rendering (style, layout and paint, some of it caused by layoutChrome's class churn), its directly attributed share is 38%. The rest of `render()` costs 0.40 to 0.79 ms per event, and `describeTips` 0.05 to 0.08 ms (2 to 4%). The hypothesis in 02 holds: the bindings are well under 1 ms, and the forced-layout chain dominates. **Recommendation: do step 8 first.** Gating `layoutChrome` on layout inputs alone would cut B1 script time from about 1.6 to about 0.5 ms (about −70%), remove about 35 of the 96 DOM writes per event and remove most of the 5.6 layouts per event. Two more targets the breakdown found: `layoutFeedback` is 76% of a host status update (B6: one forced layout per status change, through the toast), and `revealFrame` is 21% of a frame step.

**Threshold 2: "Adopt the reactive core only if, after steps 4 to 6, B1 and B3 script time drops by 30% or more and DOM writes by 50% or more, with TTI (B7) within +5% and size within 1.5 KiB."**

- Measure it against a post-step-8 baseline, not against today's numbers. Otherwise the layout scheduler's gain (about 70% of B1) is credited to signals. After step 8, B1's script is about 0.5 ms, of which `render()` is about 0.45. A 30% drop then means signals must remove about 0.15 ms per tool switch, which is plausible only if the options-bar rebuild (0.19 ms) becomes a keyed update.
- **B3 is the wrong gate for script time.** 7 of 8 picker moves already cost 0.09 ms and do no rendering, because `pick` returns early. The cost to attack is about 1.3 ms per color change (`renderColors` 0.91 ms). Gate on that ("B3 color-change moves"), which `ui-report.mjs` prints.
- **DOM writes (−50%) is reachable, but mostly without signals.** Of about 96 records per tool switch, about 35 are `layoutChrome` churn (step 8 removes them), and most of `render()`'s 51 rewrite unchanged values (`aria-pressed` on every button, `data-tip`, `aria-label`, `hidden`). A write-if-changed helper removes those whether or not signals arrive. Credit signals only with what remains after step 8 and write-if-changed.
- TTI baseline (B7): 20.1 ms [19.4, 21.0] warm at 1x (ready 11.3 ms), 66.5 ms cold, and 238 ms warm at 4x. The +5% budget is about 1 ms at 1x. That is tight but measurable, since the A/A MDE for 1x event scenarios was ±6%: use 10 or more rounds interleaved with the frozen build. Effect creation for several hundred bindings at the prototype's 1 KB each must fit in it.
- Leak baseline (B8): flat. The refactor must keep it flat (`ui-leaks.mjs`, 50 cycles).

**For the stack refactor as a whole (owner's HD and mobile concern):** the UI update model is not where HD hurts. Strokes, pans and zooms at 4K stay within a frame on desktop, and mostly at 4x. The stalls come from full-document recomposites on layer visibility and frame changes: 0.14 to 1.3 s at 1x and up to 13 s at 6x on 4K x 8 translucent layers. Their memory, about 285 MiB of buffers for 4K x 8, is also a phone risk. Those belong in the render backend decision (01, 03). A cached composite of the layers below and above the changed one, or a GPU compositor, would turn a visibility toggle into a single layer pass. The same scenarios (`ui-hd-layer-toggle`, `ui-hd-frame-step`) are the baseline for that work.

## Files

- Scenarios: `bench/browser/scenarios/ui-tool-switch.mjs`, `ui-pencil-stroke.mjs`, `ui-picker-drag.mjs`, `ui-layer-visibility.mjs`, `ui-frame-step.mjs`, `ui-host-status.mjs`, `ui-first-input.mjs`, `ui-mount-unmount.mjs`, `ui-hd-stroke.mjs`, `ui-hd-pan.mjs`, `ui-hd-zoom.mjs`, `ui-hd-layer-toggle.mjs`, `ui-hd-frame-step.mjs`, `reactive-core.mjs`
- Variants: `bench/browser/variants/ui/*.mjs` (helpers `_editor.mjs`, `_stroke.mjs`, `_hd.mjs`), `bench/browser/variants/reactive/*.mjs`
- Scripts: `bench/browser/ui-leaks.mjs`, `ui-hd-memory.mjs`, `reactive-memory.mjs`, `ui-report.mjs`
- Results: `bench/results/ui/*.md` (summaries; raw `*.json` are gitignored), frozen build `bench/browser/builds/ca0823c/` (gitignored)
- Dependency: `@preact/signals-core` ^1.14.5 added as a devDependency, used only by `bench/browser/variants/reactive/preact.mjs` and `reactive-memory.mjs`. Nothing in `src/` imports it.
