# Browser bench: render-reupload

Render backends: full re-upload (frame switch) + present

- Date: 2026-12-06T19:53:04.506Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="reupload", doc=1024, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 5 | 100 | 3.56 [3.42, 3.73] | 5.50 [5.06, 5.58] | 10.0% |  |  |  |  |  |  |
| render/canvas2d-split | 5 | 100 | 4.09 [3.94, 4.20] | 5.58 [4.88, 5.79] | 0.0% | 1.15 [0.954, 1.24] | 1.02 [0.948, 1.17] | 1.00 | 3/10 | +/-20.8% | **no significant difference** |
| render/webgl2 | 5 | 100 | 2.19 [2.11, 2.27] | 3.15 [2.89, 3.28] | 2.0% | 0.615 [0.532, 0.705] | 0.573 [0.477, 0.800] | 0.00350 | 10/10 | +/-22.3% | **faster** |
| render/webgl1 | 5 | 100 | 2.13 [2.06, 2.25] | 4.22 [2.86, 4.52] | 10.0% | 0.598 [0.522, 0.661] | 0.768 [0.464, 1.07] | 0.0198 | 9/10 | +/-18.4% | **faster** |
| render/webgpu | 5 | 100 | 5.08 [4.95, 5.22] | 5.86 [5.69, 6.15] | 1.0% | 1.43 [1.20, 1.53] | 1.07 [1.03, 1.46] | 0.0229 | 1/10 | +/-18.8% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 26.30 | 0.00 | 0.00 | 0.00 | 0.00 | 0.125 | 1.56 | 24.00 | 2.00 | 229.4 |
| render/canvas2d-split | 26.95 | 0.00 | 0.00 | 0.00 | 0.00 | 0.126 | 1.57 | 25.00 | 2.00 | 286.6 |
| render/webgl2 | 32.60 | 0.00 | 0.00 | 0.00 | 0.00 | 0.129 | 1.74 | 25.00 | 1.00 | 117.8 |
| render/webgl1 | 30.46 | 0.00 | 0.00 | 0.00 | 0.00 | 0.124 | 1.69 | 25.00 | 1.00 | 110.6 |
| render/webgpu | 198.0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0560 | 1.69 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.465); host CPU busy median 45.9% (max 64.5%, includes the browser under test).

## workload="reupload", doc=2048, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 2 | 100 | 9.83 [9.68, 10.21] | 12.72 [11.66, 13.04] | 1.0% |  |  |  |  |  |  |
| render/canvas2d-split | 2 | 100 | 11.68 [11.32, 11.87] | 14.12 [13.43, 16.58] | 3.0% | 1.19 [1.07, 1.28] | 1.11 [0.958, 1.47] | 0.0453 | 1/10 | +/-13.9% | **slower** |
| render/webgl2 | 2 | 100 | 6.19 [6.03, 6.42] | 14.61 [8.30, 14.99] | 10.0% | 0.630 [0.569, 0.703] | 1.15 [0.576, 1.38] | 0.0198 | 9/10 | +/-16.3% | **faster** |
| render/webgl1 | 2 | 100 | 6.33 [6.18, 6.61] | 11.19 [10.63, 12.04] | 0.0% | 0.644 [0.613, 0.858] | 0.880 [0.632, 0.937] | 0.0518 | 9/10 | +/-27.1% | **no significant difference** |
| render/webgpu | 2 | 100 | 9.56 [9.35, 9.88] | 12.97 [11.98, 13.58] | 11.0% | 0.972 [0.883, 1.05] | 1.02 [0.907, 1.09] | 1.00 | 4/10 | +/-13.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 54.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.133 | 1.53 | 24.00 | 2.00 | 260.1 |
| render/canvas2d-split | 65.56 | 0.00 | 0.00 | 0.00 | 0.00 | 0.126 | 1.53 | 25.00 | 2.00 | 317.5 |
| render/webgl2 | 58.58 | 0.00 | 0.00 | 0.00 | 0.00 | 0.144 | 1.70 | 25.00 | 1.00 | 125.0 |
| render/webgl1 | 59.62 | 0.00 | 0.00 | 0.00 | 0.00 | 0.128 | 1.64 | 25.00 | 1.00 | 130.2 |
| render/webgpu | 236.8 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0740 | 1.61 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.480 ms (min 0.435, max 0.920); host CPU busy median 61.2% (max 73.7%, includes the browser under test). Rounds over 1.25x the median calibration: 7, 8, 10.
