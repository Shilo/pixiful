# Browser bench: render-hd-stroke

HD/4K: continuous stroke over a photographic base with N layers

- Date: 2026-12-06T19:58:36.040Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run disabled), 2 warmup + 8 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="stroke", doc="1920x1080", layers=1, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 6 | 64 | 2.05 [1.89, 2.60] | 3.33 [3.21, 3.49] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 6 | 64 | 3.81 [3.70, 3.91] | 6.21 [4.84, 6.32] | 21.9% | 1.86 [1.23, 2.39] | 1.87 [1.20, 2.67] | 0.116 | 0/8 | +/-60.5% | **no significant difference** |
| render/webgl2 | 6 | 64 | 1.31 [1.12, 1.62] | 3.60 [2.61, 4.02] | 4.7% | 0.641 [0.416, 0.730] | 1.08 [0.596, 1.21] | 1.00 | 7/8 | +/-49.6% | **no significant difference** |
| render/webgl1 | 6 | 64 | 1.44 [1.20, 1.95] | 3.59 [3.06, 4.29] | 0.0% | 0.703 [0.536, 1.39] | 1.08 [0.593, 1.25] | 1.00 | 6/8 | +/-97.3% | **no significant difference** |
| render/webgpu | 6 | 64 | 4.77 [4.57, 5.11] | 5.96 [5.83, 6.69] | 0.0% | 2.33 [1.64, 2.98] | 1.79 [1.64, 2.23] | 0.0338 | 0/8 | +/-53.3% | **slower** |
| render/webgl2-layers | 6 | 64 | 1.86 [1.68, 2.05] | 3.75 [2.95, 3.92] | 0.0% | 0.906 [0.581, 1.42] | 1.13 [0.760, 1.26] | 1.00 | 5/8 | +/-89.1% | **no significant difference** |
| render/webgpu-layers | 6 | 64 | 4.77 [4.48, 5.14] | 5.90 [5.70, 6.11] | 0.0% | 2.33 [1.69, 3.07] | 1.77 [1.68, 2.21] | 0.0338 | 0/8 | +/-52.9% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 8.52 | 1.00 | 0.00 | 0.0340 | 0.00 | 0.0310 | 1.65 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 12.69 | 1.00 | 0.00 | 0.0390 | 0.00 | 0.0260 | 1.65 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 14.16 | 1.00 | 1.00 | 0.0360 | 0.0640 | 0.0310 | 1.80 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 16.87 | 1.00 | 1.00 | 0.0410 | 0.0630 | 0.0290 | 1.79 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 13.23 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0250 | 1.76 | 37.00 | 0.00 | 0.00 |
| render/webgl2-layers | 18.53 | 1.00 | 1.00 | 0.0350 | 0.0620 | 0.0360 | 1.78 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 12.74 | 1.00 | 1.00 | 0.0610 | 0.0770 | 0.0340 | 1.73 | 37.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.470 ms (min 0.230, max 0.680); host CPU busy median 61.5% (max 76.9%, includes the browser under test). Rounds over 1.25x the median calibration: 1.

