# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-06T23:01:17.585Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.340 [0.330, 0.350] | 0.631 [0.570, 0.720] | 3.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.340 [0.335, 0.345] | 0.620 [0.575, 0.675] | 2.0% | 1.00 [0.957, 1.03] | 0.984 [0.869, 1.12] | 1.00 | 2/5 | +/-5.4% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.440 [0.415, 0.460] | 0.850 [0.801, 0.885] | 1.3% | 1.29 [1.23, 1.37] | 1.35 [1.15, 1.53] | 0.191 | 0/5 | +/-8.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 175.1 | 7.00 | 52.00 | 0.596 | 9.97 | 48.50 | 4.46 | 504.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 208.7 | 7.00 | 52.00 | 0.588 | 10.10 | 50.77 | 4.53 | 506.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 218.9 | 7.00 | 52.00 | 0.734 | 12.10 | 66.22 | 4.67 | 506.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.445, max 0.550); host CPU busy median 45.0% (max 51.1%, includes the browser under test).

## res=1080, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.190 [0.165, 0.205] | 0.325 [0.315, 0.330] | 0.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.165 [0.160, 0.175] | 0.270 [0.265, 0.280] | 0.9% | 0.868 [0.825, 0.895] | 0.832 [0.804, 0.875] | 0.191 | 5/5 | +/-6.0% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.175 [0.170, 0.180] | 0.295 [0.290, 0.300] | 1.0% | 0.921 [0.872, 0.949] | 0.908 [0.875, 0.924] | 0.947 | 5/5 | +/-6.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 177.7 | 0.00 | 0.00 | 0.00 | 0.00 | 14.93 | 2.89 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 181.0 | 0.00 | 0.00 | 0.00 | 0.00 | 11.77 | 2.91 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 196.4 | 0.00 | 0.00 | 0.00 | 0.00 | 12.66 | 2.98 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.450, max 0.865); host CPU busy median 37.3% (max 46.5%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.200 [0.190, 0.205] | 0.360 [0.350, 0.380] | 1.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.185 [0.185, 0.190] | 0.355 [0.330, 0.415] | 3.7% | 0.925 [0.881, 1.06] | 0.985 [0.873, 1.31] | 1.00 | 3/5 | +/-14.3% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.185 [0.180, 0.190] | 0.325 [0.310, 0.335] | 1.4% | 0.925 [0.878, 1.00] | 0.902 [0.646, 1.11] | 1.00 | 4/5 | +/-9.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 182.3 | 0.00 | 0.00 | 0.00 | 0.00 | 16.79 | 2.97 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 186.8 | 0.00 | 0.00 | 0.00 | 0.00 | 13.99 | 2.98 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 262.2 | 0.00 | 0.00 | 0.00 | 0.00 | 13.72 | 3.05 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.445 ms (min 0.440, max 0.725); host CPU busy median 38.0% (max 44.2%, includes the browser under test). Rounds over 1.25x the median calibration: 2.

