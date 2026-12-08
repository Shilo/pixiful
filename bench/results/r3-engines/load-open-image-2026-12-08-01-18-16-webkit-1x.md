# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-08T01:18:16.312Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="png", res=1080

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | | | error: page.evaluate: ReferenceError: Can't find variable: OffscreenCanvas | | | | | | | | |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | | | error: page.evaluate: ReferenceError: Can't find variable: OffscreenCanvas | | | | | | | | |

Machine load: calibration loop median 0.980 ms (min 0.980, max 0.980); host CPU busy median 100.0% (max 100.0%, includes the browser under test).

## format="png", res=2160

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | | | error: page.evaluate: ReferenceError: Can't find variable: OffscreenCanvas | | | | | | | | |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | | | error: page.evaluate: ReferenceError: Can't find variable: OffscreenCanvas | | | | | | | | |

Machine load: calibration loop median 0.980 ms (min 0.980, max 0.980); host CPU busy median 100.0% (max 100.0%, includes the browser under test).

## format="gif", res=1080

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 91.92 [84.41, 93.07] | 108.5 [95.10, 108.7] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 107.6 [93.24, 108.5] | 123.0 [108.7, 125.1] | 0.0% | 1.17 [1.02, 1.20] | 1.13 [1.02, 1.35] | 0.0656 | 1/6 | +/-11.9% | **no significant difference** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 24.3% (max 27.2%, includes the browser under test).

## format="gif", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 218.2 [217.2, 220.6] | 237.6 [222.7, 251.6] | 22.2% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 296.0 [292.8, 312.6] | 328.8 [313.1, 340.6] | 0.0% | 1.36 [1.34, 1.43] | 1.38 [1.31, 1.46] | 0.0101 | 0/6 | +/-4.9% | **slower** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.22); host CPU busy median 31.8% (max 33.1%, includes the browser under test).
