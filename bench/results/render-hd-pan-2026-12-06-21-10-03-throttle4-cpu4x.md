# Browser bench: render-hd-pan

HD/4K: rAF pan over a 4K 8-layer document

- Date: 2026-12-06T21:10:03.198Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="pan", doc="3840x2160", layers=8, zoom="fit"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 30 | 720 | 6.17 [6.05, 6.25] | 9.84 [9.35, 10.33] | 5.6% |  |  |  |  |  |  |
| render/canvas2d-split | 30 | 720 | 7.25 [7.03, 7.41] | 11.31 [10.95, 11.75] | 1.8% | 1.18 [0.896, 1.34] | 1.15 [1.02, 1.26] | 1.00 | 1/6 | +/-33.6% | **no significant difference** |
| render/webgl2 | 30 | 720 | 3.46 [3.41, 3.56] | 6.82 [6.01, 11.52] | 6.0% | 0.561 [0.471, 0.715] | 0.693 [0.582, 1.30] | 0.0609 | 6/6 | +/-34.7% | **no significant difference** |
| render/webgl1 | 30 | 720 | 4.97 [4.82, 5.10] | 9.71 [9.24, 10.24] | 1.9% | 0.805 [0.546, 1.11] | 0.987 [0.819, 1.15] | 1.00 | 3/6 | +/-66.5% | **no significant difference** |
| render/webgpu | 30 | 720 | 5.51 [5.25, 5.68] | 9.53 [8.77, 10.83] | 3.5% | 0.893 [0.679, 1.02] | 0.968 [0.907, 1.34] | 1.00 | 4/6 | +/-34.1% | **no significant difference** |
| render/webgl2-layers | 30 | 720 | 3.80 [3.64, 3.88] | 8.44 [8.06, 9.28] | 4.2% | 0.615 [0.483, 0.859] | 0.858 [0.565, 1.15] | 1.00 | 5/6 | +/-50.8% | **no significant difference** |
| render/webgpu-layers | 30 | 720 | 3.91 [3.85, 4.06] | 14.09 [11.73, 16.69] | 8.5% | 0.633 [0.588, 0.879] | 1.43 [0.685, 2.53] | 0.721 | 5/6 | +/-33.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 4579.4 | 0.00 | 0.00 | 0.00 | 0.00 | 796.9 | 1.72 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 4776.3 | 0.00 | 0.00 | 0.00 | 0.00 | 990.8 | 1.75 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 4409.4 | 0.00 | 0.00 | 0.00 | 0.00 | 561.7 | 1.94 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 4711.4 | 0.00 | 0.00 | 0.00 | 0.00 | 841.5 | 1.89 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 5072.3 | 0.00 | 0.00 | 0.00 | 0.00 | 127.5 | 1.92 | 25.00 | 1.00 | 51.04 |
| render/webgl2-layers | 2252.5 | 0.00 | 0.00 | 0.00 | 0.00 | 574.3 | 1.91 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 2676.3 | 0.00 | 0.00 | 0.00 | 0.00 | 131.0 | 1.90 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.00); host CPU busy median 30.3% (max 38.8%, includes the browser under test).

## workload="pan", doc="3840x2160", layers=8, zoom=4

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 30 | 720 | 4.66 [4.42, 4.84] | 10.59 [9.63, 11.97] | 8.6% |  |  |  |  |  |  |
| render/canvas2d-split | 30 | 720 | 6.27 [5.98, 6.47] | 9.96 [9.40, 11.32] | 2.5% | 1.35 [1.03, 1.63] | 0.941 [0.780, 1.48] | 1.00 | 1/6 | +/-39.4% | **no significant difference** |
| render/webgl2 | 30 | 720 | 4.67 [4.44, 4.82] | 8.79 [8.09, 9.64] | 6.1% | 1.00 [0.760, 1.30] | 0.830 [0.590, 1.19] | 1.00 | 2/6 | +/-46.5% | **no significant difference** |
| render/webgl1 | 30 | 720 | 4.09 [3.98, 4.28] | 7.99 [7.22, 8.62] | 3.9% | 0.879 [0.660, 1.28] | 0.754 [0.634, 0.933] | 1.00 | 4/6 | +/-60.5% | **no significant difference** |
| render/webgpu | 30 | 720 | 5.48 [5.13, 5.72] | 9.72 [9.21, 10.47] | 3.1% | 1.18 [0.977, 1.35] | 0.918 [0.771, 1.30] | 1.00 | 1/6 | +/-25.7% | **no significant difference** |
| render/webgl2-layers | 30 | 720 | 3.68 [3.60, 3.83] | 6.47 [6.08, 7.27] | 4.0% | 0.791 [0.644, 0.999] | 0.611 [0.469, 0.947] | 1.00 | 5/6 | +/-36.8% | **no significant difference** |
| render/webgpu-layers | 30 | 720 | 4.29 [4.08, 4.46] | 13.45 [12.04, 14.32] | 9.0% | 0.921 [0.743, 1.49] | 1.27 [0.640, 1.86] | 1.00 | 3/6 | +/-64.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 4592.3 | 0.00 | 0.00 | 0.00 | 0.00 | 638.5 | 1.69 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 4307.2 | 0.00 | 0.00 | 0.00 | 0.00 | 798.9 | 1.71 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 4232.7 | 0.00 | 0.00 | 0.00 | 0.00 | 675.1 | 1.89 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 4481.5 | 0.00 | 0.00 | 0.00 | 0.00 | 656.7 | 1.85 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 4634.5 | 0.00 | 0.00 | 0.00 | 0.00 | 123.0 | 1.88 | 25.00 | 0.00 | 0.00 |
| render/webgl2-layers | 2150.8 | 0.00 | 0.00 | 0.00 | 0.00 | 556.7 | 1.87 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 2589.2 | 0.00 | 0.00 | 0.00 | 0.00 | 128.5 | 1.87 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.02); host CPU busy median 24.9% (max 31.4%, includes the browser under test).
