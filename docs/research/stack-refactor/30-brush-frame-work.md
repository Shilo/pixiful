# Brush movement and release after Pixiful 0.5.70

December 12, 2026 · [0.5.67](https://github.com/Shilo/pixiful/tree/v0.5.67) · [0.5.70](https://github.com/Shilo/pixiful/tree/v0.5.70) · [New editor](https://github.com/Shilo/pixiful/tree/13923d70)

## What changes when you draw

On a Pixel 8 Pro, handling each long movement with a 32 px pencil took **0.63 ms**, down from 0.83 ms in 0.5.70 and 0.85 ms in 0.5.67. That leaves more time for drawing and other work between screen refreshes. The stored pixels matched across versions, and each stroke still took one step to undo.

The earlier 21% increase in Pixel frame work did **not** repeat when comparing the published versions directly. In this run the ratio for 0.5.70 relative to 0.5.67 was 1.030, with a 95% interval of 0.967 to 1.059. With the new editor, the median time from an animation callback to the next task fell **14% against 0.5.67 and 16% against 0.5.70**. The full interval from the last movement through the task after release improved by less than one millisecond. Release dispatch by itself was inconclusive.

### Pixel 8 Pro · Chrome

Median milliseconds, smaller is better. Each column comes from the same interleaved run. The final column compares the new editor to 0.5.70. The detailed tables include the repeat of 0.5.67 and all comparisons.

| 32 px pencil at 25% zoom | 0.5.67 | 0.5.70 | New | Change from 0.5.70 |
|---|---:|---:|---:|---:|
| Handle a movement | 0.852 | 0.830 | 0.630 | 24% less time |
| Handle release | 0.765 | 0.735 | 0.708 | Inconclusive |
| All 18 input handlers per stroke | 19.057 | 18.435 | 15.410 | 16% less time |
| Movement callback to next task | 1.650 | 1.700 | 1.420 | 16% less time |
| Sum of 17 callback durations per stroke | 36.063 | 34.373 | 28.955 | 16% less time |
| Last movement to task after release | 35.832 | 35.600 | 34.887 | 2% less time |
| Span of the two animation ticks | 33.325 | 33.322 | 33.315 | Inconclusive |

No movement interval exceeded 25 ms across the 1,536 recorded intervals in this run. The repeated 0.5.67 build differed from the first by 0.060 ms on the interval between movement callbacks, so we draw no conclusion about a change in cadence.

With eight coalesced samples in each movement the median handler time fell from 1.105 to 0.967 ms against 0.5.70. Summed callback time fell from 42.218 to 36.052 ms. Press rose numerically from 4.23 to 5.09 ms and release from 0.75 to 0.91 ms. The intervals for both changes are wide and include no change. The time in all input handlers combined was also inconclusive (23.77 → 22.87 ms).

A three-round diagnostic with an instrumented commit and no repeated baseline also returned a higher release median (0.685 → 1.035 ms), including 0.470 → 0.702 ms inside commit. The history retained 947,888 bytes in both builds. The diagnostic is separate from the uninstrumented comparisons.

To check for a backlog at release, we replayed both paths in Node using the same four-layer field and the editor and cel edit code from each build. The resulting artwork matched the phone hashes. Both versions had 115 tracked tiles at release. Neither had pending tile copies for the single-sample path. Both had four pending tiles for the eight-sample path. Undo and redo matched in all four replays. In the single-sample case the new editor had already checked all 115 tiles for changes. The old editor checked them at release. A larger backlog therefore cannot explain the higher diagnostic median. The cause remains unresolved.

## Why the last movement takes about 34 ms

The [paced stroke test](../../../bench/browser/variants/ui/_hd.mjs) finishes the last movement, allows one animation callback to finish drawing, releases the pointer, then waits for a task after the next animation callback. The measurement deliberately crosses **two animation ticks**. At 60 Hz the animation timestamps alone span about 33.3 ms. A 34 ms result does not mean the editor spent 34 ms handling the brush. It also cannot tell us the instant a physical display showed the mark.

Look at the movement handler, release handler and time from an animation callback to the following task to see where the editor and browser can save work. Keep the original last-move interval to check that a faster handler did not push the wait into another frame. The interval after a callback includes browser scheduling and drawing. It is not a pure CPU measurement.

### Rechecking the earlier Pixel result

The [previous comparison](29-performance-milestones.md) on the Pixel 8 Pro reported 1.74 → 2.10 ms per animation callback, a 21% increase against 0.5.67. That figure reproduces in the original seven rounds. The ratio was 1.213 [1.050, 1.521], adjusted p = .030. Its sampled 95th percentile went from 4.50 to 4.15 ms. No movement interval exceeded 25 ms.

Individual callbacks alternated between lighter and heavier work. The input driver schedules the next input before the draw callback. A pending draw can therefore consume two movements. To check sensitivity to this alternating pattern, we summed all 17 callback-to-task intervals in each stroke, including the final callback with no new input. On the original Pixel data the median sum was **38.110 → 38.125 ms** [ratio interval 0.917, 1.095], adjusted p = 1.000. This extra diagnostic leaves the original per-callback result intact. Neither number establishes a change in physical display latency.

## What changed

- The [editor](../../../src/editor/editor.ts) follows the same Bresenham path. A long movement with an unrestricted solid tip combines adjacent horizontal stamps and fills each affected row once. The first point belongs to the preceding sample, so changing brush size does not repaint it. A 32 px brush moving from (4, 60) to (250, 36) needed 7,872 overlapping row fills. On the new path the same movement needed 56 fills for both square and round tips. The [regression test](../../../test/unit/editor.test.ts) checks for repeated rows.
- Each row covers the center column, and the center advances at most one column per step. Each scanline of a single segment therefore has no gaps. A reused pair of 16-bit coordinates per document row needs at most 16 KiB at 4,096 rows. Movements shorter than eight document pixels, single-pixel tips, masks, mirrors, alpha-locked painting and hosted strokes retain direct stamping. The editor still processes each coalesced sample separately.
- The [brush cursor](../../../src/ui/render/vector.ts) draws the clipped rows too. A 32 px square preview uses at most 32 fills instead of 1,024. An even tip reflected by the host shifts one column to keep the extra pixel on the correct side. Fractional zoom can change antialiasing of the temporary overlay. The stored artwork is independent of this preview.
- Prepared [undo tiles](../../../src/core/document.ts) record whether the redo copy differs from the original when the copy is refreshed. Release flushes any pending tiles, including revisited tiles, then hands the changed patches to history. The 256-tile limit and fallback for larger strokes remain. The two array-returning helpers are still public in `pixiful/core`. They are no longer needed at editor startup.

## Correctness and limits

The full unit run passed 1,565 tests with 17 skipped. The focused editor run passed 40 browser checks with two skips. The renderer and lifecycle suites passed 149 checks with 43 skips across Chromium, Firefox, WebKit and Edge. An additional 15 checks passed with the app configured for Canvas 2D, WebGL 2 or WebGPU. The explicit WebGPU app checks used Edge. Chromium and WebKit also passed all 54 drawing tests across 27 simulated viewport and input configurations. Automatic backend selection is unchanged. Type checking, localization checks, both production builds and the strict size gate passed. The measured editor chunk was 119,658 bytes gzip against 119,808. First interaction was 145,354 against 145,408, with little room to spare.

A separate seeded comparison checked the old and new editor, brush footprint and cel edit code across 1,200 randomized pencil and eraser sequences. All 19,200 comparisons agreed on native pixels, changed rectangles, history size and retained bytes. They included 259 cancellations as well as undo and redo. This agreement applies to the cases tested. Row tracking can skip untouched corner tiles of round tips, which can affect when the editor crosses the 256-tile limit for preparing history. Export names matched 0.5.70 on all nine JavaScript entry points.

An independent test compared 1,500 strokes against a per-pixel reference. It exercised 8,891 movements that used the new row merging path. A further 800 editing sequences tested pending history with revisits and restored pixels. Neither probe found a discrepancy.

One older edge case remains. With Clean lines enabled, drawing a 12 px square stroke, switching to 1 px without lifting, then turning a right angle can restore the corner pixel to the color from before the stroke. We reproduced that behavior with the editor code from 0.5.67, 0.5.70 and the new version. Changing that brush rule would affect existing artwork, so this optimization preserves it. None of these checks guarantees identical results for every input, browser or device.

## How to repeat the measurements

The released JavaScript comes from [0.5.67](https://github.com/Shilo/pixiful/tree/v0.5.67/dist) (source `5dcc237d`) and [0.5.70](https://github.com/Shilo/pixiful/tree/v0.5.70/dist) (source `0c488d8c`). Each set of 54 JavaScript files was checked against its tag. The candidate is the production library built from [`13923d70`](https://github.com/Shilo/pixiful/tree/13923d70). This test does not combine ratios from earlier runs against November.

Run the [HD pencil workload](../../../bench/browser/variants/ui/hd-stroke.mjs) with one warmup stroke on each new page. Each measured stroke crosses 80% of a 1920 × 1080 document, with four populated layers, a 32 px tip, 25% zoom and 16 paced movements. Each movement advances 96 document pixels horizontally. These are long movements in a drawing viewed from a distance. Small taps, short slow movements, stylus hardware latency and the cost of creating the editor are outside the test. Input events are synthesized in the browser on each device.

In a checkout containing the [report script](../../../bench/browser/brush-report.mjs), build the candidate with `npm run build:lib`. Serve the tag snapshots under `test-results`, keeping filenames and relative imports intact. For example, in a POSIX shell with Git and tar installed, from the repository root, use fresh directories for these snapshots.

```sh
mkdir -p test-results/v67 test-results/v70
git archive v0.5.67:dist | tar -x -C test-results/v67
git archive v0.5.70:dist | tar -x -C test-results/v70
a='ui/hd-stroke?lib=/test-results/v67/index.js'
b='ui/hd-stroke?lib=/test-results/v70/index.js'
c='ui/hd-stroke?lib=/dist/index.js'
node bench/browser/run.mjs --variants "$a,$b,$c,$a" \
  --param size=32 --param samples=1 --param moves=16 --param zoom=0.25 \
  --param layers=4 --param releaseFrame=1 --param verify=1 \
  --rounds 12 --trials 2 --warmup 1 --iterations 1 --seed 4201 \
  --browser chromium --headed --foreground --gpu hardware \
  --label wide-chrome --out test-results/wide
node bench/browser/brush-report.mjs test-results/wide/*-wide-chrome.json
```

For Android, forward host port 19464 to Chrome's `localabstract:chrome_devtools_remote` and reverse device port 19465 to host port 19465 via USB. Replace the Windows browser flags with `--foreground --cdp http://127.0.0.1:19464 --port 19465 --param pointer=touch`. The two Windows browser alternatives use `--browser firefox` or `--browser webkit` with `--headed --foreground` and no Chromium GPU flag. The smaller comparisons use `--variants "$b,$c,$b"`. Set `--param samples=8` for the coalesced cases. Use the rounds, trials and seed below, a unique label per run and a single active benchmark at a time. For the separate release diagnostic use only the two builds `"$b,$c"` on the Pixel with `--param probeRelease=1`, three rounds, two trials and seed 4207. Keep this instrumentation out of the regular comparison and read its commit timings from the JSON.

The harness shuffles the builds within each round. The repeat is a second copy of the first build. All builds in each comparison must use the same renderer and viewport geometry, produce the same SHA-256 of the active cel, add one history step and restore the original pixels on undo. The runner rejects focus loss during setup or trials. Windows also checks the foreground window independently. Checksums and undo checks run outside the measured intervals.

On the Pixel, Chrome 158.0.8127.125 used WebGL 2 on the Mali-G715. The page viewport was 448 × 867 CSS pixels at DPR 2.25. Android reported thermal status 0 before and after the block. The single-sample and eight-sample paths produce slightly different rasterizations because each sample starts a new line segment. The active-cel hashes for the Pixel were `51b0f2947a9781715ae337de008338696f2b59b2721229c132e11e69c215bdb8` and `9800ffd0303a9567fbbd0f15611cad90a901503e7efe53e7d0eab7c197e5c1d8` respectively. The hashes matched every build in each workload.

### Reading the tables

Each detailed build column gives the pooled median / 95th percentile in **milliseconds**. Each comparison gives the median ratio [95% interval] / adjusted p and the verdict. A ratio of 0.80 means 20% less time. We resample paired whole rounds 2,000 times with seed 1. The two-sided Mann–Whitney test uses one median per round per build. We apply Holm correction to the comparisons on the same row within a run. The intervals are unadjusted. We require adjusted p below .05 and an interval excluding 1 for a direction. A question mark means inconclusive. If the repeated baseline differs at adjusted p below .05 we withhold every verdict in that row. As a sensitivity check, the unadjusted repeat p-values for the two Pixel runs flagged just the same movement interval as the adjusted test. There is no correction across different metrics or devices. Treat isolated small differences cautiously.

Press, move and release measure synchronous event dispatch. For the combined input time, we add the measured press, 16 moves and release for each stroke before taking the median. This excludes waits between events. The movement intervals include the gap to the extra callback that completes the stroke before release. The sum covers the 17 callback-to-task durations per stroke. It excludes the wait between callbacks and can include browser work and scheduling. Final callback to task starts at the first animation callback after release. Last move to task and the animation clock span cover overlapping time and should never be added together.

| Run | Samples per movement | Rounds × trials | Builds including repeat | Seed |
|---|---:|---:|---:|---:|
| Pixel 8 Pro · Chrome | 1 | 12 × 2 | 4 | 4181 |
| Pixel 8 Pro · Chrome · 8 samples | 8 | 8 × 1 | 3 | 4193 |

### Detailed timings and comparisons

<details>
<summary>Pixel 8 Pro · Chrome</summary>

Browser 158.0.8127.125 · webgl2 · 448 × 867 at DPR 2.25 · 48 focused pages. Zero intervals above 25 ms in each group of 384.

| Metric | 0.5.67 | 0.5.70 | New | 0.5.67 repeat |
|---|---:|---:|---:|---:|
| Press | 4.148 / 6.938 | 4.03 / 7.112 | 4.135 / 7.473 | 4.033 / 6.327 |
| Move | 0.852 / 1.25 | 0.83 / 1.261 | 0.63 / 1.134 | 0.865 / 1.354 |
| Release | 0.765 / 1.026 | 0.735 / 1.164 | 0.708 / 1.04 | 0.782 / 1.245 |
| All input handlers | 19.057 / 22.802 | 18.435 / 21.903 | 15.41 / 21.91 | 19.86 / 22.143 |
| Callback to task | 1.65 / 3.933 | 1.7 / 3.953 | 1.42 / 3.484 | 1.762 / 4.265 |
| Sum of movement callbacks | 36.063 / 38.557 | 34.373 / 39.77 | 28.955 / 36.031 | 37.267 / 41.872 |
| Movement interval | 16.695 / 17.545 | 16.665 / 17.483 | 16.677 / 17.53 | 16.635 / 17.429 |
| Last move to task | 35.832 / 36.968 | 35.6 / 37.492 | 34.887 / 36.387 | 35.335 / 37.125 |
| Animation clock span | 33.325 / 33.401 | 33.322 / 33.38 | 33.315 / 33.381 | 33.332 / 33.383 |
| Final callback to task | 1.727 / 2.938 | 1.645 / 2.967 | 1.537 / 2.781 | 1.813 / 2.414 |

| Metric | New / 0.5.67 | New / 0.5.70 | 0.5.70 / 0.5.67 | Repeat / 0.5.67 |
|---|---:|---:|---:|---:|
| Press | 0.997 [0.935, 1.043] / 0.7417 ? | 1.026 [0.987, 1.086] / 0.3995 ? | 0.972 [0.898, 1.023] / 0.4716 ? | 0.972 [0.92, 1.083] / 0.7417 ? |
| Move | 0.739 [0.719, 0.774] / <.001 faster | 0.759 [0.745, 0.788] / <.001 faster | 0.974 [0.946, 1.003] / 0.0916 ? | 1.015 [0.976, 1.057] / 0.8624 ? |
| Release | 0.925 [0.836, 1.161] / 0.7290 ? | 0.963 [0.776, 1.058] / 0.3539 ? | 0.961 [0.858, 1.276] / 0.5707 ? | 1.023 [0.878, 1.299] / 0.4465 ? |
| All input handlers | 0.809 [0.787, 0.858] / <.001 faster | 0.836 [0.811, 0.887] / 0.0022 faster | 0.967 [0.936, 1.005] / 0.2520 ? | 1.042 [0.997, 1.066] / 0.5067 ? |
| Callback to task | 0.861 [0.795, 0.899] / 0.0044 faster | 0.835 [0.768, 0.904] / 0.0044 faster | 1.03 [0.967, 1.059] / 0.5707 ? | 1.068 [0.975, 1.141] / 0.5833 ? |
| Sum of movement callbacks | 0.803 [0.771, 0.836] / <.001 faster | 0.842 [0.809, 0.867] / <.001 faster | 0.953 [0.932, 0.976] / 0.1379 ? | 1.033 [0.982, 1.077] / 0.1410 ? |
| Movement interval | 0.999 [0.996, 1.001] / 1.0000 split control | 1.001 [0.998, 1.004] / 1.0000 split control | 0.998 [0.995, 1.001] / 0.8561 split control | 0.996 [0.994, 0.999] / 0.0054 split control |
| Last move to task | 0.974 [0.958, 0.987] / 0.0171 faster | 0.98 [0.962, 0.996] / 0.0171 faster | 0.994 [0.975, 1.023] / 0.8715 ? | 0.986 [0.974, 1.005] / 0.8715 ? |
| Animation clock span | 1 [0.999, 1.001] / 1.0000 ? | 1 [0.999, 1] / 0.3298 ? | 1 [0.999, 1.001] / 1.0000 ? | 1 [0.999, 1.002] / 1.0000 ? |
| Final callback to task | 0.89 [0.767, 1.069] / 0.5635 ? | 0.935 [0.809, 1.124] / 1.0000 ? | 0.952 [0.762, 1.142] / 1.0000 ? | 1.049 [0.855, 1.164] / 1.0000 ? |

</details>

<details>
<summary>Pixel 8 Pro · Chrome · 8 samples</summary>

Browser 158.0.8127.125 · webgl2 · 448 × 867 at DPR 2.25 · 24 focused pages. Zero intervals above 25 ms in each group of 128.

| Metric | 0.5.70 | New | 0.5.70 repeat |
|---|---:|---:|---:|
| Press | 4.23 / 7.063 | 5.093 / 7.926 | 4.233 / 6.05 |
| Move | 1.105 / 1.628 | 0.967 / 1.627 | 1.145 / 1.643 |
| Release | 0.747 / 1.312 | 0.91 / 1.121 | 0.72 / 1.331 |
| All input handlers | 23.767 / 26.748 | 22.87 / 25.302 | 24.085 / 25.19 |
| Callback to task | 1.918 / 4.559 | 1.787 / 3.775 | 2.003 / 4.566 |
| Sum of movement callbacks | 42.218 / 47.743 | 36.052 / 38.872 | 42.713 / 44.497 |
| Movement interval | 16.652 / 17.538 | 16.685 / 17.545 | 16.597 / 17.45 |
| Last move to task | 35.535 / 37.524 | 34.742 / 36.092 | 35.595 / 36.43 |
| Animation clock span | 33.33 / 33.477 | 33.342 / 33.381 | 33.345 / 33.419 |
| Final callback to task | 1.957 / 2.83 | 1.398 / 2.26 | 1.965 / 2.469 |

| Metric | New / 0.5.70 | Repeat / 0.5.70 |
|---|---:|---:|
| Press | 1.204 [0.861, 1.475] / 0.9897 ? | 1.001 [0.783, 1.217] / 0.9897 ? |
| Move | 0.876 [0.783, 0.953] / 0.0363 faster | 1.036 [0.97, 1.117] / 0.3181 ? |
| Release | 1.217 [0.797, 1.489] / 0.6354 ? | 0.963 [0.681, 1.437] / 0.8334 ? |
| All input handlers | 0.962 [0.825, 1.048] / 0.4543 ? | 1.013 [0.892, 1.107] / 1.0000 ? |
| Callback to task | 0.932 [0.847, 1.042] / 0.7441 ? | 1.044 [0.991, 1.21] / 0.7441 ? |
| Sum of movement callbacks | 0.854 [0.763, 0.956] / 0.0078 faster | 1.012 [0.931, 1.137] / 0.4948 ? |
| Movement interval | 1.002 [0.994, 1.007] / 0.7130 ? | 0.997 [0.993, 1.001] / 0.3125 ? |
| Last move to task | 0.978 [0.936, 1.01] / 0.0811 ? | 1.002 [0.96, 1.03] / 0.8748 ? |
| Animation clock span | 1 [0.997, 1.002] / 1.0000 ? | 1 [0.997, 1.002] / 1.0000 ? |
| Final callback to task | 0.714 [0.526, 1.396] / 0.7441 ? | 1.004 [0.621, 1.429] / 0.7929 ? |

</details>
