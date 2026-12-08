# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-08T01:51:19.376Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="png", res=1080

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 138.8 [131.2, 139.9] | 152.7 [140.0, 152.8] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 139.3 [138.3, 140.4] | 155.8 [142.3, 156.1] | 27.8% | 1.00 [0.996, 1.12] | 1.02 [1.00, 1.11] | 0.575 | 2/6 | +/-8.4% | **no significant difference** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.08 ms (min 0.980, max 1.66); host CPU busy median 60.2% (max 78.6%, includes the browser under test). Rounds over 1.25x the median calibration: 5, 6.

## format="png", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 507.4 [480.4, 552.4] | 635.9 [561.5, 753.4] | 5.6% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 692.4 [596.6, 816.3] | 1153.2 [838.3, 1168.7] | 0.0% | 1.36 [1.13, 1.63] | 1.81 [1.14, 2.08] | 0.0907 | 0/6 | +/-29.6% | **no significant difference** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.52 ms (min 1.00, max 1.58); host CPU busy median 76.2% (max 81.5%, includes the browser under test).
