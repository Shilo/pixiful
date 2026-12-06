# Browser bench: render-stroke

Render backends: stroke segment (8 px brush) upload + present

- Date: 2026-12-06T20:30:13.589Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="stroke", doc=256, zoom=8, brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 11 | 100 | 1.65 [1.38, 1.84] | 4.58 [4.24, 4.90] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 11 | 100 | 2.96 [2.57, 3.25] | 5.28 [4.21, 5.65] | 1.0% | 1.80 [0.978, 2.65] | 1.15 [0.812, 1.71] | 1.00 | 3/10 | +/-103.7% | **no significant difference** |
| render/webgl2 | 11 | 100 | 1.41 [1.29, 1.59] | 5.34 [3.04, 5.57] | 10.0% | 0.857 [0.475, 1.23] | 1.17 [0.524, 1.29] | 1.00 | 6/10 | +/-98.0% | **no significant difference** |
| render/webgl1 | 11 | 100 | 1.61 [1.31, 1.93] | 4.99 [3.68, 5.28] | 6.0% | 0.980 [0.472, 1.45] | 1.09 [0.571, 1.18] | 1.00 | 4/10 | +/-123.0% | **no significant difference** |
| render/webgpu | 11 | 100 | 3.53 [3.31, 3.69] | 6.62 [4.79, 7.77] | 10.0% | 2.14 [1.04, 2.96] | 1.45 [0.906, 1.74] | 0.530 | 2/10 | +/-111.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 31.60 | 0.00 | 0.00 | 0.00 | 0.00 | 0.596 | 1.64 | 24.00 | 2.00 | 262.5 |
| render/canvas2d-split | 34.98 | 0.00 | 0.00 | 0.00 | 0.00 | 0.784 | 1.66 | 25.00 | 2.00 | 485.2 |
| render/webgl2 | 45.87 | 0.00 | 0.00 | 0.00 | 0.00 | 0.666 | 1.84 | 25.00 | 1.00 | 220.8 |
| render/webgl1 | 55.89 | 0.00 | 0.00 | 0.00 | 0.00 | 0.761 | 1.86 | 25.00 | 2.00 | 262.6 |
| render/webgpu | 164.0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.214 | 1.82 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.00 ms (min 0.800, max 1.19); host CPU busy median 44.6% (max 69.4%, includes the browser under test).

## workload="stroke", doc=256, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 7 | 100 | 1.40 [1.36, 1.43] | 2.23 [2.11, 2.35] | 4.0% |  |  |  |  |  |  |
| render/canvas2d-split | 7 | 100 | 1.99 [1.90, 2.06] | 2.66 [2.49, 2.81] | 7.0% | 1.42 [1.17, 1.54] | 1.19 [0.902, 1.59] | 0.0459 | 1/10 | +/-22.2% | **slower** |
| render/webgl2 | 7 | 100 | 1.18 [1.12, 1.20] | 1.69 [1.49, 1.86] | 7.0% | 0.839 [0.690, 0.935] | 0.759 [0.574, 1.03] | 0.126 | 8/10 | +/-24.3% | **no significant difference** |
| render/webgl1 | 7 | 100 | 1.11 [1.06, 1.14] | 1.34 [1.26, 1.43] | 2.0% | 0.795 [0.667, 0.831] | 0.603 [0.437, 0.816] | 0.00291 | 10/10 | +/-17.1% | **faster** |
| render/webgpu | 7 | 100 | 2.40 [2.21, 2.69] | 3.87 [3.61, 4.12] | 0.0% | 1.72 [1.29, 2.14] | 1.74 [1.23, 2.35] | 0.00462 | 0/10 | +/-43.6% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 32.75 | 0.00 | 0.00 | 0.00 | 0.00 | 0.763 | 1.57 | 24.00 | 1.00 | 105.8 |
| render/canvas2d-split | 28.71 | 0.00 | 0.00 | 0.00 | 0.00 | 0.603 | 1.56 | 25.00 | 1.00 | 150.6 |
| render/webgl2 | 38.94 | 0.00 | 0.00 | 0.00 | 0.00 | 0.604 | 1.80 | 25.00 | 1.00 | 86.82 |
| render/webgl1 | 35.73 | 0.00 | 0.00 | 0.00 | 0.00 | 0.596 | 1.80 | 25.00 | 1.00 | 87.64 |
| render/webgpu | 153.0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.200 | 1.76 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.02); host CPU busy median 24.8% (max 29.8%, includes the browser under test).

