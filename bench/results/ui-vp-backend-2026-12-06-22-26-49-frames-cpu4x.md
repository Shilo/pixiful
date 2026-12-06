# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 backend (stroke, overlay, pan, zoom, frame switch, open)

- Date: 2026-12-06T22:26:49.695Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 1.64 [1.61, 1.79] | 4.21 [3.88, 4.49] | 3.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 1.62 [1.59, 1.69] | 4.79 [4.22, 5.50] | 5.7% | 0.986 [0.819, 1.10] | 1.14 [0.875, 1.70] | 1.00 | 3/5 | +/-23.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 600.9 | 7.00 | 50.00 | 3.06 | 58.00 | 237.1 | 4.41 | 517.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 503.4 | 7.00 | 45.00 | 4.16 | 71.06 | 260.7 | 4.69 | 519.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.21); host CPU busy median 49.1% (max 50.7%, includes the browser under test).

## res=1080, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.815 [0.787, 0.980] | 1.66 [1.60, 1.84] | 2.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.790 [0.675, 0.803] | 1.62 [1.44, 1.77] | 4.3% | 0.969 [0.811, 0.988] | 0.979 [0.778, 1.07] | 1.00 | 4/5 | +/-15.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 535.0 | 0.00 | 0.00 | 0.00 | 0.00 | 66.76 | 2.79 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 639.5 | 0.00 | 0.00 | 0.00 | 0.00 | 57.29 | 2.88 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.03 ms (min 1.00, max 1.21); host CPU busy median 47.0% (max 58.3%, includes the browser under test).

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.740 [0.655, 0.810] | 3.28 [2.49, 4.42] | 7.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.655 [0.635, 0.735] | 2.46 [2.23, 3.42] | 9.0% | 0.885 [0.811, 1.00] | 0.750 [0.508, 1.02] | 1.00 | 4/5 | +/-16.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 519.0 | 0.00 | 0.00 | 0.00 | 0.00 | 84.49 | 2.87 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 618.8 | 0.00 | 0.00 | 0.00 | 0.00 | 73.21 | 2.95 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 0.995, max 1.17); host CPU busy median 53.7% (max 58.0%, includes the browser under test).

## res=1080, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 2.83 [2.80, 3.00] | 8.67 [7.65, 10.07] | 7.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 2.84 [2.81, 3.00] | 8.43 [7.64, 9.66] | 7.8% | 1.00 [0.875, 1.15] | 0.972 [0.803, 1.25] | 1.00 | 2/5 | +/-21.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 522.5 | 180.0 | 180.0 | 79.73 | 232.4 | 121.9 | 3.02 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 560.2 | 180.0 | 180.0 | 94.78 | 236.9 | 134.5 | 3.10 | 861.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.20); host CPU busy median 45.6% (max 48.2%, includes the browser under test).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 2.03 [1.94, 2.20] | 7.62 [7.12, 8.16] | 6.4% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 1.83 [1.79, 1.95] | 6.77 [6.02, 7.32] | 6.4% | 0.900 [0.811, 0.985] | 0.889 [0.811, 0.951] | 1.00 | 4/5 | +/-14.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 715.7 | 7.00 | 49.00 | 3.71 | 84.40 | 457.8 | 4.76 | 511.0 | 3.00 | 170.9 |
| ui/vp-backend?renderer=webgl2 | 659.2 | 7.00 | 53.00 | 3.98 | 99.58 | 432.3 | 3.53 | 513.0 | 3.00 | 186.1 |

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.01); host CPU busy median 46.9% (max 52.8%, includes the browser under test).

## res=2160, op="overlay"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.805 [0.762, 0.820] | 2.15 [2.04, 2.42] | 3.9% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.795 [0.777, 0.805] | 2.04 [1.80, 2.26] | 5.6% | 0.988 [0.918, 1.15] | 0.950 [0.769, 1.06] | 1.00 | 3/5 | +/-17.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 673.1 | 0.00 | 0.00 | 0.00 | 0.00 | 89.69 | 2.80 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 657.7 | 0.00 | 0.00 | 0.00 | 0.00 | 63.29 | 2.84 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 0.995, max 1.01); host CPU busy median 37.7% (max 42.8%, includes the browser under test).

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.805 [0.710, 0.840] | 2.44 [2.24, 2.79] | 3.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.795 [0.775, 0.805] | 1.91 [1.80, 2.08] | 3.2% | 0.988 [0.831, 1.25] | 0.781 [0.711, 0.948] | 1.00 | 2/5 | +/-34.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 679.6 | 0.00 | 0.00 | 0.00 | 0.00 | 91.54 | 2.88 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 634.0 | 0.00 | 0.00 | 0.00 | 0.00 | 65.94 | 2.98 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 0.995, max 1.83); host CPU busy median 40.5% (max 51.6%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

## res=2160, op="zoom"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 3.24 [3.14, 3.42] | 7.00 [6.67, 7.43] | 3.1% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 3.05 [3.00, 3.21] | 8.44 [7.39, 10.17] | 6.4% | 0.941 [0.883, 0.990] | 1.21 [0.740, 1.94] | 1.00 | 5/5 | +/-8.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 659.5 | 180.0 | 180.0 | 80.83 | 231.9 | 143.7 | 3.04 | 859.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 631.0 | 180.0 | 180.0 | 86.91 | 233.9 | 119.2 | 3.12 | 861.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.25); host CPU busy median 41.4% (max 52.9%, includes the browser under test).
