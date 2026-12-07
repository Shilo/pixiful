# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-07T14:07:54.665Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 112 | 132.3 [99.32, 169.3] | 261.7 [250.8, 262.5] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 8 | 112 | 79.97 [68.66, 101.5] | 153.9 [150.7, 163.1] | 0.0% | 0.604 [0.583, 0.662] | 0.588 [0.575, 0.628] | 0.00866 | 7/7 | +/-9.4% | **faster** |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js | 8 | 112 | 79.52 [71.41, 100.6] | 151.9 [150.4, 152.7] | 0.0% | 0.601 [0.583, 0.653] | 0.581 [0.576, 0.584] | 0.00866 | 7/7 | +/-8.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 566.2 | 48.00 | 80.00 | 3.38 | 11.11 | 2027.8 | 3.76 | 834.0 | 12.00 | 2005.5 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 393.3 | 16.00 | 16.00 | 1.59 | 4.87 | 897.3 | 3.37 | 804.0 | 0.00 | 0.00 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js | 404.7 | 16.00 | 16.00 | 1.56 | 4.94 | 912.1 | 3.51 | 804.0 | 0.00 | 0.00 |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 0.460 ms (min 0.440, max 0.495); host CPU busy median 24.2% (max 30.7%, includes the browser under test).

## res=2160, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 112 | 537.2 [407.1, 647.7] | 1086.7 [1003.2, 1122.3] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 8 | 112 | 296.1 [247.2, 310.5] | 599.9 [578.4, 618.3] | 0.0% | 0.551 [0.533, 0.567] | 0.552 [0.526, 0.572] | 0.00866 | 7/7 | +/-4.5% | **faster** |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js | 8 | 112 | 304.6 [286.6, 326.0] | 596.4 [584.6, 623.9] | 0.0% | 0.567 [0.554, 0.579] | 0.549 [0.530, 0.570] | 0.00866 | 7/7 | +/-3.3% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 1604.1 | 48.00 | 80.00 | 3.79 | 12.68 | 8482.2 | 2.99 | 834.0 | 15.00 | 8584.6 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js | 1066.5 | 16.00 | 16.00 | 1.64 | 5.14 | 3928.4 | 3.76 | 804.0 | 0.00 | 0.00 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js | 1057.0 | 16.00 | 16.00 | 1.60 | 5.10 | 4381.2 | 3.47 | 804.0 | 0.00 | 0.00 |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-layer-toggle?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 0.445 ms (min 0.445, max 0.490); host CPU busy median 21.3% (max 23.2%, includes the browser under test).
