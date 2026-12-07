# Browser bench: render-stroke

Render backends: stroke segment (8 px brush) upload + present

- Date: 2026-12-06T19:38:58.147Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="stroke", doc=256, zoom=8, brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 18 | 100 | 0.603 [0.589, 0.631] | 0.978 [0.839, 1.09] | 9.0% |  |  |  |  |  |  |
| render/canvas2d-split | 18 | 100 | 1.08 [1.00, 1.18] | 1.56 [1.49, 1.68] | 0.0% | 1.78 [1.59, 2.03] | 1.60 [1.36, 2.10] | 0.00583 | 0/10 | +/-19.4% | **slower** |
| render/webgl2 | 18 | 100 | 0.666 [0.627, 0.698] | 1.02 [0.962, 1.06] | 6.0% | 1.11 [0.972, 1.36] | 1.05 [0.710, 1.42] | 0.648 | 4/10 | +/-27.3% | **no significant difference** |
| render/webgl1 | 18 | 100 | 0.650 [0.631, 0.681] | 1.08 [0.989, 1.18] | 3.0% | 1.08 [0.949, 1.36] | 1.11 [0.763, 1.45] | 0.819 | 4/10 | +/-29.3% | **no significant difference** |
| render/webgpu | 18 | 100 | 3.54 [3.47, 3.58] | 3.95 [3.86, 3.98] | 2.0% | 5.86 [5.11, 6.07] | 4.03 [3.53, 5.48] | 0.00292 | 0/10 | +/-13.1% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 12.46 | 0.00 | 0.00 | 0.00 | 0.00 | 0.132 | 1.71 | 24.00 | 1.00 | 119.2 |
| render/canvas2d-split | 14.33 | 0.00 | 0.00 | 0.00 | 0.00 | 0.128 | 1.73 | 25.00 | 2.00 | 289.4 |
| render/webgl2 | 19.86 | 0.00 | 0.00 | 0.00 | 0.00 | 0.125 | 1.93 | 25.00 | 1.00 | 125.3 |
| render/webgl1 | 17.55 | 0.00 | 0.00 | 0.00 | 0.00 | 0.126 | 2.00 | 25.00 | 1.00 | 122.2 |
| render/webgpu | 126.3 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0570 | 1.95 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.470 ms (min 0.445, max 0.890); host CPU busy median 35.9% (max 47.9%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 8.

## workload="stroke", doc=256, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 11 | 100 | 0.749 [0.721, 0.797] | 1.30 [1.24, 1.35] | 2.0% |  |  |  |  |  |  |
| render/canvas2d-split | 11 | 100 | 1.15 [1.11, 1.23] | 1.64 [1.55, 1.76] | 1.0% | 1.53 [1.21, 1.73] | 1.26 [1.14, 1.75] | 0.0464 | 1/10 | +/-29.7% | **slower** |
| render/webgl2 | 11 | 100 | 0.647 [0.623, 0.668] | 1.04 [0.878, 1.15] | 9.0% | 0.864 [0.650, 0.921] | 0.804 [0.621, 0.920] | 0.0981 | 10/10 | +/-28.2% | **no significant difference** |
| render/webgl1 | 11 | 100 | 0.666 [0.634, 0.694] | 0.936 [0.888, 1.05] | 6.0% | 0.888 [0.605, 0.966] | 0.722 [0.601, 0.976] | 0.271 | 8/10 | +/-39.7% | **no significant difference** |
| render/webgpu | 11 | 100 | 3.52 [3.47, 3.59] | 4.03 [3.95, 4.15] | 1.0% | 4.69 [3.21, 5.12] | 3.11 [2.94, 4.41] | 0.00292 | 0/10 | +/-39.7% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 12.44 | 0.00 | 0.00 | 0.00 | 0.00 | 0.124 | 1.62 | 24.00 | 1.00 | 84.58 |
| render/canvas2d-split | 13.51 | 0.00 | 0.00 | 0.00 | 0.00 | 0.127 | 1.62 | 25.00 | 1.00 | 131.4 |
| render/webgl2 | 18.07 | 0.00 | 0.00 | 0.00 | 0.00 | 0.132 | 1.87 | 25.00 | 1.00 | 73.81 |
| render/webgl1 | 16.71 | 0.00 | 0.00 | 0.00 | 0.00 | 0.134 | 1.89 | 25.00 | 1.00 | 80.87 |
| render/webgpu | 124.3 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0530 | 1.85 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.440, max 0.470); host CPU busy median 37.2% (max 44.3%, includes the browser under test).

