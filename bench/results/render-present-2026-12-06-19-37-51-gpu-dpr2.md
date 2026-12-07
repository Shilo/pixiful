# Browser bench: render-present

Render backends: full-frame present, doc 64²..2048², zoom fit/1/8/32

- Date: 2026-12-06T19:37:51.980Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 2
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="present", doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 8 | 80 | 1.24 [1.20, 1.27] | 1.40 [1.36, 1.43] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 8 | 80 | 1.39 [1.36, 1.41] | 1.70 [1.57, 1.80] | 6.3% | 1.12 [1.05, 1.21] | 1.21 [1.08, 1.32] | 0.0194 | 1/8 | +/-10.1% | **slower** |
| render/webgl2 | 8 | 80 | 0.663 [0.644, 0.692] | 0.796 [0.768, 0.933] | 3.8% | 0.534 [0.493, 0.582] | 0.568 [0.527, 0.671] | 0.0150 | 8/8 | +/-12.6% | **faster** |
| render/webgl1 | 8 | 80 | 0.668 [0.656, 0.696] | 0.955 [0.900, 1.02] | 2.5% | 0.538 [0.515, 0.628] | 0.682 [0.527, 0.728] | 0.0150 | 8/8 | +/-15.3% | **faster** |
| render/webgpu | 8 | 80 | 3.56 [3.47, 3.62] | 4.14 [4.02, 4.19] | 0.0% | 2.87 [2.72, 3.03] | 2.96 [2.79, 3.06] | 0.0150 | 0/8 | +/-8.0% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 13.93 | 0.00 | 0.00 | 0.00 | 0.00 | 0.128 | 1.84 | 24.00 | 1.00 | 103.7 |
| render/canvas2d-split | 14.38 | 0.00 | 0.00 | 0.00 | 0.00 | 0.130 | 1.86 | 25.00 | 1.00 | 112.8 |
| render/webgl2 | 18.30 | 0.00 | 0.00 | 0.00 | 0.00 | 0.146 | 1.78 | 25.00 | 1.00 | 56.89 |
| render/webgl1 | 17.65 | 0.00 | 0.00 | 0.00 | 0.00 | 0.130 | 1.74 | 25.00 | 1.00 | 55.32 |
| render/webgpu | 116.7 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0480 | 1.74 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.445 ms (min 0.445, max 0.820); host CPU busy median 37.0% (max 37.5%, includes the browser under test). Rounds over 1.25x the median calibration: 6.

## workload="present", doc=256, zoom=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 10 | 80 | 0.851 [0.827, 0.880] | 1.23 [1.16, 1.32] | 13.8% |  |  |  |  |  |  |
| render/canvas2d-split | 10 | 80 | 1.12 [1.10, 1.15] | 1.94 [1.66, 2.23] | 12.5% | 1.32 [1.29, 1.43] | 1.58 [1.34, 1.99] | 0.0296 | 0/8 | +/-7.8% | **slower** |
| render/webgl2 | 10 | 80 | 0.644 [0.621, 0.676] | 0.807 [0.747, 0.883] | 1.3% | 0.757 [0.688, 0.858] | 0.659 [0.613, 0.853] | 0.0150 | 8/8 | +/-17.0% | **faster** |
| render/webgl1 | 10 | 80 | 0.620 [0.605, 0.637] | 0.800 [0.745, 0.807] | 0.0% | 0.730 [0.674, 0.754] | 0.653 [0.613, 0.809] | 0.0150 | 8/8 | +/-8.4% | **faster** |
| render/webgpu | 10 | 80 | 3.52 [3.43, 3.59] | 4.18 [4.07, 4.25] | 0.0% | 4.14 [3.62, 4.35] | 3.41 [3.17, 4.59] | 0.0150 | 0/8 | +/-14.0% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 13.16 | 0.00 | 0.00 | 0.00 | 0.00 | 0.122 | 1.59 | 24.00 | 1.00 | 87.59 |
| render/canvas2d-split | 14.44 | 0.00 | 0.00 | 0.00 | 0.00 | 0.128 | 1.60 | 25.00 | 1.00 | 114.2 |
| render/webgl2 | 16.95 | 0.00 | 0.00 | 0.00 | 0.00 | 0.126 | 1.78 | 25.00 | 1.00 | 67.95 |
| render/webgl1 | 16.63 | 0.00 | 0.00 | 0.00 | 0.00 | 0.128 | 1.73 | 25.00 | 1.00 | 66.16 |
| render/webgpu | 114.6 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0520 | 1.75 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.440, max 0.565); host CPU busy median 25.9% (max 52.4%, includes the browser under test). Rounds over 1.25x the median calibration: 1.

