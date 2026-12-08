# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-08T01:53:10.354Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 96 | 294.8 [241.6, 352.4] | 552.4 [517.4, 659.5] | 2.1% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r3-perf/index.js | 8 | 96 | 46.10 [33.04, 47.64] | 169.8 [141.7, 184.7] | 0.0% | 0.156 [0.126, 0.166] | 0.307 [0.300, 0.335] | 0.0101 | 6/6 | +/-21.5% | **faster** |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.02 ms (min 0.980, max 1.50); host CPU busy median 58.9% (max 67.8%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 96 | 1071.6 [836.9, 1352.2] | 2082.9 [1974.6, 2411.5] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/r3-perf/index.js | 8 | 96 | 54.29 [46.00, 187.1] | 626.7 [504.5, 652.1] | 0.0% | 0.0507 [0.0491, 0.0596] | 0.301 [0.266, 0.307] | 0.0101 | 6/6 | +/-14.8% | **faster** |

Renderer used: ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-layer-toggle?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.02 ms (min 0.980, max 1.60); host CPU busy median 40.2% (max 78.9%, includes the browser under test). Rounds over 1.25x the median calibration: 4.