## workload="stroke", doc=1024, zoom=8, brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 13 | 100 | 0.806 [0.763, 0.866] | 1.14 [1.11, 1.21] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 13 | 100 | 1.23 [1.15, 1.36] | 1.67 [1.55, 1.72] | 0.0% | 1.53 [1.33, 1.83] | 1.47 [1.28, 1.71] | 0.0118 | 0/10 | +/-25.5% | **slower** |
| render/webgl2 | 13 | 100 | 0.778 [0.726, 0.850] | 1.32 [1.18, 1.36] | 2.0% | 0.966 [0.798, 1.18] | 1.16 [0.868, 1.31] | 1.00 | 6/10 | +/-32.0% | **no significant difference** |
| render/webgl1 | 13 | 100 | 0.790 [0.754, 0.856] | 1.29 [1.23, 1.48] | 2.0% | 0.981 [0.868, 1.29] | 1.14 [0.907, 1.43] | 1.00 | 5/10 | +/-32.6% | **no significant difference** |
| render/webgpu | 13 | 100 | 3.53 [3.47, 3.59] | 4.14 [3.89, 4.26] | 0.0% | 4.39 [3.64, 5.03] | 3.64 [3.30, 4.31] | 0.00292 | 0/10 | +/-26.1% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 19.42 | 0.00 | 0.00 | 0.00 | 0.00 | 0.125 | 1.65 | 24.00 | 1.00 | 109.4 |
| render/canvas2d-split | 20.13 | 0.00 | 0.00 | 0.00 | 0.00 | 0.127 | 1.67 | 25.00 | 2.00 | 182.7 |
| render/webgl2 | 23.76 | 0.00 | 0.00 | 0.00 | 0.00 | 0.128 | 1.85 | 25.00 | 1.00 | 106.4 |
| render/webgl1 | 22.30 | 0.00 | 0.00 | 0.00 | 0.00 | 0.130 | 1.93 | 25.00 | 1.00 | 106.3 |
| render/webgpu | 136.0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0550 | 1.85 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.445, max 0.510); host CPU busy median 42.0% (max 49.1%, includes the browser under test).

## workload="stroke", doc=1024, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 8 | 100 | 1.44 [1.36, 1.57] | 2.10 [2.01, 2.25] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 8 | 100 | 1.74 [1.61, 1.90] | 2.89 [2.54, 2.98] | 0.0% | 1.21 [0.936, 1.39] | 1.38 [1.18, 1.42] | 0.271 | 1/10 | +/-32.6% | **no significant difference** |
| render/webgl2 | 8 | 100 | 0.642 [0.628, 0.673] | 0.942 [0.874, 0.988] | 8.0% | 0.445 [0.363, 0.496] | 0.449 [0.327, 0.494] | 0.00292 | 10/10 | +/-25.0% | **faster** |
| render/webgl1 | 8 | 100 | 0.666 [0.643, 0.695] | 1.08 [0.983, 1.12] | 8.0% | 0.462 [0.383, 0.517] | 0.514 [0.348, 0.598] | 0.00292 | 10/10 | +/-23.8% | **faster** |
| render/webgpu | 8 | 100 | 3.48 [3.37, 3.60] | 4.24 [4.08, 4.31] | 0.0% | 2.41 [1.91, 2.70] | 2.02 [1.76, 2.25] | 0.00292 | 0/10 | +/-28.1% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 19.58 | 0.00 | 0.00 | 0.00 | 0.00 | 0.130 | 1.62 | 24.00 | 1.00 | 155.1 |
| render/canvas2d-split | 20.27 | 0.00 | 0.00 | 0.00 | 0.00 | 0.154 | 1.63 | 25.00 | 1.00 | 158.4 |
| render/webgl2 | 21.74 | 0.00 | 0.00 | 0.00 | 0.00 | 0.127 | 1.82 | 25.00 | 1.00 | 53.47 |
| render/webgl1 | 22.64 | 0.00 | 0.00 | 0.00 | 0.00 | 0.131 | 1.83 | 25.00 | 1.00 | 54.45 |
| render/webgpu | 132.1 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0560 | 1.78 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.440, max 0.605); host CPU busy median 36.8% (max 66.2%, includes the browser under test). Rounds over 1.25x the median calibration: 8.
