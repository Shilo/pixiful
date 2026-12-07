# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-06T22:55:58.279Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.605 [0.600, 0.610] | 1.67 [1.44, 2.05] | 7.8% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.625 [0.623, 0.630] | 1.43 [1.24, 1.53] | 14.8% | 1.03 [1.02, 1.24] | 0.858 [0.433, 1.13] | 0.0626 | 0/5 | +/-15.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js | 474.8 | 5.00 | 37.00 | 2.61 | 53.06 | 369.1 | 3.30 | 511.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 382.9 | 1.00 | 34.00 | 0.213 | 64.00 | 376.5 | 3.79 | 499.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.17); host CPU busy median 30.1% (max 43.4%, includes the browser under test).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.640 [0.635, 0.670] | 3.60 [3.00, 4.28] | 8.9% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.635 [0.625, 0.650] | 3.38 [2.62, 3.89] | 8.0% | 0.992 [0.671, 1.19] | 0.937 [0.644, 1.38] | 1.00 | 2/5 | +/-51.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js | 1119.9 | 4.00 | 28.00 | 3.18 | 98.79 | 549.3 | 3.36 | 638.0 | 2.00 | 111.9 |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 1019.6 | 0.00 | 25.00 | 0.00 | 96.08 | 572.5 | 3.43 | 626.0 | 1.00 | 51.32 |

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.21); host CPU busy median 47.8% (max 52.8%, includes the browser under test).

## res=2160, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.745 [0.680, 0.795] | 4.04 [3.64, 4.45] | 10.0% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.707 [0.650, 0.800] | 3.91 [3.33, 4.23] | 8.8% | 0.950 [0.794, 1.24] | 0.968 [0.784, 1.17] | 1.00 | 3/5 | +/-37.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js | 711.0 | 5.00 | 40.00 | 1.19 | 72.66 | 742.6 | 4.60 | 505.0 | 3.00 | 213.5 |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 672.8 | 1.00 | 40.00 | 0.598 | 68.62 | 716.3 | 4.57 | 499.0 | 2.00 | 125.7 |

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.20); host CPU busy median 52.1% (max 57.9%, includes the browser under test).

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.760 [0.645, 0.780] | 1.26 [1.22, 1.42] | 9.5% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.765 [0.640, 0.785] | 1.42 [1.24, 1.51] | 7.9% | 1.01 [0.769, 1.26] | 1.14 [0.818, 1.51] | 1.00 | 2/5 | +/-42.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/integ/index.js | 2309.3 | 4.00 | 30.00 | 2.74 | 80.71 | 588.8 | 3.81 | 632.0 | 1.00 | 69.88 |
| ui/hd-stroke?lib=/bench/browser/builds/ui-c/index.js | 2385.2 | 0.00 | 26.00 | 0.00 | 67.18 | 572.7 | 3.76 | 626.0 | 1.00 | 68.49 |

Machine load: calibration loop median 1.04 ms (min 1.01, max 1.19); host CPU busy median 50.8% (max 85.3%, includes the browser under test).
