# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-07T07:17:42.196Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, frames=4, layers=1, sample="shown", gap=0

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 4 | 40 | 69.03 [66.33, 78.29] | 88.53 [84.24, 100.6] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 4 | 40 | 48.94 [47.41, 50.30] | 57.59 [55.22, 65.74] | 25.0% | 0.709 [0.652, 0.731] | 0.650 [0.590, 0.688] | 0.0487 | 5/5 | +/-8.5% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 607.1 | 96.00 | 144.0 | 18.43 | 63.83 | 449.9 | 2.92 | 526.0 | 8.00 | 564.3 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 522.7 | 10.00 | 10.00 | 2.04 | 2.31 | 221.2 | 3.05 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.995 ms (min 0.995, max 1.01); host CPU busy median 13.1% (max 13.7%, includes the browser under test).

## res=1080, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 4 | 40 | 82.40 [78.45, 88.14] | 107.5 [96.91, 114.2] | 10.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 4 | 40 | 17.59 [16.17, 19.81] | 24.64 [22.53, 26.20] | 0.0% | 0.213 [0.192, 0.242] | 0.229 [0.215, 0.268] | 0.0487 | 5/5 | +/-17.8% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 600.9 | 96.00 | 144.0 | 19.41 | 66.78 | 473.9 | 2.81 | 526.0 | 8.00 | 565.8 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 544.2 | 10.00 | 10.00 | 2.19 | 2.12 | 345.6 | 3.32 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.995 ms (min 0.995, max 1.00); host CPU busy median 11.4% (max 13.2%, includes the browser under test).

## res=2160, frames=4, layers=1, sample="shown", gap=0

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 4 | 40 | 237.8 [201.5, 268.2] | 278.6 [273.6, 290.9] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 4 | 40 | 161.0 [154.9, 164.7] | 182.9 [171.8, 191.0] | 2.5% | 0.677 [0.648, 0.690] | 0.656 [0.617, 0.672] | 0.0487 | 5/5 | +/-4.6% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 1240.4 | 96.00 | 144.0 | 18.01 | 62.62 | 1768.1 | 2.70 | 526.0 | 8.00 | 1900.2 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 1014.2 | 10.00 | 10.00 | 2.23 | 2.60 | 1024.6 | 3.13 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.995 ms (min 0.990, max 1.22); host CPU busy median 11.7% (max 15.7%, includes the browser under test).

## res=2160, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 4 | 40 | 216.1 [211.7, 271.3] | 290.5 [281.0, 301.2] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 4 | 40 | 21.60 [19.81, 24.57] | 178.8 [30.44, 192.2] | 12.5% | 0.100 [0.0853, 0.112] | 0.616 [0.124, 0.679] | 0.0487 | 5/5 | +/-21.6% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 1253.4 | 96.00 | 144.0 | 17.27 | 63.28 | 1778.1 | 2.73 | 526.0 | 8.00 | 1870.1 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 1016.2 | 10.00 | 10.00 | 1.90 | 2.82 | 1348.0 | 3.20 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.18); host CPU busy median 10.1% (max 10.3%, includes the browser under test).
