# Pixiful before and after the December performance work

Measured December 12, 2026 on a Windows desktop and a USB-connected Pixel 8 Pro. These are comparisons with earlier Pixiful builds. No competitor or native app was timed.

For the subsequent fixes, the [pre-optimizations tag](https://github.com/Shilo/pixiful/tree/pre-optimizations) and fresh measurements, see the [regression review](27-performance-regression-review.md). The tables here retain the original measurements, including the regressions that prompted that review.

## What changes for artists and hosts

- **Moving a large selection feels much smoother.** On Windows a 12-step masked drag through placement fell from 1.02 s to 0.28 s. On the Pixel the repeat went from 2.13 s to 0.34 s. The Pixel still had 8 of 108 movement intervals above 25 ms, down from all 108. The same artwork was placed and undo restored the original.
- **There is more time to draw between refreshes.** On a four-layer 1920 × 1080 drawing, a 32 px pencil move took 4.56 → 2.56 ms to handle on Windows and 5.45 → 1.72 ms on the Pixel. These measure how long the editor handled a pointer event. You won't see a threefold increase in refresh rate. On the Pixel, mirrored shape previews went from 17 of 96 frame intervals over 25 ms to zero.
- **Less waiting to start and save.** On the reference connection, time from opening the app to a first pencil mark fell by 64 ms on Windows and 98 ms on the Pixel. Saving the one-layer HD example as Aseprite went from 1.01 s to 0.31 s on the Pixel. These Save times exclude disk latency and the time you spend picking a file.
- **Embedded editors do less work.** With 256 populated clip positions, the Pixel took 11.77 → 2.61 ms to process a keyboard step through the next task. Replacing the clip and changing its name took 32.62 → 8.37 ms. Copying an inset cel through the host controller took 4.08 → 2.39 ms.
- **There are tradeoffs.** On the Pixel, a large visibility change and rapid animation steps could take longer to finish. After 400 ms of idle time to prepare the next frame, stepping took 16 ms instead of 111 ms. The editor now gives input more chances to run during that wait. Pencil release also cost more on the phone. Desktop PNG opening and a tool shortcut repeat were slower. The library downloads more code on first interaction. See [regressions and experiments](#regressions-and-experiments) before generalizing these results.

## Which commits count

| Build | Commit | Why |
|---|---|---|
| A, primary baseline | [ca0823cd](https://github.com/Shilo/pixiful/commit/ca0823cd3ed1dc414c28307db04feff9877fc200) | December 6, Canvas 2D only. The original [UI baseline](06-ui-benchmarks.md) and [campaign](18-before-after.md) froze this editor as 0.1.45-dev. It directly precedes the first production optimization `c75a918a` and the separate renderer experiments `aaa37300`. |
| N, older cross-check | [c861684c](https://github.com/Shilo/pixiful/commit/c861684cb035e5a3b152572a849d66212309e3ce) | November 30, before the Move and timeline change `646118f1` and the December 3 minification work. Earlier versions already had some caching. There is no single boundary before every optimization ever made. |
| K, current editor | [520b8016](https://github.com/Shilo/pixiful/commit/520b801651671d1675914c7172ed9c8b66055a51) | Tip frozen for this comparison. The subsequent benchmark and public description edits are accounted for below. |

The parent of production WebGL 2 (`6eea2c51`, before `35ebb007`) already includes editor and compositing changes. WebGPU followed in `7b58784c`. Both entered first-parent main together at `6a0fdd98`. Starting there would miss early gains. The automatic path uses Canvas 2D for first paint when a context isn't ready and promotes to WebGL 2 when available. WebGPU remains opt-in under [ADR 0009](../../architecture/adr/0009-render-backends.md). This is a comparison of **whole builds**, including features added since December 6. It cannot tell us how much of the difference comes from WebGL 2 alone. For shorter comparisons see the [Windows and Pixel review](24-windows-pixel-performance.md) and [follow-up](25-windows-pixel-followup.md).

## How to read the measurements

The six actions below compare `ca0823cd` (December 6) with `520b8016` (the first candidate in this report). Each percentage uses the December 6 median for that specific action and device as its baseline. Calculate it as `100 × (new time − old time) / old time`. A negative change means less waiting. A positive change means more waiting.

| Action | Windows Chromium, median ms | Time change | Pixel 8 Pro Chrome, median ms | Time change |
|---|---:|---:|---:|---:|
| Cold app to first mark | 456.54 → 392.43 | −14% | 593.93 → 495.76 | −17% |
| One 32 px brush move dispatch | 4.56 → 2.56 | −44% | 5.45 → 1.72 | −68% |
| Full masked drag through placement | 1,017.31 → 283.96 | −72% | 2,125.95 → 338.64 | −84% |
| HD frame step after 400 ms idle | 108.76 → 7.39 | −93% | 111.28 → 16.37 | −85% |
| Aseprite Save to memory | 447.78 → 126.16 | −72% | 1,014.71 → 313.45 | −69% |
| HD layer visibility through redraw | 163.46 → 108.02 | −34% | 99.82 → 119.90 | +20% |

For example, the Pixel spent **68% less time** processing one brush move. This measures input handling, not refresh rate. The Pixel took **20% longer** to show the layer visibility change in this build. A [later comparison](27-performance-regression-review.md#rechecking-the-original-layer-visibility-result) reproduced that slowdown and tested the fix alongside both original builds.

Windows 10.0.26300 x64, i7-13700K, 31.7 GiB, RTX 3070 Ti, Node 24.22.1. Headed Chromium 159.0.8154.6 used hardware D3D11 at 1280 × 800, DPR 1. The physical Pixel 8 Pro used Android 17, Chrome 158.0.8127.125 on Mali-G715 at 448 × 867 CSS pixels, DPR 2.25, over USB CDP. Chrome ran the work on the phone. No CPU throttling. Only the two cold cases use the reference link (80 ms, 10 Mbps down, 2 Mbps up, HTTP cache disabled). These are fresh iframe loads without service worker startup. The app and library tests both include a first pencil action.

Each round interleaved a fresh page for A, K and a duplicate A in seeded random order. Only one timed run per device at a time. Page visibility and focus were required, with a separate Windows foreground-window monitor for every local run. Interrupted Windows attempts were discarded. A longer pre-run focus wait never excuses lost focus during measurement. Phone runs check the page, with no Windows monitor. The test gestures use synthetic mouse or touch input. Frame timestamps and post-frame tasks approximate presentation. They don't measure physical touch or display latency.

Times are milliseconds, **median / p95**. Ratios are K divided by the first A with a round-clustered 95% bootstrap interval. Lower is faster. The next column is the Holm-adjusted Mann–Whitney p value. The control column shows the duplicate A median and adjusted p against the first A. The [runner](../../../bench/browser/run.mjs) adjusts within a run, not across this entire exploratory survey. A speed difference requires p < .05 and an interval excluding 1. “Unclear” means no significant difference. Equivalence requires the interval to fit within ±3%. Verdicts use unrounded data. Percentiles are especially uncertain in small runs. When a control split, the original result stays visible and a different seed supplies the repeat. Do not combine runs across changing device speeds.

The most useful comparisons have different endpoints.

- Pencil and shape rows measure pointer-move dispatch. The pencil supplies four coalesced samples per move. The rectangle is filled and mirrored. Masked Move uses 2,000 × 477 pixels with 12 moves and eight samples per move. Pan uses 120 moves on a four-layer 4K drawing. Work through the post-frame task, release and full placement are reported separately.
- “Shown” includes the frame and following task, continuing until the compositor finishes. HD visibility uses eight layers. Frame stepping uses four frames and three layers. The idle case adds 400 ms **outside** the clock to allow prefetch. Zoom takes four steps each way. A tool shortcut cycles through seven tools on a 64 × 64 eight-layer document.
- Clip and default shortcut times run through the next task, which can include rendering. A clip repeats 128 painted 8 × 8 frames twice. The host reads a 960 × 1080 inset from a 1920 × 1080 document. Selection rows measure synchronous commands on a 1,024² document, with a 32 × 32 target for wand and invert.
- Project open measures `loadProject` through presentation and project save measures `getProject` through the Blob, both with two HD layers. PNG open waits for the complete HD image. Standalone Save uses one HD layer, a warmed handle and an in-memory sink. It checks MIME, writes, closes and length. Both builds produced 9,275,191 bytes for Pixiful and 6,956,399 for Aseprite. Equal length alone does not prove identical bytes.


## Detailed timings

The tables and diagnostic repeats cover 1,643 foreground page runs across both devices, including 52,528 native foreground checks on Windows. These totals exclude failed attempts and the discarded November brush comparison.

### Windows Chromium

| Workflow | Before | Current | Ratio [95% CI] | p | Control / p | Result |
|---|---:|---:|---:|---:|---:|---|
| Cold app to first mark | 456.54 / 470.99 | 392.43 / 399.51 | 0.86 [0.843, 0.892] | 0.002 | 459.04 / 0.713 | faster |
| Cold element mount | 568.52 / 589.92 | 394.5 / 410.83 | 0.694 [0.667, 0.733] | 0.002 | 550.84 / 0.104 | faster |
| 32 px pencil move | 4.56 / 7.56 | 2.56 / 3.08 | 0.562 [0.248, 0.617] | 0.002 | 3.6 / 0.270 | faster |
| Mirrored rectangle preview | 5.32 / 11.2 | 0.7 / 1.82 | 0.132 [0.086, 0.184] | 0.002 | 5.29 / 0.713 | faster |
| Masked Move dispatch | 70.24 / 79.09 | 4.09 / 8.12 | 0.058 [0.052, 0.061] | 0.002 | 70.17 / 0.495 | faster |
| HD visibility to shown | 163.46 / 212.69 | 108.02 / 151.7 | 0.661 [0.642, 0.663] | 0.002 | 163.73 / 0.793 | faster |
| HD rapid step to shown | 94.78 / 107.42 | 57.11 / 72.23 | 0.603 [0.587, 0.616] | 0.002 | 95.18 / 0.495 | faster |
| HD step after 400 ms idle | 108.76 / 114.95 | 7.39 / 15.64 | 0.068 [0.067, 0.1] | 0.004 | 108.31 / 0.798 | faster |
| Tool shortcut | 1.91 / 6.49 | 5.24 / 8.48 | 2.75 [1.11, 3.15] | 0.132 | 3.41 / 0.875 | unclear |
| Tool shortcut repeat | 2.27 / 6.91 | 6.06 / 8.79 | 2.67 [1.07, 3.57] | 0.014 | 4.34 / 0.115 | slower |
| Tool shortcut to shown | 16.19 / 21.01 | 16.67 / 18.13 | 1.03 [1.02, 1.04] | 0.004 | 16.48 / 0.289 | slower |
| Clip replacement | 7.3 / 7.98 | 3.51 / 7.11 | 0.48 [0.4, 0.783] | 0.009 | 7.39 / 1.000 | faster |
| Clip step | 2.74 / 3.54 | 0.69 / 2.05 | 0.252 [0.177, 0.576] | 0.009 | 3.04 / 0.403 | faster |
| Read inset cel | 1.25 / 1.61 | 0.72 / 0.968 | 0.576 [0.541, 0.703] | 0.002 | 1.23 / 0.430 | faster |
| Selection wand | 2.24 / 2.69 | 0.268 / 0.42 | 0.119 [0.114, 0.142] | 0.013 | 2.23 / 0.221 | faster |
| Selection invert | 3.12 / 5.03 | 0.355 / 0.515 | 0.114 [0.099, 0.141] | 0.013 | 3.17 / 1.000 | faster |
| Selection rotate | 57.81 / 78.74 | 7.91 / 9.22 | 0.137 [0.134, 0.139] | 0.013 | 57.7 / 1.000 | faster |
| App Save pixiful | 323.78 / 335.41 | 130.2 / 131.23 | 0.402 [0.391, 0.413] | 0.009 | 318.13 / 0.742 | faster |
| App Save aseprite | 447.78 / 456.6 | 126.16 / 127.65 | 0.282 [0.277, 0.287] | 0.009 | 451.67 / 0.742 | faster |
| PNG to shown | 59.94 / 68.21 | 72.02 / 74.6 | 1.2 [1.07, 1.22] | 0.015 | 61.48 / 1.000 | slower |
| Zoom to shown | 16.84 / 19.43 | 16.65 / 19.26 | 0.988 [0.975, 1] | 0.742 | 16.63 / 0.742 | equivalent |
| 4K pan dispatch | 0.075 / 0.155 | 0.09 / 0.19 | 1.2 [1, 1.36] | 0.059 | 0.08 / 0.331 | unclear |
| Project open | 162.51 / 165.51 | 86.52 / 89.73 | 0.532 [0.522, 0.538] | 0.009 | 159.9 / 0.500 | faster |
| Project save | 467.08 / 471.92 | 151.38 / 159.94 | 0.324 [0.321, 0.342] | 0.009 | 469.43 / 0.609 | faster |

### Pixel 8 Pro Chrome

| Workflow | Before | Current | Ratio [95% CI] | p | Control / p | Result |
|---|---:|---:|---:|---:|---:|---|
| Cold app to first mark | 593.93 / 635.56 | 495.76 / 525.74 | 0.835 [0.786, 0.865] | 0.002 | 587.03 / 0.270 | faster |
| Cold element mount | 669.28 / 675.36 | 518.25 / 556.23 | 0.774 [0.754, 0.802] | 0.002 | 679.18 / 0.007 | control split |
| Cold mount repeat | 680.17 / 711.91 | 545.13 / 564.86 | 0.801 [0.767, 0.817] | 0.002 | 677.66 / 0.713 | faster |
| 32 px pencil move | 5.45 / 7.93 | 1.72 / 5.35 | 0.315 [0.292, 0.352] | 0.002 | 5.48 / 0.875 | faster |
| Mirrored rectangle preview | 11.51 / 22.99 | 0.915 / 1.72 | 0.079 [0.076, 0.084] | 0.002 | 11.57 / 0.431 | faster |
| Masked Move dispatch | 99.65 / 111.44 | 4.29 / 6.16 | 0.043 [0.041, 0.045] | 0.002 | 101.24 / 0.041 | control split |
| Masked Move dispatch repeat | 158.37 / 173.18 | 5.1 / 6.87 | 0.032 [0.03, 0.038] | <.001 | 160.5 / 1.000 | faster |
| HD visibility to shown | 99.82 / 154.94 | 119.9 / 156.04 | 1.2 [1.08, 1.44] | 0.003 | 98.84 / 0.156 | slower |
| HD rapid step to shown | 66.39 / 69.93 | 82.88 / 86.52 | 1.25 [1.23, 1.29] | 0.002 | 64.19 / 0.104 | slower |
| HD step after 400 ms idle | 111.28 / 117.91 | 16.37 / 23.08 | 0.147 [0.123, 0.159] | 0.004 | 114.31 / 0.898 | faster |
| Tool shortcut | 11.43 / 18.67 | 14.31 / 19.65 | 1.25 [0.965, 1.48] | 0.081 | 11.38 / 0.713 | unclear |
| Tool shortcut repeat | 12.06 / 19.23 | 14.58 / 20.82 | 1.21 [1.13, 1.28] | <.001 | 12.08 / 0.793 | slower |
| Tool shortcut to shown | 17.25 / 25.68 | 16.74 / 19.89 | 0.97 [0.948, 0.987] | 0.068 | 17.09 / 0.536 | unclear |
| Clip replacement | 32.62 / 38.93 | 8.37 / 15.13 | 0.257 [0.244, 0.278] | 0.009 | 32.79 / 0.887 | faster |
| Clip step | 11.77 / 45.75 | 2.61 / 7.18 | 0.221 [0.17, 0.344] | 0.009 | 11.94 / 0.887 | faster |
| Read inset cel | 4.08 / 5.28 | 2.39 / 3.4 | 0.585 [0.545, 0.661] | 0.002 | 3.96 / 0.270 | faster |
| Selection wand | 4.77 / 7.38 | 0.66 / 0.978 | 0.139 [0.11, 0.146] | 0.013 | 4.48 / 0.887 | faster |
| Selection invert | 6.16 / 6.83 | 0.947 / 1.4 | 0.154 [0.148, 0.207] | 0.013 | 6.16 / 0.887 | faster |
| Selection rotate | 74.17 / 83.43 | 22.12 / 32.67 | 0.298 [0.296, 0.31] | 0.013 | 76.5 / 0.750 | faster |
| App Save pixiful | 530.62 / 537.92 | 240.05 / 242.56 | 0.452 [0.445, 0.458] | 0.009 | 530.36 / 1.000 | faster |
| App Save aseprite | 1014.71 / 1116.11 | 313.45 / 322.11 | 0.309 [0.262, 0.347] | 0.009 | 1035.46 / 1.000 | faster |
| PNG to shown | 174.74 / 186.58 | 183.06 / 209.49 | 1.05 [0.959, 1.18] | 0.403 | 171.39 / 0.609 | unclear |
| Zoom to shown | 16.68 / 18.78 | 16.72 / 19.2 | 1 [0.982, 1.03] | 0.701 | 16.17 / 0.320 | unclear |
| 4K pan dispatch | 0.095 / 0.205 | 0.11 / 0.21 | 1.16 [1.03, 1.21] | 0.025 | 0.092 / 0.195 | slower |
| Project open | 307.34 / 339.45 | 248.61 / 281.99 | 0.809 [0.737, 0.92] | 0.010 | 312.47 / 1.000 | faster |
| Project save | 1207.36 / 1216.16 | 480.73 / 549.13 | 0.398 [0.348, 0.457] | 0.009 | 1202.82 / 1.000 | faster |

### Windows Firefox

Firefox 159.0 and WebKit 27.2 are the Windows Playwright builds. They used a local connection for the mount comparison. These timings do not establish Safari or iOS performance.

| Workflow | Before | Current | Ratio [95% CI] | p | Control / p | Result |
|---|---:|---:|---:|---:|---:|---|
| HD rapid step to shown | 82.72 / 91.44 | 63.32 / 71.5 | 0.765 [0.749, 0.778] | 0.004 | 83.68 / 0.798 | faster |
| Local element mount | 48.92 / 56.19 | 53 / 56.97 | 1.08 [0.869, 1.14] | 0.701 | 44.96 / 0.250 | unclear |
| 32 px pencil move | 4.92 / 8.09 | 2.74 / 5.44 | 0.557 [0.304, 0.679] | 0.004 | 4.64 / 0.798 | faster |

### Windows WebKit

| Workflow | Before | Current | Ratio [95% CI] | p | Control / p | Result |
|---|---:|---:|---:|---:|---:|---|
| HD rapid step to shown | 200.3 / 207.75 | 92.4 / 109.24 | 0.461 [0.454, 0.529] | 0.004 | 203.01 / 0.125 | faster |
| Local element mount | 139.12 / 140.71 | 124.06 / 136.35 | 0.892 [0.879, 0.9] | 0.147 | 138.88 / 0.564 | unclear |
| 32 px pencil move | 3.04 / 8.11 | 1 / 3.03 | 0.329 [0.322, 0.345] | 0.004 | 3.01 / 1.000 | faster |

### November baseline

The earlier library registers its own element name. The harness now reads each library’s exported default tag. The November fit algorithm also chose a different zoom level. The first brush trial produced different geometry and output, so those timings are excluded. The replacement uses 0.25 zoom, one sample per event and 16 moves. Compare within each row only.

| Workflow | Before | Current | Ratio [95% CI] | p | Control / p | Result |
|---|---:|---:|---:|---:|---:|---|
| Windows Chromium · Move | 69.02 / 81.01 | 3.81 / 8.72 | 0.055 [0.046, 0.065] | 0.004 | 68.76 / 0.798 | faster |
| Pixel 8 Pro Chrome · Move | 127.07 / 164.08 | 5.59 / 11.46 | 0.044 [0.039, 0.048] | 0.004 | 127.83 / 0.798 | faster |
| Windows Chromium · 32 px pencil | 4.69 / 9.8 | 2.24 / 5.12 | 0.479 [0.264, 1.02] | 0.250 | 4.7 / 0.798 | unclear |
| Pixel 8 Pro Chrome · 32 px pencil | 8.79 / 11.69 | 2.03 / 8.48 | 0.231 [0.197, 0.25] | 0.004 | 8.78 / 1.000 | faster |
| Windows Chromium · rapid step | 103.21 / 136.43 | 57.55 / 69.59 | 0.558 [0.505, 0.586] | 0.004 | 102.06 / 0.371 | faster |
| Pixel 8 Pro Chrome · rapid step | 97 / 106.11 | 102.39 / 114.82 | 1.06 [1, 1.19] | 0.082 | 93.52 / 0.898 | unclear |
| Windows Chromium · mount | 528.11 / 535.72 | 386.66 / 408.04 | 0.732 [0.723, 0.774] | 0.004 | 533.28 / 0.201 | faster |
| Pixel 8 Pro Chrome · mount | 652.17 / 670.32 | 540.54 / 557.42 | 0.829 [0.763, 0.848] | 0.004 | 648.8 / 0.798 | faster |

## What the frame and input timings reveal

The longer a dispatch takes, the less time remains in that frame. “Work” runs from the animation callback through the next task. “Up” is the synchronous release handler. “Last move” runs from final move dispatch through the frame task following release. “Gesture” covers lift, 12 paced moves, placement and presentation. The two Pixel control splits use the independent repeats below. Frame intervals over 25 ms are a useful warning threshold, though shorter delays can miss a refresh on high-refresh screens.

| Device and workload | Measure | Before median / p95 | Current median / p95 | Ratio [95% CI] | p | Control p |
|---|---|---:|---:|---:|---:|---:|
| Windows Chromium · 32 px pencil move | Work | 4.82 / 11.66 | 2.97 / 5.01 | 0.616 [0.32, 0.681] | 0.006 | 1.000 |
| Windows Chromium · 32 px pencil move | Up | 2.97 / 4.32 | 3.96 / 5.75 | 1.33 [0.416, 2.21] | 1.000 | 1.000 |
| Windows Chromium · 32 px pencil move | Last move | 36.05 / 36.7 | 39.13 / 42.04 | 1.09 [0.988, 1.18] | 0.625 | 0.518 |
| Pixel 8 Pro Chrome · 32 px pencil move | Work | 7.01 / 10.41 | 3.63 / 6.5 | 0.519 [0.493, 0.538] | 0.006 | 0.958 |
| Pixel 8 Pro Chrome · 32 px pencil move | Up | 3.36 / 4.63 | 6.22 / 8.32 | 1.85 [1.29, 2.42] | 0.027 | 0.744 |
| Pixel 8 Pro Chrome · 32 px pencil move | Last move | 34.56 / 36.17 | 35.85 / 40.39 | 1.04 [1.01, 1.06] | 0.054 | 0.311 |
| Windows Chromium · Mirrored rectangle preview | Work | 9.82 / 21.47 | 1.56 / 4.95 | 0.159 [0.12, 0.184] | 0.006 | 1.000 |
| Windows Chromium · Mirrored rectangle preview | Up | 25.84 / 26.56 | 8.82 / 11.34 | 0.341 [0.162, 0.411] | 0.006 | 1.000 |
| Windows Chromium · Mirrored rectangle preview | Last move | 59.95 / 61.28 | 36.13 / 40.76 | 0.603 [0.587, 0.609] | 0.006 | 1.000 |
| Pixel 8 Pro Chrome · Mirrored rectangle preview | Work | 17.64 / 31.74 | 1.96 / 5.21 | 0.111 [0.1, 0.127] | 0.006 | 1.000 |
| Pixel 8 Pro Chrome · Mirrored rectangle preview | Up | 62.48 / 71.46 | 9.1 / 13.4 | 0.146 [0.126, 0.187] | 0.006 | 1.000 |
| Pixel 8 Pro Chrome · Mirrored rectangle preview | Last move | 113.48 / 122.71 | 42.26 / 45.55 | 0.372 [0.337, 0.412] | 0.006 | 1.000 |
| Windows Chromium · Masked Move | Work | 77.3 / 81.42 | 5.21 / 16.02 | 0.067 [0.058, 0.071] | 0.004 | 0.862 |
| Windows Chromium · Masked Move | Gesture | 1017.31 / 1044.59 | 283.96 / 285.38 | 0.279 [0.275, 0.28] | 0.004 | 0.862 |
| Pixel 8 Pro Chrome · Masked Move repeat | Work | 159.25 / 189.34 | 7.99 / 25.62 | 0.05 [0.043, 0.057] | 0.002 | 1.000 |
| Pixel 8 Pro Chrome · Masked Move repeat | Gesture | 2125.95 / 2342.9 | 338.64 / 376.17 | 0.159 [0.153, 0.186] | 0.002 | 1.000 |
| Pixel 8 Pro Chrome · Clip replacement | Through frame task | 61.8 / 144.11 | 16.59 / 20.38 | 0.268 [0.232, 0.448] | 0.004 | 0.523 |
| Pixel 8 Pro Chrome · Clip step | Through frame task | 37.63 / 161.93 | 15.49 / 18.68 | 0.412 [0.297, 0.917] | 0.007 | 0.443 |
| Windows Chromium · Clip replacement | Through frame task | 16.46 / 23.13 | 16.89 / 21.81 | 1.03 [0.962, 1.11] | 0.887 | 0.898 |
| Windows Chromium · Clip step | Through frame task | 16.66 / 17.5 | 16.55 / 18.07 | 0.993 [0.979, 1.01] | 0.742 | 0.742 |
| Pixel 8 Pro Chrome · 4K pan dispatch | Work | 1.43 / 3.11 | 1.2 / 2.62 | 0.839 [0.757, 0.927] | 0.250 | 0.371 |
| Windows Chromium · 4K pan dispatch | Work | 0.635 / 2.69 | 0.54 / 1.62 | 0.85 [0.644, 1.06] | 0.320 | 1.000 |
| Windows Firefox · 32 px pencil move | Work | 7.68 / 12.89 | 3.6 / 13.5 | 0.469 [0.444, 0.542] | 0.013 | 1.000 |
| Windows Firefox · 32 px pencil move | Up | 0.84 / 1.44 | 0.66 / 1.65 | 0.786 [0.541, 1.72] | 0.799 | 1.000 |
| Windows Firefox · 32 px pencil move | Last move | 38.12 / 39.78 | 36.58 / 42.98 | 0.96 [0.937, 1.13] | 1.000 | 1.000 |
| Windows WebKit · 32 px pencil move | Work | 30.94 / 46.34 | 31.02 / 46.44 | 1 [0.996, 1.01] | 1.000 | 1.000 |
| Windows WebKit · 32 px pencil move | Up | 1.24 / 1.55 | 1.52 / 5.87 | 1.23 [0.855, 4.6] | 1.000 | 1.000 |
| Windows WebKit · 32 px pencil move | Last move | 107.98 / 118.96 | 92.6 / 118.33 | 0.858 [0.83, 0.992] | 0.179 | 1.000 |

These secondary measures are exploratory. Holm adjustment groups the measures in each row family with their controls for that workflow and device.

| Device and workload | Interval before, median / p95 | Current, median / p95 | Before >25 ms | Current >25 ms |
|---|---:|---:|---:|---:|
| Windows Chromium · 32 px pencil move | 16.68 / 17 | 16.67 / 16.93 | 0/192 | 0/192 |
| Pixel 8 Pro Chrome · 32 px pencil move | 16.71 / 17.39 | 16.71 / 17.46 | 0/192 | 0/192 |
| Windows Chromium · Mirrored rectangle preview | 16.64 / 21.57 | 16.67 / 16.91 | 0/96 | 0/96 |
| Pixel 8 Pro Chrome · Mirrored rectangle preview | 18.21 / 32.66 | 16.69 / 17.64 | 17/96 | 0/96 |
| Windows Chromium · Masked Move | 77.8 / 81.65 | 16.65 / 17.04 | 96/96 | 0/96 |
| Pixel 8 Pro Chrome · Masked Move repeat | 162.12 / 189.68 | 16.76 / 25.93 | 108/108 | 8/108 |
| Pixel 8 Pro Chrome · 4K pan dispatch | 16.66 / 18.56 | 16.68 / 18.21 | 0/840 | 0/840 |
| Windows Chromium · 4K pan dispatch | 16.67 / 17.04 | 16.66 / 16.97 | 0/840 | 0/840 |
| Windows Firefox · 32 px pencil move | 16.66 / 17.01 | 16.66 / 17.14 | 0/168 | 0/168 |
| Windows WebKit · 32 px pencil move | 32.36 / 46.96 | 30.58 / 44.67 | 159/168 | 118/168 |

## Regressions and experiments

**Full redraws.** Pixel visibility completion rose from about 100 to 120 ms. The four-arm repeat also found a slowdown (142 to 150 ms). Yet the median longest interval between observed tasks fell from 142 to 24 ms. Rapid frame stepping rose from 66 to 83 ms in the primary run, with a smaller, inconclusive difference in the repeat (77 to 87 ms). After 400 ms idle, prefetch helped both devices. The rapid case and the prepared case answer different questions. Raising [the slice share](../../../src/ui/render/frame-source.ts) from 60% to 80% of a refresh while keeping the 12 ms cap shortened rapid Windows steps, but did not establish a Pixel improvement. For visibility the p95 of the longest gap grew from 26.21 to 33.73 ms on Windows and 37.21 to 44.71 ms on the phone. Keep 60%.

**Tool shortcuts.** Both first runs were inconclusive. With more trials, time through the next task rose on both machines. The Windows control medians were far apart, so the 2.67× estimate is unstable. Through the displayed frame, the Windows difference was about half a millisecond (16.19 → 16.67) and Pixel results were inconclusive (17.25 → 16.74). Both observed p95 values were lower. A task can run after a render, so the task boundary alone cannot identify the cost of a keyboard handler.

**PNG.** The initial desktop run rose from 59.94 to 72.02 ms. The open promise alone took 38.59 → 59.56 ms. On the phone, the total was inconclusive. The old build [read through a canvas](https://github.com/Shilo/pixiful/blob/ca0823cd3ed1dc414c28307db04feff9877fc200/src/io/browser.ts), which can alter translucent pixels. The [current decoder](../../../src/io/png.ts) preserves straight color without a canvas. The desktop total did not split reliably on repeat. An isolated four-accumulator Sub-filter loop for four-byte pixels failed to improve total time reliably on either device. Keep exact decoding. The open benchmark checks dimensions and cannot establish pixel parity with the old canvas path.

**Stroke tails and panning.** On the phone, pencil release increased from 3.36 to 6.22 ms. From the last move through the post-release frame task the median was 34.56 → 35.85 ms, inconclusive after adjustment. The separate [sustained run](25-windows-pixel-followup.md) also found occasional long gaps near input boundaries. Preserve synchronous commit, undo, host refusal and notification order. Pixel 4K pan dispatch added 0.015 ms. No pan interval exceeded 25 ms in either main arm on either device. Windows WebKit still recorded 118 of 168 pencil intervals above 25 ms. Faster input work alone does not guarantee a particular frame rate.

**Delivery and public API.** Using the [size checker’s graph](../../../scripts/size-check.mjs) and gzip per file, first interaction grew from 87,215 bytes in N and 106,197 in A to 148,755 in K. That is 40% more than A, with three initial files instead of six. Its editor chunk is 123,512 bytes. The aggregate and editor exceed their soft targets by 3,347 and 3,704 bytes. The loader is 2,913 bytes and the AI adapter budgets and structural checks pass. No target was raised. All runtime exports of A’s index, core and version entries remain present. Those name checks do not establish behavioral compatibility. A lacked K’s separate AI entries, so there is no comparable provider benchmark. No paid inference or network performance is claimed.

**Why the editor changed.** The [input path](../../../src/editor/editor.ts) resolves paint restrictions once per sample. The [compositor](../../../src/core/compositor.ts) reuses tile and layer data and the [viewport](../../../src/ui/viewport.ts) can reuse the displayed artwork. [Selections](../../../src/core/selection.ts) avoid repeated mask scans. [Filmstrip updates](../../../src/ui/frames-panel.ts) touch the relevant cursors and reuse rows, and [standalone Save](../../../src/ui/file-io.ts) encodes the chosen format. Public embedded Save still supplies its complete payload. See the shorter comparisons above for attribution. Neither diagnostic prototype is in production.


### Four-arm diagnostics

Each diagnostic interleaved A, K, the experimental build and a duplicate A. Ratios here compare the experiment with K directly, with 95% intervals and Holm adjustment across the measured endpoints for that experiment. The control p is for the duplicate A against A on total time. Gaps include the wait for refresh and are measured between successive post-frame tasks, starting at input. “Open” ends when the PNG open promise resolves, before waiting for presentation.

| Device and case | Measure | A median / p95 | K median / p95 | Experiment median / p95 | Experiment / K [95% CI] | p | A/A p |
|---|---|---:|---:|---:|---:|---:|---:|
| Windows Chromium · Visibility | Total | 167.18 / 209.52 | 103.02 / 155.4 | 98.87 / 116.46 | 0.96 [0.885, 1.03] | 0.793 | 0.713 |
| Windows Chromium · Visibility | Longest gap | 167.17 / 209.51 | 21.93 / 26.21 | 23.11 / 33.73 | 1.05 [0.984, 1.2] | 0.310 | 0.713 |
| Pixel 8 Pro Chrome · Visibility | Total | 141.87 / 182.47 | 149.88 / 189.4 | 151.03 / 175.78 | 1.01 [0.96, 1.03] | 1.000 | 0.875 |
| Pixel 8 Pro Chrome · Visibility | Longest gap | 141.74 / 182.45 | 23.74 / 37.21 | 23.13 / 44.71 | 0.974 [0.744, 1.19] | 1.000 | 0.875 |
| Windows Chromium · Rapid step | Total | 94.66 / 105.7 | 56.8 / 79.66 | 46.45 / 51.64 | 0.818 [0.808, 0.831] | 0.003 | 0.875 |
| Windows Chromium · Rapid step | Longest gap | 94.64 / 105.68 | 16.8 / 24.32 | 16.43 / 19 | 0.978 [0.955, 1.05] | 0.637 | 0.875 |
| Pixel 8 Pro Chrome · Rapid step | Total | 77.22 / 107.16 | 86.79 / 115.28 | 86.22 / 103.31 | 0.993 [0.789, 1.17] | 1.000 | 1.000 |
| Pixel 8 Pro Chrome · Rapid step | Longest gap | 77.2 / 107.12 | 22.99 / 27.2 | 21.67 / 32.65 | 0.943 [0.885, 1.02] | 1.000 | 1.000 |
| Pixel 8 Pro Chrome · PNG open | Total | 161.62 / 188.56 | 176.58 / 197.11 | 175.66 / 204.53 | 0.995 [0.875, 1.1] | 1.000 | 1.000 |
| Pixel 8 Pro Chrome · PNG open | Open | 114.02 / 131.38 | 157.98 / 175.93 | 152.04 / 186.82 | 0.962 [0.848, 1.13] | 1.000 | 1.000 |
| Windows Chromium · PNG open | Total | 62.95 / 69.82 | 64.02 / 72.7 | 71.96 / 72.43 | 1.12 [0.824, 1.18] | 0.724 | 0.868 |
| Windows Chromium · PNG open | Open | 39.5 / 48.55 | 57.59 / 63.04 | 54.17 / 60.43 | 0.941 [0.865, 0.993] | 0.055 | 0.868 |

## Verification and limits

On the December 12 rebuild with the public descriptions applied, all 249 library files had the same SHA-256 hashes as K. Of 137 app files, only `index.html`, `manifest.webmanifest` and the service worker changed. All app editor JavaScript assets matched. The comparison measures K before this metadata edit, so the cold tests exclude the small change in HTML length. Subsequent commits also change the build’s displayed Git identity.

- TypeScript, locale checks, both builds, the structural size checks and 1,530 unit tests passed with 17 skips. The two soft overages above remain. A local npm tarball contained the revised description and README. Publishing and deployment are separate.
- The final [foreground production journey](../../../bench/browser/foreground.mjs) used WebGL 2 on both devices. All 1,024 pixels matched after drawing, moving, undo, redo, recovery and reopening. Pixel touch cancellation passed. Both runs verified pinch and wand selection, logged no errors and stored recovery sequence 4 for four history events. Windows recorded 83 foreground checks with zero misses. Android reported thermal status 0 at completion. The battery was 37.9 °C. No benchmark tab remained on the test port and the USB mappings were removed.
- Verified pencil, shape and Move runs required matching full artwork digests across all retained arms and rounds for that case and device. Stroke geometry also matched. The selection tests checked every mask or rotated pixel and rotation undo. Clip tests checked the selected occurrence, frame identity, focus target and updated labels. The inset read checked bounds, length and sentinel pixels. These assertions cover different properties and do not prove every result byte of every workload.
- The [earlier validation](25-windows-pixel-followup.md) covers the same editor source, including the package and PixelDoll checks, forced renderers and 10 minutes of sustained Pixel drawing. That report distinguishes 12 initial multiworker timeouts on its earlier D build from the passing single-worker retries. The sustained Pixel session had a worst observed gap of 216.7 ms. This comparison did not repeat the entire browser matrix, paid AI calls or sustained run.
- No new functional failure was observed in the retained checks. These tests do not establish zero bugs, universal speedups, long-term memory stability, energy use, hardware Safari performance or a maximum achievable speed. CI and deployed-site verification are outside this local report.

## Reproduction

Use the lockfile from each named revision in separate clean directories. Build each with Node 24.22.1, `npm ci --prefer-offline --ignore-scripts` and `npm run build`. Copy each resulting `dist` and `dist-app` under the current checkout's ignored `bench/browser/builds/R6A`, `R6A-app`, `R6N`, `R6N-app`, `R6K` and `R6K-app`. Use the PR's harness throughout. The local JSON, Markdown, focus logs and hash manifests are under ignored `test-results/round6`. They contain machine-specific data and are not part of the package.

The following PowerShell example reproduces the main comparison. Run from the root. Respect the local test worker budget before each run. Use one foreground browser per device and a disposable loopback origin, since the standalone tests clear recovery data. To run on Android, forward a free local port to Chrome's debugging socket, reverse the benchmark server port and replace `$device` with `@('--cdp','http://127.0.0.1:19414','--port','19415','--param','pointer=touch')` for those example ports. Close the test tabs and remove both mappings afterward. On Windows, `PIXIFUL_FOCUS_WAIT_SECONDS` can extend the initial activation wait to at most 600 seconds.

```powershell
$device = @('--gpu','hardware','--headed')
$variant = 'ui/hd-stroke'
$arms = ('R6A','R6K','R6A' | ForEach-Object {
  "$variant" + "?lib=/bench/browser/builds/$_/index.js"
}) -join ','
node bench/browser/run.mjs --variants $arms --foreground @device `
  --rounds 8 --trials 1 --warmup 1 --iterations 1 --seed 637 `
  --param moves=24 --param size=32 --param samples=4 --param layers=4 `
  --param verify=1 --param releaseFrame=1 --out test-results/round6 --label pencil
```

For standalone cases use `?app=/bench/browser/builds/$_-app/index.html`. For each parameter below pass `--param key=value`. R/T/W/I means rounds, timed trials, warmups and iterations. Seeds default to 637. To check secondary metrics and digests run `node bench/browser/compare-metrics.mjs <result.json>`. Inspect each arm's `roundInfo` for errors, geometry, renderer and focus. For the experimental comparisons use the same round arrays with [compare and holm](../../../bench/browser/stats.mjs) against K.

| Variant | R/T/W/I | Settings |
|---|---|---|
| `load/app-cold`, `load/mount-cold` | 8/1/0/1 | `--network reference`. Pixel mount repeat seed 211 |
| `ui/hd-stroke` | 8/1/1/1 | Pencil as above. For shape use only `moves=12 tool=shape mirror=1 verify=1 releaseFrame=1` |
| `ui/image-move` | 8/1/1/1 | `pattern=masked verify=1 placement=1`. Pixel repeat 9 rounds, seed 211 |
| `ui/hd-layer-toggle`, `ui/hd-frame-step` | 8/3/1/1 | `sample=shown`, with `layers=8` or `frames=4 layers=3`. For idle step add `gap=400`, 7/2/1/1, seed 221 |
| `ui/tool-switch` | 8/1/1/7 | `layers=8`, repeat 11/2/1/7 seed 221. Additional `sample=shown` 9/2/1/7 seed 511 |
| `ui/clip-step` | 7/3/1/1 | `frames=128 painted=1 settled=1 replace=1,0 requery=1`. Requery only after timing since the old build recreated rows. Default identity assertions remain enabled without the flag |
| `ui/host-cel-read` | 8/4/1/1 | `inset=1` |
| `ui/selection-actions` | 7/2/1/1 | `op=wand,invert,rotate size=1024` |
| `load/standalone-save` | 7/1/1/1 | `--scenario load-standalone-save`, both formats |
| `load/project`, `load/open-image` | 7/1/0/1 | `res=1080` plus `layers=2 op=open,save` or `format=png` |
| `ui/hd-zoom`, `ui/hd-pan` | 7/1/1/8, 7/1/0/1 | `layers=4` with `sample=shown` or `res=2160` respectively |

For N/K/N use seven rounds of the same Move (no warmup), rapid step and cold mount cases. The November brush uses 7/1/1/1, seed 211 and the pencil options above with `moves=16 samples=1 zoom=0.25`. For Windows Firefox and WebKit replace the hardware flag pair with `--browser firefox` or `--browser webkit`, keep headed foreground mode, run seven rounds of local mount, pencil and rapid step and use two timed trials for the latter. The four-arm redraw diagnostics use 8/3/1/1 seed 221 and PNG uses 9/1/0/1 seed 331.
