# Browser bench: render-overlay

Render backends: overlay-only frame (ants or hover), pixels unchanged

- Date: 2026-12-06T20:32:23.569Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="overlay", doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 11 | 100 | 1.46 [1.38, 1.55] | 4.57 [2.68, 5.67] | 10.0% |  |  |  |  |  |  |
| render/canvas2d-split | 11 | 100 | 0.781 [0.727, 0.819] | 1.48 [1.43, 1.86] | 3.0% | 0.536 [0.427, 0.665] | 0.324 [0.242, 0.784] | 0.0171 | 10/10 | +/-37.3% | **faster** |
| render/webgl2 | 11 | 100 | 0.802 [0.747, 0.877] | 1.48 [1.17, 1.74] | 6.0% | 0.550 [0.439, 0.649] | 0.324 [0.238, 0.633] | 0.0145 | 10/10 | +/-32.2% | **faster** |
| render/webgl1 | 11 | 100 | 0.845 [0.767, 0.918] | 1.81 [1.57, 1.91] | 3.0% | 0.580 [0.499, 0.712] | 0.395 [0.204, 1.01] | 0.0364 | 9/10 | +/-28.9% | **faster** |
| render/webgpu | 11 | 100 | 0.792 [0.746, 0.860] | 1.50 [1.16, 1.63] | 8.0% | 0.543 [0.471, 0.613] | 0.328 [0.212, 0.559] | 0.0171 | 10/10 | +/-20.7% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 32.58 | 0.00 | 0.00 | 0.00 | 0.00 | 0.606 | 1.57 | 24.00 | 2.00 | 241.0 |
| render/canvas2d-split | 30.60 | 0.00 | 0.00 | 0.00 | 0.00 | 0.654 | 1.60 | 25.00 | 1.00 | 101.3 |
| render/webgl2 | 44.20 | 0.00 | 0.00 | 0.00 | 0.00 | 0.767 | 1.73 | 25.00 | 1.00 | 106.9 |
| render/webgl1 | 41.83 | 0.00 | 0.00 | 0.00 | 0.00 | 0.610 | 1.68 | 25.00 | 1.00 | 100.0 |
| render/webgpu | 172.0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.620 | 1.65 | 25.00 | 1.00 | 98.92 |

Machine load: calibration loop median 1.01 ms (min 0.995, max 1.03); host CPU busy median 34.9% (max 56.2%, includes the browser under test).

## workload="overlay", doc=256, zoom=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 6 | 100 | 2.03 [1.69, 2.27] | 3.86 [3.43, 4.38] | 2.0% |  |  |  |  |  |  |
| render/canvas2d-split | 6 | 100 | 1.44 [1.24, 1.61] | 3.03 [2.62, 3.52] | 3.0% | 0.709 [0.571, 0.980] | 0.785 [0.524, 0.969] | 0.312 | 9/10 | +/-47.1% | **no significant difference** |
| render/webgl2 | 6 | 100 | 1.34 [1.13, 1.57] | 2.95 [2.30, 3.53] | 3.0% | 0.659 [0.508, 0.975] | 0.764 [0.453, 0.998] | 0.312 | 9/10 | +/-59.4% | **no significant difference** |
| render/webgl1 | 6 | 100 | 1.33 [1.07, 1.64] | 2.65 [2.42, 3.57] | 1.0% | 0.655 [0.499, 0.863] | 0.687 [0.618, 0.896] | 0.312 | 10/10 | +/-48.0% | **no significant difference** |
| render/webgpu | 6 | 100 | 1.34 [0.997, 1.56] | 2.89 [2.20, 3.31] | 3.0% | 0.662 [0.431, 0.904] | 0.750 [0.429, 1.21] | 0.303 | 8/10 | +/-69.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 36.22 | 0.00 | 0.00 | 0.00 | 0.00 | 0.793 | 1.56 | 24.00 | 1.00 | 140.8 |
| render/canvas2d-split | 43.98 | 0.00 | 0.00 | 0.00 | 0.00 | 1.01 | 1.54 | 25.00 | 1.00 | 101.9 |
| render/webgl2 | 54.43 | 0.00 | 0.00 | 0.00 | 0.00 | 0.808 | 1.67 | 25.00 | 1.00 | 112.3 |
| render/webgl1 | 57.40 | 0.00 | 0.00 | 0.00 | 0.00 | 0.817 | 1.62 | 25.00 | 1.00 | 101.6 |
| render/webgpu | 192.4 | 0.00 | 0.00 | 0.00 | 0.00 | 0.825 | 1.59 | 25.00 | 1.00 | 102.2 |

