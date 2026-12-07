# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-06T23:12:58.877Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 2.06 [1.88, 2.21] | 7.83 [6.93, 8.67] | 5.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 1.79 [1.65, 1.92] | 5.62 [5.08, 6.50] | 5.0% | 0.870 [0.730, 0.984] | 0.718 [0.604, 0.839] | 1.00 | 4/5 | +/-23.9% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 2.22 [2.02, 2.44] | 8.70 [7.52, 9.95] | 4.8% | 1.08 [0.893, 1.28] | 1.11 [0.969, 1.24] | 1.00 | 1/5 | +/-29.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 705.2 | 7.00 | 47.00 | 4.81 | 91.34 | 392.6 | 4.23 | 504.0 | 2.00 | 183.6 |
| ui/vp-backend?renderer=webgl2 | 636.7 | 7.00 | 42.00 | 4.66 | 97.18 | 357.2 | 4.42 | 504.0 | 1.00 | 61.88 |
| ui/vp-backend?renderer=webgpu | 760.2 | 7.00 | 48.00 | 5.89 | 118.2 | 506.3 | 4.31 | 504.0 | 2.00 | 117.3 |

Machine load: calibration loop median 1.02 ms (min 0.865, max 1.04); host CPU busy median 59.2% (max 96.0%, includes the browser under test).

## res=1080, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.822 [0.795, 0.930] | 3.67 [3.08, 4.41] | 7.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.838 [0.822, 0.947] | 2.37 [2.21, 2.89] | 4.8% | 1.02 [0.949, 1.18] | 0.646 [0.547, 0.930] | 1.00 | 3/5 | +/-17.0% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.822 [0.810, 0.843] | 2.99 [2.61, 3.69] | 8.2% | 1.00 [0.889, 1.21] | 0.814 [0.730, 1.05] | 1.00 | 2/5 | +/-24.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 570.0 | 0.00 | 0.00 | 0.00 | 0.00 | 100.9 | 2.84 | 499.0 | 2.00 | 113.3 |
| ui/vp-backend?renderer=webgl2 | 597.7 | 0.00 | 0.00 | 0.00 | 0.00 | 69.50 | 2.91 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 617.3 | 0.00 | 0.00 | 0.00 | 0.00 | 73.68 | 2.98 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 0.995, max 1.02); host CPU busy median 50.5% (max 53.4%, includes the browser under test).

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.825 [0.790, 0.895] | 5.21 [4.29, 5.96] | 9.6% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.840 [0.815, 0.918] | 4.38 [3.66, 5.74] | 9.8% | 1.02 [0.897, 1.19] | 0.842 [0.471, 1.02] | 1.00 | 3/5 | +/-22.7% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.820 [0.755, 0.852] | 5.93 [4.72, 8.33] | 10.3% | 0.994 [0.766, 1.12] | 1.14 [0.951, 1.78] | 1.00 | 3/5 | +/-31.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 611.9 | 0.00 | 0.00 | 0.00 | 0.00 | 101.6 | 2.91 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 736.7 | 0.00 | 0.00 | 0.00 | 0.00 | 89.04 | 2.99 | 501.0 | 3.00 | 229.6 |
| ui/vp-backend?renderer=webgpu | 932.4 | 0.00 | 0.00 | 0.00 | 0.00 | 108.9 | 3.07 | 501.0 | 2.00 | 113.6 |

Machine load: calibration loop median 1.17 ms (min 1.01, max 1.20); host CPU busy median 61.3% (max 64.4%, includes the browser under test).

