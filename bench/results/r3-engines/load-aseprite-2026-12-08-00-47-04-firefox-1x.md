# Browser bench: load-aseprite

L6 Aseprite open and save, 1920x1080 x 4 layers

- Date: 2026-12-08T00:47:04.358Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## op="save", res=2160, layers=4, metric="time"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 2645.4 [2506.6, 2723.3] | 3049.6 [2739.3, 3142.5] | 5.6% |  |  |  |  |  |  |
| load/aseprite?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 684.7 [646.2, 770.4] | 856.2 [780.8, 857.4] | 0.0% | 0.259 [0.246, 0.293] | 0.281 [0.249, 0.311] | 0.0101 | 6/6 | +/-13.6% | **faster** |

Renderer used: load/aseprite?lib=/bench/browser/builds/ca0823c/index.js: unset; load/aseprite?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 48.5% (max 57.6%, includes the browser under test).

## op="save", res=2160, layers=4, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 2375.8 [2312.4, 2442.8] | 2767.1 [2476.4, 2962.6] | 16.7% |  |  |  |  |  |  |
| load/aseprite?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 47.56 [43.34, 57.07] | 74.22 [59.55, 75.60] | 0.0% | 0.0200 [0.0183, 0.0228] | 0.0268 [0.0226, 0.0310] | 0.0101 | 6/6 | +/-17.2% | **faster** |

Renderer used: load/aseprite?lib=/bench/browser/builds/ca0823c/index.js: unset; load/aseprite?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 43.7% (max 55.2%, includes the browser under test).
