# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 backend (stroke, overlay, pan, zoom, frame switch, open)

- Date: 2026-12-06T22:19:44.044Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.397 [0.382, 0.413] | 0.820 [0.775, 0.970] | 3.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.390 [0.370, 0.405] | 0.855 [0.810, 0.920] | 3.6% | 0.981 [0.916, 1.04] | 1.04 [0.846, 1.15] | 1.00 | 4/5 | +/-9.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 191.7 | 7.00 | 51.00 | 0.729 | 14.22 | 57.87 | 4.49 | 517.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 192.7 | 7.00 | 51.00 | 0.871 | 16.40 | 57.05 | 3.80 | 519.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.485 ms (min 0.445, max 0.760); host CPU busy median 46.8% (max 51.7%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=1080, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.190 [0.183, 0.195] | 0.335 [0.320, 0.350] | 0.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.170 [0.160, 0.180] | 0.295 [0.290, 0.305] | 1.1% | 0.895 [0.816, 0.974] | 0.881 [0.775, 0.983] | 0.371 | 4/5 | +/-13.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 177.7 | 0.00 | 0.00 | 0.00 | 0.00 | 13.57 | 2.79 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 193.0 | 0.00 | 0.00 | 0.00 | 0.00 | 12.35 | 2.81 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.445 ms (min 0.440, max 0.610); host CPU busy median 46.1% (max 65.1%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.200 [0.195, 0.210] | 0.385 [0.370, 0.410] | 1.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.180 [0.175, 0.190] | 0.325 [0.315, 0.345] | 1.7% | 0.900 [0.860, 0.949] | 0.844 [0.745, 0.957] | 0.361 | 5/5 | +/-7.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 179.8 | 0.00 | 0.00 | 0.00 | 0.00 | 15.80 | 2.88 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 188.8 | 0.00 | 0.00 | 0.00 | 0.00 | 12.77 | 2.89 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.445 ms (min 0.445, max 0.680); host CPU busy median 47.5% (max 52.2%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=1080, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.700 [0.677, 0.725] | 1.21 [1.16, 1.24] | 1.2% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.700 [0.680, 0.723] | 1.16 [1.12, 1.21] | 1.4% | 1.00 [0.966, 1.07] | 0.958 [0.910, 1.01] | 1.00 | 4/5 | +/-7.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 183.1 | 180.0 | 180.0 | 20.62 | 46.72 | 26.94 | 3.01 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 192.1 | 180.0 | 180.0 | 19.72 | 45.99 | 22.88 | 3.04 | 861.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.445 ms (min 0.445, max 0.545); host CPU busy median 40.8% (max 53.7%, includes the browser under test).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.480 [0.440, 0.525] | 1.12 [1.07, 1.20] | 2.6% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.410 [0.390, 0.435] | 0.855 [0.820, 0.925] | 2.8% | 0.854 [0.784, 0.961] | 0.766 [0.703, 0.823] | 0.361 | 5/5 | +/-15.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 193.5 | 7.00 | 51.00 | 0.706 | 14.42 | 100.5 | 3.19 | 505.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 200.5 | 7.00 | 51.00 | 0.748 | 13.97 | 77.48 | 3.28 | 507.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.745); host CPU busy median 46.5% (max 59.5%, includes the browser under test). Rounds over 1.25x the median calibration: 1.

## res=2160, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.215 [0.205, 0.225] | 0.435 [0.410, 0.475] | 2.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.190 [0.185, 0.195] | 0.395 [0.370, 0.450] | 3.0% | 0.884 [0.841, 0.950] | 0.909 [0.793, 1.10] | 0.321 | 4/5 | +/-9.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 191.0 | 0.00 | 0.00 | 0.00 | 0.00 | 21.29 | 2.80 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 204.9 | 0.00 | 0.00 | 0.00 | 0.00 | 14.77 | 2.83 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.445, max 1.94); host CPU busy median 39.2% (max 53.9%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.215 [0.205, 0.220] | 0.420 [0.395, 0.450] | 1.2% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.195 [0.190, 0.195] | 0.365 [0.350, 0.390] | 2.1% | 0.907 [0.886, 0.929] | 0.869 [0.805, 0.938] | 0.0913 | 5/5 | +/-3.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 193.5 | 0.00 | 0.00 | 0.00 | 0.00 | 19.71 | 2.88 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 206.1 | 0.00 | 0.00 | 0.00 | 0.00 | 14.01 | 2.91 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.470 ms (min 0.465, max 0.655); host CPU busy median 45.8% (max 56.2%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=2160, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.585 [0.575, 0.595] | 0.890 [0.850, 0.941] | 4.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.575 [0.570, 0.580] | 0.850 [0.825, 0.905] | 4.7% | 0.983 [0.950, 1.02] | 0.955 [0.827, 1.13] | 1.00 | 3/5 | +/-5.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 192.3 | 180.0 | 180.0 | 15.35 | 35.73 | 24.44 | 3.03 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 204.4 | 180.0 | 180.0 | 15.89 | 37.17 | 19.94 | 3.06 | 861.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.455, max 0.530); host CPU busy median 41.4% (max 45.1%, includes the browser under test).
