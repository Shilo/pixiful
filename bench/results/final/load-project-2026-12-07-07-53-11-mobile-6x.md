# Browser bench: load-project

L5 project save (serialize) and load (parse to first frame)

- Date: 2026-12-07T07:53:11.713Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x (setup at 1x), network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## op="load", doc="1080x4"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 10 | 2203.7 [2124.2, 2244.6] | 2249.6 [2222.8, 2252.2] | 10.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/final/index.js | 1 | 10 | 680.6 [649.8, 689.0] | 727.8 [683.7, 755.1] | 10.0% | 0.309 [0.302, 0.314] | 0.324 [0.304, 0.338] | 0.0244 | 5/5 | +/-2.8% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/project?lib=/bench/browser/builds/ca0823c/index.js | 613.8 | 80.00 | 143.0 | 27.72 | 99.50 | 2036.2 | 53.45 | 536.0 | 4.00 | 6464.8 |
| load/project?lib=/bench/browser/builds/final/index.js | 629.3 | 36.00 | 75.00 | 11.90 | 71.72 | 946.4 | 87.86 | 759.0 | 5.00 | 424.8 |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.59, max 1.61); host CPU busy median 34.8% (max 36.4%, includes the browser under test).

## op="load", doc="2160x1"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 10 | 1492.8 [1428.1, 1659.3] | 1717.1 [1596.4, 1720.5] | 10.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/final/index.js | 1 | 10 | 516.5 [500.8, 532.1] | 587.9 [521.4, 624.8] | 20.0% | 0.346 [0.304, 0.361] | 0.342 [0.310, 0.389] | 0.0244 | 5/5 | +/-13.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/project?lib=/bench/browser/builds/ca0823c/index.js | 597.0 | 80.00 | 141.0 | 24.21 | 78.61 | 971.0 | 43.87 | 469.0 | 4.00 | 4478.0 |
| load/project?lib=/bench/browser/builds/final/index.js | 599.9 | 36.00 | 82.00 | 12.88 | 76.08 | 542.5 | 38.90 | 573.0 | 3.00 | 311.3 |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.59, max 1.63); host CPU busy median 24.6% (max 34.9%, includes the browser under test).
