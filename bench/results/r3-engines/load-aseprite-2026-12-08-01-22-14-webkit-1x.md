# Browser bench: load-aseprite

L6 Aseprite open and save, 1920x1080 x 4 layers

- Date: 2026-12-08T01:22:14.368Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## op="save", res=2160, layers=4, metric="time"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 3387.9 [3206.2, 3406.6] | 3480.9 [3411.2, 3557.2] | 0.0% |  |  |  |  |  |  |
| load/aseprite?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 1009.0 [939.1, 1042.6] | 1201.5 [1054.6, 1206.6] | 5.6% | 0.298 [0.277, 0.330] | 0.345 [0.300, 0.353] | 0.0101 | 6/6 | +/-13.3% | **faster** |

Renderer used: load/aseprite?lib=/bench/browser/builds/ca0823c/index.js: unset; load/aseprite?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.24 ms (min 0.980, max 1.60); host CPU busy median 71.1% (max 99.6%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 5.

## op="save", res=2160, layers=4, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 3245.5 [3182.9, 3301.9] | 3536.0 [3329.5, 3558.1] | 5.6% |  |  |  |  |  |  |
| load/aseprite?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 107.0 [92.94, 125.7] | 153.2 [128.6, 155.5] | 0.0% | 0.0330 [0.0286, 0.0387] | 0.0433 [0.0368, 0.0461] | 0.0101 | 6/6 | +/-24.3% | **faster** |

Renderer used: load/aseprite?lib=/bench/browser/builds/ca0823c/index.js: unset; load/aseprite?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.18 ms (min 1.00, max 1.62); host CPU busy median 62.5% (max 70.9%, includes the browser under test). Rounds over 1.25x the median calibration: 6.
