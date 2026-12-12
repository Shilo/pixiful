# Drawing and release performance

December 12, 2026 · [Previous performance review](27-performance-regression-review.md) · [Original comparison](26-historical-comparison.md)

## What a painter will notice

A wide pencil leaves more time for the browser to draw the next frame. On a four-layer HD image at 25% zoom, the Pixel 8 Pro took **0.87 ms** to handle a typical 32 px movement. The previous PR build took 2.16 ms and the November build took 6.78 ms. On the phone, even the 95th percentile fell from 6.69 ms on the previous build to 1.28 ms. These are input handler times. The screen still refreshes at its own rate.

Ordinary controls stay at their resting opacity throughout a stroke. Dragging over a button keeps painting. A second touch can still reach the canvas, and Zen mode retains its separate behavior. There is no new setting.

**Both earlier regressions improved against the previous PR build.**

- In Windows Chromium the last movement through the task after the release frame fell from 36.66 to 35.08 ms. Time after that frame callback began fell from 2.59 to 0.74 ms. The November comparison for the full interval was 34.50 to 35.08 ms and inconclusive. The test intentionally spans two animation ticks, about 33.3 ms in all three builds. It cannot measure physical display latency.
- In Windows Firefox release dispatch fell from 0.62 to 0.33 ms, also faster than November's 0.48 ms. Movement fell from 3.11 to 0.49 ms. This is where doing less work on release matters. Waiting for a screen refresh still dominates the longer measurement.

**Windows WebKit still has uneven frame timing.** Dispatch fell from 1.40 to 0.46 ms for movement and 0.74 to 0.46 ms for release against the previous PR build. The diagnostic from callback entry to the next task increased from 27.22 to 28.50 ms (adjusted p = .027). The full last-move interval was essentially unchanged at 92.78 versus 92.71 ms, with a higher sample p95 of 107.45 ms versus 94.39 ms. Eight release samples cannot establish a tail-latency trend. The full interval remains faster than November's 123.11 ms. No evidence here warrants changing the WebKit rendering backend.

## What changed and what stayed

[Pointer handling](../../../src/ui/workspace.ts) relies on the canvas's existing captured mouse on mouse-only systems. Touch, pen, keyboard, hybrid screens, Zen and the first-mark hint keep the stroke state they need. Removing the fade also removes a timer and a computed style read. Switching immediately to half opacity did not establish a win in the five-arm Chromium diagnostic. The previous [joint fade and hit-testing experiment](27-performance-regression-review.md) motivated testing the captured-mouse path separately.

[The brush](../../../src/editor/editor.ts) shares one footprint with the cursor until size or shape changes. Square and round tips have contiguous rows. Ordinary stamps clip and fill those spans, while selections, symmetry, alpha lock and the single-pixel path retain per-pixel checks. The dirty bounds still describe the clipped stamp.

