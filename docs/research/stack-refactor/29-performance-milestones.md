# Pixiful performance from November to the mirrored drawing update

December 12, 2026 · [Baseline tag](https://github.com/Shilo/pixiful/tree/pre-optimizations) · [Shipped library](https://github.com/Shilo/pixiful/tree/v0.5.67) · [Final editor source](https://github.com/Shilo/pixiful/tree/003987b2)

The [wide brush follow-up](30-brush-frame-work.md) investigates the 21% increase in Pixel callback time reported here. It repeats the test against both published versions and separates the work of handling input from the wait for two animation ticks.

## What changes when you draw

The largest everyday improvements show up when you move a selection, step through a large animation or draw with a wide brush. On a Pixel 8 Pro, a masked drag that took about 2.6 seconds in November finished in about 0.31 seconds. In the final drawing test, handling a 32 px pencil movement took under a millisecond on both devices. That leaves more of each frame available to draw the artwork.

**The new improvement over 0.5.67 is most visible in mirrored shapes.** On the phone, releasing an off-center mirrored line took 5.00 ms in the release and 1.24 ms in the final build. On Windows it took 4.24 ms and 0.42 ms. The editor can now restore the marks without copying untouched tiles between them.

These are median milliseconds. Each arrow compares the same workload against the November tag. The first three rows were measured on the final editor `003987b2`. The remaining rows come from the broad comparison on `5b317991`. The intervening product change affects mirrored shape tracking only.

| Action | Windows Chromium | Pixel 8 Pro Chrome |
|---|---:|---:|
| 32 px brush movement, warmed | 3.17 → 0.403 | 7.21 → 0.895 |
| Off-center mirrored line movement | 3.29 → 0.250 | 5.63 → 0.545 |
| Off-center mirrored line release | 26.29 → 0.42 | 40.76 → 1.24 |
| Move a masked image, including placement and frame waits | 1,158.52 → 292.86 | 2,619.26 → 309.79 |
| Step one HD animation frame | 139.81 → 16.21 | 95.78 → 63.27 |
| Save a two-layer 512² project to a Blob | 82.32 → 36.55 | 174.30 → 98.71 |
| Open the same size project through the first complete drawing | 39.60 → 22.57 | 75.33 → 51.23 |
| Install 128 ordered clips through the host API | 4.34 → 0.758 | 15.66 → 1.48 |

The results vary by action. Local startup and pan cadence showed no clear change against November. A warmed Pixel stroke spent 0.36 ms more per frame through the next browser task than in 0.5.67. Its movement and release times were inconclusive against that release. The screen still refreshed at about the same rate. The tables include the slowdowns, background load and excluded measurements.

## Which build won each comparison

The broad run measured 29 timings on Windows. We retained 22 on Android after excluding the first wide stroke because its artwork differed on the November build. The numbers below count measurements, including related phases of the same gesture. They cannot be combined into an overall speed score.

| First candidate versus | Windows faster / unclear / slower | Pixel faster / unclear / slower |
|---|---:|---:|
| November 30 · `c861684c` | 20 / 8 / 1 | 17 / 5 / 0 |
| December 6 · `ca0823cd` | 18 / 10 / 1 | 16 / 6 / 0 |
| Early PR · `520b8016` | 12 / 16 / 1 | 10 / 11 / 1 |
| 0.5.67 · `5dcc237d` | 3 / 26 / 0 | 4 / 18 / 0 |

On Windows, pan dispatch was slower against both Canvas baselines. The off-center line result against the early PR led to the second change and the final retest below. On the phone, a 1 px pencil movement took 0.400 ms versus 0.330 ms in the early PR (adjusted p = .010), 0.372 ms in 0.5.67 (inconclusive) and 0.472 ms in November. Compared with 0.5.67, the 1 px eraser improved from 0.535 to 0.413 ms (adjusted p = .010).

## How to read the timings

A smaller time means less waiting. A ratio of 0.25 means the action took a quarter as long, or 75% less time. Pooled medians compare the same action on the same device. The tables distinguish the time to dispatch input, the browser's work during frames and the interval before the next frame task. A fast dispatch leaves more time in a frame for other work. It does not make a 60 Hz display refresh faster.

The last-move measurement intentionally spans two animation ticks. In Windows Chromium, those ticks took 33.37 ms in November and 33.35 ms in the first candidate. The complete time was 38.40 → 35.17 ms, inconclusive against November. Against the early PR build, 45.93 → 35.17 ms was a measurable improvement. The time from the last callback's entry to the next task fell from 3.18 to 0.767 ms versus November. None of these clocks measures the physical display.

**A smaller cost went the other way.** The Windows pan handler took 0.080 → 0.090 ms against November, an extra 10 microseconds (adjusted p = .011). There was no clear increase against 0.5.67 or the early PR. Pan intervals remained 16.68 → 16.66 ms with zero intervals over 25 ms in either arm. These results do not support giving up a feature or changing the renderer to save time on this path.

**Windows load.** Chromium 159.0.8154.6 ran in a 1280 × 800 viewport at DPR 1 on an RTX 3070 Ti. All 16,916 Windows focus checks passed. A separate project was running headless browser tests in the background. Host CPU usage was about 40–41% per round. Calibration varied from 0.45 to 3.23 ms. The separate Windows line and warmed brush sessions had higher median host load (75.7% and 72.7% respectively, peaking at 95% during the brush session). The duplicate control did not split significantly on any metric. Some individual control medians still differed substantially, including 82.32 and 119.70 ms for saving. Interpret those magnitudes cautiously. The comparisons describe these runs under load.

**Phone and verification.** A USB-connected Pixel 8 Pro ran Chrome 158.0.8127.125 with the Mali-G715 at DPR 2.25. Its reported viewport was 448 × 867 CSS pixels. The Android thermal service reported status 0 after each session. Across all six runs, 236 page trials passed focus and page-error checks, including 22,778 Windows foreground observations. Both machines ran the default renderer. November and December used Canvas 2D. All three newer arms reported WebGL 2 for the drawing tests. Comparing commits measures the entire stack, including CPU-side edits, scheduling, history and layout. It cannot isolate a GPU advantage.

## Broad comparison on the first candidate

The four verdicts in each row compare the candidate to Nov, Dec, early PR and release in that order. A question mark means inconclusive. The last numeric column repeats the November control. Expand each evidence table for intervals and adjusted p values.

### Windows Chromium · broad comparison

| Action | Nov | Dec | Early PR | Release | Candidate | Nov repeat | Verdicts in baseline order |
|---|---:|---:|---:|---:|---:|---:|---:|
| First pencil mark | 102.41 | 110.77 | 128.11 | 116.75 | 99.51 | 103.75 | ? ? ? ? |
| 32 px press | 4.68 | 6.5 | 2.4 | 4.7 | 3.14 | 3.54 | ? faster ? ? |
| 32 px move | 7.34 | 8.26 | 4.74 | 1.62 | 1.6 | 7.2 | faster faster faster ? |
| Brush frame work | 8.53 | 10.88 | 5.82 | 3.17 | 2.74 | 8.5 | faster faster faster ? |
| 32 px release | 5.43 | 3.7 | 6.24 | 0.66 | 0.678 | 4.29 | faster faster faster ? |
| Last move to frame task | 38.4 | 35.54 | 45.93 | 35.19 | 35.17 | 39.05 | ? ? faster ? |
| Animation clock span | 33.37 | 33.32 | 33.38 | 33.32 | 33.35 | 33.32 | ? ? ? ? |
| Final callback to task | 3.18 | 1.71 | 4.3 | 0.757 | 0.767 | 2.8 | faster faster faster ? |
| 1 px pencil | 0.325 | 0.32 | 0.275 | 0.33 | 0.29 | 0.33 | ? ? ? ? |
| 1 px eraser | 0.405 | 0.43 | 0.34 | 0.395 | 0.32 | 0.385 | faster ? ? ? |
| Mirrored line move | 2.18 | 2.3 | 0.85 | 0.91 | 0.41 | 2.2 | faster faster faster faster |
| Line frame work | 3.54 | 3.74 | 2 | 1.64 | 0.968 | 3.63 | faster faster faster faster |
| Line release | 15.73 | 15.37 | 3.34 | 5.86 | 0.727 | 15.3 | faster faster faster faster |
| Off-center line move | 2.01 | 2.01 | 0.777 | 0.845 | 0.982 | 1.99 | faster faster slower ? |
| Off-center line work | 3.26 | 3.05 | 1.92 | 1.44 | 2.06 | 3.16 | faster faster ? ? |
| Frame step | 139.81 | 139.69 | 63.54 | 17.32 | 16.21 | 137.29 | faster faster faster ? |
| Longest step gap | 139.8 | 139.67 | 19.25 | 17.31 | 16.2 | 137.28 | faster faster faster ? |
| Layer visibility | 151.03 | 125.86 | 84.27 | 86.29 | 112.81 | 149.55 | ? ? ? ? |
| Tool shortcut | 12.3 | 4.24 | 3.57 | 2.93 | 4.38 | 9.62 | faster ? ? ? |
| Pan dispatch | 0.08 | 0.08 | 0.095 | 0.085 | 0.09 | 0.075 | slower slower ? ? |
| Pan frame work | 0.6 | 0.585 | 0.485 | 0.457 | 0.595 | 0.542 | ? ? ? ? |
| Pan interval | 16.68 | 16.66 | 16.65 | 16.67 | 16.66 | 16.68 | ? ? ? ? |
| Masked Move dispatch | 74.39 | 78.67 | 6.44 | 6.58 | 6.71 | 73.6 | faster faster ? ? |
| Full masked drag | 1158.52 | 1236.12 | 296.13 | 294.74 | 292.86 | 1128.57 | faster faster ? ? |
| Rotate | 34.26 | 23 | 12.02 | 13.34 | 14.47 | 29.77 | faster ? ? ? |
| Install clips | 4.34 | 5.39 | 5.45 | 0.548 | 0.758 | 4.92 | faster faster faster ? |
| Recheck clips | 4.22 | 4.98 | 5.43 | 0.262 | 0.473 | 4.76 | faster faster faster ? |
| Project save | 82.32 | 76.41 | 55.16 | 48.7 | 36.55 | 119.7 | faster faster ? ? |
| Project open | 39.6 | 43.22 | 24.75 | 24.59 | 22.57 | 41.86 | faster faster ? ? |

<details>
<summary>Median ratios [95% intervals] / adjusted p and p95 times in milliseconds</summary>

| Action | vs Nov | vs Dec | vs Early PR | vs Release | Nov control | Nov p95 | Release p95 | Candidate p95 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| First pencil mark | 0.972 [0.537, 1.739] / 1.000 | 0.898 [0.638, 1.794] / 1.000 | 0.777 [0.539, 1.134] / 1.000 | 0.852 [0.603, 1.443] / 1.000 | 1.013 [0.506, 1.629] / 1.000 | 156.26 | 150.15 | 149.05 |
| 32 px press | 0.671 [0.534, 1.132] / 0.332 | 0.483 [0.305, 0.600] / 0.010 | 1.307 [0.804, 1.860] / 0.344 | 0.668 [0.550, 1.058] / 0.332 | 0.756 [0.542, 1.148] / 0.344 | 6.23 | 5.65 | 4.13 |
| 32 px move | 0.218 [0.181, 0.331] / 0.005 | 0.193 [0.170, 0.233] / 0.005 | 0.337 [0.294, 0.509] / 0.005 | 0.985 [0.923, 1.100] / 1.000 | 0.980 [0.639, 1.583] / 1.000 | 15.48 | 2.49 | 2.42 |
| Brush frame work | 0.321 [0.247, 0.429] / 0.005 | 0.252 [0.191, 0.368] / 0.005 | 0.471 [0.363, 0.671] / 0.022 | 0.865 [0.655, 1.100] / 0.990 | 0.996 [0.717, 1.410] / 0.990 | 19.47 | 6 | 6.2 |
| 32 px release | 0.125 [0.083, 0.304] / 0.005 | 0.183 [0.129, 0.370] / 0.005 | 0.109 [0.089, 0.234] / 0.005 | 1.027 [0.674, 1.108] / 0.858 | 0.790 [0.615, 4.057] / 0.875 | 8.4 | 0.708 | 0.733 |
| Last move to frame task | 0.916 [0.693, 0.980] / 0.162 | 0.990 [0.942, 1.016] / 1.000 | 0.766 [0.736, 0.779] / 0.005 | 0.999 [0.966, 1.016] / 1.000 | 1.017 [0.762, 1.319] / 1.000 | 56.63 | 35.33 | 35.51 |
| Animation clock span | 0.999 [0.997, 1.001] / 1.000 | 1.001 [1.000, 1.002] / 0.460 | 0.999 [0.997, 1.002] / 1.000 | 1.001 [0.998, 1.002] / 1.000 | 0.999 [0.996, 1.002] / 0.757 | 33.55 | 33.44 | 33.45 |
| Final callback to task | 0.242 [0.128, 0.487] / 0.005 | 0.449 [0.172, 0.673] / 0.005 | 0.178 [0.056, 0.212] / 0.005 | 1.013 [0.304, 1.231] / 1.000 | 0.883 [0.439, 1.984] / 1.000 | 5.52 | 0.808 | 0.962 |
| 1 px pencil | 0.892 [0.697, 0.933] / 0.518 | 0.906 [0.703, 1.405] / 0.518 | 1.055 [0.862, 1.461] / 1.000 | 0.879 [0.652, 1.113] / 1.000 | 1.015 [0.955, 1.073] / 1.000 | 1.48 | 0.675 | 0.658 |
| 1 px eraser | 0.790 [0.543, 0.817] / 0.037 | 0.744 [0.500, 2.031] / 0.332 | 0.941 [0.608, 2.062] / 0.744 | 0.810 [0.533, 1.871] / 0.681 | 0.951 [0.488, 1.013] / 0.744 | 0.759 | 0.66 | 0.429 |
| Mirrored line move | 0.188 [0.145, 0.224] / 0.005 | 0.178 [0.135, 0.216] / 0.005 | 0.482 [0.365, 0.597] / 0.005 | 0.451 [0.337, 0.558] / 0.005 | 1.010 [0.968, 1.037] / 0.874 | 2.83 | 1.34 | 0.611 |
| Line frame work | 0.273 [0.230, 0.307] / 0.005 | 0.259 [0.206, 0.290] / 0.005 | 0.484 [0.370, 0.550] / 0.005 | 0.589 [0.483, 0.704] / 0.006 | 1.028 [0.955, 1.088] / 0.674 | 141.35 | 34.14 | 2.48 |
| Line release | 0.046 [0.020, 0.061] / 0.005 | 0.047 [0.020, 0.063] / 0.005 | 0.217 [0.092, 0.290] / 0.005 | 0.124 [0.052, 0.192] / 0.005 | 0.973 [0.945, 1.159] / 0.372 | 17.39 | 9.94 | 1.01 |
| Off-center line move | 0.489 [0.397, 0.525] / 0.005 | 0.488 [0.412, 0.522] / 0.005 | 1.264 [1.032, 1.400] / 0.016 | 1.163 [1.014, 1.338] / 0.379 | 0.990 [0.948, 1.023] / 0.462 | 2.22 | 1.26 | 1.38 |
| Off-center line work | 0.631 [0.482, 0.663] / 0.005 | 0.675 [0.513, 0.699] / 0.005 | 1.072 [0.811, 1.225] / 0.988 | 1.424 [1.146, 1.553] / 0.311 | 0.970 [0.948, 1.032] / 0.988 | 137.24 | 25.6 | 24.47 |
| Frame step | 0.116 [0.112, 0.121] / 0.005 | 0.116 [0.113, 0.118] / 0.005 | 0.255 [0.127, 0.936] / 0.016 | 0.936 [0.915, 0.959] / 0.454 | 0.982 [0.957, 1.016] / 0.454 | 159.29 | 18.07 | 19.72 |
| Longest step gap | 0.116 [0.112, 0.120] / 0.005 | 0.116 [0.113, 0.118] / 0.005 | 0.842 [0.582, 0.937] / 0.016 | 0.936 [0.915, 0.959] / 0.454 | 0.982 [0.957, 1.016] / 0.454 | 159.29 | 18.05 | 19.7 |
| Layer visibility | 0.747 [0.544, 0.883] / 0.05041 | 0.896 [0.658, 1.039] / 0.625 | 1.339 [0.729, 2.266] / 0.625 | 1.307 [0.909, 1.956] / 0.625 | 0.990 [0.958, 1.026] / 0.625 | 190.65 | 126.7 | 153.16 |
| Tool shortcut | 0.356 [0.224, 0.483] / 0.005 | 1.034 [0.401, 1.963] / 0.566 | 1.227 [0.927, 1.635] / 0.566 | 1.496 [0.949, 2.006] / 0.414 | 0.782 [0.411, 1.181] / 0.566 | 27.7 | 12.13 | 12.09 |
| Pan dispatch | 1.125 [1.094, 1.188] / 0.011 | 1.125 [1.059, 2.000] / 0.024 | 0.947 [0.875, 1.056] / 0.562 | 1.059 [1.000, 2.571] / 0.562 | 0.938 [0.500, 1.000] / 0.562 | 0.1 | 0.122 | 0.271 |
| Pan frame work | 0.992 [0.777, 1.155] / 1.000 | 1.017 [0.871, 1.297] / 1.000 | 1.227 [1.050, 1.320] / 1.000 | 1.301 [0.980, 1.391] / 1.000 | 0.904 [0.703, 1.124] / 1.000 | 8.31 | 1.64 | 1.62 |
| Pan interval | 0.999 [0.996, 1.000] / 0.859 | 1.000 [0.998, 1.001] / 1.000 | 1.001 [0.999, 1.002] / 1.000 | 0.999 [0.998, 1.000] / 1.000 | 1.000 [0.999, 1.001] / 1.000 | 17.02 | 16.89 | 16.9 |
| Masked Move dispatch | 0.090 [0.076, 0.103] / 0.005 | 0.085 [0.072, 0.096] / 0.005 | 1.040 [0.825, 1.303] / 1.000 | 1.019 [0.795, 1.861] / 1.000 | 0.989 [0.948, 1.016] / 1.000 | 95.36 | 11.6 | 10.86 |
| Full masked drag | 0.253 [0.239, 0.257] / 0.005 | 0.237 [0.228, 0.243] / 0.005 | 0.989 [0.943, 1.014] / 0.454 | 0.994 [0.945, 1.007] / 0.454 | 0.974 [0.928, 1.004] / 0.122 | 1291.23 | 313.52 | 298.73 |
| Rotate | 0.422 [0.106, 0.733] / 0.014 | 0.629 [0.154, 1.241] / 0.264 | 1.204 [0.277, 2.179] / 1.000 | 1.085 [0.277, 3.107] / 1.000 | 0.869 [0.655, 1.247] / 1.000 | 56.1 | 22.31 | 24.59 |
| Install clips | 0.175 [0.120, 0.270] / 0.005 | 0.141 [0.104, 0.215] / 0.005 | 0.139 [0.100, 0.215] / 0.005 | 1.384 [0.788, 2.376] / 0.247 | 1.133 [0.994, 1.158] / 0.207 | 6.32 | 1.63 | 1.34 |
| Recheck clips | 0.112 [0.072, 0.149] / 0.005 | 0.095 [0.067, 0.116] / 0.005 | 0.087 [0.056, 0.116] / 0.005 | 1.800 [0.968, 2.728] / 0.132 | 1.129 [0.999, 1.147] / 0.371 | 5.06 | 0.867 | 0.857 |
| Project save | 0.444 [0.356, 0.665] / 0.005 | 0.478 [0.418, 0.710] / 0.005 | 0.663 [0.517, 1.166] / 0.383 | 0.750 [0.603, 1.273] / 0.495 | 1.454 [0.906, 1.745] / 0.383 | 94.26 | 61.79 | 60.14 |
| Project open | 0.570 [0.379, 0.738] / 0.005 | 0.522 [0.322, 0.820] / 0.005 | 0.912 [0.514, 0.975] / 0.094 | 0.918 [0.630, 1.063] / 0.637 | 1.057 [0.663, 1.777] / 1.000 | 67.03 | 46.31 | 24.32 |

</details>

### Pixel 8 Pro Chrome · broad comparison

| Action | Nov | Dec | Early PR | Release | Candidate | Nov repeat | Verdicts in baseline order |
|---|---:|---:|---:|---:|---:|---:|---:|
| First pencil mark | 142.25 | 141.97 | 151.76 | 150.37 | 149.82 | 134.08 | ? ? ? ? |
| 1 px pencil | 0.472 | 0.427 | 0.33 | 0.372 | 0.4 | 0.483 | faster ? slower ? |
| 1 px eraser | 0.45 | 0.455 | 0.53 | 0.535 | 0.413 | 0.455 | ? ? faster faster |
| Mirrored line move | 5.33 | 4.86 | 1.3 | 1.18 | 0.605 | 5.32 | faster faster faster faster |
| Line frame work | 9.19 | 9.54 | 3.48 | 2.92 | 1.84 | 8.37 | faster faster faster faster |
| Line release | 30.7 | 30.06 | 9.91 | 10.02 | 1.07 | 28.82 | faster faster faster faster |
| Off-center line move | 4.86 | 4.98 | 1.3 | 1.23 | 1.23 | 4.71 | faster faster ? ? |
| Off-center line work | 6.84 | 7.72 | 3.41 | 3.18 | 3.11 | 7.3 | faster faster ? ? |
| Frame step | 95.78 | 95.12 | 104.28 | 70.92 | 63.27 | 96 | faster faster faster ? |
| Longest step gap | 95.63 | 95.09 | 28.63 | 24.65 | 24.23 | 95.96 | faster faster ? ? |
| Layer visibility | 182.57 | 105.7 | 31.02 | 30.7 | 31.41 | 182.31 | faster faster ? ? |
| Tool shortcut | 21.41 | 15.49 | 10.33 | 8.5 | 8.56 | 20.46 | faster faster faster ? |
| Pan dispatch | 0.085 | 0.095 | 0.108 | 0.105 | 0.098 | 0.095 | ? ? ? ? |
| Pan frame work | 1.24 | 1.16 | 1.48 | 1.02 | 1.03 | 1.2 | ? ? ? ? |
| Pan interval | 16.82 | 16.77 | 16.55 | 16.58 | 16.67 | 16.78 | ? ? ? ? |
| Masked Move dispatch | 172.92 | 174.93 | 5.08 | 4.14 | 4.28 | 172.3 | faster faster faster ? |
| Full masked drag | 2619.26 | 2467.82 | 327.26 | 320.01 | 309.79 | 2609.47 | faster faster faster ? |
| Rotate | 48.74 | 45.85 | 21.14 | 15.81 | 16.62 | 50.32 | faster faster ? ? |
| Install clips | 15.66 | 16.68 | 16.59 | 1.42 | 1.48 | 15.75 | faster faster faster ? |
| Recheck clips | 15.35 | 16.63 | 16.17 | 0.933 | 0.94 | 15.54 | faster faster faster ? |
| Project save | 174.3 | 169.5 | 98.79 | 97.68 | 98.71 | 170.84 | faster faster ? ? |
| Project open | 75.33 | 69.42 | 48.23 | 49.84 | 51.23 | 79.18 | faster faster ? ? |

<details>
<summary>Median ratios [95% intervals] / adjusted p and p95 times in milliseconds</summary>

| Action | vs Nov | vs Dec | vs Early PR | vs Release | Nov control | Nov p95 | Release p95 | Candidate p95 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| First pencil mark | 1.053 [0.838, 1.171] / 1.000 | 1.055 [0.948, 1.166] / 1.000 | 0.987 [0.869, 1.089] / 1.000 | 0.996 [0.853, 1.172] / 1.000 | 0.943 [0.736, 1.047] / 1.000 | 191.33 | 182.16 | 170.48 |
| 1 px pencil | 0.847 [0.767, 0.919] / 0.030 | 0.936 [0.839, 1.012] / 0.082 | 1.212 [1.149, 1.328] / 0.010 | 1.074 [1.026, 1.151] / 0.117 | 1.021 [0.878, 1.149] / 0.875 | 1.46 | 0.808 | 0.795 |
| 1 px eraser | 0.917 [0.795, 1.011] / 0.222 | 0.907 [0.794, 1.023] / 0.379 | 0.778 [0.700, 0.859] / 0.016 | 0.771 [0.710, 0.846] / 0.010 | 1.011 [0.868, 1.121] / 0.713 | 0.868 | 0.791 | 0.668 |
| Mirrored line move | 0.113 [0.102, 0.117] / 0.005 | 0.124 [0.111, 0.131] / 0.005 | 0.466 [0.422, 0.551] / 0.005 | 0.514 [0.424, 0.556] / 0.005 | 0.998 [0.904, 1.026] / 0.637 | 8.54 | 1.95 | 0.967 |
| Line frame work | 0.200 [0.168, 0.270] / 0.005 | 0.193 [0.169, 0.247] / 0.005 | 0.529 [0.452, 0.748] / 0.005 | 0.630 [0.534, 0.826] / 0.011 | 0.911 [0.819, 1.100] / 0.431 | 83.16 | 18.97 | 3.97 |
| Line release | 0.035 [0.032, 0.043] / 0.005 | 0.036 [0.031, 0.043] / 0.005 | 0.108 [0.096, 0.130] / 0.005 | 0.107 [0.096, 0.155] / 0.005 | 0.939 [0.856, 1.033] / 0.104 | 33.23 | 10.8 | 1.35 |
| Off-center line move | 0.253 [0.223, 0.288] / 0.005 | 0.247 [0.222, 0.280] / 0.005 | 0.943 [0.819, 1.060] / 1.000 | 1.000 [0.851, 1.114] / 1.000 | 0.969 [0.885, 1.124] / 1.000 | 6.34 | 2.07 | 2.42 |
| Off-center line work | 0.455 [0.378, 0.675] / 0.005 | 0.403 [0.326, 0.594] / 0.005 | 0.913 [0.698, 1.358] / 1.000 | 0.978 [0.822, 1.422] / 1.000 | 1.066 [1.029, 1.119] / 0.094 | 83.5 | 19.28 | 16.6 |
| Frame step | 0.661 [0.258, 0.728] / 0.005 | 0.665 [0.268, 0.739] / 0.005 | 0.607 [0.240, 0.669] / 0.005 | 0.892 [0.570, 1.973] / 0.132 | 1.002 [0.991, 1.006] / 0.713 | 99.92 | 87.69 | 79.84 |
| Longest step gap | 0.253 [0.199, 0.297] / 0.005 | 0.255 [0.201, 0.300] / 0.005 | 0.847 [0.666, 1.029] / 0.249 | 0.983 [0.677, 1.188] / 0.990 | 1.003 [0.992, 1.006] / 0.990 | 99.87 | 29.74 | 31.45 |
| Layer visibility | 0.172 [0.124, 0.324] / 0.005 | 0.297 [0.209, 0.550] / 0.005 | 1.012 [0.727, 1.901] / 0.311 | 1.023 [0.606, 1.549] / 0.793 | 0.999 [0.992, 1.021] / 0.313 | 258.19 | 68.84 | 69.97 |
| Tool shortcut | 0.400 [0.374, 0.415] / 0.005 | 0.552 [0.516, 0.586] / 0.005 | 0.829 [0.745, 0.922] / 0.016 | 1.007 [0.895, 1.068] / 1.000 | 0.956 [0.923, 1.018] / 0.414 | 26.46 | 14.29 | 14.27 |
| Pan dispatch | 1.147 [1.000, 1.250] / 0.154 | 1.026 [0.884, 1.105] / 1.000 | 0.907 [0.792, 1.000] / 0.754 | 0.929 [0.813, 1.000] / 1.000 | 1.118 [0.889, 1.212] / 1.000 | 0.189 | 0.451 | 0.378 |
| Pan frame work | 0.834 [0.614, 0.998] / 0.909 | 0.886 [0.593, 1.123] / 1.000 | 0.696 [0.475, 0.988] / 0.293 | 1.015 [0.714, 1.366] / 1.000 | 0.968 [0.787, 1.158] / 1.000 | 3.08 | 3.09 | 3.24 |
| Pan interval | 0.991 [0.983, 1.007] / 1.000 | 0.994 [0.975, 1.006] / 1.000 | 1.007 [0.993, 1.020] / 1.000 | 1.005 [0.995, 1.022] / 1.000 | 0.997 [0.991, 1.008] / 1.000 | 18.35 | 18.4 | 18.31 |
| Masked Move dispatch | 0.025 [0.023, 0.027] / 0.005 | 0.024 [0.022, 0.026] / 0.005 | 0.843 [0.766, 0.918] / 0.012 | 1.034 [0.914, 1.138] / 0.990 | 0.996 [0.975, 1.014] / 0.990 | 199.67 | 11.31 | 9.99 |
| Full masked drag | 0.118 [0.117, 0.122] / 0.005 | 0.126 [0.123, 0.128] / 0.005 | 0.947 [0.904, 0.995] / 0.022 | 0.968 [0.956, 1.010] / 0.104 | 0.996 [0.982, 1.007] / 0.637 | 2647.08 | 324.98 | 319.76 |
| Rotate | 0.341 [0.280, 0.551] / 0.005 | 0.362 [0.298, 0.529] / 0.005 | 0.786 [0.609, 1.053] / 0.810 | 1.051 [0.542, 1.522] / 1.000 | 1.032 [0.975, 1.126] / 0.810 | 53.66 | 28.67 | 25.55 |
| Install clips | 0.094 [0.090, 0.109] / 0.005 | 0.089 [0.085, 0.091] / 0.005 | 0.089 [0.085, 0.104] / 0.005 | 1.040 [0.960, 1.273] / 0.372 | 1.005 [1.000, 1.182] / 0.255 | 15.82 | 2.02 | 2.37 |
| Recheck clips | 0.061 [0.057, 0.076] / 0.005 | 0.057 [0.053, 0.069] / 0.005 | 0.058 [0.053, 0.075] / 0.005 | 1.008 [0.917, 1.179] / 0.713 | 1.013 [0.995, 1.213] / 0.495 | 18.04 | 1.13 | 1.26 |
| Project save | 0.566 [0.551, 0.582] / 0.005 | 0.582 [0.561, 0.599] / 0.005 | 0.999 [0.849, 1.128] / 1.000 | 1.011 [0.885, 1.066] / 1.000 | 0.980 [0.978, 0.996] / 0.568 | 175.6 | 125.38 | 107.56 |
| Project open | 0.680 [0.617, 0.723] / 0.005 | 0.738 [0.679, 0.818] / 0.005 | 1.062 [0.920, 1.236] / 0.990 | 1.028 [0.891, 1.254] / 0.990 | 1.051 [0.986, 1.098] / 0.311 | 81.41 | 56.82 | 54.77 |

</details>

## Drawing on the final code

We reran the off-center case after changing which undo tiles the editor records. The first candidate copied through the space between reflected shapes. On Windows its off-center move dispatch took 0.982 ms versus 0.777 ms in the early PR, a ratio of 1.264 [1.032, 1.400], adjusted p = .016. The comparison against the release was inconclusive. A focused test on a 256² canvas reproduced 65,536 restored pixels for four small marks. The revised version restores at most four 32² tiles, 4,096 pixels. It still emits one batched pixel event.

The targeted line test uses the same two mirrored paths and the same HD fixture. The first three baselines are November, the early PR and 0.5.67. The fourth is the first candidate `5b317991`. The candidate in these tables is **`003987b2`**. Both line drawings match on Windows. On the Pixel, the first line on the November build differed, so the table includes only the second, off-center line. That line matched on every run.

Both candidates send one notification covering the rectangle around all reflected marks. The frame source can still composite the space between them. The final change reduces work on preview restoration and undo history. The frame-work column includes dispatch, drawing and browser scheduling, so it cannot isolate a rendering gain. On the Pixel, the off-center frame-work comparison against 0.5.67 was inconclusive.

### Windows Chromium · mirrored line check

| Action | Nov | Early PR | Release | First candidate | Candidate | Nov repeat | Verdicts in baseline order |
|---|---:|---:|---:|---:|---:|---:|---:|
| Mirrored line move | 3.52 | 1.42 | 1.38 | 0.393 | 0.405 | 4.03 | faster faster faster ? |
| Line frame work | 6.45 | 2.59 | 2.28 | 1.03 | 1.01 | 7.57 | faster faster faster ? |
| Line release | 23.07 | 13.28 | 7.6 | 0.97 | 0.985 | 28.83 | faster faster faster ? |
| Off-center line move | 3.29 | 1.29 | 1.21 | 1.04 | 0.25 | 2.52 | faster faster faster faster |
| Off-center line work | 5.8 | 2.76 | 1.95 | 1.73 | 0.725 | 6.27 | faster faster faster faster |
| Off-center release | 26.29 | 12.13 | 4.24 | 4.18 | 0.42 | 22.14 | faster faster faster faster |

<details>
<summary>Median ratios [95% intervals] / adjusted p and p95 times in milliseconds</summary>

| Action | vs Nov | vs Early PR | vs Release | vs First candidate | Nov control | Nov p95 | Release p95 | Candidate p95 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Mirrored line move | 0.115 [0.098, 0.132] / 0.011 | 0.285 [0.261, 0.341] / 0.011 | 0.293 [0.276, 0.347] / 0.011 | 1.032 [0.953, 1.108] / 0.949 | 1.145 [0.850, 1.349] / 0.887 | 5.54 | 1.77 | 0.604 |
| Line frame work | 0.156 [0.125, 0.173] / 0.011 | 0.391 [0.317, 0.475] / 0.011 | 0.442 [0.072, 0.510] / 0.011 | 0.976 [0.874, 1.100] / 0.371 | 1.172 [0.969, 1.278] / 0.147 | 149.17 | 16.13 | 1.6 |
| Line release | 0.043 [0.037, 0.052] / 0.011 | 0.074 [0.069, 0.085] / 0.011 | 0.130 [0.111, 0.146] / 0.011 | 1.015 [0.964, 1.124] / 0.523 | 1.250 [0.889, 1.545] / 0.403 | 31.39 | 8.86 | 1.16 |
| Off-center line move | 0.076 [0.060, 0.094] / 0.011 | 0.195 [0.175, 0.217] / 0.011 | 0.207 [0.155, 0.268] / 0.011 | 0.239 [0.205, 0.282] / 0.011 | 0.767 [0.537, 1.557] / 0.523 | 4.98 | 1.7 | 0.389 |
| Off-center line work | 0.125 [0.109, 0.168] / 0.011 | 0.263 [0.243, 0.329] / 0.011 | 0.371 [0.323, 0.544] / 0.011 | 0.420 [0.388, 0.631] / 0.011 | 1.079 [0.797, 1.393] / 1.000 | 144.99 | 16.68 | 10.34 |
| Off-center release | 0.016 [0.014, 0.024] / 0.011 | 0.035 [0.031, 0.056] / 0.011 | 0.099 [0.087, 0.165] / 0.011 | 0.101 [0.089, 0.152] / 0.011 | 0.842 [0.628, 1.306] / 0.443 | 30.63 | 5.73 | 0.727 |

</details>

### Pixel 8 Pro Chrome · mirrored line check

| Action | Nov | Early PR | Release | First candidate | Candidate | Nov repeat | Verdicts in baseline order |
|---|---:|---:|---:|---:|---:|---:|---:|
| Off-center line move | 5.63 | 1.4 | 1.27 | 1.42 | 0.545 | 5.94 | faster faster faster faster |
| Off-center line work | 8.71 | 3.38 | 3.38 | 3.49 | 2.34 | 8.79 | faster ? ? ? |
| Off-center release | 40.76 | 15.48 | 5 | 9.84 | 1.24 | 39.08 | faster faster faster faster |

<details>
<summary>Median ratios [95% intervals] / adjusted p and p95 times in milliseconds</summary>

| Action | vs Nov | vs Early PR | vs Release | vs First candidate | Nov control | Nov p95 | Release p95 | Candidate p95 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Off-center line move | 0.097 [0.082, 0.105] / 0.011 | 0.389 [0.332, 0.426] / 0.011 | 0.428 [0.321, 0.510] / 0.011 | 0.385 [0.306, 0.469] / 0.011 | 1.054 [0.976, 1.135] / 0.307 | 7.74 | 2.71 | 1.27 |
| Off-center line work | 0.268 [0.227, 0.315] / 0.011 | 0.692 [0.554, 0.746] / 0.061 | 0.692 [0.392, 1.050] / 0.064 | 0.669 [0.589, 0.858] / 0.064 | 1.008 [0.898, 1.059] / 0.798 | 71.22 | 20.81 | 14.96 |
| Off-center release | 0.031 [0.024, 0.039] / 0.011 | 0.080 [0.051, 0.112] / 0.011 | 0.249 [0.202, 0.342] / 0.011 | 0.126 [0.084, 0.168] / 0.011 | 0.959 [0.880, 1.065] / 0.443 | 43.34 | 8.29 | 1.55 |

</details>

### Warm 32 px brush

The original [HD stroke test](../../../bench/browser/variants/ui/hd-stroke.mjs) uses one frame in the document and a full warmup stroke before measurement. All measured native cel hashes matched across builds on each device. The columns below give median / p95, in milliseconds. The ratio compares `003987b2` with November. The control column gives the repeated November median and adjusted p.

| Device | Action | November | 0.5.67 | Final | Final / Nov [95% CI] | p | Control / p |
|---|---|---:|---:|---:|---:|---:|---:|
| Chromium | Move | 3.17 / 5.93 | 0.415 / 0.969 | 0.403 / 0.802 | 0.127 [0.096, 0.15] | 0.006 | 3.34 / 0.523 |
| Chromium | Release | 1.69 / 2.32 | 0.255 / 0.269 | 0.23 / 0.284 | 0.136 [0.102, 0.162] | 0.006 | 1.72 / 1.000 |
| Chromium | Frame work | 4.25 / 6.69 | 0.8 / 1.54 | 0.785 / 1.46 | 0.185 [0.173, 0.214] | 0.006 | 4.29 / 0.523 |
| Chromium | Last move to task | 34.62 / 35.06 | 34.24 / 34.32 | 34.35 / 34.49 | 0.992 [0.985, 0.996] | 0.030 | 34.71 / 1.000 |
| Chromium | Frame clock | 33.33 / 33.34 | 33.33 / 33.35 | 33.34 / 33.35 | 1 [1, 1.001] | 0.659 | 33.34 / 0.659 |
| Chromium | Callback to task | 0.995 / 1.24 | 0.43 / 0.462 | 0.45 / 0.565 | 0.452 [0.358, 0.519] | 0.006 | 0.9 / 0.371 |
| Pixel | Move | 7.21 / 12.63 | 0.873 / 1.32 | 0.895 / 1.43 | 0.124 [0.114, 0.138] | 0.006 | 6.97 / 0.798 |
| Pixel | Release | 3.22 / 3.86 | 0.935 / 1.35 | 0.99 / 1.04 | 0.307 [0.2, 0.325] | 0.006 | 3.38 / 1.000 |
| Pixel | Frame work | 8.25 / 13.96 | 1.74 / 4.5 | 2.1 / 4.15 | 0.255 [0.236, 0.284] | 0.006 | 7.87 / 0.371 |
| Pixel | Last move to task | 34.57 / 44.74 | 35.57 / 36.11 | 34.58 / 35.43 | 1 [0.96, 1.021] | 0.887 | 35.74 / 0.750 |
| Pixel | Frame clock | 33.31 / 33.35 | 33.31 / 33.37 | 33.34 / 33.38 | 1.001 [0.998, 1.002] | 1.000 | 33.34 / 1.000 |
| Pixel | Callback to task | 1.02 / 1.92 | 1.61 / 1.88 | 1.44 / 1.86 | 1.419 [0.754, 1.81] | 0.289 | 1.25 / 0.371 |

**Direct comparison with 0.5.67.** On the Pixel, time from a brush frame callback to the next task increased by 0.36 ms, with a lower sample p95. No movement interval exceeded 25 ms in either arm. Synchronous movement, release and the full last-move interval showed no clear difference against the release. The work interval includes browser scheduling and drawing. These data do not isolate a cause.

| Device | Action | Final / 0.5.67 [95% CI] | p | Control p |
|---|---|---:|---:|---:|
| Chromium | Move | 0.97 [0.786, 1.375] | 1.000 | 1.000 |
| Chromium | Release | 0.902 [0.843, 1.256] | 1.000 | 1.000 |
| Chromium | Frame work | 0.981 [0.943, 1.13] | 1.000 | 1.000 |
| Chromium | Last move to task | 1.003 [0.999, 1.01] | 0.320 | 1.000 |
| Chromium | Callback to task | 1.047 [0.956, 1.492] | 0.500 | 0.500 |
| Pixel | Move | 1.026 [0.961, 1.09] | 0.887 | 0.887 |
| Pixel | Release | 1.059 [0.485, 1.247] | 0.887 | 1.000 |
| Pixel | Frame work | 1.213 [1.05, 1.521] | 0.030 | 0.371 |
| Pixel | Last move to task | 0.972 [0.957, 1.004] | 0.250 | 0.250 |
| Pixel | Callback to task | 0.897 [0.616, 1.452] | 0.741 | 0.741 |

## Where the gains came from

The [November 30 tag](https://github.com/Shilo/pixiful/tree/pre-optimizations) points to `c861684c`, the parent of the Move and timeline change `646118f1`. It used Canvas 2D. Earlier improvements such as sampled thumbnails were already present. The December 6 Canvas 2D baseline `ca0823cd` includes the November work and precedes the renderer and editor refactor. After the refactor, the default editor can show its first frame on Canvas 2D, then promote to WebGL 2 when supported. Neither the public API nor the drawing engine requires a GPU. WebGPU remains opt-in.

The following pairs come from earlier interleaved experiments. Each row compares exactly the two commits named in that row. Milliseconds are medians. Different fixtures and separate test sessions prevent adding these savings together.

| Earlier workload | Commits | Windows Chromium | Pixel 8 Pro Chrome |
|---|---|---:|---:|
| [Cold embedded first mark](27-performance-regression-review.md) on the reference network | `c861684c` → `92f0ee21` | 527.15 → 380.30 | 637.47 → 538.45 |
| [Full masked drag](27-performance-regression-review.md) including placement | `c861684c` → `e885eea2` | 1,031.48 → 292.38 | 1,548.10 → 323.01 |
| [HD native project save](26-historical-comparison.md) through Blob | `ca0823cd` → `520b8016` | 467.08 → 151.38 | 1,207.36 → 480.73 |
| [Standalone Aseprite Save](26-historical-comparison.md) to memory | `ca0823cd` → `520b8016` | 447.78 → 126.16 | 1,014.71 → 313.45 |
| [1024² selection rotation](26-historical-comparison.md) | `ca0823cd` → `520b8016` | 57.81 → 7.91 | 74.17 → 22.12 |
| [Install 256 clips of 31 ordered positions](27-performance-regression-review.md) on 1,024 frames | `92f0ee21` → `e885eea2` | 16.80 → 0.82 | 39.45 → 1.35 |
| [32 px brush move](28-brush-and-release.md) after a warmup stroke | `c861684c` → `39cb8134` | 5.11 → 0.97 | 6.78 → 0.87 |

The [three-engine drawing experiment](28-brush-and-release.md) also measured Firefox and WebKit on Windows. Firefox release dispatch fell from 0.62 ms on `e885eea2` to 0.33 ms on `39cb8134`. In WebKit, work after the release callback took 27.22 → 28.50 ms between the same builds. The complete interval was inconclusive. A Windows WebKit run cannot establish iPhone behavior. That experiment predates the final redo ownership and batching fix. The new comparison includes that fix in both the release and candidate.

## What the follow-up changes

A diagonal line near the center of a mirrored HD drawing used to dirty 2,073,600 pixels at each preview, even when the artwork occupied a small area. The final line in the center fixture and its reflections fit in a 66 × 26 rectangle. The off-center case has the same length but a 1,600 × 760 rectangle. The editor restores and invalidates the region covering the original and reflected shapes. Earlier previews may cover a different area, which also needs restoring. The measured times include the cost of revealing the next preview. The rectangle areas alone do not predict a speedup.

The same bounds apply to local rectangles and ellipses. Hosted mirrored shapes still propose the whole document for review. The eraser skips the pencil's corner bookkeeping, and the pencil retains at most three recent path points between stamps. Coverage counts for revisited pencil pixels remain available when Clean lines changes mid-stroke. No public option, tool, renderer selection or host approval rule changed.

## How to reproduce the comparison

Build each library separately with its own checked-in lockfile and production configuration. Keep each complete output directory available to the [browser runner](../../../bench/browser/run.mjs), with its entry at the corresponding URL. The test uses the library as an embedded editor.

| Column | Git revision | Library URL used here |
|---|---|---|
| Nov | `pre-optimizations` · `c861684c` | `/bench/browser/builds/R6N/index.js` |
| Dec | `ca0823cd` | `/bench/browser/builds/R6A/index.js` |
| Early PR | `520b8016` | `/bench/browser/builds/R6K/index.js` |
| Release | `5dcc237d` · [0.5.67](https://github.com/Shilo/pixiful/tree/v0.5.67/dist) | `/test-results/round13/merged/index.js` |
| Candidate | `5b317991` | `/dist/index.js` |
| Nov repeat | Same binary as Nov | `/bench/browser/builds/R6N/index.js` |

All 54 JavaScript files in the release arm matched the corresponding Git blobs in tag `v0.5.67`. The release snapshot's parent is the merge of [PR #3](https://github.com/Shilo/pixiful/pull/3). The benchmark and documentation were committed separately from the candidate editor.

Use a comma-separated list of six [milestone variants](../../../bench/browser/variants/ui/milestones.mjs) in the order above. For each variant append the library URL directly after `ui/milestones?lib=`. This PowerShell example builds the list.

```powershell
$builds = 'bench/browser/builds/R6N','bench/browser/builds/R6A','bench/browser/builds/R6K','test-results/round13/merged','dist','bench/browser/builds/R6N'
$arms = ($builds | ForEach-Object { "ui/milestones?lib=/$_/index.js" }) -join ','
node bench/browser/run.mjs --variants $arms --foreground --gpu hardware --headed --rounds 8 --trials 1 --warmup 0 --iterations 1 --seed 3733 --label final13-chrome
```

For Android, keep Chrome in front on the USB device. Forward local port 19414 to the device's Chrome DevTools socket and reverse device port 19415 to host port 19415. Replace `--gpu hardware --headed` with `--cdp http://127.0.0.1:19414 --port 19415 --param pointer=touch`, use seed 3739 and label `final13-pixel`. Remove both mappings afterward. Each device runs alone.

Each round shuffles all six builds and opens a fresh page for each. One page performs the following sequence once, with no warmup trial. Timings for individual actions exclude unrelated setup and pixel verification. Earlier actions can warm caches for later actions. These are synthetic inputs dispatched on the actual device.

1. Import and mount a 256² embedded editor in a fresh same-origin iframe, make a pencil mark and wait for the task after the next animation frame. The local server disables caching and applies no network shaping. See the earlier reference-network test for download-sensitive startup.
2. Adopt a four-layer, two-frame 1920 × 1080 drawing at 25% zoom. Dispatch 16 moves per stroke, one sample per animation frame, with a 32 px pencil, then a 1 px pencil and eraser. Check landmarks and history, hash the edited cel and verify every pixel after undo. Measure two six-move lines with both mirror axes enabled, hash each result and check the full undo.
3. Step twice using the keyboard. Hide and restore one layer. Each action waits for the task after the artwork is complete. Record the longest gap between tasks during a step. Switch tools seven times and measure through the next task, then pan for 12 moves at 2× zoom.
4. On separate fixtures, drag a masked 2000 × 477 image with 12 paced moves and eight samples per move, place it and verify the result and undo. Rotate a 512² image and check every pixel and its undo. Install 128 clips of 31 ordered positions on 512 frames three times and check every address. Time the validity scan separately. Save a two-layer 512² project through `getProject()` and load an independently generated fixture through `loadProject()` until the artwork is ready. Neither includes disk I/O.

Use `node bench/browser/milestone-report.mjs <windows.json>` for each Windows file. The Pixel exclusion is described below. The [report script](../../../bench/browser/milestone-report.mjs) rejects incomplete runs, focus loss, page errors, changes in drawing geometry or renderer within an arm, and any mismatch of the six artwork hashes across builds on one device.

The summaries use medians of all observations and the sample 95th percentile. Each ratio compares the candidate with one earlier arm. The control ratio compares the repeated November build with the first. Intervals use 2,000 paired bootstrap resamples of whole rounds, seed 1. Two-sided Mann–Whitney tests use round medians with Holm correction across those five comparisons per device and metric. These are exploratory comparisons across workflows. A reported difference requires an adjusted p below .05 and a 95% ratio interval entirely on one side of 1. A significant control split sets aside that row. A question mark means the result remains inconclusive. Eight samples of an action such as release give limited information about rare stalls.

### Targeted runs

For the reflected-tile check, add `--param linesOnly=1` and use seven rounds. Supply Nov, early PR, release, first candidate, revised candidate and Nov repeat, with the revised candidate at `/test-results/round13/sparse/index.js`. Seeds were 3797 for Windows and 3803 for the Pixel. In the broad run and in this line-only run, the two November arms consistently agreed with one another on the Pixel and differed from the later builds on the first drag only. In the broad test that was the 32 px brush. In the focused test it was the center line. The off-center line matched even when it followed the mismatched first drawing. Every retained drag comparison requires identical native output and verified restoration.

By default the reporter rejects either Pixel file. Use `--omit-first-drag` on those two files to drop **all** measurements for the mismatched drag, including release and frame timing. All other artwork checks remain mandatory. Windows uses the strict default. The next section examines the discrepancy.

For the warmed brush check, replace `ui/milestones` with `ui/hd-stroke`. Use Nov, release, revised candidate and Nov repeat, seven rounds, one warmup, one trial and one iteration. Supply each setting via `--param` — `size=32`, `moves=16`, `samples=1`, `layers=4`, `zoom=0.25`, `releaseFrame=1`, `verify=1`. Use seed 3823 for Windows and 3821 for the phone. Keep the device flags and touch pointer setting above. The November family tests all three other arms against Nov. The direct family compares the revised candidate to the release and the two controls to each other. The main ratio uses the run seed. Secondary and direct intervals use seed 1.

### Why the first phone gesture was excluded

In both Pixel runs the two November copies agreed with each other. The four later builds also agreed, but the very first gesture produced a different picture in November. Depending on the run it was either a wide stroke or a centered line. Repeating the gesture after undo produced matching brush output.

A separate touch emulation check in Chromium at 448 × 947 and DPR 2.25 recorded the editor coordinates at pointer down and at every movement. The November viewport's vertical origin changed from 768 to 766 device pixels between the press and first movement, shifting the path by eight image pixels at 25% zoom. The second stroke held steady. Both the December 6 and final builds kept the origin fixed on both strokes. The intervening [layout fix](https://github.com/Shilo/pixiful/commit/4a610c97) defers refitting during gestures.

To check the phone result independently, we replayed the same paths on the native HD fixture (layer index 3, frame 0) and varied only the vertical offset after the initial press. A four-image-pixel shift reproduced both November Pixel SHA-256 digests exactly, equivalent to one device pixel at 25% zoom. The zero-offset case reproduced both later-build digests. This explains the mismatch without assuming that the emulator and phone shifted by the same amount. The vertical origin was instrumented in emulation only.

| Offset after press | Wide stroke SHA-256 prefix | Center line SHA-256 prefix |
|---|---|---|
| None, later builds and warmed stroke | `51b0f2947a978171` | `4fcf0c5ede939fbe` |
| +4 image pixels, first November phone gesture | `744964f02a123235` | `6c78a8b40fd4b15e` |
| +8 image pixels, emulated November brush offset | `c9b7ccf11d1c2db1` | `7673d38d3bce3d1a` |

The timings of mismatched gestures remain excluded. Only the independently verified actions and the warmed comparison support performance claims.

## Correctness and limits

- The final independent review replayed 1,500 mirrored-shape cases against both the release and first candidate. It checked 12,000 samples for pixel equality and event coverage, including off-canvas endpoints, selections, overlapping reflections, cancellation and history. Deliberately omitting the diagonal reflection from tile tracking broke the probe on case 17.
- The mirrored line, rectangle and ellipse bounds tests failed before the edit and passed afterward. A separate host test keeps the original full-size preview and verifies rollback on refusal. The Clean lines test preserves the previous behavior when enabled partway through a stroke.
- In a separate Node comparison, 1,400 deterministic edit sequences on each candidate against `5dcc237d` gave 12,600 identical whole-cel comparisons, covering previews, cancellation, commit, undo and redo. An independent review also checked 1,500 random preview sequences against the emitted dirty regions, 1,500 drawings against a separate raster oracle and 300 pencil and eraser paths.
- Type checking, locale validation, both production builds and the size checks passed. The candidate's editor chunk measured 119,647 bytes gzip and first interaction 145,327 bytes against targets of 119,808 and 145,408. The unit run passed 1,559 tests with 17 skips. Five focused editing tests ran in each of Chromium, Firefox and WebKit on Windows. On the first candidate, fourteen passed initially. The WebKit drawing test exhausted 30 seconds during a mouse move after spending over 20 seconds before the first press. It passed unchanged in 2.8 seconds on a focused rerun. The cause of that timeout is unresolved. All 15 passed together on the final build. All 54 JavaScript files in that build matched the revised library used in the targeted benchmarks.
- The [0.5.67 release](https://github.com/Shilo/pixiful/actions/runs/49008120631) passed its post-merge suites and deployed. In a fresh session on pixiful.app, the Help version matched, and painting, undo, redo, recovery and reopening passed with 1,024 pixels checked. Live PixelLab generation, Keep, Undo and the selected-area edit passed. All 34 changed pixels in the latter were inside the 20 × 20 selection. These checks apply to the released revision.
- Large existing cels still need a before-image. A wide stroke can prepare at most 256 undo tiles. A separate Node diagnostic visited 240, 256 or 257 distinct 32² tiles, with and without a full retrace. It alternated prepared and ordinary history over 30 trials per case after three warmups. All 360 measured commits undid and redid exactly. With 256 tiles, median prepared commit time was 0.093 ms on one pass and 0.537 ms after a retrace. At 257 it was 1.247 and 1.308 ms. Including all samples, the one-pass 257-tile case took 3.094 ms with preparation and 1.319 ms with ordinary history. This artificial loop writes an 8 × 8 block per tile on a 512 × 544 buffer without frame pacing. It exposes wasted preparation when the cap is exceeded. It cannot measure browser latency. The cap bounds extra pixel storage at 2 MiB. Changing that memory tradeoff needs evidence on longer real strokes.
- The runs sample fixed workloads on two machines. They do not establish performance on all hardware, sustained thermal behavior, physical pen latency or an absence of bugs. A few hundredths of a millisecond in a handler can be measurable without being perceptible.
