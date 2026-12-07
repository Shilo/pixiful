# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-07T09:35:45.233Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, frames=4, layers=1, sample="shown", gap=0

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js (baseline) | 8 | 96 | 16.41 [15.84, 17.02] | 24.50 [23.31, 25.20] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 8 | 96 | 16.78 [16.44, 17.15] | 24.62 [23.60, 27.30] | 0.0% | 1.02 [0.991, 1.06] | 1.00 [0.960, 1.08] | 1.00 | 2/6 | +/-4.6% | **no significant difference** |
| ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js | 8 | 96 | 16.74 [15.95, 17.14] | 23.47 [22.92, 24.46] | 0.0% | 1.02 [0.996, 1.05] | 0.958 [0.929, 1.05] | 1.00 | 2/6 | +/-3.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 196.6 | 22.00 | 23.00 | 1.60 | 1.66 | 64.27 | 2.92 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 196.2 | 22.00 | 23.00 | 1.56 | 1.64 | 66.15 | 2.92 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js | 190.8 | 22.00 | 23.00 | 1.60 | 1.61 | 62.40 | 2.92 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js: webgl2.

Machine load: calibration loop median 0.470 ms (min 0.450, max 0.545); host CPU busy median 22.9% (max 24.2%, includes the browser under test).

## res=1080, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js (baseline) | 8 | 96 | 10.13 [8.16, 11.20] | 16.55 [14.67, 17.66] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 8 | 96 | 10.24 [8.71, 11.46] | 17.19 [15.22, 17.89] | 0.0% | 1.01 [0.876, 1.18] | 1.04 [0.987, 1.11] | 1.00 | 3/6 | +/-23.5% | **no significant difference** |
| ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js | 8 | 96 | 9.74 [8.29, 10.92] | 17.11 [15.12, 17.88] | 0.0% | 0.961 [0.873, 1.10] | 1.03 [0.829, 1.13] | 1.00 | 4/6 | +/-18.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 254.6 | 20.00 | 20.00 | 1.40 | 1.38 | 160.3 | 3.30 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 202.2 | 20.00 | 20.00 | 1.63 | 1.53 | 167.1 | 2.95 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js | 193.2 | 20.00 | 20.00 | 1.41 | 1.34 | 162.2 | 2.97 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js: webgl2.

Machine load: calibration loop median 0.450 ms (min 0.440, max 0.835); host CPU busy median 37.8% (max 55.6%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 5.

## res=2160, frames=4, layers=1, sample="shown", gap=0

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js (baseline) | 8 | 96 | 50.22 [49.94, 50.77] | 67.26 [57.74, 87.45] | 13.5% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 8 | 96 | 51.01 [50.55, 53.04] | 99.10 [82.18, 114.2] | 9.4% | 1.02 [0.999, 1.30] | 1.47 [0.943, 1.77] | 1.00 | 1/6 | +/-20.9% | **no significant difference** |
| ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js | 8 | 96 | 50.35 [50.07, 50.79] | 69.78 [55.17, 77.26] | 9.4% | 1.00 [0.994, 1.01] | 1.04 [0.767, 1.31] | 1.00 | 4/6 | +/-1.0% | **equivalent** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 341.2 | 20.00 | 20.00 | 1.69 | 1.68 | 540.5 | 2.95 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 365.7 | 20.00 | 20.00 | 1.69 | 1.76 | 546.5 | 3.14 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js | 319.8 | 20.00 | 20.00 | 1.69 | 1.51 | 551.7 | 2.96 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js: webgl2.

Machine load: calibration loop median 0.645 ms (min 0.445, max 0.955); host CPU busy median 48.4% (max 54.4%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=2160, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js (baseline) | 8 | 96 | 11.34 [9.28, 12.57] | 19.83 [17.98, 20.63] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 8 | 96 | 10.53 [9.26, 12.26] | 18.91 [16.93, 21.74] | 0.0% | 0.929 [0.865, 1.21] | 0.954 [0.886, 1.10] | 1.00 | 4/6 | +/-27.2% | **no significant difference** |
| ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js | 8 | 96 | 11.87 [8.97, 13.65] | 20.22 [18.47, 21.64] | 0.0% | 1.05 [0.812, 1.30] | 1.02 [0.949, 1.12] | 1.00 | 3/6 | +/-39.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 351.0 | 20.00 | 20.00 | 1.41 | 1.27 | 782.9 | 3.13 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 336.2 | 20.00 | 20.00 | 1.63 | 1.65 | 737.8 | 3.11 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js | 348.0 | 20.00 | 20.00 | 1.43 | 1.31 | 677.4 | 3.12 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/mem2/index.js: webgl2.

Machine load: calibration loop median 0.445 ms (min 0.440, max 0.500); host CPU busy median 36.2% (max 50.6%, includes the browser under test).