## workload="stroke", doc=1024, zoom=8, brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 8 | 100 | 1.35 [1.29, 1.38] | 2.98 [1.62, 3.51] | 10.0% |  |  |  |  |  |  |
| render/canvas2d-split | 8 | 100 | 1.93 [1.90, 1.98] | 2.90 [2.55, 3.11] | 7.0% | 1.43 [1.37, 1.61] | 0.974 [0.883, 1.77] | 0.0311 | 1/10 | +/-12.0% | **slower** |
| render/webgl2 | 8 | 100 | 1.40 [1.35, 1.48] | 1.98 [1.81, 2.33] | 5.0% | 1.04 [0.982, 1.15] | 0.665 [0.542, 1.48] | 1.00 | 2/10 | +/-11.8% | **no significant difference** |
| render/webgl1 | 8 | 100 | 1.33 [1.28, 1.38] | 2.63 [1.93, 2.95] | 11.0% | 0.986 [0.926, 1.13] | 0.884 [0.839, 1.27] | 1.00 | 5/10 | +/-15.3% | **no significant difference** |
| render/webgpu | 8 | 100 | 2.63 [2.51, 2.95] | 4.51 [4.13, 5.19] | 0.0% | 1.95 [1.77, 2.67] | 1.51 [1.25, 3.28] | 0.0121 | 0/10 | +/-34.1% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 47.15 | 0.00 | 0.00 | 0.00 | 0.00 | 0.628 | 1.61 | 24.00 | 1.00 | 113.7 |
| render/canvas2d-split | 47.43 | 0.00 | 0.00 | 0.00 | 0.00 | 0.597 | 1.62 | 25.00 | 2.00 | 209.4 |
| render/webgl2 | 58.72 | 0.00 | 0.00 | 0.00 | 0.00 | 0.581 | 1.79 | 25.00 | 1.00 | 115.9 |
| render/webgl1 | 51.63 | 0.00 | 0.00 | 0.00 | 0.00 | 0.629 | 1.81 | 25.00 | 1.00 | 112.1 |
| render/webgpu | 180.5 | 0.00 | 0.00 | 0.00 | 0.00 | 0.197 | 1.76 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.20); host CPU busy median 25.7% (max 36.0%, includes the browser under test).

## workload="stroke", doc=1024, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 4 | 100 | 2.56 [2.48, 2.68] | 3.66 [3.45, 3.96] | 3.0% |  |  |  |  |  |  |
| render/canvas2d-split | 4 | 100 | 3.20 [3.10, 3.30] | 4.40 [4.07, 4.65] | 8.0% | 1.25 [1.10, 1.38] | 1.20 [1.01, 1.44] | 0.138 | 0/10 | +/-17.7% | **no significant difference** |
| render/webgl2 | 4 | 100 | 1.28 [1.19, 1.40] | 2.16 [1.95, 2.37] | 2.0% | 0.499 [0.436, 0.566] | 0.589 [0.512, 0.658] | 0.00291 | 10/10 | +/-20.4% | **faster** |
| render/webgl1 | 4 | 100 | 1.20 [1.08, 1.25] | 2.45 [1.84, 2.59] | 9.0% | 0.467 [0.395, 0.534] | 0.669 [0.416, 0.762] | 0.00569 | 10/10 | +/-24.0% | **faster** |
| render/webgpu | 4 | 100 | 2.80 [2.53, 3.06] | 4.17 [3.95, 4.56] | 0.0% | 1.10 [0.803, 1.29] | 1.14 [0.997, 1.43] | 1.00 | 4/10 | +/-40.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 52.07 | 0.00 | 0.00 | 0.00 | 0.00 | 0.605 | 1.57 | 24.00 | 1.00 | 107.9 |
| render/canvas2d-split | 51.68 | 0.00 | 0.00 | 0.00 | 0.00 | 0.595 | 1.57 | 25.00 | 1.00 | 133.9 |
| render/webgl2 | 55.43 | 0.00 | 0.00 | 0.00 | 0.00 | 0.596 | 1.73 | 25.00 | 1.00 | 58.49 |
| render/webgl1 | 56.55 | 0.00 | 0.00 | 0.00 | 0.00 | 0.587 | 1.71 | 25.00 | 1.00 | 51.98 |
| render/webgpu | 187.8 | 0.00 | 0.00 | 0.00 | 0.00 | 0.208 | 1.67 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.17); host CPU busy median 30.1% (max 53.3%, includes the browser under test).
