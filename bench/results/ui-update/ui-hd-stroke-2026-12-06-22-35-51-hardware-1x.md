# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-06T22:35:51.028Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.145 [0.145, 0.150] | 0.260 [0.250, 0.280] | 8.8% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1200 | 0.125 [0.125, 0.130] | 0.245 [0.235, 0.255] | 7.6% | 0.862 [0.833, 0.929] | 0.942 [0.857, 1.04] | 0.0893 | 5/5 | +/-8.0% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.145 [0.145, 0.150] | 0.270 [0.255, 0.295] | 9.1% | 1.00 [0.966, 1.04] | 1.04 [0.929, 1.20] | 1.00 | 1/5 | +/-5.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js | 226.0 | 5.00 | 39.00 | 0.586 | 11.65 | 80.87 | 3.37 | 511.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 183.8 | 15.00 | 59.00 | 1.24 | 14.72 | 152.0 | 4.15 | 501.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 195.5 | 1.00 | 37.00 | 0.0680 | 11.81 | 88.02 | 3.89 | 499.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.450, max 0.545); host CPU busy median 49.8% (max 58.5%, includes the browser under test).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.145 [0.145, 0.150] | 0.255 [0.240, 0.270] | 7.1% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1200 | 0.125 [0.125, 0.130] | 0.250 [0.230, 0.265] | 10.2% | 0.862 [0.833, 0.897] | 0.979 [0.909, 1.08] | 0.0893 | 5/5 | +/-5.4% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.145 [0.145, 0.145] | 0.265 [0.245, 0.285] | 9.6% | 1.00 [0.933, 1.04] | 1.04 [0.909, 1.19] | 1.00 | 2/5 | +/-7.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js | 354.0 | 4.00 | 28.00 | 0.559 | 14.01 | 96.06 | 4.04 | 638.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 541.5 | 14.00 | 46.00 | 1.33 | 17.95 | 186.2 | 4.22 | 628.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 330.1 | 0.00 | 26.00 | 0.00 | 13.96 | 93.90 | 3.98 | 626.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.490); host CPU busy median 43.8% (max 47.8%, includes the browser under test).

## res=2160, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.160 [0.160, 0.165] | 0.290 [0.275, 0.305] | 8.5% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1200 | 0.135 [0.135, 0.135] | 0.245 [0.225, 0.255] | 8.2% | 0.844 [0.794, 0.900] | 0.845 [0.761, 0.911] | 0.0893 | 5/5 | +/-9.4% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.155 [0.155, 0.158] | 0.265 [0.250, 0.270] | 8.9% | 0.969 [0.938, 1.00] | 0.913 [0.790, 0.982] | 1.00 | 3/5 | +/-4.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js | 212.7 | 5.00 | 39.00 | 0.557 | 11.64 | 124.4 | 3.67 | 505.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 286.0 | 15.00 | 57.00 | 1.13 | 13.30 | 232.2 | 4.10 | 486.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 210.4 | 1.00 | 37.00 | 0.0520 | 10.50 | 117.7 | 3.29 | 499.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.440, max 0.575); host CPU busy median 42.9% (max 54.5%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.190 [0.185, 0.190] | 0.360 [0.350, 0.390] | 11.5% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1200 | 0.160 [0.160, 0.165] | 0.330 [0.315, 0.350] | 12.6% | 0.842 [0.825, 0.889] | 0.917 [0.865, 0.958] | 0.297 | 5/5 | +/-5.5% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.185 [0.185, 0.190] | 0.345 [0.335, 0.360] | 11.7% | 0.974 [0.951, 1.00] | 0.958 [0.886, 1.00] | 1.00 | 3/5 | +/-3.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js | 687.3 | 4.00 | 33.00 | 0.783 | 18.53 | 157.5 | 3.67 | 638.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1736.4 | 14.00 | 53.00 | 1.77 | 23.28 | 304.6 | 3.23 | 616.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 732.8 | 0.00 | 29.00 | 0.00 | 18.03 | 152.3 | 4.16 | 626.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.485 ms (min 0.450, max 0.705); host CPU busy median 51.6% (max 56.9%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 4.