## res=1080, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.785 [0.745, 0.825] | 1.93 [1.87, 2.02] | 2.1% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.700 [0.675, 0.727] | 1.34 [1.29, 1.40] | 3.6% | 0.892 [0.603, 1.21] | 0.696 [0.550, 1.04] | 1.00 | 3/5 | +/-64.9% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.645 [0.625, 0.685] | 1.26 [1.21, 1.34] | 2.7% | 0.822 [0.529, 1.32] | 0.655 [0.541, 1.32] | 1.00 | 4/5 | +/-92.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 186.8 | 180.0 | 180.0 | 16.49 | 43.57 | 25.00 | 3.11 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 189.0 | 180.0 | 180.0 | 17.67 | 45.87 | 23.87 | 3.14 | 861.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 204.9 | 180.0 | 180.0 | 15.76 | 41.95 | 22.65 | 3.20 | 861.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.450, max 0.730); host CPU busy median 47.9% (max 94.6%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.418 [0.390, 0.450] | 0.945 [0.895, 0.975] | 1.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.375 [0.370, 0.390] | 0.731 [0.681, 0.796] | 1.7% | 0.898 [0.813, 1.00] | 0.773 [0.684, 0.964] | 0.653 | 4/5 | +/-15.9% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.545 [0.475, 0.590] | 1.56 [1.49, 1.61] | 1.8% | 1.31 [1.14, 1.43] | 1.65 [1.49, 1.88] | 0.192 | 0/5 | +/-17.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 191.3 | 7.00 | 52.00 | 0.699 | 12.10 | 90.29 | 3.31 | 505.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 208.5 | 7.00 | 53.00 | 0.692 | 12.72 | 77.48 | 3.40 | 507.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 287.6 | 7.00 | 52.00 | 0.696 | 12.83 | 120.1 | 3.50 | 507.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.485); host CPU busy median 41.2% (max 45.4%, includes the browser under test).

## res=2160, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.215 [0.210, 0.220] | 0.450 [0.411, 0.515] | 3.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.190 [0.185, 0.190] | 0.315 [0.310, 0.325] | 0.9% | 0.884 [0.822, 0.905] | 0.700 [0.220, 0.851] | 0.191 | 5/5 | +/-7.1% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.195 [0.195, 0.200] | 0.335 [0.325, 0.340] | 1.0% | 0.907 [0.886, 0.953] | 0.744 [0.237, 0.862] | 1.00 | 4/5 | +/-5.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 212.8 | 0.00 | 0.00 | 0.00 | 0.00 | 21.24 | 2.91 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 225.6 | 0.00 | 0.00 | 0.00 | 0.00 | 13.86 | 2.92 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 339.9 | 0.00 | 0.00 | 0.00 | 0.00 | 15.96 | 2.99 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.480 ms (min 0.455, max 0.790); host CPU busy median 65.1% (max 76.9%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 5.

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.220 [0.205, 0.225] | 0.405 [0.385, 0.420] | 1.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.195 [0.190, 0.200] | 0.340 [0.335, 0.355] | 0.4% | 0.886 [0.837, 0.977] | 0.840 [0.777, 0.947] | 1.00 | 4/5 | +/-11.7% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.195 [0.192, 0.200] | 0.340 [0.330, 0.345] | 1.1% | 0.886 [0.864, 0.930] | 0.840 [0.767, 0.933] | 0.191 | 5/5 | +/-5.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 223.8 | 0.00 | 0.00 | 0.00 | 0.00 | 20.50 | 2.98 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 222.0 | 0.00 | 0.00 | 0.00 | 0.00 | 14.84 | 3.01 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 311.0 | 0.00 | 0.00 | 0.00 | 0.00 | 15.14 | 3.07 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.455, max 0.915); host CPU busy median 52.4% (max 88.9%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 2.

## res=2160, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.925 [0.910, 0.940] | 1.41 [1.34, 1.52] | 4.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.795 [0.770, 0.815] | 1.18 [1.13, 1.22] | 1.0% | 0.859 [0.808, 0.969] | 0.833 [0.764, 0.910] | 1.00 | 4/5 | +/-13.8% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.840 [0.820, 0.860] | 1.27 [1.19, 1.35] | 2.8% | 0.908 [0.834, 1.03] | 0.901 [0.678, 1.20] | 1.00 | 3/5 | +/-15.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 232.9 | 180.0 | 180.0 | 23.49 | 64.64 | 40.80 | 3.13 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 236.0 | 180.0 | 180.0 | 19.10 | 50.87 | 26.02 | 3.22 | 861.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 344.4 | 180.0 | 180.0 | 18.79 | 50.53 | 26.13 | 3.29 | 861.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.475 ms (min 0.445, max 0.625); host CPU busy median 55.0% (max 69.8%, includes the browser under test). Rounds over 1.25x the median calibration: 5.