## workload="stroke", doc="1920x1080", layers=4, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 5 | 64 | 3.12 [2.86, 3.68] | 5.41 [4.71, 5.73] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 5 | 64 | 5.96 [5.55, 6.15] | 7.42 [6.93, 7.78] | 12.5% | 1.91 [1.34, 2.50] | 1.37 [1.17, 1.94] | 0.232 | 1/8 | +/-56.4% | **no significant difference** |
| render/webgl2 | 5 | 64 | 3.69 [3.44, 4.27] | 5.75 [4.97, 7.61] | 3.1% | 1.19 [0.552, 1.68] | 1.06 [0.804, 1.78] | 1.00 | 3/8 | +/-121.7% | **no significant difference** |
| render/webgl1 | 5 | 64 | 3.60 [3.28, 3.91] | 5.54 [4.94, 6.11] | 0.0% | 1.15 [0.391, 1.43] | 1.02 [0.996, 1.23] | 1.00 | 4/8 | +/-152.3% | **no significant difference** |
| render/webgpu | 5 | 64 | 6.62 [6.42, 6.79] | 7.99 [7.43, 8.07] | 1.6% | 2.12 [1.52, 2.56] | 1.48 [1.38, 2.15] | 0.0338 | 0/8 | +/-45.6% | **slower** |
| render/webgl2-layers | 5 | 64 | 3.48 [1.92, 3.99] | 6.56 [5.58, 7.23] | 0.0% | 1.12 [0.460, 1.45] | 1.21 [1.01, 1.34] | 1.00 | 3/8 | +/-126.9% | **no significant difference** |
| render/webgpu-layers | 5 | 64 | 5.40 [5.18, 5.72] | 7.64 [7.09, 8.57] | 3.1% | 1.73 [1.32, 2.08] | 1.41 [1.34, 1.95] | 0.151 | 0/8 | +/-38.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 15.54 | 1.00 | 0.00 | 0.0610 | 0.00 | 0.0340 | 2.07 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 19.41 | 1.00 | 0.00 | 0.0670 | 0.00 | 0.0370 | 2.06 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 39.79 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0850 | 1.82 | 25.00 | 1.00 | 158.8 |
| render/webgl1 | 25.46 | 1.00 | 1.00 | 0.0420 | 0.0740 | 0.0380 | 2.21 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 23.47 | 1.00 | 1.00 | 0.0620 | 0.0810 | 0.0390 | 2.17 | 37.00 | 0.00 | 0.00 |
| render/webgl2-layers | 91.64 | 1.00 | 1.00 | 0.0590 | 0.0860 | 0.0360 | 1.78 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 56.10 | 1.00 | 1.00 | 0.0650 | 0.0760 | 0.0330 | 1.72 | 37.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.780 ms (min 0.235, max 0.940); host CPU busy median 91.8% (max 98.2%, includes the browser under test).

## workload="stroke", doc="1920x1080", layers=8, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 4 | 64 | 4.07 [3.98, 4.25] | 5.15 [4.94, 8.41] | 4.7% |  |  |  |  |  |  |
| render/canvas2d-split | 4 | 64 | 5.07 [4.90, 5.27] | 6.57 [6.24, 6.70] | 14.1% | 1.25 [1.09, 1.41] | 1.28 [0.765, 1.37] | 0.832 | 1/8 | +/-20.0% | **no significant difference** |
| render/webgl2 | 4 | 64 | 3.13 [2.82, 3.37] | 4.43 [3.97, 8.64] | 3.1% | 0.769 [0.454, 0.848] | 0.860 [0.484, 1.56] | 0.193 | 8/8 | +/-56.4% | **no significant difference** |
| render/webgl1 | 4 | 64 | 3.23 [3.03, 3.47] | 4.14 [4.08, 4.26] | 12.5% | 0.794 [0.653, 0.899] | 0.805 [0.482, 0.875] | 0.363 | 8/8 | +/-25.7% | **no significant difference** |
| render/webgpu | 4 | 64 | 5.56 [5.30, 5.77] | 7.24 [6.52, 10.16] | 3.1% | 1.37 [1.15, 1.55] | 1.41 [0.766, 1.99] | 0.363 | 2/8 | +/-24.1% | **no significant difference** |
| render/webgl2-layers | 4 | 64 | 4.77 [4.37, 5.10] | 6.63 [6.25, 7.09] | 1.6% | 1.17 [0.809, 1.35] | 1.29 [0.726, 1.40] | 1.00 | 3/8 | +/-44.2% | **no significant difference** |
| render/webgpu-layers | 4 | 64 | 5.89 [5.60, 6.19] | 8.92 [7.05, 10.72] | 6.3% | 1.45 [1.30, 1.57] | 1.73 [0.887, 2.08] | 0.0623 | 0/8 | +/-14.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 13.44 | 1.00 | 0.00 | 0.0550 | 0.00 | 0.0310 | 1.68 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 14.56 | 1.00 | 0.00 | 0.0580 | 0.00 | 0.0340 | 1.69 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 23.18 | 1.00 | 1.00 | 0.0500 | 0.0590 | 0.0290 | 1.83 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 18.96 | 1.00 | 1.00 | 0.0510 | 0.0810 | 0.0330 | 1.81 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 16.12 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0310 | 1.78 | 37.00 | 0.00 | 0.00 |
| render/webgl2-layers | 110.7 | 1.00 | 1.00 | 0.0590 | 0.0840 | 0.0340 | 1.77 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 56.59 | 1.00 | 1.00 | 0.0540 | 0.0710 | 0.0330 | 1.72 | 37.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.520 ms (min 0.240, max 0.715); host CPU busy median 76.0% (max 90.6%, includes the browser under test). Rounds over 1.25x the median calibration: 8.

