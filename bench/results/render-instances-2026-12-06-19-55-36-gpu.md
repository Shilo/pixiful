# Browser bench: render-instances

Render backends: N instances on one page

- Date: 2026-12-06T19:55:36.908Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 2 warmup + 8 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="instances", instances=1, doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 12 | 48 | 1.30 [1.19, 1.44] | 4.02 [3.43, 4.54] | 12.5% |  |  |  |  |  |  |
| render/canvas2d-split | 12 | 48 | 2.35 [2.27, 2.64] | 3.78 [3.30, 3.92] | 2.1% | 1.81 [0.839, 2.31] | 0.941 [0.672, 2.37] | 1.00 | 2/6 | +/-106.1% | **no significant difference** |
| render/webgl2 | 12 | 48 | 1.43 [1.27, 1.75] | 6.47 [4.24, 7.25] | 0.0% | 1.10 [0.418, 3.00] | 1.61 [0.387, 4.32] | 1.00 | 2/6 | +/-309.5% | **no significant difference** |
| render/webgl1 | 12 | 48 | 1.69 [1.24, 3.18] | 6.01 [4.29, 7.31] | 2.1% | 1.30 [0.807, 2.83] | 1.50 [0.873, 3.84] | 1.00 | 2/6 | +/-145.3% | **no significant difference** |
| render/webgpu | 12 | 48 | 3.75 [3.03, 3.97] | 6.07 [5.49, 6.62] | 0.0% | 2.89 [0.917, 3.99] | 1.51 [0.992, 3.69] | 0.283 | 1/6 | +/-186.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 22.18 | 0.00 | 0.00 | 0.00 | 0.00 | 0.131 | 1.67 | 24.00 | 1.00 | 151.4 |
| render/canvas2d-split | 31.71 | 0.00 | 0.00 | 0.00 | 0.00 | 0.176 | 1.67 | 25.00 | 2.00 | 253.3 |
| render/webgl2 | 30.84 | 0.00 | 0.00 | 0.00 | 0.00 | 0.157 | 1.82 | 25.00 | 1.00 | 167.3 |
| render/webgl1 | 33.90 | 0.00 | 0.00 | 0.00 | 0.00 | 0.127 | 1.78 | 25.00 | 1.00 | 313.2 |
| render/webgpu | 203.1 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0820 | 1.79 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.840 ms (min 0.470, max 0.940); host CPU busy median 58.9% (max 65.5%, includes the browser under test).

## workload="instances", instances=4, doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 2 | 48 | 5.39 [4.66, 5.95] | 12.40 [10.59, 13.61] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 2 | 48 | 13.82 [12.43, 17.45] | 23.74 [22.51, 24.99] | 0.0% | 2.56 [1.88, 3.25] | 1.91 [1.65, 4.18] | 0.124 | 0/6 | +/-47.8% | **no significant difference** |
| render/webgl2 | 2 | 48 | 6.58 [5.75, 7.36] | 12.39 [11.27, 12.72] | 0.0% | 1.22 [0.841, 1.55] | 0.999 [0.917, 1.29] | 1.00 | 2/6 | +/-54.9% | **no significant difference** |
| render/webgl1 | 2 | 48 | 6.55 [5.05, 9.00] | 13.85 [12.70, 26.95] | 2.1% | 1.21 [0.868, 2.06] | 1.12 [0.887, 2.48] | 1.00 | 2/6 | +/-85.8% | **no significant difference** |
| render/webgpu | 2 | 48 | 11.61 [10.07, 12.55] | 15.73 [14.52, 16.50] | 0.0% | 2.15 [1.30, 2.81] | 1.27 [1.18, 2.73] | 0.398 | 0/6 | +/-73.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 29.38 | 0.00 | 0.00 | 0.00 | 0.00 | 0.163 | 1.58 | 33.00 | 1.00 | 87.98 |
| render/canvas2d-split | 36.83 | 0.00 | 0.00 | 0.00 | 0.00 | 0.227 | 1.57 | 37.00 | 2.00 | 384.0 |
| render/webgl2 | 46.06 | 0.00 | 0.00 | 0.00 | 0.00 | 0.156 | 1.78 | 34.00 | 1.00 | 114.8 |
| render/webgl1 | 67.71 | 0.00 | 0.00 | 0.00 | 0.00 | 0.164 | 1.73 | 34.00 | 1.00 | 159.0 |
| render/webgpu | 160.2 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0600 | 1.73 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.500 ms (min 0.465, max 0.805); host CPU busy median 44.0% (max 72.3%, includes the browser under test). Rounds over 1.25x the median calibration: 6.

