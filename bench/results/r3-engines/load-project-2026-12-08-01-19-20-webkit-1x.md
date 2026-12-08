# Browser bench: load-project

L5 project save (serialize) and load (parse to first frame)

- Date: 2026-12-08T01:19:20.940Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## op="save", doc="1080x4"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 12 | 784.8 [740.9, 850.7] | 957.1 [823.3, 987.1] | 0.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/r3-perf/index.js | 1 | 12 | 194.3 [190.9, 218.3] | 263.3 [212.9, 269.2] | 16.7% | 0.248 [0.242, 0.319] | 0.275 [0.205, 0.317] | 0.0203 | 6/6 | +/-22.0% | **faster** |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.00); host CPU busy median 21.4% (max 32.9%, includes the browser under test).

## op="save", doc="2160x1"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 12 | 822.2 [755.8, 905.4] | 1013.4 [874.3, 1021.5] | 0.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/r3-perf/index.js | 1 | 12 | 898.6 [812.5, 1060.5] | 1212.9 [1040.4, 1219.9] | 0.0% | 1.09 [1.01, 1.20] | 1.20 [1.04, 1.31] | 0.0405 | 1/6 | +/-13.2% | **slower** |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 21.2% (max 24.2%, includes the browser under test).

## op="load", doc="1080x4"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 12 | 376.1 [372.9, 390.1] | 398.7 [387.9, 408.6] | 0.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/r3-perf/index.js | 1 | 12 | 239.8 [231.0, 260.7] | 306.7 [247.8, 325.5] | 16.7% | 0.638 [0.597, 0.662] | 0.769 [0.651, 0.839] | 0.0203 | 6/6 | +/-7.7% | **faster** |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.00); host CPU busy median 22.5% (max 24.5%, includes the browser under test).

## op="load", doc="2160x1"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 12 | 248.4 [246.8, 265.4] | 292.5 [264.6, 310.0] | 8.3% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/r3-perf/index.js | 1 | 12 | 245.8 [231.9, 288.3] | 342.7 [262.2, 370.4] | 8.3% | 0.990 [0.857, 1.23] | 1.17 [0.846, 1.39] | 0.810 | 2/6 | +/-29.1% | **no significant difference** |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.04); host CPU busy median 26.3% (max 41.2%, includes the browser under test).