## workload="stroke", doc="3840x2160", layers=1, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 2 | 64 | 4.92 [4.77, 5.24] | 6.58 [5.91, 7.01] | 1.6% |  |  |  |  |  |  |
| render/canvas2d-split | 2 | 64 | 6.26 [5.95, 6.53] | 8.71 [7.80, 8.93] | 7.8% | 1.27 [1.09, 1.37] | 1.32 [1.04, 1.45] | 0.690 | 1/8 | +/-17.4% | **no significant difference** |
| render/webgl2 | 2 | 64 | 3.70 [3.28, 4.11] | 6.08 [5.22, 7.56] | 3.1% | 0.752 [0.618, 0.892] | 0.924 [0.679, 1.15] | 0.925 | 7/8 | +/-30.0% | **no significant difference** |
| render/webgl1 | 2 | 64 | 4.25 [3.54, 4.53] | 5.81 [5.20, 6.50] | 0.0% | 0.863 [0.285, 0.931] | 0.883 [0.731, 1.03] | 0.832 | 8/8 | +/-133.3% | **no significant difference** |
| render/webgpu | 2 | 64 | 6.34 [5.92, 6.52] | 8.17 [7.89, 9.34] | 0.0% | 1.29 [1.15, 1.37] | 1.24 [1.11, 1.46] | 0.232 | 1/8 | +/-13.3% | **no significant difference** |
| render/webgl2-layers | 2 | 64 | 4.24 [3.94, 4.40] | 5.77 [5.35, 6.16] | 0.0% | 0.862 [0.352, 1.01] | 0.877 [0.669, 1.04] | 1.00 | 6/8 | +/-112.0% | **no significant difference** |
| render/webgpu-layers | 2 | 64 | 6.41 [6.16, 6.67] | 8.22 [7.53, 9.10] | 14.1% | 1.30 [1.18, 1.42] | 1.25 [1.06, 1.46] | 0.232 | 1/8 | +/-13.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 31.14 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0620 | 1.60 | 24.00 | 1.00 | 87.01 |
| render/canvas2d-split | 34.52 | 1.00 | 0.00 | 0.0570 | 0.00 | 0.0330 | 1.61 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 59.59 | 1.00 | 1.00 | 0.0540 | 0.0820 | 0.0380 | 1.74 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 54.27 | 1.00 | 1.00 | 0.0600 | 0.0920 | 0.0360 | 1.71 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 35.63 | 1.00 | 1.00 | 0.0540 | 0.0710 | 0.0360 | 1.68 | 37.00 | 0.00 | 0.00 |
| render/webgl2-layers | 59.94 | 1.00 | 1.00 | 0.0530 | 0.0780 | 0.0470 | 1.72 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 40.38 | 1.00 | 1.00 | 0.0630 | 0.0740 | 0.0350 | 1.66 | 37.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.625 ms (min 0.230, max 0.780); host CPU busy median 93.1% (max 97.3%, includes the browser under test).