## workload="instances", instances=8, doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 48 | 10.92 [9.35, 13.13] | 22.38 [20.19, 33.72] | 4.2% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 48 | 16.33 [15.39, 17.29] | 35.49 [28.59, 40.06] | 18.8% | 1.50 [0.988, 1.94] | 1.59 [0.574, 2.04] | 1.00 | 1/6 | +/-61.8% | **no significant difference** |
| render/webgl2 | 1 | 48 | 9.41 [8.66, 10.16] | 13.65 [12.06, 20.46] | 4.2% | 0.862 [0.543, 1.17] | 0.610 [0.537, 1.03] | 1.00 | 3/6 | +/-72.9% | **no significant difference** |
| render/webgl1 | 1 | 48 | 10.56 [9.77, 11.68] | 28.79 [22.11, 38.31] | 4.2% | 0.967 [0.742, 1.22] | 1.29 [0.760, 1.89] | 1.00 | 1/6 | +/-42.4% | **no significant difference** |
| render/webgpu | 1 | 48 | 13.38 [11.75, 15.13] | 20.20 [18.09, 22.74] | 0.0% | 1.22 [0.705, 1.67] | 0.903 [0.578, 1.53] | 1.00 | 2/6 | +/-85.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 43.83 | 0.00 | 0.00 | 0.00 | 0.00 | 0.136 | 1.58 | 45.00 | 1.00 | 76.50 |
| render/canvas2d-split | 42.52 | 0.00 | 0.00 | 0.00 | 0.00 | 0.128 | 1.58 | 53.00 | 1.00 | 141.0 |
| render/webgl2 | 102.5 | 0.00 | 0.00 | 0.00 | 0.00 | 0.131 | 1.79 | 46.00 | 1.00 | 79.58 |
| render/webgl1 | 117.6 | 0.00 | 0.00 | 0.00 | 0.00 | 0.141 | 1.74 | 46.00 | 1.00 | 105.6 |
| render/webgpu | 236.7 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0570 | 1.75 | 46.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.605 ms (min 0.445, max 1.30); host CPU busy median 57.6% (max 63.6%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 5.

## workload="instances", instances=20, doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 48 | 15.58 [14.99, 16.61] | 23.80 [20.33, 24.35] | 10.4% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 48 | 27.58 [26.73, 29.81] | 67.79 [45.74, 82.30] | 10.4% | 1.77 [1.47, 2.46] | 2.85 [1.24, 3.96] | 0.0812 | 0/6 | +/-44.2% | **no significant difference** |
| render/webgl2 | 1 | 48 | 20.11 [18.35, 22.39] | 29.55 [25.85, 40.20] | 2.1% | 1.29 [1.00, 1.53] | 1.24 [0.964, 1.93] | 0.398 | 1/6 | +/-35.5% | **no significant difference** |
| render/webgl1 | 1 | 48 | 22.58 [19.23, 25.33] | 31.26 [28.83, 35.18] | 0.0% | 1.45 [1.07, 1.73] | 1.31 [1.16, 2.02] | 0.398 | 1/6 | +/-40.9% | **no significant difference** |
| render/webgpu | 1 | 48 | 23.08 [21.62, 24.53] | 32.88 [29.82, 36.57] | 4.2% | 1.48 [1.22, 1.67] | 1.38 [1.02, 1.80] | 0.398 | 1/6 | +/-25.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 44.05 | 0.00 | 0.00 | 0.00 | 0.00 | 0.129 | 2.23 | 81.00 | 1.00 | 128.8 |
| render/canvas2d-split | 61.09 | 0.00 | 0.00 | 0.00 | 0.00 | 0.149 | 2.26 | 101.0 | 2.00 | 310.3 |
| render/webgl2 | 168.4 | 0.00 | 0.00 | 0.00 | 0.00 | 0.135 | 1.95 | 82.00 | 1.00 | 166.1 |
| render/webgl1 | 174.1 | 0.00 | 0.00 | 0.00 | 0.00 | 0.133 | 1.91 | 82.00 | 2.00 | 212.2 |
| render/webgpu | 251.2 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0390 | 1.94 | 82.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.720); host CPU busy median 49.3% (max 70.1%, includes the browser under test). Rounds over 1.25x the median calibration: 1.
