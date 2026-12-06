# Browser bench: render-hd-reupload

HD/4K: frame switch (full recomposite + upload, or N layer uploads)

- Date: 2026-12-06T20:10:54.316Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run disabled), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="reupload", doc="1920x1080", layers=1, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 30 | 7.81 [6.86, 9.77] | 12.49 [10.92, 15.78] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 30 | 7.66 [6.98, 8.66] | 12.87 [9.92, 13.11] | 16.7% | 0.981 [0.715, 1.26] | 1.03 [0.744, 1.17] | 1.00 | 2/6 | +/-49.6% | **no significant difference** |
| render/webgl2 | 1 | 30 | 8.94 [7.59, 9.55] | 13.82 [12.01, 14.83] | 0.0% | 1.14 [0.857, 1.42] | 1.11 [0.940, 1.48] | 1.00 | 5/6 | +/-43.1% | **no significant difference** |
| render/webgl1 | 1 | 30 | 9.41 [8.98, 10.85] | 18.10 [15.08, 24.60] | 3.3% | 1.21 [0.868, 2.12] | 1.45 [0.990, 2.67] | 1.00 | 3/6 | +/-89.2% | **no significant difference** |
| render/webgpu | 1 | 30 | 11.28 [9.33, 12.54] | 13.70 [13.07, 14.22] | 0.0% | 1.45 [1.09, 1.71] | 1.10 [0.873, 1.67] | 1.00 | 0/6 | +/-37.8% | **no significant difference** |
| render/webgl2-layers | 1 | 30 | 5.18 [4.20, 6.87] | 10.87 [8.54, 11.60] | 0.0% | 0.664 [0.425, 0.991] | 0.870 [0.636, 1.32] | 0.797 | 5/6 | +/-83.1% | **no significant difference** |
| render/webgpu-layers | 1 | 30 | 6.02 [5.72, 7.56] | 9.67 [8.54, 10.89] | 0.0% | 0.771 [0.653, 0.999] | 0.774 [0.638, 1.21] | 1.00 | 5/6 | +/-35.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 8.65 | 1.00 | 0.00 | 0.0460 | 0.00 | 0.0320 | 1.57 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 8.98 | 1.00 | 0.00 | 0.0360 | 0.00 | 0.0250 | 1.57 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 13.82 | 1.00 | 1.00 | 0.0460 | 0.0820 | 0.0320 | 1.70 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 15.60 | 1.00 | 1.00 | 0.0490 | 0.0810 | 0.0400 | 1.65 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 10.46 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0290 | 1.63 | 34.00 | 0.00 | 0.00 |
| render/webgl2-layers | 17.73 | 1.00 | 1.00 | 0.0320 | 0.0560 | 0.0380 | 1.68 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 9.57 | 1.00 | 1.00 | 0.0390 | 0.0510 | 0.0240 | 1.61 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.235, max 0.680); host CPU busy median 45.5% (max 64.2%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## workload="reupload", doc="1920x1080", layers=4, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 30 | 80.49 [75.42, 85.53] | 100.3 [95.22, 141.8] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 30 | 88.37 [79.22, 95.26] | 122.5 [102.4, 146.0] | 0.0% | 1.10 [0.999, 1.20] | 1.22 [1.00, 1.32] | 1.00 | 2/6 | +/-13.8% | **no significant difference** |
| render/webgl2 | 1 | 30 | 81.83 [75.13, 90.84] | 114.7 [100.6, 2379.5] | 3.3% | 1.02 [0.955, 1.12] | 1.14 [0.966, 16.79] | 1.00 | 2/6 | +/-12.3% | **no significant difference** |
| render/webgl1 | 1 | 30 | 83.09 [76.30, 93.85] | 154.5 [112.2, 239.3] | 6.7% | 1.03 [0.978, 1.14] | 1.54 [0.811, 2.46] | 1.00 | 0/6 | +/-11.7% | **no significant difference** |
| render/webgpu | 1 | 30 | 85.94 [80.88, 87.69] | 105.2 [94.87, 123.3] | 0.0% | 1.07 [0.922, 1.11] | 1.05 [0.870, 1.14] | 1.00 | 1/6 | +/-14.1% | **no significant difference** |
| render/webgl2-layers | 1 | 30 | 15.02 [11.12, 20.94] | 32.67 [29.08, 36.71] | 0.0% | 0.187 [0.115, 0.332] | 0.326 [0.165, 0.360] | 0.183 | 6/6 | +/-113.8% | **no significant difference** |
| render/webgpu-layers | 1 | 30 | 31.29 [24.03, 32.65] | 37.76 [33.94, 43.98] | 0.0% | 0.389 [0.220, 0.396] | 0.377 [0.251, 0.452] | 0.183 | 6/6 | +/-52.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 16.81 | 1.00 | 0.00 | 0.0670 | 0.00 | 0.0410 | 1.60 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 15.61 | 1.00 | 0.00 | 0.0820 | 0.00 | 0.0430 | 1.59 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 23.94 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0870 | 1.73 | 25.00 | 2.00 | 540.8 |
| render/webgl1 | 22.47 | 1.00 | 1.00 | 0.0600 | 0.0900 | 0.0580 | 1.67 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 18.75 | 1.00 | 1.00 | 0.0700 | 0.0890 | 0.0750 | 1.67 | 34.00 | 0.00 | 0.00 |
| render/webgl2-layers | 65.76 | 1.00 | 1.00 | 0.0620 | 0.0970 | 0.0480 | 1.69 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 64.93 | 1.00 | 1.00 | 0.0610 | 0.0810 | 0.0450 | 1.63 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.900 ms (min 0.470, max 1.35); host CPU busy median 48.7% (max 98.9%, includes the browser under test). Rounds over 1.25x the median calibration: 6.

## workload="reupload", doc="1920x1080", layers=8, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 30 | 180.9 [162.6, 186.0] | 190.4 [188.6, 195.5] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 30 | 182.5 [172.4, 186.5] | 193.7 [188.8, 197.0] | 0.0% | 1.01 [0.980, 1.07] | 1.02 [0.966, 1.04] | 1.00 | 3/6 | +/-6.5% | **no significant difference** |
| render/webgl2 | 1 | 30 | 184.6 [181.8, 190.0] | 194.3 [190.6, 198.2] | 16.7% | 1.02 [0.989, 1.26] | 1.02 [0.982, 1.04] | 1.00 | 1/6 | +/-18.6% | **no significant difference** |
| render/webgl1 | 1 | 30 | 181.4 [177.0, 183.9] | 194.0 [188.0, 198.7] | 16.7% | 1.00 [0.957, 1.29] | 1.02 [0.980, 1.05] | 1.00 | 4/6 | +/-23.4% | **no significant difference** |
| render/webgpu | 1 | 30 | 182.3 [161.6, 185.4] | 191.1 [186.4, 200.0] | 0.0% | 1.01 [0.939, 1.04] | 1.00 [0.954, 1.06] | 1.00 | 3/6 | +/-7.7% | **no significant difference** |
| render/webgl2-layers | 1 | 30 | 44.34 [42.49, 46.83] | 56.34 [51.39, 57.26] | 13.3% | 0.245 [0.194, 0.318] | 0.296 [0.243, 0.303] | 0.183 | 6/6 | +/-42.4% | **no significant difference** |
| render/webgpu-layers | 1 | 30 | 44.14 [41.50, 46.22] | 55.18 [47.78, 63.04] | 20.0% | 0.244 [0.197, 0.318] | 0.290 [0.242, 0.333] | 0.183 | 6/6 | +/-40.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 18.28 | 1.00 | 0.00 | 0.0550 | 0.00 | 0.0240 | 1.60 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 22.21 | 1.00 | 0.00 | 0.0560 | 0.00 | 0.0300 | 1.60 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 24.97 | 1.00 | 1.00 | 0.0520 | 0.0880 | 0.0500 | 1.74 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 23.91 | 1.00 | 1.00 | 0.0560 | 0.0830 | 0.0280 | 1.69 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 18.42 | 0.00 | 0.00 | 0.00 | 0.00 | 0.119 | 1.68 | 34.00 | 6.00 | 1048.7 |
| render/webgl2-layers | 141.5 | 1.00 | 1.00 | 0.0570 | 0.0890 | 0.0400 | 1.70 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 79.28 | 1.00 | 1.00 | 0.0550 | 0.0800 | 0.0360 | 1.64 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.680 ms (min 0.290, max 0.940); host CPU busy median 52.0% (max 64.5%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 5.

## workload="reupload", doc="3840x2160", layers=1, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 30 | 35.18 [31.18, 36.88] | 46.53 [39.78, 52.15] | 6.7% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 30 | 36.23 [33.02, 38.48] | 49.27 [44.79, 56.45] | 0.0% | 1.03 [0.865, 1.24] | 1.06 [0.943, 1.46] | 1.00 | 2/6 | +/-29.2% | **no significant difference** |
| render/webgl2 | 1 | 30 | 28.86 [23.58, 32.45] | 38.12 [34.06, 44.23] | 0.0% | 0.820 [0.607, 1.03] | 0.819 [0.670, 0.972] | 1.00 | 4/6 | +/-45.4% | **no significant difference** |
| render/webgl1 | 1 | 30 | 30.39 [28.95, 34.11] | 39.58 [34.98, 41.52] | 0.0% | 0.864 [0.762, 1.12] | 0.851 [0.686, 1.04] | 1.00 | 4/6 | +/-31.8% | **no significant difference** |
| render/webgpu | 1 | 30 | 35.77 [34.32, 36.96] | 40.56 [38.20, 41.32] | 0.0% | 1.02 [0.908, 1.18] | 0.872 [0.744, 1.11] | 1.00 | 2/6 | +/-20.6% | **no significant difference** |
| render/webgl2-layers | 1 | 30 | 17.62 [12.76, 18.75] | 22.08 [19.40, 22.28] | 0.0% | 0.501 [0.263, 0.621] | 0.475 [0.372, 0.600] | 0.183 | 6/6 | +/-84.6% | **no significant difference** |
| render/webgpu-layers | 1 | 30 | 17.18 [14.31, 20.93] | 31.10 [25.94, 35.41] | 3.3% | 0.488 [0.379, 0.872] | 0.669 [0.411, 0.941] | 0.353 | 5/6 | +/-81.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 24.24 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0470 | 1.56 | 24.00 | 1.00 | 187.1 |
| render/canvas2d-split | 31.59 | 1.00 | 0.00 | 0.0370 | 0.00 | 0.0340 | 1.56 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 39.11 | 1.00 | 1.00 | 0.0370 | 0.0590 | 0.0340 | 1.70 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 42.93 | 1.00 | 1.00 | 0.0580 | 0.101 | 0.0420 | 1.65 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 29.65 | 1.00 | 1.00 | 0.0370 | 0.0570 | 0.0360 | 1.64 | 34.00 | 0.00 | 0.00 |
| render/webgl2-layers | 51.26 | 1.00 | 1.00 | 0.0380 | 0.0650 | 0.0320 | 1.68 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 33.03 | 1.00 | 1.00 | 0.0330 | 0.0490 | 0.0370 | 1.61 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.285, max 0.690); host CPU busy median 62.4% (max 78.0%, includes the browser under test). Rounds over 1.25x the median calibration: 2.

## workload="reupload", doc="3840x2160", layers=4, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 30 | 284.8 [281.1, 289.7] | 306.5 [292.9, 385.2] | 3.3% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 30 | 290.8 [288.6, 292.5] | 308.5 [295.1, 399.2] | 20.0% | 1.02 [0.995, 1.07] | 1.01 [0.971, 1.04] | 1.00 | 1/6 | +/-5.4% | **no significant difference** |
| render/webgl2 | 1 | 30 | 283.2 [279.5, 285.8] | 298.9 [291.6, 340.6] | 16.7% | 0.994 [0.978, 1.01] | 0.975 [0.884, 1.02] | 1.00 | 5/6 | +/-2.4% | **equivalent** |
| render/webgl1 | 1 | 30 | 282.1 [273.4, 287.8] | 297.6 [293.6, 333.4] | 3.3% | 0.990 [0.945, 1.02] | 0.971 [0.866, 1.01] | 1.00 | 4/6 | +/-5.9% | **no significant difference** |
| render/webgpu | 1 | 30 | 278.0 [274.5, 284.5] | 300.9 [292.8, 322.0] | 0.0% | 0.976 [0.953, 1.03] | 0.982 [0.836, 1.02] | 1.00 | 5/6 | +/-5.4% | **no significant difference** |
| render/webgl2-layers | 1 | 30 | 37.31 [33.55, 43.79] | 68.18 [52.61, 77.57] | 6.7% | 0.131 [0.111, 0.179] | 0.222 [0.115, 0.261] | 0.183 | 6/6 | +/-40.1% | **no significant difference** |
| render/webgpu-layers | 1 | 30 | 41.77 [40.97, 45.83] | 69.94 [57.40, 72.36] | 20.0% | 0.147 [0.142, 0.160] | 0.228 [0.166, 0.243] | 0.183 | 6/6 | +/-9.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 31.35 | 1.00 | 0.00 | 0.0580 | 0.00 | 0.0230 | 1.60 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 30.99 | 1.00 | 0.00 | 0.0590 | 0.00 | 0.0220 | 1.60 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 51.99 | 1.00 | 1.00 | 0.0330 | 0.0540 | 0.0210 | 1.73 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 42.61 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0610 | 1.68 | 25.00 | 2.00 | 1697.1 |
| render/webgpu | 35.53 | 1.00 | 1.00 | 0.0520 | 0.0710 | 0.0320 | 1.67 | 34.00 | 0.00 | 0.00 |
| render/webgl2-layers | 178.8 | 1.00 | 1.00 | 0.0560 | 0.0820 | 0.0340 | 1.70 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 107.5 | 1.00 | 1.00 | 0.0570 | 0.0730 | 0.0320 | 1.62 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.580 ms (min 0.235, max 0.985); host CPU busy median 81.6% (max 84.9%, includes the browser under test). Rounds over 1.25x the median calibration: 1.

## workload="reupload", doc="3840x2160", layers=8, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 30 | 690.8 [654.5, 696.4] | 703.5 [698.0, 706.0] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 30 | 696.2 [648.6, 703.6] | 850.2 [708.0, 850.7] | 16.7% | 1.01 [0.987, 1.12] | 1.21 [1.00, 1.21] | 1.00 | 1/6 | +/-9.2% | **no significant difference** |
| render/webgl2 | 1 | 30 | 686.7 [650.3, 690.8] | 695.2 [693.7, 700.3] | 0.0% | 0.994 [0.986, 1.05] | 0.988 [0.987, 0.998] | 1.00 | 4/6 | +/-4.3% | **no significant difference** |
| render/webgl1 | 1 | 30 | 685.0 [635.9, 689.8] | 696.3 [691.7, 698.0] | 0.0% | 0.992 [0.944, 1.02] | 0.990 [0.987, 0.996] | 1.00 | 5/6 | +/-5.5% | **no significant difference** |
| render/webgpu | 1 | 30 | 691.0 [668.0, 694.2] | 702.6 [698.5, 705.6] | 0.0% | 1.00 [0.992, 1.07] | 0.999 [0.993, 1.01] | 1.00 | 2/6 | +/-5.5% | **no significant difference** |
| render/webgl2-layers | 1 | 30 | 97.35 [94.90, 105.8] | 143.2 [116.7, 152.1] | 16.7% | 0.141 [0.128, 0.182] | 0.204 [0.156, 0.215] | 0.183 | 6/6 | +/-28.7% | **no significant difference** |
| render/webgpu-layers | 1 | 30 | 106.9 [100.5, 113.3] | 119.6 [117.4, 140.3] | 0.0% | 0.155 [0.138, 0.170] | 0.170 [0.156, 0.201] | 0.183 | 6/6 | +/-16.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 37.93 | 1.00 | 0.00 | 0.0560 | 0.00 | 0.0250 | 1.61 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 38.43 | 1.00 | 0.00 | 0.0570 | 0.00 | 0.0240 | 1.60 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 67.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0760 | 1.74 | 25.00 | 2.00 | 4140.7 |
| render/webgl1 | 84.40 | 1.00 | 1.00 | 0.0470 | 0.0770 | 0.0290 | 1.69 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 43.54 | 1.00 | 1.00 | 0.0520 | 0.0770 | 0.0330 | 1.68 | 34.00 | 0.00 | 0.00 |
| render/webgl2-layers | 380.4 | 1.00 | 1.00 | 0.0570 | 0.0910 | 0.0400 | 1.70 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 224.7 | 1.00 | 1.00 | 0.0570 | 0.0770 | 0.0430 | 1.63 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.545 ms (min 0.285, max 0.905); host CPU busy median 56.8% (max 73.0%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 5.
