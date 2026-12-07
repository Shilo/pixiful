# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T08:15:16.026Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 1.62 [1.60, 1.66] | 4.02 [3.64, 4.41] | 4.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 1.62 [1.59, 1.64] | 4.20 [3.98, 4.63] | 5.7% | 0.997 [0.950, 1.02] | 1.04 [0.841, 1.22] | 1.00 | 3/7 | +/-5.6% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 1.83 [1.79, 1.97] | 4.81 [4.35, 5.23] | 5.2% | 1.13 [1.10, 1.20] | 1.20 [1.03, 1.36] | 0.158 | 0/7 | +/-6.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 403.6 | 1.00 | 50.00 | 0.204 | 51.03 | 274.5 | 4.45 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 397.0 | 1.00 | 50.00 | 0.216 | 46.67 | 243.1 | 4.57 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 424.8 | 1.00 | 49.00 | 0.205 | 50.21 | 289.5 | 4.69 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.80); host CPU busy median 20.8% (max 30.3%, includes the browser under test). Rounds over 1.25x the median calibration: 6.

## res=1080, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 0.980 [0.890, 1.00] | 2.68 [2.42, 2.86] | 5.9% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.890 [0.825, 0.975] | 2.21 [2.10, 2.44] | 5.4% | 0.908 [0.869, 0.960] | 0.826 [0.709, 1.00] | 0.733 | 7/7 | +/-7.3% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.950 [0.835, 0.990] | 2.66 [2.43, 3.05] | 5.5% | 0.969 [0.855, 1.03] | 0.993 [0.860, 1.29] | 1.00 | 4/7 | +/-14.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 389.9 | 0.00 | 0.00 | 0.00 | 0.00 | 99.07 | 3.03 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 375.8 | 0.00 | 0.00 | 0.00 | 0.00 | 83.02 | 3.08 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 407.0 | 0.00 | 0.00 | 0.00 | 0.00 | 88.75 | 3.15 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.13); host CPU busy median 21.0% (max 25.8%, includes the browser under test).

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 1.00 [0.985, 1.01] | 2.86 [2.64, 3.17] | 5.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.967 [0.848, 0.990] | 3.00 [2.81, 3.26] | 7.2% | 0.963 [0.840, 0.985] | 1.05 [0.867, 1.27] | 0.486 | 6/7 | +/-12.1% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.975 [0.895, 0.990] | 2.63 [2.41, 2.81] | 7.1% | 0.970 [0.895, 0.987] | 0.917 [0.804, 1.03] | 0.452 | 6/7 | +/-7.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 376.8 | 0.00 | 0.00 | 0.00 | 0.00 | 105.9 | 3.08 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 372.4 | 0.00 | 0.00 | 0.00 | 0.00 | 109.1 | 3.13 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 409.3 | 0.00 | 0.00 | 0.00 | 0.00 | 94.93 | 3.20 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.04); host CPU busy median 21.0% (max 29.4%, includes the browser under test).

## res=1080, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 3.01 [2.97, 3.04] | 5.55 [5.18, 5.91] | 4.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 3.02 [2.93, 3.05] | 7.36 [6.61, 7.71] | 7.3% | 1.00 [0.957, 1.05] | 1.33 [1.08, 1.53] | 1.00 | 4/7 | +/-6.9% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 2.89 [2.83, 3.00] | 5.55 [5.22, 5.96] | 6.0% | 0.958 [0.936, 1.02] | 1.00 [0.764, 1.27] | 1.00 | 5/7 | +/-6.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 391.1 | 180.0 | 180.0 | 66.27 | 209.4 | 134.4 | 3.23 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 389.5 | 180.0 | 180.0 | 66.66 | 231.8 | 125.7 | 3.28 | 861.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 419.7 | 180.0 | 180.0 | 67.04 | 207.1 | 120.6 | 3.35 | 861.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.04); host CPU busy median 23.0% (max 25.6%, includes the browser under test).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 2.00 [1.88, 2.04] | 4.63 [4.35, 4.86] | 3.4% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 1.81 [1.77, 1.83] | 3.80 [3.60, 4.03] | 3.5% | 0.905 [0.847, 0.970] | 0.820 [0.739, 0.914] | 0.300 | 6/7 | +/-10.2% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 2.03 [2.00, 2.17] | 4.42 [4.20, 4.68] | 3.3% | 1.01 [0.995, 1.09] | 0.954 [0.860, 1.05] | 1.00 | 2/7 | +/-6.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 553.2 | 1.00 | 49.00 | 0.213 | 52.22 | 407.4 | 3.39 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 521.4 | 1.00 | 50.00 | 0.215 | 50.35 | 346.5 | 3.55 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 652.0 | 1.00 | 48.00 | 0.213 | 54.29 | 365.4 | 3.62 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.02); host CPU busy median 20.1% (max 30.1%, includes the browser under test).

