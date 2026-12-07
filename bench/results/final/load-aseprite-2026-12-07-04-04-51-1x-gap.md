# Browser bench: load-aseprite

L6 Aseprite open and save, 1920x1080 x 4 layers

- Date: 2026-12-07T04:04:51.855Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## op="save", res=1080, layers=4, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 15 | 507.1 [502.5, 510.3] | 524.1 [513.5, 525.5] | 0.0% |  |  |  |  |  |  |
| load/aseprite?lib=/bench/browser/builds/final/index.js | 1 | 15 | 21.13 [20.45, 24.14] | 26.55 [23.02, 27.41] | 0.0% | 0.0417 [0.0401, 0.0442] | 0.0506 [0.0471, 0.0522] | 0.0244 | 5/5 | +/-7.2% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js | 266.1 | 0.00 | 0.00 | 0.00 | 0.00 | 0.248 | 2.54 | 538.0 | 4.00 | 2026.1 |
| load/aseprite?lib=/bench/browser/builds/final/index.js | 203.6 | 0.00 | 0.00 | 0.00 | 0.00 | 0.581 | 2.91 | 556.0 | 0.00 | 0.00 |

Renderer used: load/aseprite?lib=/bench/browser/builds/ca0823c/index.js: unset; load/aseprite?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.475); host CPU busy median 14.3% (max 32.7%, includes the browser under test).

## op="save", res=2160, layers=4, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 15 | 2096.1 [2066.4, 2124.6] | 2148.3 [2117.3, 2153.4] | 0.0% |  |  |  |  |  |  |
| load/aseprite?lib=/bench/browser/builds/final/index.js | 1 | 15 | 55.98 [47.99, 72.73] | 99.37 [77.49, 109.0] | 0.0% | 0.0267 [0.0232, 0.0335] | 0.0463 [0.0383, 0.0513] | 0.0244 | 5/5 | +/-30.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js | 778.6 | 0.00 | 0.00 | 0.00 | 0.00 | 0.252 | 2.98 | 538.0 | 5.00 | 8351.8 |
| load/aseprite?lib=/bench/browser/builds/final/index.js | 584.3 | 0.00 | 0.00 | 0.00 | 0.00 | 1.43 | 2.92 | 556.0 | 2.00 | 135.9 |

Renderer used: load/aseprite?lib=/bench/browser/builds/ca0823c/index.js: unset; load/aseprite?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 0.445 ms (min 0.445, max 0.445); host CPU busy median 13.8% (max 19.6%, includes the browser under test).
