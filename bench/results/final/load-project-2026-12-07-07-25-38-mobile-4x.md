# Browser bench: load-project

L5 project save (serialize) and load (parse to first frame)

- Date: 2026-12-07T07:25:38.013Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x (setup at 1x), network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## op="load", doc="1080x4"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 10 | 1196.3 [1164.8, 1241.1] | 1262.4 [1218.7, 1262.9] | 0.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/final/index.js | 1 | 10 | 405.8 [401.6, 408.7] | 409.1 [407.8, 409.4] | 0.0% | 0.339 [0.335, 0.342] | 0.324 [0.324, 0.332] | 0.0244 | 5/5 | +/-1.5% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/project?lib=/bench/browser/builds/ca0823c/index.js | 608.7 | 80.00 | 143.0 | 12.14 | 42.98 | 1118.0 | 62.86 | 537.0 | 3.00 | 3627.8 |
| load/project?lib=/bench/browser/builds/final/index.js | 602.4 | 36.00 | 81.00 | 6.06 | 39.01 | 581.9 | 87.86 | 759.0 | 2.00 | 144.8 |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.00); host CPU busy median 11.3% (max 13.2%, includes the browser under test).

## op="load", doc="2160x1"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 10 | 923.8 [912.9, 937.4] | 941.2 [932.8, 943.8] | 0.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/final/index.js | 1 | 10 | 362.0 [360.8, 363.4] | 364.6 [362.7, 364.9] | 0.0% | 0.392 [0.389, 0.394] | 0.387 [0.384, 0.390] | 0.0244 | 5/5 | +/-0.9% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/project?lib=/bench/browser/builds/ca0823c/index.js | 592.6 | 80.00 | 141.0 | 12.16 | 45.22 | 577.6 | 37.76 | 439.0 | 3.00 | 2790.2 |
| load/project?lib=/bench/browser/builds/final/index.js | 588.7 | 36.00 | 87.00 | 6.03 | 40.96 | 328.3 | 38.85 | 573.0 | 2.00 | 156.1 |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.995 ms (min 0.995, max 1.17); host CPU busy median 11.4% (max 13.0%, includes the browser under test).
