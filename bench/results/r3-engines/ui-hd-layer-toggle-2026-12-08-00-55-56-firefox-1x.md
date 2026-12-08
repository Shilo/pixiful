# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-08T00:55:56.841Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 96 | 137.4 [121.5, 161.8] | 276.0 [226.3, 404.0] | 3.1% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r3-perf/index.js | 8 | 96 | 94.81 [80.06, 109.4] | 153.0 [151.7, 201.7] | 0.0% | 0.690 [0.587, 0.731] | 0.554 [0.479, 0.689] | 0.0101 | 6/6 | +/-17.0% | **faster** |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 67.0% (max 89.8%, includes the browser under test).

## res=2160, layers=8, sample="shown"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 96 | 497.7 [398.0, 614.1] | 1003.6 [916.4, 1034.2] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r3-perf/index.js | 8 | 96 | 358.2 [308.6, 518.2] | 651.7 [611.6, 691.8] | 0.0% | 0.720 [0.668, 0.785] | 0.649 [0.626, 0.697] | 0.0101 | 6/6 | +/-12.2% | **faster** |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 47.3% (max 66.5%, includes the browser under test).
