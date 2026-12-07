# Browser bench: render-hd-stroke

HD/4K: continuous stroke over a photographic base with N layers

- Date: 2026-12-06T20:35:07.271Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run disabled), 2 warmup + 8 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="stroke", doc="3840x2160", layers=1, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 6 | 64 | 5.76 [5.28, 6.15] | 15.46 [8.62, 16.70] | 10.9% |  |  |  |  |  |  |
| render/canvas2d-split | 6 | 64 | 8.42 [7.83, 12.03] | 29.45 [21.88, 33.88] | 4.7% | 1.46 [1.32, 2.61] | 1.91 [1.31, 4.32] | 0.0426 | 0/8 | +/-63.2% | **slower** |
| render/webgl2 | 6 | 64 | 3.72 [3.20, 4.23] | 10.87 [7.24, 15.25] | 7.8% | 0.646 [0.420, 0.840] | 0.703 [0.492, 2.11] | 0.416 | 7/8 | +/-64.3% | **no significant difference** |
| render/webgl1 | 6 | 64 | 4.60 [4.21, 5.57] | 11.58 [9.24, 18.99] | 4.7% | 0.799 [0.582, 1.29] | 0.749 [0.602, 2.57] | 0.862 | 5/8 | +/-76.3% | **no significant difference** |
| render/webgpu | 6 | 64 | 7.37 [6.94, 7.91] | 20.15 [12.12, 22.91] | 12.5% | 1.28 [1.10, 1.56] | 1.30 [0.684, 1.75] | 0.416 | 1/8 | +/-28.2% | **no significant difference** |
| render/webgl2-layers | 6 | 64 | 4.31 [3.62, 4.87] | 8.85 [7.24, 23.39] | 4.7% | 0.748 [0.500, 0.964] | 0.573 [0.474, 1.41] | 0.568 | 7/8 | +/-59.9% | **no significant difference** |
| render/webgpu-layers | 6 | 64 | 7.77 [6.36, 9.03] | 24.02 [17.77, 34.41] | 12.5% | 1.35 [0.950, 1.84] | 1.55 [0.929, 4.56] | 0.416 | 2/8 | +/-60.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 50.95 | 1.00 | 0.00 | 0.214 | 0.00 | 0.376 | 1.65 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 62.26 | 1.00 | 0.00 | 0.209 | 0.00 | 0.188 | 1.66 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 94.62 | 1.00 | 1.00 | 0.243 | 0.482 | 0.188 | 1.81 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 112.8 | 1.00 | 1.00 | 0.0580 | 0.133 | 0.200 | 1.81 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 61.94 | 0.00 | 0.00 | 0.00 | 0.00 | 0.198 | 1.76 | 37.00 | 0.00 | 0.00 |
| render/webgl2-layers | 88.19 | 1.00 | 1.00 | 0.210 | 0.250 | 0.597 | 1.79 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 67.19 | 1.00 | 1.00 | 0.205 | 0.380 | 0.198 | 1.73 | 37.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.48 ms (min 0.430, max 22.01); host CPU busy median 43.0% (max 87.8%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 4, 6.

## workload="stroke", doc="3840x2160", layers=8, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 2 | 64 | 4.00 [3.61, 5.34] | 6.66 [6.32, 8.35] | 1.6% |  |  |  |  |  |  |
| render/canvas2d-split | 2 | 64 | 4.97 [4.57, 6.16] | 10.06 [8.82, 11.88] | 1.6% | 1.24 [0.871, 1.86] | 1.51 [1.03, 1.64] | 0.416 | 3/8 | +/-72.1% | **no significant difference** |
| render/webgl2 | 2 | 64 | 1.89 [1.74, 2.12] | 6.14 [3.53, 10.45] | 14.1% | 0.472 [0.312, 0.631] | 0.922 [0.357, 1.28] | 0.0741 | 7/8 | +/-65.4% | **no significant difference** |
| render/webgl1 | 2 | 64 | 3.81 [2.51, 4.96] | 9.02 [6.51, 12.43] | 4.7% | 0.950 [0.352, 1.51] | 1.35 [0.780, 1.66] | 0.862 | 5/8 | +/-183.2% | **no significant difference** |
| render/webgpu | 2 | 64 | 6.68 [6.25, 7.13] | 9.02 [8.29, 11.05] | 3.1% | 1.67 [1.18, 2.08] | 1.35 [1.16, 1.51] | 0.122 | 0/8 | +/-50.2% | **no significant difference** |
| render/webgl2-layers | 2 | 64 | 1.85 [1.71, 2.10] | 5.63 [3.02, 9.60] | 9.4% | 0.463 [0.290, 0.647] | 0.844 [0.430, 1.18] | 0.0234 | 8/8 | +/-77.3% | **faster** |
| render/webgpu-layers | 2 | 64 | 5.71 [5.40, 6.20] | 10.29 [9.61, 11.30] | 3.1% | 1.43 [0.966, 2.19] | 1.54 [0.961, 1.72] | 0.416 | 2/8 | +/-79.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 40.95 | 1.00 | 0.00 | 0.0380 | 0.00 | 0.0230 | 1.65 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 38.94 | 1.00 | 0.00 | 0.222 | 0.00 | 0.188 | 1.65 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 61.01 | 0.00 | 0.00 | 0.00 | 0.00 | 0.214 | 1.79 | 25.00 | 1.00 | 60.38 |
| render/webgl1 | 91.40 | 1.00 | 1.00 | 0.198 | 0.396 | 0.186 | 1.77 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 48.82 | 1.00 | 1.00 | 0.204 | 0.231 | 0.185 | 1.74 | 37.00 | 0.00 | 0.00 |
| render/webgl2-layers | 358.2 | 1.00 | 1.00 | 0.207 | 0.398 | 0.180 | 1.74 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 229.7 | 1.00 | 1.00 | 0.208 | 0.384 | 0.185 | 1.69 | 37.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.38 ms (min 1.00, max 3.40); host CPU busy median 58.4% (max 99.0%, includes the browser under test). Rounds over 1.25x the median calibration: 2.
