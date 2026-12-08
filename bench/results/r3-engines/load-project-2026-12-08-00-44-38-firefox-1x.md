# Browser bench: load-project

L5 project save (serialize) and load (parse to first frame)

- Date: 2026-12-08T00:44:38.355Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## op="save", doc="1080x4"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 12 | 1483.7 [1370.6, 1622.0] | 1707.5 [1591.7, 1709.6] | 0.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/r3-perf/index.js | 1 | 12 | 185.6 [178.0, 194.2] | 199.2 [191.7, 200.6] | 0.0% | 0.125 [0.109, 0.136] | 0.117 [0.112, 0.126] | 0.0203 | 6/6 | +/-17.3% | **faster** |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.02); host CPU busy median 79.7% (max 91.5%, includes the browser under test).

## op="save", doc="2160x1"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 12 | 1217.5 [1135.9, 1928.8] | 2231.3 [1901.9, 2482.0] | 0.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/r3-perf/index.js | 1 | 12 | 545.3 [529.1, 612.1] | 653.9 [586.9, 681.0] | 0.0% | 0.448 [0.346, 0.479] | 0.293 [0.274, 0.324] | 0.0203 | 6/6 | +/-26.3% | **faster** |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.02); host CPU busy median 51.0% (max 83.0%, includes the browser under test).

## op="load", doc="1080x4"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 12 | 285.0 [283.0, 286.4] | 292.1 [286.2, 293.8] | 16.7% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/r3-perf/index.js | 1 | 12 | 157.0 [156.0, 158.6] | 160.5 [157.9, 160.6] | 16.7% | 0.551 [0.540, 0.560] | 0.549 [0.536, 0.561] | 0.0203 | 6/6 | +/-2.6% | **faster** |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.02 ms (min 0.980, max 1.04); host CPU busy median 47.2% (max 54.6%, includes the browser under test).

## op="load", doc="2160x1"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/project?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 12 | 272.2 [266.3, 288.8] | 297.1 [285.1, 303.4] | 0.0% |  |  |  |  |  |  |
| load/project?lib=/bench/browser/builds/r3-perf/index.js | 1 | 12 | 199.1 [190.1, 207.5] | 221.6 [206.5, 234.0] | 8.3% | 0.731 [0.691, 0.770] | 0.746 [0.683, 0.821] | 0.0203 | 6/6 | +/-8.0% | **faster** |

Renderer used: load/project?lib=/bench/browser/builds/ca0823c/index.js: unset; load/project?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.00); host CPU busy median 58.0% (max 66.7%, includes the browser under test).