## res=2160, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 1.00 [0.980, 1.02] | 2.61 [2.38, 3.00] | 5.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.820 [0.810, 0.850] | 2.18 [2.01, 2.23] | 5.2% | 0.816 [0.797, 0.941] | 0.833 [0.593, 0.978] | 0.115 | 7/7 | +/-12.6% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.840 [0.815, 0.930] | 2.37 [2.19, 2.69] | 5.6% | 0.836 [0.806, 0.975] | 0.908 [0.680, 1.16] | 0.486 | 6/7 | +/-14.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 566.2 | 0.00 | 0.00 | 0.00 | 0.00 | 110.6 | 3.04 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 547.2 | 0.00 | 0.00 | 0.00 | 0.00 | 74.23 | 3.10 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 641.0 | 0.00 | 0.00 | 0.00 | 0.00 | 78.61 | 3.17 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 1.00 ms (min 0.990, max 1.21); host CPU busy median 24.2% (max 25.5%, includes the browser under test).

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 0.820 [0.805, 0.837] | 2.70 [2.43, 2.89] | 4.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.820 [0.810, 0.895] | 2.85 [2.65, 3.20] | 4.6% | 1.00 [0.840, 1.22] | 1.05 [0.910, 1.27] | 1.00 | 4/7 | +/-30.4% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 0.810 [0.797, 0.830] | 2.60 [2.41, 2.79] | 3.7% | 0.988 [0.837, 1.07] | 0.962 [0.743, 1.12] | 1.00 | 3/7 | +/-19.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 524.7 | 0.00 | 0.00 | 0.00 | 0.00 | 96.93 | 3.09 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 532.0 | 0.00 | 0.00 | 0.00 | 0.00 | 93.07 | 3.16 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 620.8 | 0.00 | 0.00 | 0.00 | 0.00 | 89.48 | 3.22 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.995 ms (min 0.995, max 1.00); host CPU busy median 16.0% (max 19.1%, includes the browser under test).

## res=2160, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1260 | 2.04 [2.02, 2.19] | 3.82 [3.63, 4.00] | 2.9% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 2.01 [2.00, 2.04] | 3.63 [3.46, 3.78] | 2.6% | 0.990 [0.761, 1.17] | 0.950 [0.897, 1.01] | 1.00 | 3/7 | +/-36.2% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 1 | 1260 | 1.86 [1.83, 2.00] | 3.86 [3.66, 4.05] | 3.7% | 0.914 [0.818, 1.06] | 1.01 [0.928, 1.10] | 1.00 | 5/7 | +/-20.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js | 524.6 | 180.0 | 180.0 | 41.81 | 136.9 | 105.3 | 3.25 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js | 512.7 | 180.0 | 180.0 | 41.45 | 141.4 | 87.29 | 3.31 | 861.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js | 633.8 | 180.0 | 180.0 | 44.13 | 135.6 | 92.90 | 3.37 | 861.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/final/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/final/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/final/index.js: webgpu.

Machine load: calibration loop median 0.995 ms (min 0.995, max 1.01); host CPU busy median 15.1% (max 18.0%, includes the browser under test).