Machine load: calibration loop median 1.19 ms (min 0.995, max 1.23); host CPU busy median 72.2% (max 84.6%, includes the browser under test).

## workload="overlay", doc=1024, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 4 | 100 | 2.65 [2.53, 2.73] | 4.18 [3.72, 5.34] | 7.0% |  |  |  |  |  |  |
| render/canvas2d-split | 4 | 100 | 0.846 [0.751, 0.900] | 1.46 [1.17, 1.57] | 6.0% | 0.319 [0.272, 0.373] | 0.350 [0.206, 0.441] | 0.00292 | 10/10 | +/-25.3% | **faster** |
| render/webgl2 | 4 | 100 | 0.777 [0.746, 0.847] | 1.51 [1.32, 1.90] | 10.0% | 0.293 [0.255, 0.337] | 0.360 [0.283, 0.360] | 0.00292 | 10/10 | +/-22.0% | **faster** |
| render/webgl1 | 4 | 100 | 0.752 [0.703, 0.824] | 2.63 [1.47, 2.85] | 9.0% | 0.283 [0.256, 0.339] | 0.630 [0.301, 0.630] | 0.0120 | 10/10 | +/-22.2% | **faster** |
| render/webgpu | 4 | 100 | 0.797 [0.703, 0.848] | 1.31 [1.15, 1.45] | 4.0% | 0.301 [0.260, 0.322] | 0.313 [0.198, 0.403] | 0.00292 | 10/10 | +/-16.6% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 50.10 | 0.00 | 0.00 | 0.00 | 0.00 | 0.606 | 1.55 | 24.00 | 1.00 | 112.5 |
| render/canvas2d-split | 52.35 | 0.00 | 0.00 | 0.00 | 0.00 | 0.182 | 1.52 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 57.92 | 0.00 | 0.00 | 0.00 | 0.00 | 0.264 | 1.66 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 54.65 | 0.00 | 0.00 | 0.00 | 0.00 | 0.425 | 1.61 | 25.00 | 1.00 | 60.14 |
| render/webgpu | 188.6 | 0.00 | 0.00 | 0.00 | 0.00 | 0.181 | 1.57 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.01); host CPU busy median 31.7% (max 56.9%, includes the browser under test).

## workload="overlay", doc=1024, zoom=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 8 | 100 | 1.30 [1.28, 1.35] | 1.71 [1.63, 1.75] | 2.0% |  |  |  |  |  |  |
| render/canvas2d-split | 8 | 100 | 0.875 [0.851, 0.906] | 1.38 [1.13, 1.48] | 9.0% | 0.672 [0.582, 0.745] | 0.808 [0.593, 0.982] | 0.0171 | 9/10 | +/-19.3% | **faster** |
| render/webgl2 | 8 | 100 | 0.926 [0.881, 0.954] | 1.43 [1.33, 1.53] | 3.0% | 0.710 [0.649, 0.813] | 0.835 [0.655, 0.938] | 0.0216 | 10/10 | +/-17.4% | **faster** |
| render/webgl1 | 8 | 100 | 0.901 [0.872, 0.939] | 1.58 [1.24, 1.70] | 7.0% | 0.692 [0.612, 0.797] | 0.924 [0.662, 0.997] | 0.0198 | 10/10 | +/-20.8% | **faster** |
| render/webgpu | 8 | 100 | 0.874 [0.849, 0.887] | 1.10 [1.05, 1.15] | 10.0% | 0.671 [0.583, 0.698] | 0.645 [0.580, 0.770] | 0.00292 | 10/10 | +/-13.8% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 48.03 | 0.00 | 0.00 | 0.00 | 0.00 | 0.442 | 1.58 | 24.00 | 1.00 | 110.7 |
| render/canvas2d-split | 48.05 | 0.00 | 0.00 | 0.00 | 0.00 | 0.585 | 1.56 | 25.00 | 1.00 | 76.43 |
| render/webgl2 | 56.66 | 0.00 | 0.00 | 0.00 | 0.00 | 0.444 | 1.68 | 25.00 | 1.00 | 80.80 |
| render/webgl1 | 55.50 | 0.00 | 0.00 | 0.00 | 0.00 | 0.580 | 1.63 | 25.00 | 1.00 | 79.34 |
| render/webgpu | 185.0 | 0.00 | 0.00 | 0.00 | 0.00 | 0.431 | 1.60 | 25.00 | 1.00 | 77.38 |

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.01); host CPU busy median 34.6% (max 47.7%, includes the browser under test).