## workload="stroke", doc="3840x2160", layers=4, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 2 | 64 | 4.66 [4.40, 4.89] | 5.79 [5.56, 11.28] | 3.1% |  |  |  |  |  |  |
| render/canvas2d-split | 2 | 64 | 6.51 [6.28, 6.79] | 10.07 [8.33, 10.65] | 17.2% | 1.40 [1.31, 1.67] | 1.74 [0.700, 1.91] | 0.193 | 1/8 | +/-19.3% | **no significant difference** |
| render/webgl2 | 2 | 64 | 4.21 [3.87, 4.52] | 7.11 [5.75, 10.88] | 18.8% | 0.902 [0.736, 1.13] | 1.23 [0.579, 1.77] | 1.00 | 6/8 | +/-35.7% | **no significant difference** |
| render/webgl1 | 2 | 64 | 3.88 [3.44, 4.57] | 8.36 [5.91, 920.2] | 4.7% | 0.831 [0.650, 1.05] | 1.44 [0.515, 153.5] | 1.00 | 4/8 | +/-41.0% | **no significant difference** |
| render/webgpu | 2 | 64 | 6.00 [5.80, 6.38] | 7.36 [6.96, 9.23] | 4.7% | 1.29 [1.13, 1.60] | 1.27 [0.629, 1.58] | 0.0856 | 0/8 | +/-28.0% | **no significant difference** |
| render/webgl2-layers | 2 | 64 | 4.49 [4.13, 4.92] | 8.69 [7.47, 11.21] | 3.1% | 0.962 [0.678, 1.40] | 1.50 [0.594, 1.93] | 1.00 | 5/8 | +/-68.3% | **no significant difference** |
| render/webgpu-layers | 2 | 64 | 7.70 [6.69, 8.08] | 11.97 [9.99, 13.08] | 1.6% | 1.65 [1.29, 1.86] | 2.07 [1.00, 2.31] | 0.151 | 1/8 | +/-30.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 52.55 | 1.00 | 0.00 | 0.0670 | 0.00 | 0.0360 | 1.97 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 35.02 | 1.00 | 0.00 | 0.0650 | 0.00 | 0.0400 | 1.98 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 81.09 | 1.00 | 1.00 | 0.0600 | 0.0970 | 0.0380 | 2.13 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 82.88 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0660 | 2.09 | 25.00 | 1.00 | 89.87 |
| render/webgpu | 34.92 | 1.00 | 1.00 | 0.0410 | 0.0690 | 0.0330 | 2.05 | 37.00 | 0.00 | 0.00 |
| render/webgl2-layers | 248.4 | 1.00 | 1.00 | 0.0340 | 0.0580 | 0.0350 | 1.74 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 191.4 | 1.00 | 1.00 | 0.0730 | 0.0880 | 0.0400 | 1.67 | 37.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.685 ms (min 0.235, max 1.09); host CPU busy median 91.2% (max 97.3%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 3.

## workload="stroke", doc="3840x2160", layers=8, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 2 | 64 | 4.24 [3.66, 4.75] | 6.27 [5.60, 6.40] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 2 | 64 | 5.54 [4.48, 5.91] | 7.85 [7.12, 10.80] | 3.1% | 1.31 [0.750, 1.82] | 1.25 [0.989, 1.79] | 1.00 | 2/8 | +/-88.5% | **no significant difference** |
| render/webgl2 | 2 | 64 | 4.05 [3.75, 4.72] | 6.85 [5.83, 7.21] | 10.9% | 0.956 [0.770, 1.34] | 1.09 [0.848, 1.37] | 1.00 | 4/8 | +/-48.7% | **no significant difference** |
| render/webgl1 | 2 | 64 | 1.97 [1.72, 2.46] | 3.81 [3.36, 4.21] | 1.6% | 0.464 [0.344, 0.715] | 0.608 [0.479, 0.782] | 0.116 | 8/8 | +/-68.6% | **no significant difference** |
| render/webgpu | 2 | 64 | 5.67 [5.34, 6.19] | 7.99 [7.47, 8.64] | 1.6% | 1.34 [1.10, 1.97] | 1.28 [1.03, 1.63] | 0.431 | 1/8 | +/-52.0% | **no significant difference** |
| render/webgl2-layers | 2 | 64 | 1.77 [1.48, 2.02] | 3.29 [2.55, 4.82] | 4.7% | 0.418 [0.298, 0.599] | 0.525 [0.414, 0.796] | 0.0338 | 8/8 | +/-64.8% | **faster** |
| render/webgpu-layers | 2 | 64 | 6.32 [5.76, 6.65] | 8.70 [8.14, 9.13] | 0.0% | 1.49 [1.28, 1.96] | 1.39 [1.15, 1.51] | 0.193 | 0/8 | +/-35.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 36.97 | 1.00 | 0.00 | 0.0670 | 0.00 | 0.0390 | 1.65 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 29.58 | 1.00 | 0.00 | 0.0630 | 0.00 | 0.0400 | 1.66 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 68.29 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0770 | 1.79 | 25.00 | 1.00 | 81.47 |
| render/webgl1 | 66.40 | 1.00 | 1.00 | 0.0550 | 0.0780 | 0.0390 | 1.77 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 43.44 | 1.00 | 1.00 | 0.0640 | 0.0770 | 0.0380 | 1.74 | 37.00 | 0.00 | 0.00 |
| render/webgl2-layers | 445.0 | 1.00 | 1.00 | 0.0560 | 0.0830 | 0.0340 | 1.74 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 231.4 | 1.00 | 1.00 | 0.0600 | 0.0800 | 0.0360 | 1.68 | 37.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.690 ms (min 0.235, max 0.945); host CPU busy median 93.9% (max 99.4%, includes the browser under test). Rounds over 1.25x the median calibration: 4.
