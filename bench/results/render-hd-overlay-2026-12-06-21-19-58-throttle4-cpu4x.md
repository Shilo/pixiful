# Browser bench: render-hd-overlay

HD/4K: overlay-only frames over a 4K 8-layer document

- Date: 2026-12-06T21:19:58.949Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run disabled), 2 warmup + 8 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="overlay", doc="3840x2160", layers=8, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 3 | 48 | 3.14 [2.81, 3.87] | 4.59 [4.36, 5.96] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 3 | 48 | 1.20 [0.867, 1.84] | 2.48 [2.34, 2.85] | 0.0% | 0.382 [0.275, 0.604] | 0.540 [0.382, 0.655] | 0.0609 | 6/6 | +/-75.4% | **no significant difference** |
| render/webgl2 | 3 | 48 | 1.13 [0.875, 1.27] | 1.91 [1.78, 2.27] | 0.0% | 0.361 [0.216, 0.463] | 0.417 [0.278, 0.488] | 0.0609 | 6/6 | +/-72.5% | **no significant difference** |
| render/webgl1 | 3 | 48 | 1.77 [1.51, 1.94] | 2.31 [2.21, 2.58] | 0.0% | 0.563 [0.404, 0.661] | 0.504 [0.388, 0.662] | 0.0609 | 6/6 | +/-42.3% | **no significant difference** |
| render/webgpu | 3 | 48 | 1.63 [1.27, 1.87] | 2.68 [2.44, 3.24] | 0.0% | 0.520 [0.267, 0.721] | 0.585 [0.392, 0.771] | 0.0609 | 6/6 | +/-103.5% | **no significant difference** |
| render/webgl2-layers | 3 | 48 | 1.31 [1.00, 1.60] | 2.16 [1.93, 2.77] | 2.1% | 0.416 [0.238, 0.600] | 0.470 [0.328, 0.570] | 0.0609 | 6/6 | +/-93.9% | **no significant difference** |
| render/webgpu-layers | 3 | 48 | 0.767 [0.602, 0.933] | 2.18 [1.81, 2.63] | 4.2% | 0.245 [0.148, 0.392] | 0.476 [0.277, 0.541] | 0.0609 | 6/6 | +/-100.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 45.98 | 1.00 | 0.00 | 0.196 | 0.00 | 0.177 | 1.60 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 36.54 | 1.00 | 0.00 | 0.0390 | 0.00 | 0.181 | 1.60 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 54.58 | 1.00 | 1.00 | 0.0320 | 0.225 | 0.177 | 1.73 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 80.58 | 1.00 | 1.00 | 0.0280 | 0.376 | 0.190 | 1.68 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 47.46 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0370 | 1.65 | 34.00 | 0.00 | 0.00 |
| render/webgl2-layers | 390.2 | 1.00 | 1.00 | 0.208 | 0.392 | 0.191 | 1.71 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 173.1 | 1.00 | 1.00 | 0.204 | 0.229 | 0.219 | 1.64 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 0.995, max 2.00); host CPU busy median 50.7% (max 56.7%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## workload="overlay", doc="3840x2160", layers=8, zoom=1

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 3 | 48 | 4.86 [4.61, 5.12] | 13.69 [9.31, 14.88] | 16.7% |  |  |  |  |  |  |
| render/canvas2d-split | 3 | 48 | 1.14 [1.00, 1.46] | 6.28 [2.54, 9.17] | 10.4% | 0.234 [0.175, 0.443] | 0.458 [0.180, 1.61] | 0.0609 | 5/6 | +/-94.3% | **no significant difference** |
| render/webgl2 | 3 | 48 | 0.939 [0.873, 1.13] | 1.59 [1.40, 1.61] | 0.0% | 0.193 [0.0944, 0.281] | 0.116 [0.0943, 0.290] | 0.0609 | 6/6 | +/-118.2% | **no significant difference** |
| render/webgl1 | 3 | 48 | 1.84 [0.934, 2.34] | 4.65 [3.28, 6.67] | 2.1% | 0.378 [0.0940, 0.651] | 0.340 [0.175, 1.06] | 0.0609 | 6/6 | +/-298.6% | **no significant difference** |
| render/webgpu | 3 | 48 | 1.37 [1.21, 1.64] | 3.22 [2.51, 3.56] | 0.0% | 0.283 [0.153, 0.481] | 0.235 [0.111, 0.639] | 0.0609 | 6/6 | +/-126.5% | **no significant difference** |
| render/webgl2-layers | 3 | 48 | 1.04 [0.868, 1.18] | 2.33 [2.03, 2.43] | 6.3% | 0.214 [0.0995, 0.377] | 0.170 [0.0815, 0.421] | 0.0609 | 6/6 | +/-159.0% | **no significant difference** |
| render/webgpu-layers | 3 | 48 | 0.905 [0.735, 1.01] | 1.56 [1.36, 2.13] | 2.1% | 0.186 [0.0632, 0.236] | 0.114 [0.0764, 0.312] | 0.0609 | 6/6 | +/-156.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 49.95 | 1.00 | 0.00 | 0.193 | 0.00 | 0.186 | 1.60 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 34.16 | 1.00 | 0.00 | 0.0370 | 0.00 | 0.179 | 1.59 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 52.17 | 0.00 | 0.00 | 0.00 | 0.00 | 0.192 | 1.73 | 25.00 | 1.00 | 52.14 |
| render/webgl1 | 91.24 | 1.00 | 1.00 | 0.0320 | 0.209 | 0.183 | 1.67 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 39.94 | 1.00 | 1.00 | 0.205 | 0.209 | 0.184 | 1.65 | 34.00 | 0.00 | 0.00 |
| render/webgl2-layers | 335.9 | 1.00 | 1.00 | 0.188 | 0.218 | 0.190 | 1.70 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 151.0 | 1.00 | 1.00 | 0.185 | 0.207 | 0.0220 | 1.64 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.19); host CPU busy median 49.3% (max 71.3%, includes the browser under test).
