# Pixiful performance follow-up before merge

December 12, 2026 · [Original historical comparison](26-historical-comparison.md) · [Pull request](https://github.com/Shilo/pixiful/pull/3)

The final build in this report is the previous PR build in the [subsequent brush and release comparison](28-brush-and-release.md). That comparison supersedes the brush timings and revisits both release regressions.

## What changes while drawing

**A large drawing finishes updating sooner.** Compared with the November 30 tag, the final build cut the median time to step through an HD animation without a pause from 69 to 47 ms on the USB Pixel 8 Pro and from 102 to 28 ms on Windows Chromium. The median longest gap during a step fell from 69 to 19 ms on the Pixel and from 102 to 17 ms on Windows. A [separate comparison against December 6](#rechecking-the-original-layer-visibility-result) measured an eight-layer visibility change. It took 98 → 82 ms on the Pixel and 162 → 69 ms on Windows.

**Tool shortcuts do less work.** On the phone, the median time from the shortcut through the next task fell from 12.39 to 6.39 ms. The visible change was much smaller, from 16.94 to 16.49 ms. The desktop shortcut result was inconclusive. For 4K panning the extra 0.015 ms per dispatch on the phone disappeared in a controlled repeat.

**The package fits both original limits.** The browser can start drawing without downloading host controls or the styles for dialogs. A host that calls `getController()` still pays for those controls. The dialog code is prefetched in idle time.

**Brush movement is faster on both devices.** With a 32 px brush over four full HD layers at 25% zoom, the final build reduced the median time to handle one movement from 5.89 to 3.61 ms on Windows Chromium and from 6.79 to 2.19 ms on the Pixel compared with November 30. The interval from the last movement through the frame task after release was 1.86 ms longer on Windows Chromium. The Pixel difference was inconclusive. The [other browser results](#final-production-code-against-the-november-tag) show why input processing and frame timing need separate measurements.

**Moving a selection takes less time than in the November build.** With the final production code, a full 12-move drag through placement fell from 1,031 to 292 ms on Windows Chromium and from 1,548 to 323 ms on the Pixel. That means 72% and 79% less waiting respectively. The [final comparison](#final-production-code-against-the-november-tag) uses the independent Pixel repeat because the first run’s two baseline measurements differed.

**Hosts can replace large sets of animation clips faster.** With 256 clips of 31 positions referencing frames in document order, installation fell from 16.80 to 0.82 ms on Windows and from 39.45 to 1.35 ms on the Pixel. When all the clips pointed to the first four frames, the installation difference was inconclusive. This isolates the public API call between two December 12 builds. It excludes drawing the filmstrip.

## What was measured

- **N** is [pre-optimizations](https://github.com/Shilo/pixiful/tree/pre-optimizations), the annotated tag on `c861684cb035e5a3b152572a849d66212309e3ce`. It precedes the November 30 Move and timeline work, December minification, and both GPU backends. Some earlier caching already existed.
- **A** is the previously frozen December 6 editor `ca0823cd`. It is the parent of the first production optimization in the December campaign. Starting at the introduction of WebGL 2 would miss earlier work.
- **B** is this PR before follow-up fixes, `d8ca61ab`. **G** is an intermediate local build with the input and startup changes before the final blending loop. **J** is `e2f65054`. **K** is `73b6367f`, which also skips a redundant layout when the unsaved dot changes. **M** is `d3e696eb` with the review fixes for clip validation and layout reuse. **P** is the local prototype applying a deferred style read to all input devices. **Q** is `b421aa92`, restricted to a fine primary pointer with hover. **R** is `92f0ee21`, which uses the pointer that started the stroke and restores clip validation order. Letters are local to this report.
- Same Windows machine, Pixel 8 Pro and [harness and statistical method](26-historical-comparison.md#how-to-read-the-measurements) as the first comparison. Windows ran headed with native foreground checks. Android Chrome ran on the phone via USB with page focus checks. No timed run overlapped another on the same device. The phone reported both normal and light thermal status during the campaign. Clock speed varied. Compare within a row only.
- In the tables, **before** and **candidate** are median / p95 milliseconds. The ratio divides the candidate by the first baseline, with a round-clustered 95% bootstrap interval. The next column is the adjusted Mann–Whitney p value. The last numeric column gives the duplicate baseline median and its adjusted p. For each metric in a run, the Holm correction covers all comparisons against the first baseline, including the duplicate baseline and all parameter combinations. Direct comparisons between two candidates use a separate correction for the candidate pair and the duplicate baseline pair. The confidence intervals describe individual ratios. A win requires p below .05, an interval wholly below one and no split between the controls. A split calls for a repeat. Unclear results do not establish equality. Small runs give imprecise tails.
- A step or visibility change ends after the new artwork is presented by the editor. The gap is the longest observed interval between tasks during that change. Brush move and release measure synchronous dispatch. The frame task includes the wait for the next animation frame and task. None measures physical display latency. The brush harness verifies landmarks, exact whole-cel digests across builds, one history entry and exact undo.


**Correction to this follow-up.** An earlier version sometimes used raw p values for secondary timings. After adjustment, three findings about intermediate builds are inconclusive. Two were in the tables, the Windows pan task in G (p = .054) and the Pixel last move to frame task in Q (p = .105). The third was the release-to-frame timing in the separate Pixel Q repeat (p = .054), previously described as slower in the text. The correction leaves the measured times, ratios and conclusions about the final build unchanged.

## Compared with the tagged November build

| Device | Workflow | Before | Candidate | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | Brush release (K vs Nov) | 3.69 / 5.98 | 2.32 / 3.01 | 0.629 [0.363, 1.22] | 0.104 | 3.52 / 0.637 | unclear |
| Chromium | Cold library (K vs Nov) | 540.79 / 542.83 | 378.59 / 392.73 | 0.7 [0.698, 0.71] | 0.004 | 534.81 / 1.000 | faster |
| Chromium | HD brush move (K vs Nov) | 4.99 / 8.93 | 3.5 / 5.15 | 0.702 [0.314, 1.26] | 0.081 | 4.95 / 0.793 | unclear |
| Chromium | HD rapid step (K vs Nov) | 102.08 / 133.84 | 31.66 / 67.49 | 0.31 [0.239, 0.358] | 0.002 | 105.56 / 0.495 | faster |
| Chromium | HD rapid step gap (K vs Nov) | 102.06 / 133.83 | 21.43 / 25.62 | 0.21 [0.174, 0.231] | 0.002 | 105.55 / 0.495 | faster |
| Chromium | Last move to frame task (K vs Nov) | 34.44 / 34.84 | 41.6 / 44.54 | 1.21 [1.18, 1.26] | 0.002 | 34.33 / 0.958 | slower |
| Chromium | Masked Move dispatch (K vs Nov) | 69.52 / 81.58 | 4.92 / 9.51 | 0.071 [0.067, 0.083] | 0.004 | 68.95 / 0.277 | faster |
| Chromium | Release to frame task (K vs Nov) | 17.7 / 18.16 | 24.71 / 27.34 | 1.4 [1.34, 1.51] | 0.002 | 17.55 / 0.713 | slower |
| Pixel | Brush release (K vs Nov) | 3.07 / 3.96 | 3.32 / 3.7 | 1.08 [0.795, 1.35] | 1.000 | 3.08 / 1.000 | unclear |
| Pixel | Cold library (K vs Nov) | 645.64 / 661.68 | 521.34 / 541.22 | 0.807 [0.8, 0.84] | 0.004 | 644.97 / 0.898 | faster |
| Pixel | HD brush move (K vs Nov) | 8.82 / 12.09 | 2.02 / 8.42 | 0.228 [0.215, 0.242] | 0.002 | 8.83 / 0.713 | faster |
| Pixel | HD rapid step (K vs Nov) | 78.43 / 89.23 | 48.79 / 73.9 | 0.622 [0.588, 0.688] | 0.004 | 76.66 / 0.495 | faster |
| Pixel | HD rapid step gap (K vs Nov) | 78.38 / 89.2 | 18.54 / 26.44 | 0.237 [0.216, 0.275] | 0.002 | 76.63 / 0.495 | faster |
| Pixel | Last move to frame task (K vs Nov) | 35.71 / 39.66 | 35.81 / 36.8 | 1 [0.962, 1.03] | 0.875 | 36.37 / 0.636 | unclear |
| Pixel | Masked Move dispatch (K vs Nov) | 156.52 / 184.7 | 6.35 / 16.5 | 0.041 [0.04, 0.043] | 0.004 | 155.95 / 1.000 | faster |
| Pixel | Release to frame task (K vs Nov) | 18.71 / 22.33 | 19.13 / 20.55 | 1.02 [0.934, 1.09] | 0.987 | 19.22 / 0.987 | unclear |

### R against the same tag

The November build and R used identical geometry and one sample per move at 0.25 zoom. In this run the time from the last desktop move through the frame task fell from the earlier candidate's 41.6 ms to 35.89 ms across separate runs. It was still 1.48 ms slower than the tagged build within the new run. The gap on the Pixel was inconclusive. This is a different brush workload from the four-sample December comparison.

| Device | Workflow | November | R | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | Brush release (R vs Nov) | 3.02 / 3.61 | 1.74 / 2.55 | 0.575 [0.315, 0.733] | <.001 | 2.85 / 0.665 | faster |
| Chromium | Cold library (R vs Nov) | 527.15 / 551.8 | 380.3 / 384.65 | 0.721 [0.698, 0.732] | 0.004 | 532.96 / 0.798 | faster |
| Chromium | HD brush move (R vs Nov) | 5.55 / 9.19 | 3.05 / 5.03 | 0.55 [0.392, 0.667] | <.001 | 5.34 / 0.214 | faster |
| Chromium | HD rapid step (R vs Nov) | 102.96 / 136.12 | 24.42 / 42.77 | 0.237 [0.217, 0.306] | 0.002 | 104.45 / 0.875 | faster |
| Chromium | HD rapid step gap (R vs Nov) | 102.95 / 136.1 | 17.94 / 26.35 | 0.174 [0.162, 0.179] | 0.002 | 104.44 / 0.875 | faster |
| Chromium | Last move to frame task (R vs Nov) | 34.41 / 35.65 | 35.89 / 37.31 | 1.04 [1.01, 1.07] | 0.026 | 34.48 / 0.885 | slower |
| Chromium | Masked Move dispatch (R vs Nov) | 68.52 / 79.49 | 4.04 / 7.49 | 0.059 [0.049, 0.064] | 0.004 | 67.88 / 0.201 | faster |
| Chromium | Full masked drag (R vs Nov) | 1029.47 / 1036.61 | 292.80 / 294.42 | 0.284 [0.281, 0.286] | 0.004 | 1030.20 / 1.000 | faster |
| Chromium | Release to frame task (R vs Nov) | 17.63 / 18.8 | 18.76 / 20.46 | 1.06 [0.998, 1.12] | 0.070 | 17.79 / 0.436 | unclear |
| Pixel | Brush release (R vs Nov) | 3.13 / 4.59 | 3.15 / 3.95 | 1.01 [0.774, 1.37] | 0.977 | 2.74 / 0.871 | unclear |
| Pixel | Cold library (R vs Nov) | 637.47 / 682.35 | 538.45 / 551.81 | 0.845 [0.774, 0.859] | 0.004 | 652.5 / 0.523 | faster |
| Pixel | HD brush move (R vs Nov) | 7.37 / 10.88 | 2.12 / 6.39 | 0.288 [0.265, 0.313] | <.001 | 6.93 / 0.470 | faster |
| Pixel | HD rapid step (R vs Nov) | 82.36 / 106.99 | 47.95 / 85.63 | 0.582 [0.55, 0.663] | 0.004 | 85.38 / 0.875 | faster |
| Pixel | HD rapid step gap (R vs Nov) | 82.3 / 106.83 | 18.42 / 30.16 | 0.224 [0.206, 0.251] | 0.002 | 85.22 / 0.875 | faster |
| Pixel | Last move to frame task (R vs Nov) | 37.75 / 42.44 | 35.69 / 37.44 | 0.945 [0.893, 1.02] | 0.252 | 35.2 / 0.252 | unclear |
| Pixel | Masked Move dispatch (R vs Nov) | 158.09 / 191.71 | 6.44 / 14.3 | 0.041 [0.039, 0.042] | 0.004 | 157.16 / 0.201 | faster |
| Pixel | Full masked drag (R vs Nov) | 2389.74 / 2451.70 | 359.14 / 363.10 | 0.150 [0.146, 0.152] | 0.004 | 2362.49 / 0.371 | faster |
| Pixel | Release to frame task (R vs Nov) | 20.67 / 24.93 | 18.64 / 20.67 | 0.902 [0.818, 1.03] | 0.175 | 18.19 / 0.138 | unclear |

### Final production code against the November tag

These runs compare the November 30 Canvas 2D build (`c861684c`) with the final production code (`e885eea2`). The final build used WebGL 2 for all measured brush strokes. A full drag uses [the gesture timer](../../../bench/browser/variants/ui/image-move.mjs) from lift through 12 paced movements, placement and presentation. The default Move sample measures one pointer-move dispatch. The first Pixel drag had a split between the two copies of November, so use the independent repeat. The cel hashes matched across builds in every measured drag and brush run.

| Device | Workflow | Before | Candidate | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | Full masked drag | 1031.48 / 1039.25 | 292.38 / 294.67 | 0.283 [0.282, 0.285] | 0.004 | 1037.46 / 0.701 | faster |
| Pixel | Full masked drag | 1554.34 / 1589.37 | 329.29 / 335.21 | 0.212 [0.209, 0.214] | 0.004 | 1529.52 / 0.015 | control split |
| Pixel | Full masked drag repeat | 1548.10 / 1644.02 | 323.01 / 338.62 | 0.209 [0.204, 0.211] | <.001 | 1566.09 / 0.536 | faster |
| Chromium | HD rapid step | 101.77 / 124.51 | 27.96 / 53.65 | 0.275 [0.233, 0.306] | 0.002 | 102.35 / 0.875 | faster |
| Pixel | HD rapid step | 68.73 / 74.98 | 46.75 / 51.19 | 0.680 [0.668, 0.695] | 0.002 | 69.54 / 0.128 | faster |
| Chromium | HD rapid step gap | 101.77 / 124.50 | 17.04 / 25.97 | 0.167 [0.152, 0.186] | 0.002 | 102.34 / 0.875 | faster |
| Pixel | HD rapid step gap | 68.69 / 74.90 | 18.71 / 23.31 | 0.272 [0.259, 0.279] | 0.002 | 69.51 / 0.128 | faster |
| Chromium | Brush move at 25% zoom | 5.89 / 10.20 | 3.61 / 4.93 | 0.614 [0.375, 0.662] | <.001 | 5.70 / 0.564 | faster |
| Pixel | Brush move at 25% zoom | 6.79 / 11.05 | 2.19 / 6.94 | 0.322 [0.302, 0.340] | <.001 | 7.29 / 0.100 | faster |
| Chromium | Last move to frame task | 34.55 / 34.73 | 36.41 / 37.22 | 1.05 [1.02, 1.06] | 0.007 | 34.41 / 0.564 | slower |
| Pixel | Last move to frame task | 34.95 / 44.00 | 35.54 / 36.53 | 1.02 [0.917, 1.04] | 0.121 | 35.16 / 1.000 | unclear |

| Firefox | Brush move at 25% zoom | 6.67 / 10.14 | 3.43 / 6.96 | 0.514 [0.469, 0.554] | <.001 | 6.72 / 1.000 | faster |
| Firefox | Brush release | 0.52 / 0.656 | 0.72 / 1.05 | 1.385 [1.032, 1.679] | 0.034 | 0.52 / 0.625 | slower |
| Firefox | Release to frame task | 21.96 / 23.47 | 19.62 / 22.64 | 0.893 [0.824, 0.991] | 0.027 | 22.38 / 0.825 | faster |
| Firefox | Last move to frame task | 38.78 / 40.24 | 35.82 / 39.14 | 0.924 [0.892, 0.993] | 0.027 | 39.26 / 0.860 | faster |
| WebKit | Brush move at 25% zoom | 4.27 / 11.79 | 1.72 / 5.93 | 0.403 [0.326, 0.464] | <.001 | 4.38 / 0.627 | faster |
| WebKit | Brush release | 0.98 / 2.04 | 0.76 / 1.06 | 0.776 [0.600, 1.089] | 0.057 | 0.86 / 0.038 | control split |
| WebKit | Release to frame task | 62.38 / 63.19 | 30.64 / 31.56 | 0.491 [0.489, 0.981] | 0.007 | 62.22 / 0.724 | faster |
| WebKit | Last move to frame task | 123.48 / 124.01 | 92.36 / 93.36 | 0.748 [0.742, 0.859] | <.001 | 123.22 / 0.930 | faster |
| WebKit | Brush move at 25% zoom repeat | 4.23 / 12.13 | 1.57 / 5.28 | 0.371 [0.309, 0.436] | <.001 | 4.33 / 0.723 | faster |
| WebKit | Brush release repeat | 0.98 / 1.24 | 0.74 / 0.884 | 0.755 [0.661, 0.894] | 0.001 | 0.94 / 0.307 | faster |
| WebKit | Release to frame task repeat | 62.46 / 63.52 | 31.14 / 31.44 | 0.499 [0.485, 0.959] | 0.007 | 61.96 / 0.331 | faster |
| WebKit | Last move to frame task repeat | 123.86 / 125.29 | 92.70 / 93.98 | 0.748 [0.740, 0.982] | 0.016 | 122.48 / 0.331 | faster |

Firefox handled release 0.20 ms more slowly, though the interval from the last move through the frame task fell by 2.96 ms. On Windows WebKit, the two November controls differed on release handling in the first run. In the repeat they agreed, and release handling fell from 0.98 to 0.74 ms. The last interval improved in both WebKit runs, yet the repeat still took about 93 ms. The [December 6 comparisons](#release-timing-repeats) use a different baseline and four samples per movement. The November tests use one sample per movement and fixed 25% zoom.

The [stroke benchmark](../../../bench/browser/variants/ui/_hd.mjs) waits a frame after the last move so the artwork can draw. It then sends the release and waits for another frame and the next task. At 60 Hz those two refresh intervals alone take about 33 ms. An editor can process a brush move in half the time without changing that wait. The renderer handles the artwork display. Brush edits, exact layer compositing, undo and browser UI work also contribute to responsiveness. See the [renderer comparison](#does-switching-the-renderer-address-the-delay) for a test that changes only the backend on the same modern build.

On Windows Chromium the median span between animation timestamps was 33.29 ms on the tag and 33.34 ms on the final build. All 36 observations across the three arms were between 33.18 and 33.45 ms, about two refresh intervals. No extra animation frame elapsed in this test. From the final callback to the next task, the median rose from 0.86 to 2.42 ms. Three separate Chromium trace rounds showed paint work on the floating controls in both builds. These timestamps cannot measure when the physical display changed.

The floating controls account for most of the measured gap in the combined diagnostic. With both the fade and pointer lockout removed, the last interval fell from 36.48 to 34.66 ms (ratio 0.950 [0.938, 0.966], adjusted p = .019). The two November controls took 34.34 and 34.67 ms. The time after the callback fell from 2.50 to 0.715 ms. Removing both behaviors would change how the controls look and respond while drawing. The test does not establish how much each behavior costs on its own.

Removing just the fade or just the pointer lockout gave no clear improvement after correction (adjusted p = .315 and .127 respectively). Forcing layout in the style timer gave 36.42 ms versus 36.38 ms unchanged. Adding `will-change: opacity` to every floating control gave 35.88 ms and could keep more compositor layers allocated. None of these experiments shipped. Each five-arm CSS diagnostic compares the two experiments with the final build and the duplicate November controls with each other, with Holm correction across those three comparisons per metric.

### Rechecking the original layer visibility result

The [original comparison](26-historical-comparison.md#how-to-read-the-measurements) found that the Pixel took **20% longer** to show a layer visibility change than on December 6. This repeat put the same two builds and the final build in one randomized run per device. The earlier Pixel slowdown reproduced. The final code showed the updated artwork sooner than December 6 on both devices. Compare times within each row because the phone's speed varied between runs.

| Eight-layer HD visibility, median / p95 ms | Dec 6 (`ca0823cd`) | Original comparison (`520b8016`) | Final (`e885eea2`) | Dec 6 control | Final / Dec 6 [95% CI] | Adjusted p / control p |
|---|---:|---:|---:|---:|---:|---:|
| Windows Chromium | 161.90 / 210.44 | 112.06 / 157.87 | 68.53 / 99.58 | 161.39 / 208.63 | 0.423 [0.392, 0.429] | 0.003 / 0.431 |
| Pixel Chrome | 98.45 / 150.13 | 140.08 / 158.84 | 81.82 / 105.85 | 98.68 / 158.12 | 0.831 [0.791, 0.861] | 0.003 / 0.958 |

The original candidate's Pixel ratio in this repeat was 1.42 [1.17, 1.44], adjusted p = .003. The final result corresponds to **17% less waiting on the Pixel** and **58% less on Windows** relative to December 6. These results apply to completing the visibility change, not the duration of the longest individual task.

To reproduce the final comparisons, use the N settings below with seeds 2917 for Move, 3011 for its nine-round Pixel repeat, 2927 for rapid step, 2939 for the Pixel brush and 2791 for the Windows Chromium brush. Those brush runs used 12 rounds. The Firefox and WebKit brush runs used seed 3091 and the WebKit repeat used 3119, all with nine rounds, one warmup and one timed trial per round. On Windows, record the last move and post-release animation callback timestamps in `rafDrag` and retain the same frame and task wait. The uninstrumented Windows control run with the extra layout arm used seed 2701 and ten rounds. The two CSS diagnostics used seeds 2771 and 2803, nine rounds each. Seed 2803 used the same instrumented frame timestamps as seed 2791. Visibility used the J settings, seed 2953 and the four builds in table order.

## Compared with the December 6 baseline

The same workload can appear several times. The letter identifies the exact candidate for each run. The J desktop step and Pixel brush movement controls split, so use the fresh K runs for the step and the [final R comparisons](#after-the-second-review) for the brush and clips. A gap row shows the median and p95 of each trial's longest gap. Clip timings include the task following the call or keypress. The clip contains 128 source frames and repeats them after the first pass.

### Windows Chromium

| Device | Workflow | Before | Candidate | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | 4K pan (G) | 0.08 / 0.155 | 0.08 / 0.165 | 1 [0.941, 1.06] | 0.962 | 0.075 / 0.417 | unclear |
| Chromium | Brush release (J) | 3.25 / 3.52 | 1.86 / 2.66 | 0.575 [0.331, 1.17] | 0.034 | 2.86 / 0.930 | unclear |
| Chromium | Brush release (K) | 3.51 / 5.59 | 2.15 / 2.63 | 0.611 [0.393, 0.993] | 0.042 | 2.42 / 0.212 | faster |
| Chromium | Brush release (M) | 2.5 / 4.03 | 2.55 / 2.86 | 1.02 [0.399, 1.65] | 1.000 | 2.83 / 1.000 | unclear |
| Chromium | Brush release (P) | 3.01 / 4.55 | 2.21 / 3.03 | 0.735 [0.244, 1.24] | 0.070 | 3.41 / 1.000 | unclear |
| Chromium | Brush release (Q) | 3.08 / 4.81 | 2.27 / 3.54 | 0.736 [0.363, 0.883] | 0.046 | 3.06 / 0.544 | faster |
| Chromium | Cold app (M) | 465.69 / 475.03 | 401.95 / 407.84 | 0.863 [0.838, 0.878] | 0.004 | 468.09 / 1.000 | faster |
| Chromium | Cold library (M) | 542.43 / 565.54 | 383.98 / 393.26 | 0.708 [0.684, 0.72] | 0.004 | 549.11 / 0.798 | faster |
| Chromium | HD brush move (J) | 4.3 / 8.13 | 2.68 / 3.83 | 0.623 [0.405, 0.698] | 0.005 | 4.4 / 0.791 | faster |
| Chromium | HD brush move (K) | 3.33 / 7.53 | 2.52 / 3.9 | 0.758 [0.342, 1.23] | 0.052 | 4.1 / 0.345 | unclear |
| Chromium | HD brush move (M) | 4.04 / 7.88 | 2.11 / 3.85 | 0.523 [0.306, 0.813] | 0.043 | 4.55 / 0.930 | faster |
| Chromium | HD brush move (P) | 4.1 / 7.97 | 2.37 / 3.81 | 0.577 [0.405, 0.848] | 0.018 | 4.47 / 0.977 | faster |
| Chromium | HD brush move (Q) | 4.08 / 7.93 | 1.69 / 3.96 | 0.415 [0.255, 0.725] | 0.011 | 4.34 / 0.312 | faster |
| Chromium | HD PNG shown (J) | 63.44 / 65.45 | 56.87 / 82.67 | 0.896 [0.865, 1.12] | 0.104 | 63.44 / 0.536 | unclear |
| Chromium | HD rapid step (J) | 99.09 / 109.56 | 32.1 / 62.23 | 0.324 [0.263, 0.357] | 0.002 | 95.49 / 0.004 | control split |
| Chromium | HD rapid step (K) | 94.41 / 101.83 | 28.3 / 50.49 | 0.3 [0.253, 0.394] | <.001 | 94.52 / 0.480 | faster |
| Chromium | HD rapid step gap (J) | 99.07 / 109.54 | 20.12 / 27.12 | 0.203 [0.172, 0.245] | 0.002 | 95.48 / 0.004 | control split |
| Chromium | HD rapid step gap (K) | 94.39 / 101.82 | 17.05 / 27.96 | 0.181 [0.17, 0.217] | <.001 | 94.51 / 0.480 | faster |
| Chromium | HD visibility (J) | 164.27 / 211.36 | 65.12 / 86.11 | 0.396 [0.368, 0.413] | 0.002 | 163.89 / 0.564 | faster |
| Chromium | HD visibility gap (J) | 164.26 / 211.35 | 20.53 / 28.91 | 0.125 [0.113, 0.14] | 0.002 | 163.87 / 0.564 | faster |
| Chromium | Last move to frame task (J) | 35.31 / 36.75 | 41.71 / 43.31 | 1.18 [1.03, 1.21] | 0.009 | 34.78 / 0.724 | slower |
| Chromium | Last move to frame task (K) | 35.41 / 38.8 | 40.9 / 43.68 | 1.15 [1.08, 1.22] | 0.008 | 35.97 / 1.000 | slower |
| Chromium | Last move to frame task (M) | 34.61 / 37.14 | 41 / 43.21 | 1.18 [1.03, 1.24] | 0.005 | 35.54 / 0.133 | slower |
| Chromium | Last move to frame task (P) | 34.54 / 36.64 | 36.41 / 36.71 | 1.05 [1, 1.06] | 0.177 | 34.64 / 0.665 | unclear |
| Chromium | Last move to frame task (Q) | 35.39 / 36.49 | 36.12 / 37.17 | 1.02 [0.98, 1.04] | 0.871 | 35.35 / 0.871 | unclear |
| Chromium | Pan task (G) | 0.625 / 2.71 | 0.565 / 1.62 | 0.904 [0.728, 0.95] | 0.054 | 0.61 / 0.798 | unclear |
| Chromium | Release to frame task (J) | 18.31 / 19.63 | 23.45 / 25.86 | 1.28 [1.06, 1.38] | 0.012 | 17.75 / 0.596 | slower |
| Chromium | Release to frame task (K) | 17.95 / 21.18 | 23.26 / 25.71 | 1.3 [1.15, 1.43] | 0.007 | 19.05 / 0.521 | slower |
| Chromium | Release to frame task (M) | 17.68 / 20.03 | 23.53 / 25.38 | 1.33 [1.03, 1.44] | 0.009 | 18.62 / 0.077 | slower |
| Chromium | Release to frame task (P) | 17.48 / 19.65 | 18.65 / 19.15 | 1.07 [0.986, 1.08] | 1.000 | 17.57 / 1.000 | unclear |
| Chromium | Release to frame task (Q) | 18.4 / 19.33 | 18.26 / 19.45 | 0.992 [0.935, 1.02] | 0.473 | 18.06 / 0.473 | unclear |
| Chromium | Replace clip (M) | 7.79 / 10.25 | 2.66 / 6.05 | 0.341 [0.269, 0.448] | 0.009 | 7.52 / 0.250 | faster |
| Chromium | Shortcut (J) | 3.64 / 7.71 | 2.04 / 4.79 | 0.56 [0.281, 1.68] | 0.055 | 4.38 / 0.724 | unclear |
| Chromium | Shortcut (M) | 2.4 / 6.63 | 3.04 / 5.18 | 1.27 [0.422, 1.97] | 0.769 | 4.18 / 0.769 | unclear |
| Chromium | Shortcut shown (J) | 16.61 / 18.09 | 16.62 / 17.38 | 1 [0.997, 1.01] | 0.344 | 16.49 / 0.104 | unclear |
| Chromium | Step clip (M) | 3.14 / 6.31 | 0.735 / 2.7 | 0.234 [0.149, 0.523] | 0.009 | 3.31 / 0.443 | faster |

### Pixel 8 Pro

| Device | Workflow | Before | Candidate | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Pixel | 4K pan (G) | 0.095 / 0.205 | 0.095 / 0.195 | 1 [0.9, 1.11] | 1.000 | 0.095 / 1.000 | unclear |
| Pixel | Brush release (J) | 3.16 / 4.55 | 3.39 / 4.45 | 1.07 [0.787, 1.75] | 0.619 | 4.14 / 0.619 | unclear |
| Pixel | Brush release (K) | 3.4 / 4.87 | 4.32 / 5.27 | 1.27 [1.03, 1.52] | 0.267 | 3.85 / 0.769 | unclear |
| Pixel | Brush release (M) | 4.14 / 5.28 | 3.55 / 4.96 | 0.857 [0.7, 1.78] | 1.000 | 3.63 / 1.000 | unclear |
| Pixel | Brush release (P) | 3 / 4.66 | 3.15 / 5.05 | 1.05 [0.72, 1.45] | 1.000 | 2.77 / 1.000 | unclear |
| Pixel | Brush release (Q) | 3.04 / 4.75 | 3.24 / 5.25 | 1.06 [0.802, 1.4] | 0.583 | 3.66 / 0.582 | unclear |
| Pixel | Cold app (M) | 593.99 / 617.83 | 496.11 / 520.34 | 0.835 [0.792, 0.884] | 0.004 | 584.93 / 1.000 | faster |
| Pixel | Cold library (M) | 660.12 / 698.43 | 508.11 / 514.4 | 0.77 [0.747, 0.782] | 0.004 | 654.08 / 0.371 | faster |
| Pixel | HD brush move (J) | 5.68 / 8.01 | 1.69 / 5.91 | 0.298 [0.269, 0.317] | <.001 | 6.12 / 0.022 | control split |
| Pixel | HD brush move (K) | 5.72 / 8.55 | 1.83 / 6.28 | 0.319 [0.306, 0.337] | <.001 | 5.82 / 0.273 | faster |
| Pixel | HD brush move (M) | 5.64 / 8.41 | 1.68 / 5.86 | 0.299 [0.282, 0.318] | <.001 | 5.83 / 0.377 | faster |
| Pixel | HD brush move (P) | 5.56 / 7.88 | 1.78 / 5.57 | 0.32 [0.293, 0.34] | <.001 | 5.58 / 0.751 | faster |
| Pixel | HD brush move (Q) | 5.7 / 8.01 | 1.76 / 5.59 | 0.308 [0.291, 0.327] | <.001 | 5.66 / 0.840 | faster |
| Pixel | HD PNG shown (J) | 166.01 / 171.81 | 158.48 / 170.27 | 0.955 [0.925, 0.991] | 0.187 | 166.65 / 0.216 | unclear |
| Pixel | HD rapid step (J) | 74.08 / 100.13 | 48.76 / 59.3 | 0.658 [0.551, 0.682] | 0.002 | 74.97 / 0.875 | faster |
| Pixel | HD rapid step (K) | 80.36 / 90.01 | 57.84 / 87.35 | 0.72 [0.554, 0.82] | 0.012 | 80.81 / 0.930 | faster |
| Pixel | HD rapid step gap (J) | 74.06 / 100.1 | 17.63 / 25.36 | 0.238 [0.192, 0.254] | 0.002 | 74.96 / 0.875 | faster |
| Pixel | HD rapid step gap (K) | 80.29 / 90 | 18.97 / 30.01 | 0.236 [0.226, 0.252] | <.001 | 80.69 / 0.930 | faster |
| Pixel | HD visibility (J) | 152.38 / 219.86 | 119.85 / 146.79 | 0.787 [0.762, 0.859] | 0.002 | 151.51 / 0.793 | faster |
| Pixel | HD visibility gap (J) | 152.24 / 219.83 | 25.53 / 34.13 | 0.168 [0.152, 0.201] | 0.002 | 151.43 / 0.793 | faster |
| Pixel | Last move to frame task (J) | 35.39 / 36.56 | 35.45 / 37.22 | 1 [0.978, 1.01] | 0.960 | 35.86 / 0.960 | unclear |
| Pixel | Last move to frame task (K) | 34.89 / 40.12 | 35.62 / 37.78 | 1.02 [0.952, 1.04] | 0.910 | 35.83 / 0.558 | unclear |
| Pixel | Last move to frame task (M) | 35.7 / 41.63 | 36.29 / 36.85 | 1.02 [0.919, 1.04] | 1.000 | 35.84 / 1.000 | unclear |
| Pixel | Last move to frame task (P) | 35.15 / 36.25 | 36.09 / 40.67 | 1.03 [1.01, 1.05] | 0.018 | 34.81 / 1.000 | slower |
| Pixel | Last move to frame task (Q) | 35.15 / 38.23 | 36.7 / 40.57 | 1.04 [1.01, 1.1] | 0.105 | 35.12 / 1.000 | unclear |
| Pixel | Pan task (G) | 1.47 / 3.01 | 1.2 / 2.66 | 0.81 [0.678, 0.861] | 0.010 | 1.46 / 0.201 | faster |
| Pixel | Release to frame task (J) | 17.65 / 18.03 | 17.3 / 19.78 | 0.98 [0.97, 1.06] | 0.377 | 18.53 / 0.371 | unclear |
| Pixel | Release to frame task (K) | 16.92 / 22.48 | 17.58 / 19.43 | 1.04 [0.898, 1.09] | 0.945 | 17.78 / 0.922 | unclear |
| Pixel | Release to frame task (M) | 18.22 / 22.31 | 18.48 / 19.34 | 1.01 [0.872, 1.07] | 1.000 | 18.3 / 1.000 | unclear |
| Pixel | Release to frame task (P) | 17.26 / 17.99 | 18.03 / 19.36 | 1.04 [0.995, 1.1] | 0.050 | 17.67 / 0.225 | unclear |
| Pixel | Release to frame task (Q) | 17.64 / 19.99 | 17.88 / 19.87 | 1.01 [0.969, 1.08] | 0.937 | 17.21 / 1.000 | unclear |
| Pixel | Replace clip (M) | 39.12 / 44.4 | 15.83 / 19.75 | 0.405 [0.355, 0.475] | 0.009 | 36.64 / 0.742 | faster |
| Pixel | Shortcut (J) | 12.39 / 19.8 | 6.39 / 12.16 | 0.516 [0.461, 0.56] | <.001 | 12.29 / 0.659 | faster |
| Pixel | Shortcut (M) | 13.37 / 20.97 | 6.26 / 12.24 | 0.468 [0.417, 0.515] | <.001 | 12.85 / 0.734 | faster |
| Pixel | Shortcut shown (J) | 16.94 / 32.74 | 16.49 / 18.15 | 0.974 [0.957, 0.995] | 0.027 | 16.72 / 0.156 | faster |
| Pixel | Step clip (M) | 15.64 / 68.27 | 2.71 / 8.4 | 0.173 [0.142, 0.22] | 0.009 | 14.57 / 0.742 | faster |

### Windows Firefox and WebKit

Local cold loads here use the unthrottled loopback connection. A simulated phone and Windows WebKit cannot establish iOS performance. The latter's brush intervals remain long even when synchronous dispatch is fast.

| Device | Workflow | Before | Candidate | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Firefox | Brush release (J) | 0.84 / 0.996 | 0.66 / 0.782 | 0.786 [0.511, 0.902] | 0.006 | 0.86 / 0.443 | faster |
| Firefox | Brush release (K) | 0.84 / 1.21 | 0.56 / 0.772 | 0.667 [0.522, 0.857] | 0.003 | 0.83 / 0.528 | faster |
| Firefox | Brush release (P) | 0.82 / 1 | 0.74 / 1.01 | 0.902 [0.75, 1.25] | 0.674 | 0.86 / 1.000 | unclear |
| Firefox | Cold library (J) | 45.32 / 57.28 | 48.28 / 60.79 | 1.07 [0.879, 1.08] | 0.887 | 46.12 / 0.887 | unclear |
| Firefox | HD brush move (J) | 4.74 / 8.65 | 2.48 / 5.28 | 0.523 [0.327, 0.639] | 0.004 | 4.73 / 0.609 | faster |
| Firefox | HD brush move (K) | 4.6 / 7.98 | 1.33 / 4.1 | 0.289 [0.271, 0.321] | 0.002 | 4.45 / 0.834 | faster |
| Firefox | HD brush move (P) | 4.8 / 7.61 | 2.38 / 5.27 | 0.496 [0.361, 0.585] | 0.004 | 4.64 / 0.371 | faster |
| Firefox | HD rapid step (J) | 84.83 / 97.5 | 49.54 / 59.15 | 0.584 [0.547, 0.635] | 0.004 | 83.85 / 0.443 | faster |
| Firefox | HD rapid step gap (J) | 84.83 / 97.48 | 18.6 / 27.28 | 0.219 [0.2, 0.238] | 0.004 | 83.83 / 0.443 | faster |
| Firefox | Last move to frame task (J) | 38.54 / 39.95 | 39.34 / 46.08 | 1.02 [0.971, 1.19] | 0.613 | 37.68 / 0.613 | unclear |
| Firefox | Last move to frame task (K) | 38 / 38.68 | 36.78 / 39.62 | 0.968 [0.956, 1.01] | 0.637 | 38.46 / 0.637 | unclear |
| Firefox | Last move to frame task (P) | 39.04 / 41.4 | 38.1 / 39.25 | 0.976 [0.868, 1.02] | 0.250 | 38.72 / 0.798 | unclear |
| Firefox | Release to frame task (J) | 21.66 / 23.09 | 27.32 / 29.66 | 1.26 [0.95, 1.36] | 0.403 | 20.94 / 0.403 | unclear |
| Firefox | Release to frame task (K) | 21.21 / 21.9 | 19.98 / 22.93 | 0.942 [0.917, 1] | 0.104 | 21.73 / 0.400 | unclear |
| Firefox | Release to frame task (P) | 22.84 / 24.58 | 21.4 / 22.49 | 0.937 [0.781, 1.03] | 0.082 | 21.82 / 0.371 | unclear |
| WebKit | Brush release (J) | 1.42 / 3.05 | 2.56 / 6.38 | 1.8 [0.704, 2.78] | 0.887 | 2.32 / 0.887 | unclear |
| WebKit | Brush release (K) | 1.87 / 3.64 | 2.52 / 4 | 1.35 [0.652, 2.74] | 0.454 | 1.86 / 0.674 | unclear |
| WebKit | Brush release (P) | 1.28 / 2.98 | 2.06 / 2.69 | 1.61 [0.585, 2.7] | 0.887 | 2.1 / 0.887 | unclear |
| WebKit | Cold library (J) | 138.4 / 139.54 | 123.58 / 124 | 0.893 [0.785, 0.898] | 0.021 | 125.68 / 0.609 | faster |
| WebKit | HD brush move (J) | 2.98 / 7.77 | 0.96 / 2.85 | 0.322 [0.307, 0.336] | 0.004 | 3.05 / 0.307 | faster |
| WebKit | HD brush move (K) | 3.04 / 8.82 | 0.98 / 2.95 | 0.322 [0.312, 0.329] | 0.002 | 3.1 / 0.226 | faster |
| WebKit | HD brush move (P) | 3.14 / 9.56 | 1 / 3.58 | 0.318 [0.282, 0.333] | 0.004 | 3.13 / 0.848 | faster |
| WebKit | HD rapid step (J) | 201.12 / 208.59 | 76.62 / 83.42 | 0.381 [0.314, 0.383] | 0.004 | 200.82 / 0.798 | faster |
| WebKit | HD rapid step gap (J) | 201.09 / 208.56 | 75.48 / 78.36 | 0.375 [0.311, 0.383] | 0.004 | 200.8 / 0.898 | faster |
| WebKit | Last move to frame task (J) | 107.2 / 108.43 | 107.36 / 124.41 | 1 [0.863, 1.16] | 1.000 | 108.12 / 0.887 | unclear |
| WebKit | Last move to frame task (K) | 108.35 / 123.41 | 107.74 / 117.01 | 0.994 [0.762, 1.01] | 0.379 | 107.44 / 0.431 | unclear |
| WebKit | Last move to frame task (P) | 107.02 / 122.66 | 106 / 124.38 | 0.99 [0.759, 1.15] | 0.403 | 108.1 / 0.609 | unclear |
| WebKit | Release to frame task (J) | 31.16 / 31.96 | 45.94 / 62.71 | 1.47 [1.05, 2] | 0.030 | 30.7 / 0.898 | slower |
| WebKit | Release to frame task (K) | 31.97 / 46.95 | 46.3 / 56.29 | 1.45 [0.685, 1.53] | 0.637 | 31.06 / 0.637 | unclear |
| WebKit | Release to frame task (P) | 31.36 / 45.68 | 31.5 / 61.99 | 1 [0.688, 2.02] | 0.319 | 30.4 / 0.319 | unclear |

## Why the results changed

### Drawing and redraws

The [normal blend loop](../../../src/core/composite.ts) uses packed integer math when the layer opacity is one and the backdrop is opaque. Every source alpha, including 255, follows the same calculation over mixed artwork. An opaque prefix copies eight pixels at a time. Red and blue occupy separate 16-bit lanes, with green computed separately. Integer division by 255 has no half ties. The regression test checks all 16,777,216 combinations of two channel values and source alpha. Fractional layer opacity, translucent backdrops and blend modes retain their reference paths.

The first attempt still branched on each opaque source pixel. On the Pixel, the intermediate G step took 105.16 ms versus 97.76 ms for A, despite shorter task gaps. J then completed in 48.76 versus 74.08 ms in a new interleaved run. The redraw budget is unchanged. An experimental scheduling change increased a desktop visibility gap from 21.66 to 25.24 ms, so it was dropped.

[Undo patches](../../../src/core/document.ts) inspect far tile corners before scanning the rest. If none differs, every word is still compared. An experiment that copied short rows with a scalar loop increased median Pixel release from 4.16 to 4.78 ms against B and was discarded. Synchronous acceptance, refusal rollback, committed reads and undo remain intact.

### Input, host behavior and files

- [Pointer input](../../../src/ui/render/input.ts) reuses hover storage and coordinates within a move. Keyboard and tooltip listeners run only while needed. Freehand strokes still consume coalesced samples.
- [Tool switches](../../../src/ui/workspace.ts) update the affected controls. A repeated tool can reuse its previous layout only when all measured inputs agree. The unsaved dot is absolutely positioned. Revealing history, renaming the document, changing panel placement and changing geometry still invalidate layout.
- [Clip validation](../../../src/host/controller.ts) copies input before looking up frame references. A label getter that deletes a frame referenced earlier in the list can no longer leave a stale occurrence. Large clips use a single frame ID set for the copied list.
- [PNG decoding](../../../src/io/png.ts) checks CRCs four bytes at a time and reconstructs scanlines in place. Exact straight-alpha decoding remains in place. Opening an HD PNG through presentation showed no reliable difference against A on either device. The old canvas path could alter translucent pixels. The loading benchmark checks dimensions, so separate decoder tests check bytes.
- Automatic rendering still uses Canvas 2D first and promotes to WebGL 2 when available. WebGPU remains explicitly selectable under [ADR 0009](../../architecture/adr/0009-render-backends.md).

### The last frame of a stroke

Synchronous release can finish quickly while the frame that follows still arrives late. In Windows Chromium, M took 2.55 ms to handle release, but the next frame task finished 23.53 ms after release compared with 17.68 ms for A. In a five-round diagnostic, forcing a computed-style read at the start of the next frame accounted for 2.79–7.49 ms in M. The source update took 0.02–0.06 ms, GPU draw submission at most 0.02 ms and the cursor 0.46–0.67 ms. These diagnostic timings include instrumentation. The historical editor had already done a full toolbar layout before that frame.

Removing the pointer lockout or suppressing the fade changed the interaction, so neither experiment shipped. Flushing styles in a microtask cost 4.81 ms in the input task. An idle callback often came too late. The separate task in P reduced the desktop release-to-frame median from 23.70 to 18.65 ms in the same A/M/P/A run. The direct P/M ratio was 0.787 [0.719, 0.987], adjusted p = .009 with control p = .751. On the Pixel, time from the last move through the frame task rose from 35.15 ms in A to 36.09 ms in P. The final change keeps the original scheduling for touch. A new stroke or teardown cancels outstanding work. The browser can still choose to paint first.

The Q repeat on Windows reduced release to frame task from 24.63 ms for M to 18.26 ms for Q, ratio 0.741 [0.693, 0.786], adjusted p < .001. From the last move, it fell from 41.98 to 36.12 ms, ratio 0.860 [0.817, 0.888], p = .001. For those direct comparisons the two tests per metric are M against Q and the duplicate A against A. Neither control split. This changes when styles resolve. It does not eliminate the style work and can spend several milliseconds in a task between inputs.

On the Pixel, Q took 36.70 ms from the last move versus 35.15 ms for A (adjusted p = .105). A second 14-round A/M/Q/A run with seed 1937 gave 35.48 versus 35.24 ms, ratio 1.01 [0.989, 1.07], adjusted p = .413. The release-to-frame task took 18.10 versus 17.11 ms, ratio 1.06 [1.01, 1.11], adjusted p = .054. Its duplicate A was 17.06 ms, p = .597. Synchronous release was 3.02 versus 3.21 ms, adjusted p = .924. These results are inconclusive. The repeat used the phone while the desktop ran functional tests. Only one phone benchmark ran at a time.

**Isolating the change on the phone.** The Pixel's primary pointer is coarse. Q checks a media query but leaves the timer off. Comparing Q with M within the same trials isolates this change. Comparing Q with A also includes six days of other changes. The two direct runs disagree on the direction of the longer interval. Neither isolates a reliable slowdown from Q.

| Pixel, M → Q | First run, ms | Ratio [95% CI] | Adjusted p | Repeat, ms | Ratio [95% CI] | Adjusted p |
|---|---:|---:|---:|---:|---:|---:|
| Release to frame task | 17.68 → 17.88 | 1.01 [0.972, 1.09] | 0.473 | 17.75 → 18.10 | 1.02 [0.950, 1.06] | 1.000 |
| Last move to frame task | 35.43 → 36.70 | 1.04 [1.01, 1.08] | 0.070 | 36.26 → 35.48 | 0.979 [0.946, 1.04] | 0.791 |

R removes the per-release media query and schedules the style read only after a mouse stroke. Pen and finger input use ordinary browser scheduling, including on machines with a mouse attached.

A separate six-round diagnostic on the Pixel timed a forced style read at the start of the frame, before the editor's draw. The read took 0.08–0.19 ms in the two A arms, 0.17–0.34 ms in M and 0.13–0.31 ms in Q. All 24 pages reported a coarse or non-hovering primary pointer. The phone did not reproduce the multi-millisecond Windows style stall. Q's workspace render took 5.19–14.60 ms, compared with 3.90–6.73 ms across the A arms. These instrumented ranges include other work in the render. They do not identify one cause for the difference in frame timing.

The narrow-screen render checks the editor width before deciding whether to show Layers. In a ten-round Pixel diagnostic with R, setting `drawerTouched` after setup bypassed that check while keeping the panel closed. This made release to frame task **slower**, from 18.99 to 27.24 ms, ratio 1.43 [1.27, 1.53], adjusted p < .001. The other unmodified arm took 18.16 ms, p = .186. Last move to frame task rose from 37.14 to 44.40 ms, p < .001, with no clear dispatch improvement. Moving the pending work into the frame is a plausible explanation. The diagnostic used seed 2087 and the usual pencil workload and warmup. The shipped code keeps the width check.

### After the second review

Both devices stepped through and replaced hosted clips faster after restoring validation order. On Windows, the direct M to R comparison reduced the time from release to the next frame task from 24.69 to 18.35 ms, ratio 0.743 [0.691, 0.917], adjusted p < .001. From the last move it fell from 41.99 to 35.85 ms, ratio 0.854 [0.794, 0.950], p = .001. The Pixel showed no clear difference between M and R for either timing. Its two A controls differed on synchronous release, so a separate run checks that result below.

| Browser | Workload | A median / p95 | R median / p95 | Ratio [95% CI] | Adjusted p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | Brush release (R) | 1.9 / 4.09 | 1.24 / 2.59 | 0.649 [0.381, 1.35] | 0.471 | 2.38 / 0.473 | unclear |
| Chromium | HD brush move (R) | 3.29 / 8.85 | 2.03 / 3.79 | 0.617 [0.313, 1.08] | 0.139 | 3.23 / 0.931 | unclear |
| Chromium | Last move to frame task (R) | 34.59 / 36.45 | 35.85 / 37.05 | 1.04 [0.989, 1.05] | 0.473 | 35.28 / 0.473 | unclear |
| Chromium | Release to frame task (R) | 17.69 / 19.82 | 18.35 / 19.58 | 1.04 [0.971, 1.07] | 0.977 | 17.88 / 0.625 | unclear |
| Chromium | Replace clip (R) | 8.04 / 16.55 | 2.96 / 4.38 | 0.369 [0.26, 0.456] | 0.009 | 7.99 / 0.499 | faster |
| Chromium | Step clip (R) | 2.93 / 6.49 | 0.585 / 1.53 | 0.2 [0.158, 0.202] | 0.009 | 3.07 / 0.654 | faster |
| Pixel | Brush release (R) | 2.75 / 4.12 | 3 / 4.78 | 1.09 [0.915, 1.39] | 0.175 | 3.41 / 0.018 | control split |
| Pixel | HD brush move (R) | 5.53 / 8.21 | 1.69 / 4.39 | 0.306 [0.289, 0.319] | <.001 | 5.62 / 0.885 | faster |
| Pixel | Last move to frame task (R) | 35.16 / 37.43 | 35.19 / 36.31 | 1 [0.965, 1.02] | 1.000 | 35.64 / 1.000 | unclear |
| Pixel | Release to frame task (R) | 17.83 / 19.87 | 17.64 / 18.53 | 0.99 [0.92, 1.03] | 0.856 | 17.58 / 0.856 | unclear |
| Pixel | Replace clip (R) | 29.61 / 45.05 | 8.24 / 13.04 | 0.278 [0.253, 0.416] | 0.009 | 29.12 / 1.000 | faster |
| Pixel | Step clip (R) | 10.74 / 37.43 | 1.69 / 6.42 | 0.157 [0.151, 0.229] | 0.009 | 11.59 / 0.193 | faster |

### Release timing repeats

**V** is the first cross-clip frame index, `453ef1df`. Its production change affects host clips. These brush runs check the combined build. The A/R/A repeat on the Pixel resolved the control split, with no conclusive change in synchronous release. On Windows Firefox all four measurements improved. Windows WebKit processed moves faster, but the wait measured from release was 16.40 ms longer. The last move to frame task changed by less than 1 ms and was inconclusive.

| Browser | Workload | December 6 | Candidate | Ratio [95% CI] | Adjusted p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | Brush release (V) | 2.93 / 4.77 | 2.09 / 2.62 | 0.713 [0.213, 1.02] | 0.028 | 3.05 / 0.840 | unclear |
| Chromium | HD brush move (V) | 4.21 / 9.19 | 3.37 / 3.82 | 0.8 [0.654, 0.885] | 0.033 | 4.8 / 0.194 | faster |
| Chromium | Last move to frame task (V) | 35.81 / 37.64 | 36.42 / 37.15 | 1.02 [0.969, 1.05] | 1.000 | 35.93 / 1.000 | unclear |
| Chromium | Release to frame task (V) | 18.44 / 20.94 | 18.79 / 19.81 | 1.02 [0.908, 1.05] | 1.000 | 18.94 / 1.000 | unclear |
| Firefox | Brush release (R) | 0.76 / 1.19 | 0.62 / 0.992 | 0.816 [0.5, 0.943] | 0.009 | 0.76 / 0.929 | faster |
| Firefox | HD brush move (R) | 4.52 / 7.8 | 2.6 / 5.25 | 0.575 [0.52, 0.616] | <.001 | 4.53 / 0.691 | faster |
| Firefox | Last move to frame task (R) | 38.36 / 39.32 | 35.32 / 37.68 | 0.921 [0.889, 0.97] | 0.003 | 38.9 / 0.691 | faster |
| Firefox | Release to frame task (R) | 21.38 / 22.64 | 18.58 / 20.99 | 0.869 [0.81, 0.957] | 0.002 | 21.68 / 0.930 | faster |
| Pixel | Brush release (R repeat) | 3.28 / 4.69 | 3.59 / 5.09 | 1.09 [0.647, 1.5] | 1.000 | 3.07 / 1.000 | unclear |
| Pixel | Brush release (V) | 3.27 / 4.89 | 3.1 / 5.26 | 0.949 [0.775, 1.37] | 1.000 | 2.96 / 1.000 | unclear |
| Pixel | HD brush move (R repeat) | 5.41 / 8.14 | 1.75 / 4.78 | 0.323 [0.299, 0.353] | <.001 | 5.48 / 0.566 | faster |
| Pixel | HD brush move (V) | 5.56 / 8.14 | 1.68 / 4.9 | 0.302 [0.286, 0.314] | <.001 | 5.59 / 0.751 | faster |
| Pixel | Last move to frame task (R repeat) | 34.97 / 39.1 | 35.77 / 37.65 | 1.02 [0.977, 1.06] | 0.226 | 34.92 / 1.000 | unclear |
| Pixel | Last move to frame task (V) | 34.96 / 38.72 | 36.2 / 38.5 | 1.04 [1.01, 1.06] | 0.138 | 35.15 / 0.564 | unclear |
| Pixel | Release to frame task (R repeat) | 17.36 / 21.05 | 17.67 / 19.35 | 1.02 [0.96, 1.05] | 0.953 | 17.73 / 1.000 | unclear |
| Pixel | Release to frame task (V) | 17.26 / 20.8 | 17.95 / 19.28 | 1.04 [1.01, 1.07] | 0.129 | 17.6 / 0.419 | unclear |
| WebKit | Brush release (R) | 1.78 / 2.3 | 2.9 / 5.88 | 1.63 [0.613, 5.98] | 0.140 | 1.92 / 0.251 | unclear |
| WebKit | HD brush move (R) | 2.94 / 7.14 | 0.96 / 3.27 | 0.327 [0.311, 0.336] | <.001 | 2.98 / 0.353 | faster |
| WebKit | Last move to frame task (R) | 107.44 / 131.3 | 108.32 / 133.87 | 1.01 [0.855, 1.16] | 0.959 | 106.72 / 0.959 | unclear |
| WebKit | Release to frame task (R) | 30.78 / 45.51 | 47.18 / 63.23 | 1.53 [1.01, 2.06] | 0.034 | 30.82 / 0.895 | slower |

The [drag driver](../../../bench/browser/variants/ui/_hd.mjs) normally lets the last move draw before dispatching release. On WebKit the median wait **before** dispatch was 76.08 ms in A and 61.52 ms in R. This changes where the release stopwatch starts. During the stroke the median interval fell from 32.10 to 30.72 ms. These intervals are still long for a drawing app.

On Windows Chromium, the comparison with November reproduced the longer last frame. The wait before dispatch was similar, 16.70 and 17.01 ms. The median time doing work during the stroke fell from 5.92 to 4.45 ms, adjusted p = .004. The interval was 16.69 versus 16.68 ms. The release penalty is specific to the end of the stroke in this workload.

| Browser | Workload | November | V | Ratio [95% CI] | Adjusted p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | Brush release (V vs Nov) | 3.12 / 4.2 | 2.5 / 2.58 | 0.801 [0.658, 0.924] | 0.005 | 3.54 / 0.312 | faster |
| Chromium | HD brush move (V vs Nov) | 5.54 / 10.94 | 3.92 / 5.09 | 0.708 [0.639, 0.789] | 0.005 | 5.79 / 0.535 | faster |
| Chromium | Last move to frame task (V vs Nov) | 34.62 / 37.6 | 37.42 / 37.73 | 1.08 [1.07, 1.09] | 0.003 | 34.59 / 0.872 | slower |
| Chromium | Release to frame task (V vs Nov) | 17.91 / 20.75 | 20.37 / 20.74 | 1.14 [1.12, 1.16] | 0.006 | 17.8 / 0.696 | slower |

### Does switching the renderer address the delay?

On Windows Chromium the quarter-zoom test ran the November tag, Y forced to Canvas 2D, Y with automatic WebGL 2, then a second copy of November. Each arm ran 12 rounds with one warmup and one measured stroke, seed 2539. The renderer recorded in every modern run matched its requested mode.

| Median ms | November | Canvas 2D | WebGL 2 | November control |
|---|---:|---:|---:|---:|
| Move dispatch | 5.20 | 3.94 | 3.51 | 4.85 |
| Work during the stroke | 5.55 | 4.36 | 3.82 | 5.27 |
| Interval during the stroke | 16.67 | 16.68 | 16.67 | 16.68 |
| Release dispatch | 2.93 | 2.32 | 2.46 | 3.04 |
| Release to frame task | 17.71 | 19.62 | 18.64 | 17.91 |
| Last move to frame task | 34.50 | 36.65 | 35.53 | 34.63 |

Against November, the automatic path's last interval increased by 1.03 ms, ratio 1.03 [1.01, 1.06], adjusted p = .031. The direct comparison of WebGL 2 to Canvas 2D on Y was inconclusive, ratio 0.969 [0.939, 1.05], p = .682. Falling back to Canvas 2D would not resolve this result. Automatic selection stays unchanged.

To isolate the draw, a separate ten-round diagnostic postponed the viewport draw from pointer-up until immediately after the timing window, then drew and checked the result. This is an artificial diagnostic, never a shipping path. The median last interval changed from 36.74 to 36.15 ms, ratio 0.984 [0.964, 1.02], adjusted p = .051. The two November controls took 34.46 and 34.74 ms. Even moving the entire draw outside the window left a gap. This test used seed 2543 with the same four-arm layout, replacing the middle pair with normal Y and delayed-draw Y. The [later control experiments](#final-production-code-against-the-november-tag) isolated the combined effect of fading and disabling the floating controls.

### What happens if the pointer lifts sooner?

In this diagnostic the driver dispatched release in the task immediately after the last movement, before waiting an extra animation frame. The earlier release did not reproduce a clear delay in either engine. This does not invalidate the slower results with the original timing. On WebKit in particular, the wide intervals and differing control medians limit the conclusion. The result depends on when the user lifts the pointer relative to drawing and the next refresh.

| Browser and reference | Workflow | Reference | V | Ratio [95% CI] | Adjusted p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium vs November | Brush release (V) | 2.23 / 3.92 | 2 / 2.71 | 0.897 [0.696, 1.34] | 1.000 | 2.41 / 1.000 | unclear |
| Chromium vs November | HD brush move (V) | 5.28 / 10.15 | 3.99 / 5.11 | 0.757 [0.674, 0.953] | 0.043 | 5.56 / 0.358 | faster |
| Chromium vs November | Last move to frame task (V) | 19.01 / 29.65 | 18.49 / 19.92 | 0.973 [0.837, 1.08] | 1.000 | 19.79 / 1.000 | unclear |
| Chromium vs November | Release to frame task (V) | 12.25 / 18.02 | 12.39 / 14.54 | 1.01 [0.892, 1.25] | 1.000 | 13.32 / 0.649 | unclear |
| WebKit vs December 6 | Brush release (V) | 0.9 / 0.956 | 2.3 / 3.27 | 2.56 [0.864, 3.62] | 0.103 | 0.94 / 0.423 | unclear |
| WebKit vs December 6 | HD brush move (V) | 3.39 / 11.6 | 1.01 / 3.97 | 0.298 [0.281, 0.337] | <.001 | 3.42 / 0.508 | faster |
| WebKit vs December 6 | Last move to frame task (V) | 78.68 / 79.75 | 62.84 / 108.78 | 0.799 [0.782, 1.38] | 0.663 | 78.88 / 0.663 | unclear |
| WebKit vs December 6 | Release to frame task (V) | 32.3 / 47.79 | 31.74 / 63.03 | 0.983 [0.653, 1.95] | 0.433 | 47.06 / 0.433 | unclear |

The diagnostic used seed 2489, one warmup and one timed stroke per round. Chromium ran 11 rounds with the November parameters and WebKit ran nine with the December parameters. To reproduce it in a disposable copy of `rafDrag`, omit the final extra animation frame. Resolve the movement promise in the last move's `nextTask()` callback after recording its work and writes. Keep the original release path, including the presentation wait, pixel checks and undo. The normal benchmark retains the extra frame.

### Collections of short clips

A host can install many small clips in one call. R checked each clip's length separately and could search the frame list thousands of times. V built an index after 31 lookups across the collection. With 256 clips of 31 positions on 1,024 frames, V reduced installation from 32.52 to 0.94 ms on Windows Chromium and from 73.50 to 1.60 ms on the Pixel. The Windows controls for the separate validity scan differed by 0.17 ms, p = .029. A nine-round repeat gave 32.04 to 0.395 ms, p < .001, with a 32.33 ms control, p = .185.

That change also delayed indexing a single long clip. At 1,024 positions, installation rose from 0.100 to 0.225 ms on Windows and 0.230 to 0.505 ms on the Pixel. Both differences were significant. **Y** (`4984919f`) uses the minimum number of positions already known from the array lengths. Every clip must have at least one position. This avoids reading later host getters to count the rest. The [host validation](../../../src/host/controller.ts) and [structural check](../../../src/editor/editor.ts) share a lookup scoped to one call. Neither retains the index across edits.

In the table, **install** is the synchronous public `setClips` call. **Check** isolates the internal frame-validity scan after installation, with all frames present. It excludes structural mutation, removal, layout and redraw. Every run verifies that all positions retain their frame IDs. The unit test separately removes a frame that is both an alternate and a primary. **These fixtures reference the last 64 frames**, close to the worst placement for a search from the beginning. The next section checks other placements.

| Browser | Clips × positions | R median / p95 | Y median / p95 | Ratio [95% CI] | Adjusted p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | Check 1 × 1024 (Y) | 4.12 / 4.4 | 0.175 / 0.29 | 0.043 [0.041, 0.043] | 0.008 | 4.13 / 0.347 | faster |
| Chromium | Check 1 × 8 (Y) | 0.04 / 0.05 | 0.035 / 0.06 | 0.875 [0.875, 1.07] | 0.841 | 0.035 / 0.347 | unclear |
| Chromium | Check 256 × 31 (Y) | 32.19 / 33.61 | 0.475 / 0.49 | 0.015 [0.014, 0.015] | 0.004 | 31.84 / 0.160 | faster |
| Chromium | Install 1 × 1024 (Y) | 0.098 / 0.265 | 0.095 / 0.275 | 0.974 [0.905, 1] | 0.705 | 0.1 / 1.000 | unclear |
| Chromium | Install 1 × 8 (Y) | 0.055 / 0.125 | 0.055 / 0.135 | 1 [0.909, 1.1] | 1.000 | 0.055 / 1.000 | unclear |
| Chromium | Install 256 × 31 (Y) | 32.64 / 34.38 | 0.755 / 0.806 | 0.023 [0.022, 0.025] | 0.004 | 32.75 / 0.701 | faster |
| Pixel | Check 1 × 1024 (Y) | 9.12 / 9.33 | 0.36 / 0.453 | 0.039 [0.039, 0.041] | 0.009 | 9.14 / 1.000 | faster |
| Pixel | Check 1 × 8 (Y) | 0.085 / 0.095 | 0.085 / 0.1 | 1 [0.882, 1.19] | 1.000 | 0.085 / 1.000 | unclear |
| Pixel | Check 256 × 31 (Y) | 72.53 / 75.43 | 1.06 / 1.72 | 0.015 [0.013, 0.023] | 0.004 | 72.39 / 0.798 | faster |
| Pixel | Install 1 × 1024 (Y) | 0.217 / 0.366 | 0.217 / 0.417 | 1 [0.913, 1.07] | 1.000 | 0.22 / 1.000 | unclear |
| Pixel | Install 1 × 8 (Y) | 0.13 / 0.239 | 0.125 / 0.323 | 0.962 [0.814, 1.11] | 1.000 | 0.13 / 1.000 | unclear |
| Pixel | Install 256 × 31 (Y) | 75.2 / 80.91 | 1.83 / 5.32 | 0.024 [0.016, 0.035] | 0.004 | 76.3 / 1.000 | faster |

### Frame position matters

The fourth review challenged the placement of the frames in the benchmark. With references distributed in order across the document, Y installed 256 clips in 0.815 ms versus 16.73 ms on Windows and 1.52 ms versus 39.47 ms on the Pixel. The improvement was smaller than for the last 64 frames. With all 256 clips pointing at just the first four frames, installation was inconclusive on both devices. One Windows ordered-scan control differed from the other by 0.11 ms, so the final runs below include new controls.

With only **four clips of eight positions** referencing the first four frames, constructing a full index in Y increased installation from 0.022 to 0.045 ms on Windows and from 0.063 to 0.202 ms on the Pixel, both p = .004. The final build (`e885eea2`) indexes only as far as the furthest reference. On a miss the search resumes at the first frame it has not visited. A new test failed on Y because validation read the last frame of the document even though all four clips used only the beginning. All 20 clip tests passed after this change.

The final checks compare `92f0ee21` and `e885eea2` on the same 1,024-frame document. **Ordered** cycles through every frame in order. **Front** cycles through the first four. **Late** uses the last 64. Each comparison uses two independent runs of the earlier build as controls. The front-only regression no longer appeared. Very small measurements approach the browser timer's resolution.

| Browser | Clips × positions | R median / p95 | Final median / p95 | Ratio [95% CI] | Adjusted p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | Check 1 × 1024 late | 4.12 / 4.68 | 0.17 / 0.31 | 0.041 [0.041, 0.043] | 0.009 | 4.13 / 1.000 | faster |
| Chromium | Check 1 × 8 late | 0.035 / 0.055 | 0.035 / 0.055 | 1 [1, 1] | 1.000 | 0.035 / 0.541 | unclear |
| Chromium | Check 256 × 31 front | 0.365 / 0.379 | 0.28 / 0.29 | 0.767 [0.74, 0.795] | 0.013 | 0.36 / 1.000 | faster |
| Chromium | Check 256 × 31 late | 32.09 / 32.54 | 0.47 / 0.483 | 0.015 [0.014, 0.015] | 0.013 | 31.8 / 0.598 | faster |
| Chromium | Check 256 × 31 ordered | 16.24 / 16.32 | 0.35 / 0.354 | 0.022 [0.021, 0.022] | 0.013 | 16.21 / 1.000 | faster |
| Chromium | Check 4 × 8 front | 0.005 / 0.005 | 0.005 / 0.01 | 1 [1, 2] | 1.000 | 0.005 / 1.000 | unclear |
| Chromium | Install 1 × 1024 late | 0.1 / 0.25 | 0.1 / 0.27 | 1 [0.95, 1.05] | 1.000 | 0.098 / 1.000 | unclear |
| Chromium | Install 1 × 8 late | 0.055 / 0.139 | 0.055 / 0.135 | 1 [1, 1.1] | 1.000 | 0.05 / 0.711 | unclear |
| Chromium | Install 256 × 31 front | 0.82 / 1 | 0.785 / 0.792 | 0.957 [0.935, 1] | 0.765 | 0.795 / 1.000 | unclear |
| Chromium | Install 256 × 31 late | 32.48 / 32.93 | 0.775 / 0.811 | 0.024 [0.023, 0.024] | 0.013 | 32.49 / 1.000 | faster |
| Chromium | Install 256 × 31 ordered | 16.8 / 16.88 | 0.82 / 0.832 | 0.049 [0.048, 0.049] | 0.013 | 16.82 / 1.000 | faster |
| Chromium | Install 4 × 8 front | 0.02 / 0.08 | 0.02 / 0.09 | 1 [0.8, 1.25] | 1.000 | 0.02 / 1.000 | unclear |
| Pixel | Check 1 × 1024 late | 9.14 / 9.37 | 0.35 / 0.394 | 0.038 [0.038, 0.039] | 0.008 | 9.09 / 0.221 | faster |
| Pixel | Check 1 × 8 late | 0.098 / 0.165 | 0.107 / 0.19 | 1.1 [0.621, 1.94] | 0.498 | 0.09 / 0.798 | unclear |
| Pixel | Check 256 × 31 front | 1.11 / 2.36 | 0.745 / 1.19 | 0.671 [0.46, 0.876] | 0.295 | 0.99 / 0.898 | unclear |
| Pixel | Check 256 × 31 late | 73.11 / 76.58 | 1.07 / 1.19 | 0.015 [0.014, 0.016] | 0.013 | 72.48 / 0.295 | faster |
| Pixel | Check 256 × 31 ordered | 36.13 / 36.43 | 0.855 / 1.01 | 0.024 [0.022, 0.025] | 0.013 | 37.48 / 0.320 | faster |
| Pixel | Check 4 × 8 front | 0.008 / 0.02 | 0.01 / 0.02 | 1.33 [1, 2] | 0.572 | 0.005 / 0.793 | unclear |
| Pixel | Install 1 × 1024 late | 0.225 / 0.314 | 0.2 / 0.324 | 0.889 [0.867, 0.967] | 0.217 | 0.23 / 0.912 | unclear |
| Pixel | Install 1 × 8 late | 0.185 / 0.324 | 0.213 / 0.409 | 1.15 [0.698, 1.81] | 1.000 | 0.135 / 1.000 | unclear |
| Pixel | Install 256 × 31 front | 2.22 / 7.07 | 1.37 / 2.65 | 0.617 [0.2, 1.18] | 0.501 | 3.23 / 0.750 | unclear |
| Pixel | Install 256 × 31 late | 76.41 / 83.62 | 1.48 / 5.84 | 0.019 [0.017, 0.022] | 0.013 | 76.07 / 0.750 | faster |
| Pixel | Install 256 × 31 ordered | 39.45 / 40.2 | 1.35 / 1.47 | 0.034 [0.034, 0.035] | 0.013 | 37.43 / 0.750 | faster |
| Pixel | Install 4 × 8 front | 0.055 / 0.135 | 0.06 / 0.18 | 1.09 [0.818, 1.45] | 1.000 | 0.058 / 0.500 | unclear |

## Download cost

Gzip bytes per file, summed for each graph. The limits are unchanged.

| What loads | B | Final | Target |
|---|---:|---:|---:|
| Library loader | 2,911 | 2,914 | 3,072 |
| Editor chunk | 123,510 | 119,494 | 119,808 |
| First interaction, three files | 148,751 | 144,904 | 145,408 |
| Controller chunk for hosts | 9,202 | 12,859 | — |
| Idle dialogs | 10,404 | 12,747 | — |
| Standalone startup JavaScript | 160,896 | 156,900 | — |

The standalone startup graph fell from six scripts to five. For a host that loads the controller and the idle dialogs, the three disjoint library groups total 168,357 bytes in B and 170,510 in the final build, an increase of 2,153 bytes. The initial library graph is still larger than A's 106,197 bytes. The build guard checks that both optional groups stay outside it. The nine public entry points retain their runtime export names.

## Verification and limits

- The follow-up data audit covered 3,348 measured page runs, including 1,410 on the USB Pixel. All passed focus and page-error checks, with zero misses across 140,520 sampled Windows foreground checks. All 1,641 whole-cel SHA-256 observations agreed within their respective comparisons. The counts include controls and diagnostic arms. They are not independent users or sessions.
- Six additional independent probes passed on the final frame lookup, including 400 randomized comparisons with a reference index, edits during validation, unknown references and pruning after undo.
- The final code passed TypeScript, locale checks, both production builds, strict size checks, 1,548 unit tests with 17 skipped and 24 independent review probes. The probes include 400 randomized comparisons with linear validation and pruning near both indexing thresholds, plus grouped edits and getters that change the document. The final three-browser host and PixelDoll rerun passed 109 tests with two skipped. All 24 clean-install tests passed. Both devices passed the host, mixed-pointer and WebGL 2 recovery journeys. No public entry point changed its runtime exports.
- Y passed TypeScript, locale checks, both production builds, strict size checks, 1,547 unit tests with 17 skipped, 109 host and PixelDoll browser tests with two skipped, and 24 clean-install integration tests. R passed 205 affected browser tests with 35 skipped and the device matrix with 261 passed and 36 skipped. The history and fill benchmarks completed. They compare algorithms in isolation.
- On Y, both Windows and the USB Pixel passed the production WebGL 2 recovery journey and the host control and dialog checks. A separate mixed-input probe dispatched mouse, touch, pen, mouse and touch strokes in quick succession twice per device. Only the two mouse releases scheduled the extra style read. This verifies event handling with synthetic pointer types. A physical pen and a hybrid laptop remain untested.
- On R, the [production journey](../../../bench/browser/foreground.mjs) recorded trusted mouse events on Windows and trusted touch events from Chrome DevTools Protocol `Input.dispatchTouchEvent` over USB on the phone. These checks included artwork placement, zoom and undo. The timed brush comparisons used synthetic events dispatched on the canvas, with pointer capture stubbed and identical input paths within each comparison. No timing starts at physical contact.
- The production WebGL 2 journey on Windows Chromium and USB Chrome passed with foreground focus. Each checked all 1,024 pixels through drawing, moving, undo, redo, recovery and reopening. The journey also exercises selection, cancellation and zoom. A test editor on each device loaded host controls and a wide dialog, changed the host's selected value and removed the editor twice. The stylesheet count went from one to two to three and returned to zero. Both devices switched from Generate to Select and Pencil without contacting a provider.
- Review reproduced two gaps. A later input getter could delete an earlier clip reference. Two panel placements could share dimensions despite different docking attributes. Both focused tests failed first, then passed with the fixes. A separate browser test covers leaving Generate while the underlying editor already uses Select.
- The second review caught an error-order change. R rejects an unknown frame before evaluating later host fields, reports missing array entries as invalid input and rechecks copied positions if a getter changed the document. Two new tests failed before the fix. All six independent host probes passed afterward, including document replacement, added and removed frames, disposal and alternate addresses. Host playback events reach subscribers in a microtask, after synchronous clip installation.
- The third review led to the short-clip check. A 64-clip regression test counted 192 reads of the first frame during installation and 66 during removal before the shared lookup. It also caught 32 reads during long-clip installation in V. All 19 clip unit tests passed after the fix. A separate rerun on Y passed 18 review probes, including an exhaustive opaque-backdrop blend comparison and comparisons against main on 3,000 generated and 1,500 damaged PNGs.
- R passed TypeScript, locale checks, production builds, strict bundle checks and 1,546 unit tests with 17 skipped. The Aseprite snapshot test exceeded five seconds twice during parallel browser work and passed in the full unit run with the browsers closed. Four independent Node probes passed when rerun, including 600 generated PNGs against the earlier decoder, 200 mask sequences and 3,000 wand cases.
- The full three-engine run on Q recorded 1,438 passes, 557 skips and three timeouts. Two Firefox contexts timed out during teardown and a WebKit menu test ran out of time. All three passed with one worker and unchanged limits. The device-layout suite passed 261 cases with 36 skipped. Both forced Canvas 2D and WebGL 2 passed 37 with 14 skipped. Edge with WebGPU requested passed 49 and skipped one. A PNG fallback test timed out before opening its file menu and passed alone. All 24 clean-install host tests passed.
- The first forced-backend pass on Windows included 24 clean-install integration passes. With the installed Edge build one Canvas 2D mapping test reached its 30 second timeout after 27.3 seconds in navigation. It passed in isolation with the same timeout. The tests use the actual WebGPU option where available, without changing automatic selection.
- The four live PixelLab SDK checks passed. In a separate foreground Chromium session on the locally served production app, a temporary PixelLab key verified, a 32 × 32 generation was kept and Undo restored the blank artwork. Undo also restored the preview. The first script missed that step and tried to draw a box while results were still open. After explicitly discarding the preview, the script confirmed a 20 × 20 selection before sending the edit. All 277 changed pixels were inside it. The browser contacted PixelLab directly, with no key in request URLs or CORS errors, and the temporary key was removed. Testing the deployed origin remains a separate release check.
- The measurements cover the named hardware, browsers, fixtures and public flows. Physical iOS and Safari, other GPUs and live OpenAI and Gemini requests were outside this run. No comparison against a native editor or another product was made.

## Reproducing the comparisons

Use the [original build and run instructions](26-historical-comparison.md#reproduction) with the revisions above. Build both outputs in isolation, copy them to ignored `bench/browser/builds/<label>` and `<label>-app`, and interleave the earlier build, candidate and duplicate earlier build. Use the same browser and foreground checks in every arm. The exception for the diagnostic four-arm runs is listed below. Check every round for errors and visibility. For pencil and Move, require matching SHA-256 digests and geometry where recorded. For each secondary timing, use the round samples extracted by [compare-metrics](../../../bench/browser/compare-metrics.mjs). To reproduce the adjustment in these tables, collect `compare(baseline, arm).mannWhitney.p` for every comparison of that metric within the run, then apply [holm](../../../bench/browser/stats.mjs) once to that list. The default command groups different metrics together within a parameter set, so its adjusted values can differ. The `pAdjusted` field from a standalone `compare()` call defaults to the raw p value.

R/T/W/I are rounds, timed trials, warmups and iterations per trial. Pass each parameter separately using `--param key=value`. On Android use `pointer=touch`, with the focus and loopback setup from the original report. Do not compare wall times from different runs as paired observations.

| Candidate and comparison | R/T/W/I | Seed and variants |
|---|---|---|
| K against N | 7/1/0/1 | 1571, `load/mount-cold --network reference` and `ui/image-move` with `pattern=masked verify=1 placement=1` |
| K against N | 8/1/1/1 and 8/3/1/1 | 1571, pencil with `moves=16 samples=1 zoom=0.25` for identical geometry, then rapid step |
| G, four arms A/B/G/A | 7/1/0/1 | 853, `ui/hd-pan` with `layers=4 res=2160`. To retest the input change from source, compare A, B, `4cdbc383` and A. G includes the concurrent host and build changes |
| J | 8/3/1/1 | 997, `ui/hd-layer-toggle layers=8` and `ui/hd-frame-step frames=4 layers=3`, both `sample=shown` |
| J | 9/2/1/7 and 8/2/1/7 | 997, `ui/tool-switch layers=8` and the same with `sample=shown` |
| J | 9/1/0/1 and 9/1/1/1 | 997, `load/open-image res=1080 format=png` and pencil |
| J on Windows Firefox and WebKit | 7/1/0/1, 7/2/1/1 and 7/1/1/1 | 991, local cold mount, rapid step and pencil |
| K | 9/3/1/1 and 10/1/1/1 | 1117, rapid step and pencil. Pencil adds `probeRelease=1` and uses A/J/K/A |
| K on Windows Firefox and WebKit | 8/1/1/1 | 1139, pencil |
| M | 7/3/1/1 and 10/2/1/7 | 1777, `ui/clip-step frames=128 painted=1 settled=1 replace=1,0 requery=1` and tool switch |
| M | 9/1/1/1 and 7/1/0/1 | 1777, pencil and both cold cases (`load/mount-cold` and `load/app-cold`, reference network) |
| P and Q | 12/1/1/1 | 1853 for P and 1877 for Q, pencil with A/M/P/A or A/M/Q/A |
| P on Windows Firefox and WebKit | 7/1/1/1 | 1853, pencil with A/P/A |
| R | 12/1/1/1 and 7/3/1/1 | 1967, pencil with A/M/R/A and 1973, the M clip cases with A/R/A |
| R on the Pixel | 14/1/1/1 | 2017, pencil with A/R/A |
| R against N | 12/1/1/1 for pencil, otherwise as K against N | 2203, the K against N workloads with N/R/N |
| R on Windows Firefox and WebKit | 9/1/1/1 | 2267, pencil with A/R/A |
| V | 12/1/1/1 | 2347, pencil with A/V/A |
| V against N, Windows Chromium | 14/1/1/1 | 2411, pencil using the N parameters |
| V and Y against R | 7/1/1/1 | [Clip addresses](../../../bench/browser/variants/ui/clip-addresses.mjs), `frames=1024 clips=256 positions=31`. Seeds 2309 for V, 2503 for Y, 2423 for the nine-round Windows repeat of V |
| V and Y against R | 7/2/1/3 | Same workload with `clips=1 positions=8,1024`. Seeds 2311 for V, 2507 for Y |
| Y and final against R | 7/2/1/3 | Clip addresses with `frames=1024 clips=4 positions=8 pattern=front`. Seeds 2611 for Y and 2669 for final |
| Y and final against R | 7/1/1/1 | Clip addresses with `frames=1024 clips=256 positions=31 pattern=ordered,front`. Seeds 2601 for Y and 2677 for final. Final adds `late` to the list |
| Final against R | 7/2/1/3 | Clip addresses with `frames=1024 clips=1 positions=8,1024`. Seed 2671 |

Pencil is `ui/hd-stroke moves=24 size=32 samples=4 layers=4 releaseFrame=1 verify=1` unless explicitly overridden. N uses its own zoom and sample count. Only the cold cases marked reference use the simulated 80 ms, 10 Mbps down and 2 Mbps up link.
