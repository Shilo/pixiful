# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-07T20:29:07.228Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="png", res=1080

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 21 | 125.1 [116.0, 133.4] | 145.0 [136.3, 150.1] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r2/index.js | 1 | 21 | 123.6 [113.5, 129.4] | 151.3 [135.0, 156.0] | 4.8% | 0.988 [0.886, 1.09] | 1.04 [0.899, 1.12] | 0.898 | 4/7 | +/-15.8% | **no significant difference** |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 1 | 21 | 128.9 [122.7, 131.5] | 156.4 [138.0, 160.2] | 0.0% | 1.03 [0.959, 1.13] | 1.08 [0.952, 1.19] | 0.613 | 2/7 | +/-12.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | 323.8 | 117.0 | 209.0 | 10.14 | 40.04 | 81.60 | 2.47 | 517.0 | 4.00 | 298.6 |
| load/open-image?lib=/bench/browser/builds/r2/index.js | 351.5 | 55.00 | 101.0 | 5.09 | 21.67 | 62.77 | 3.09 | 532.0 | 4.00 | 248.3 |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 339.1 | 55.00 | 102.0 | 5.32 | 23.00 | 67.70 | 3.14 | 532.0 | 4.00 | 260.0 |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r2/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.34 ms (min 0.965, max 1.60); host CPU busy median 45.6% (max 52.5%, includes the browser under test).

## format="png", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 21 | 391.9 [373.3, 403.1] | 411.9 [403.7, 412.1] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r2/index.js | 1 | 21 | 358.7 [349.0, 368.3] | 376.0 [373.9, 384.6] | 0.0% | 0.915 [0.870, 0.940] | 0.913 [0.909, 0.948] | 0.0173 | 7/7 | +/-5.7% | **faster** |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 1 | 21 | 365.7 [354.8, 369.5] | 388.0 [372.8, 389.1] | 0.0% | 0.933 [0.910, 0.939] | 0.942 [0.908, 0.948] | 0.0173 | 7/7 | +/-2.3% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | 644.4 | 108.0 | 193.0 | 9.30 | 34.03 | 281.2 | 2.60 | 517.0 | 3.00 | 701.7 |
| load/open-image?lib=/bench/browser/builds/r2/index.js | 726.6 | 54.00 | 123.0 | 5.59 | 39.24 | 202.2 | 3.50 | 577.0 | 3.00 | 428.1 |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 746.7 | 54.00 | 123.0 | 5.87 | 44.48 | 208.8 | 3.49 | 623.0 | 3.00 | 415.8 |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r2/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.23 ms (min 0.810, max 2.22); host CPU busy median 81.9% (max 93.2%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 5.

## format="gif", res=1080

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 21 | 61.76 [54.09, 64.89] | 74.57 [65.28, 74.73] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r2/index.js | 1 | 21 | 66.60 [65.32, 67.87] | 80.96 [71.49, 81.95] | 19.0% | 1.08 [1.02, 1.20] | 1.09 [0.957, 1.26] | 0.0858 | 1/7 | +/-11.8% | **no significant difference** |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 1 | 21 | 71.88 [64.25, 73.93] | 78.52 [73.93, 95.58] | 4.8% | 1.16 [0.996, 1.30] | 1.05 [0.989, 1.46] | 0.604 | 3/7 | +/-21.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | 326.4 | 117.0 | 211.0 | 9.63 | 32.65 | 47.22 | 2.49 | 517.0 | 2.00 | 117.6 |
| load/open-image?lib=/bench/browser/builds/r2/index.js | 376.9 | 63.00 | 115.0 | 5.38 | 21.52 | 48.52 | 3.17 | 532.0 | 3.00 | 158.6 |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 362.8 | 55.00 | 101.0 | 5.25 | 20.34 | 46.58 | 3.16 | 532.0 | 2.00 | 119.8 |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r2/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.32 ms (min 1.03, max 2.10); host CPU busy median 66.0% (max 73.8%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

## format="gif", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 21 | 185.6 [175.8, 205.7] | 217.9 [212.4, 220.5] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r2/index.js | 1 | 21 | 218.2 [215.3, 224.1] | 238.4 [225.7, 240.0] | 9.5% | 1.18 [1.13, 1.25] | 1.09 [1.03, 1.11] | 0.0173 | 0/7 | +/-7.4% | **slower** |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 1 | 21 | 225.1 [213.7, 235.3] | 250.3 [238.1, 252.7] | 0.0% | 1.21 [1.10, 1.30] | 1.15 [1.10, 1.16] | 0.0173 | 0/7 | +/-12.3% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | 721.5 | 117.0 | 208.0 | 9.92 | 37.02 | 168.5 | 2.59 | 517.0 | 3.00 | 454.8 |
| load/open-image?lib=/bench/browser/builds/r2/index.js | 828.6 | 55.00 | 115.0 | 5.64 | 35.20 | 156.2 | 3.42 | 531.0 | 3.00 | 354.9 |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 753.3 | 54.00 | 113.0 | 5.83 | 35.55 | 176.1 | 3.64 | 624.0 | 3.00 | 358.4 |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r2/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.38 ms (min 1.00, max 1.60); host CPU busy median 53.6% (max 59.5%, includes the browser under test).