## res=1080, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 3.96 [3.81, 4.08] | 15.37 [13.63, 17.52] | 8.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 3.66 [3.54, 3.83] | 16.14 [12.36, 20.57] | 11.4% | 0.923 [0.807, 1.09] | 1.05 [0.527, 2.23] | 1.00 | 3/5 | +/-23.8% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 4.04 [3.82, 4.13] | 14.83 [10.42, 17.96] | 8.8% | 1.02 [0.854, 1.15] | 0.965 [0.467, 1.74] | 1.00 | 2/5 | +/-23.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 803.5 | 180.0 | 180.0 | 115.2 | 382.9 | 207.5 | 3.06 | 859.0 | 1.00 | 52.57 |
| ui/vp-backend?renderer=webgl2 | 780.3 | 180.0 | 180.0 | 101.9 | 373.1 | 155.0 | 3.14 | 861.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 865.5 | 180.0 | 180.0 | 115.6 | 317.1 | 176.6 | 3.21 | 861.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.17 ms (min 1.03, max 1.32); host CPU busy median 76.9% (max 93.3%, includes the browser under test).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 2.02 [1.81, 2.26] | 17.86 [15.29, 20.97] | 9.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 1.78 [1.59, 1.91] | 20.76 [16.91, 26.71] | 12.6% | 0.880 [0.589, 1.18] | 1.16 [0.725, 2.53] | 1.00 | 3/5 | +/-64.4% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 2.24 [2.01, 2.56] | 32.66 [29.62, 35.88] | 12.0% | 1.11 [0.989, 1.29] | 1.83 [1.35, 2.57] | 1.00 | 0/5 | +/-20.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 870.7 | 7.00 | 48.00 | 2.21 | 107.0 | 754.2 | 3.31 | 505.0 | 3.00 | 273.4 |
| ui/vp-backend?renderer=webgl2 | 991.4 | 7.00 | 52.00 | 2.38 | 89.97 | 630.6 | 3.46 | 507.0 | 4.00 | 267.9 |
| ui/vp-backend?renderer=webgpu | 1074.7 | 7.00 | 45.00 | 3.77 | 149.3 | 1080.5 | 3.51 | 507.0 | 14.00 | 1201.9 |

Machine load: calibration loop median 1.03 ms (min 1.02, max 1.19); host CPU busy median 65.6% (max 87.9%, includes the browser under test).

## res=2160, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 1.04 [1.00, 1.10] | 6.97 [4.66, 9.37] | 7.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 1.05 [1.02, 1.13] | 3.03 [2.73, 3.65] | 5.0% | 1.01 [0.847, 1.26] | 0.435 [0.345, 0.738] | 1.00 | 2/5 | +/-32.5% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 1.07 [1.03, 1.19] | 4.50 [3.46, 5.56] | 6.6% | 1.03 [0.881, 1.31] | 0.645 [0.460, 0.859] | 1.00 | 2/5 | +/-32.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 840.4 | 0.00 | 0.00 | 0.00 | 0.00 | 151.3 | 2.85 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 1150.4 | 0.00 | 0.00 | 0.00 | 0.00 | 91.62 | 2.94 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 1152.9 | 0.00 | 0.00 | 0.00 | 0.00 | 104.2 | 3.01 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.20 ms (min 0.910, max 1.89); host CPU busy median 83.4% (max 88.6%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 1.23 [1.20, 1.33] | 3.24 [3.00, 3.39] | 1.9% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 1.03 [1.01, 1.09] | 2.70 [2.43, 2.89] | 3.6% | 0.837 [0.792, 1.00] | 0.833 [0.713, 0.968] | 0.962 | 4/5 | +/-18.1% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 1.21 [1.14, 1.23] | 2.31 [2.23, 2.46] | 1.3% | 0.984 [0.855, 1.01] | 0.714 [0.632, 0.908] | 1.00 | 4/5 | +/-12.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 1038.5 | 0.00 | 0.00 | 0.00 | 0.00 | 131.5 | 2.93 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 1083.5 | 0.00 | 0.00 | 0.00 | 0.00 | 103.5 | 3.02 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 1220.1 | 0.00 | 0.00 | 0.00 | 0.00 | 94.47 | 3.08 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.21 ms (min 1.02, max 1.43); host CPU busy median 89.3% (max 93.2%, includes the browser under test).

## res=2160, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 4.07 [3.90, 4.24] | 19.11 [15.52, 21.95] | 12.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 3.89 [3.73, 4.04] | 16.21 [14.28, 18.10] | 12.1% | 0.956 [0.808, 1.03] | 0.848 [0.548, 2.37] | 1.00 | 4/5 | +/-19.2% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 3.79 [3.64, 3.87] | 14.54 [13.54, 15.61] | 13.2% | 0.932 [0.787, 0.984] | 0.761 [0.539, 1.71] | 1.00 | 5/5 | +/-17.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 965.8 | 180.0 | 180.0 | 118.2 | 378.2 | 214.6 | 3.08 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 810.5 | 180.0 | 180.0 | 111.1 | 392.4 | 180.6 | 3.17 | 861.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 986.6 | 180.0 | 180.0 | 116.9 | 394.2 | 174.6 | 3.22 | 861.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.02 ms (min 1.01, max 2.22); host CPU busy median 76.9% (max 81.1%, includes the browser under test). Rounds over 1.25x the median calibration: 3.