## workload="present", doc=2048, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 8 | 80 | 1.73 [1.64, 1.80] | 2.35 [2.11, 2.56] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 8 | 80 | 1.94 [1.85, 2.03] | 2.61 [2.52, 2.82] | 0.0% | 1.12 [1.02, 1.29] | 1.11 [0.911, 1.33] | 0.166 | 2/8 | +/-18.0% | **no significant difference** |
| render/webgl2 | 8 | 80 | 0.881 [0.824, 0.934] | 1.10 [1.06, 1.27] | 0.0% | 0.510 [0.460, 0.551] | 0.467 [0.414, 0.539] | 0.0150 | 8/8 | +/-13.9% | **faster** |
| render/webgl1 | 8 | 80 | 0.883 [0.856, 0.923] | 1.18 [1.13, 1.22] | 0.0% | 0.512 [0.448, 0.566] | 0.502 [0.422, 0.602] | 0.0150 | 8/8 | +/-18.2% | **faster** |
| render/webgpu | 8 | 80 | 3.96 [3.83, 4.08] | 4.33 [4.22, 4.58] | 1.3% | 2.29 [2.02, 2.49] | 1.84 [1.66, 2.21] | 0.0150 | 0/8 | +/-16.2% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 36.45 | 0.00 | 0.00 | 0.00 | 0.00 | 0.154 | 1.59 | 24.00 | 1.00 | 144.4 |
| render/canvas2d-split | 37.68 | 0.00 | 0.00 | 0.00 | 0.00 | 0.127 | 1.60 | 25.00 | 1.00 | 182.3 |
| render/webgl2 | 43.80 | 0.00 | 0.00 | 0.00 | 0.00 | 0.126 | 1.78 | 25.00 | 1.00 | 72.75 |
| render/webgl1 | 42.62 | 0.00 | 0.00 | 0.00 | 0.00 | 0.156 | 1.74 | 25.00 | 1.00 | 74.48 |
| render/webgpu | 151.2 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0610 | 1.74 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.470 ms (min 0.440, max 0.570); host CPU busy median 43.0% (max 61.6%, includes the browser under test).

## workload="present", doc=2048, zoom=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 5 | 80 | 1.17 [1.09, 1.24] | 1.60 [1.42, 1.78] | 2.5% |  |  |  |  |  |  |
| render/canvas2d-split | 5 | 80 | 1.71 [1.62, 1.80] | 2.93 [2.58, 3.18] | 5.0% | 1.46 [1.33, 1.80] | 1.83 [1.42, 1.83] | 0.0166 | 0/8 | +/-24.4% | **slower** |
| render/webgl2 | 5 | 80 | 0.849 [0.805, 0.898] | 1.45 [1.34, 1.56] | 3.8% | 0.723 [0.650, 0.873] | 0.908 [0.783, 1.05] | 0.0718 | 8/8 | +/-23.5% | **no significant difference** |
| render/webgl1 | 5 | 80 | 0.960 [0.883, 1.09] | 1.85 [1.74, 2.01] | 0.0% | 0.817 [0.693, 1.23] | 1.16 [0.817, 1.46] | 0.318 | 5/8 | +/-50.8% | **no significant difference** |
| render/webgpu | 5 | 80 | 4.05 [3.99, 4.14] | 4.52 [4.44, 4.60] | 1.3% | 3.44 [3.17, 3.90] | 2.83 [2.54, 3.37] | 0.0150 | 0/8 | +/-16.0% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 37.90 | 0.00 | 0.00 | 0.00 | 0.00 | 0.134 | 1.55 | 24.00 | 1.00 | 61.57 |
| render/canvas2d-split | 39.68 | 0.00 | 0.00 | 0.00 | 0.00 | 0.139 | 1.56 | 25.00 | 1.00 | 85.57 |
| render/webgl2 | 44.08 | 0.00 | 0.00 | 0.00 | 0.00 | 0.127 | 1.71 | 25.00 | 1.00 | 52.91 |
| render/webgl1 | 40.37 | 0.00 | 0.00 | 0.00 | 0.00 | 0.126 | 1.67 | 25.00 | 1.00 | 52.74 |
| render/webgpu | 148.3 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0570 | 1.66 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.480 ms (min 0.455, max 0.930); host CPU busy median 46.2% (max 72.3%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 6.