In the measured build, [undo preparation](../../../src/core/document.ts) copied each original tile once and refreshed redo data after each changed sample. The [review fix](#review-after-the-timed-comparison) batches repeated samples within those tiles. Release still checks actual changes and commits one history entry. The temporary pixel budget is 256 tiles × 32 × 32 × two four-byte images, or 2 MiB. Larger strokes fall back to the original strip path. Prepared history can retain more small patch headers than merged strips. Small brushes, hosted sessions, existing selections and mirrors start on the ordinary path. Copying just the original or reserving space for redo without filling it did not reliably beat November in Firefox. With both images prepared, an eight-round Firefox comparison dropped release from 1.22 to 0.37 ms against the span-only build (ratio 0.303 [0.129, 0.442], adjusted p = .011). Move dispatch was 0.51 and 0.54 ms respectively, inconclusive. Seed 3371. A first run lost foreground focus and was discarded.

**Transparency and shadows.** Backdrop blur was already off by default. In seven interleaved rounds of HD panning at fit, we compared the steady-control build with solid panels without panel shadows, then also disabled the artboard shadow. Median frame intervals were 16.68 / 16.67 / 16.67 ms on Chromium and 16.65 / 16.68 / 16.71 ms on the Pixel. No significant improvement in dispatch, frame work or intervals on either device. The test used 40 moves, four layers, no zoom steps, a duplicate control and seed 3331. We kept the resting colors and shadows. This does not cover host-supplied custom blur.

## Review after the timed comparison

The tables below identify the measured code precisely. A subsequent review fix in `577965de` detaches the prepared pixel arrays when history takes ownership. A probe that reused a finished internal edit reproduced a corrupted redo before this fix. The new regression test and 400 randomized comparisons against the per-pixel implementation passed afterward. The AI results strip also keeps its resting opacity during strokes.

The reviewer found extra copying on repeated small moves within the same tiles. With the fix, reaching a new tile or releasing the stroke flushes pending redo data. It still refreshes the last sample, and direct writes bypass the cache. The 2 MiB limit remains. Long 4K strokes can exceed it, so the HD release gains should not be extrapolated to them.

A second review compared prepared and ordinary history on 2,000 randomized scripts and 60 larger scripts that exercised the tile limit. Both suites passed on rerun. They covered repeated edits, cancellation, stale edit reuse, undo and redo. The separate 400 brush comparisons included 200 pencil and 200 eraser cases, with 126 canceled strokes.

After review, type checking, localization, both builds, all size checks and 1,553 unit tests passed with 17 unit skips. The editor was 119,677 bytes gzip, and first interaction was 145,354 bytes gzip. The focused browser rerun passed 30 cases with 12 configured skips. The earlier run across Canvas 2D, WebGL 2 and explicit WebGPU included 343 passes and 35 skips.

The revised code also passed the checked-in stroke benchmark's correctness checks alongside two copies of P. All 33 measured strokes had matching native artwork hashes within their run and restored their original pixels on undo. This check used two rounds in each headless Windows browser engine and five on foreground Pixel Chrome, seed 3407, no warmup. These shorter checks verify the fix and the new timing fields. They do not replace the foreground timing tables.

## Measurements

N is the Canvas 2D tag [pre-optimizations](https://github.com/Shilo/pixiful/commit/c861684cb035e5a3b152572a849d66212309e3ce). It precedes the November 30 Move work and the December campaign. P is the previous PR production code `e885eea2`. F is `39cb8134`, including steady controls from `e5c19171`. The automatic renderer was unchanged between P and F. They used WebGL 2 on the machines where available. The benchmark and documentation commits that follow do not change editor behavior.

Times are median / p95 in milliseconds. The comparison is F divided by N, with a round-clustered 95% bootstrap interval and Holm-adjusted Mann–Whitney p. The last column gives the duplicate N median and adjusted p against N. A smaller ratio means less elapsed time. A confidence interval crossing one or adjusted p at least .05 leaves a difference unresolved.

| Device | Metric | N | P | F | F/N [95% CI] | p | N repeat / p |
|---|---|---:|---:|---:|---:|---:|---:|
| Chromium | Move | 5.11 / 9.5 | 3.25 / 4.92 | 0.97 / 1.3 | 0.19 [0.124, 0.346] | 0.003 | 5.65 / 0.270 |
| Chromium | Release | 2.8 / 4.13 | 1.42 / 2.06 | 0.45 / 0.53 | 0.162 [0.049, 0.298] | 0.003 | 3.33 / 0.189 |
| Chromium | Frame work | 5.46 / 12.67 | 3.61 / 6.16 | 1.29 / 3.38 | 0.236 [0.172, 0.331] | 0.003 | 5.95 / 0.156 |
| Chromium | Last move to task | 34.5 / 34.77 | 36.66 / 36.93 | 35.08 / 35.28 | 1.017 [0.971, 1.026] | 0.431 | 34.68 / 0.344 |
| Chromium | Frame clock | 33.31 / 33.36 | 33.34 / 33.46 | 33.34 / 33.37 | 1.001 [0.999, 1.004] | 0.567 | 33.3 / 0.958 |
| Chromium | Callback to task | 0.82 / 0.94 | 2.59 / 2.86 | 0.74 / 0.8 | 0.899 [0.26, 1.384] | 0.207 | 0.8 / 0.793 |
| Firefox | Move | 6.54 / 8.75 | 3.11 / 6.72 | 0.49 / 0.84 | 0.075 [0.039, 0.088] | 0.003 | 6.43 / 0.128 |
| Firefox | Release | 0.48 / 0.89 | 0.62 / 1.04 | 0.33 / 0.55 | 0.687 [0.406, 0.822] | 0.022 | 0.53 / 0.989 |
| Firefox | Frame work | 7.24 / 13.02 | 3.86 / 13.7 | 0.95 / 11.43 | 0.131 [0.11, 0.175] | 0.003 | 6.94 / 0.713 |
| Firefox | Last move to task | 38.31 / 39.12 | 36.6 / 38.16 | 36.86 / 38.38 | 0.962 [0.918, 0.993] | 0.062 | 38.08 / 0.674 |
| Firefox | Frame clock | 33.33 / 33.34 | 33.34 / 33.34 | 33.34 / 33.34 | 1 [1, 1.001] | 0.428 | 33.33 / 0.776 |
| Firefox | Callback to task | 0.96 / 1.03 | 3.3 / 4.06 | 2.84 / 4.2 | 2.958 [0.957, 4.163] | 0.115 | 1.05 / 0.169 |
| WebKit | Move | 4.03 / 10.58 | 1.4 / 4.72 | 0.46 / 1.19 | 0.114 [0.11, 0.124] | 0.003 | 3.94 / 0.247 |
| WebKit | Release | 0.9 / 0.99 | 0.74 / 1.01 | 0.46 / 0.62 | 0.511 [0.2, 0.63] | 0.003 | 0.89 / 0.671 |
| WebKit | Frame work | 30.91 / 46.62 | 31.08 / 47.18 | 30.9 / 47.38 | 1 [0.997, 1.002] | 1.000 | 30.91 / 1.000 |
| WebKit | Last move to task | 123.11 / 125.15 | 92.78 / 94.39 | 92.71 / 107.45 | 0.753 [0.74, 0.918] | 0.004 | 123.12 / 0.495 |
| WebKit | Frame clock | 72.15 / 82.09 | 65.76 / 66.71 | 63.93 / 78.2 | 0.886 [0.855, 1.071] | 0.132 | 71.97 / 0.958 |
| WebKit | Callback to task | 51.1 / 52.13 | 27.22 / 27.91 | 28.5 / 29.75 | 0.558 [0.529, 0.807] | 0.041 | 50.72 / 0.431 |
| Pixel | Move | 6.78 / 11.25 | 2.16 / 6.69 | 0.87 / 1.28 | 0.128 [0.114, 0.136] | <.001 | 7.17 / 0.104 |
| Pixel | Release | 2.89 / 4.82 | 3.08 / 3.31 | 0.8 / 1.19 | 0.278 [0.193, 0.343] | <.001 | 3.35 / 1.000 |
| Pixel | Frame work | 8.06 / 13.45 | 3.94 / 7.72 | 1.78 / 4.33 | 0.22 [0.204, 0.241] | <.001 | 8.44 / 0.273 |
| Pixel | Last move to task | 35.27 / 37.97 | 35.55 / 35.88 | 35.39 / 36.19 | 1.003 [0.985, 1.01] | 1.000 | 35.39 / 1.000 |
| Pixel | Frame clock | 33.35 / 33.39 | 33.32 / 33.36 | 33.31 / 33.39 | 0.999 [0.998, 1] | 0.817 | 33.32 / 0.817 |
| Pixel | Callback to task | 1.25 / 1.42 | 1.74 / 2.33 | 1.37 / 1.96 | 1.096 [0.98, 1.341] | 0.323 | 1.27 / 0.880 |

### Direct check against the previous PR

The direct family compares F against P and the two N copies against one another for each metric. The first table compares each of the other three arms against N. Each family uses round medians for the rank test and 2,000 bootstrap resamples of rounds for the median ratio. Adjustment is within a run and metric. These are workload-specific comparisons.

| Device | Metric | F/P [95% CI] | p | N repeat p |
|---|---|---:|---:|---:|
| Chromium | Move | 0.299 [0.195, 0.497] | 0.020 | 0.270 |
| Chromium | Release | 0.318 [0.087, 0.701] | 0.002 | 0.189 |
| Chromium | Frame work | 0.357 [0.27, 0.66] | 0.020 | 0.156 |
| Chromium | Last move to task | 0.957 [0.918, 0.997] | 0.048 | 0.172 |
| Chromium | Callback to task | 0.284 [0.088, 0.5] | 0.011 | 0.793 |
| Firefox | Move | 0.158 [0.093, 0.294] | 0.002 | 0.128 |
| Firefox | Release | 0.532 [0.375, 0.771] | 0.009 | 0.562 |
| Firefox | Frame work | 0.246 [0.192, 0.316] | 0.002 | 0.713 |
| Firefox | Last move to task | 1.007 [0.95, 1.084] | 1.000 | 1.000 |
| Firefox | Callback to task | 0.861 [0.444, 1.726] | 0.637 | 0.339 |
| WebKit | Move | 0.329 [0.315, 0.35] | 0.002 | 0.247 |
| WebKit | Release | 0.622 [0.247, 0.781] | 0.002 | 0.671 |
| WebKit | Frame work | 0.994 [0.988, 1.003] | 0.312 | 0.833 |
| WebKit | Last move to task | 0.999 [0.985, 1.15] | 0.990 | 0.990 |
| WebKit | Callback to task | 1.047 [1.003, 1.082] | 0.027 | 0.431 |
| Pixel | Move | 0.401 [0.385, 0.417] | <.001 | 0.104 |
| Pixel | Release | 0.261 [0.225, 0.328] | <.001 | 0.850 |
| Pixel | Frame work | 0.45 [0.408, 0.483] | <.001 | 0.273 |
| Pixel | Last move to task | 0.995 [0.981, 1.011] | 1.000 | 1.000 |
| Pixel | Callback to task | 0.786 [0.655, 0.989] | 0.042 | 0.880 |

### Reproducing the run

Use [the browser runner](../../../bench/browser/run.mjs) with four interleaved `ui/hd-stroke?lib=/bench/browser/builds/<build>/index.js` variants in N/P/F/N order. Set `--foreground --trials 1 --warmup 1 --iterations 1` and pass the following individually via `--param` — `moves=16`, `size=32`, `zoom=0.25`, `samples=1`, `layers=4`, `releaseFrame=1`, `verify=1`. Use eight rounds on Windows, headed, hardware Chromium seed 3393, Firefox 3391 and WebKit 3395. Use ten rounds with seed 3389, `pointer=touch` and Android Chrome over USB CDP on the Pixel. Windows WebKit is not an iPhone test.

Move and release measure synchronous input dispatch. Frame work measures time through the next task during the paced drag. Last move to task includes the final move, its draw, release, another animation callback and the subsequent task. Frame clock is the difference between the two animation timestamps. Callback to task starts when the final callback runs. Medians of these intervals need not add up. The timed diagnostic also recorded intermediate timestamps. [The checked-in harness](../../../bench/browser/variants/ui/_hd.mjs) retains the two extra measurements used here.

All 136 measured drags passed foreground, page error, geometry, native image hash, landmark and undo checks. Hashes are compared across builds on the same device. The WebGL 2 production journeys on Windows and the USB Pixel each checked 1,024 artwork pixels through editing, undo, redo, recovery and reopening. Both also passed the host control, dialog and mixed pointer probes. Synthetic pen input does not cover a physical stylus.

The library editor chunk measured 119,677 bytes gzip against a 119,808-byte target. First interaction measured 145,341 against 145,408. Type checking, both builds, strict size checks and localization passed. Unit tests had 1,552 passes and 17 skips. The focused mouse stroke test caught the previous opacity transition before the fix. The new mouse, touch and pen cases passed in all three Windows browser engines.
