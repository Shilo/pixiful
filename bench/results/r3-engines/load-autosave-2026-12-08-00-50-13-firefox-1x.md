# Browser bench: load-autosave

L7 app autosave of a 4K project: latency and longest blocked frame

- Date: 2026-12-08T00:50:13.725Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=1, metric="latency"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 18 | 2098.7 [2027.8, 2137.6] | 2187.1 [2151.3, 2246.8] | 0.0% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/r3-perf-app/index.html | 1 | 18 | 1639.6 [1608.7, 1674.9] | 1734.1 [1684.8, 1742.8] | 0.0% | 0.781 [0.770, 0.810] | 0.793 [0.762, 0.806] | 0.0101 | 6/6 | +/-3.7% | **faster** |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/r3-perf-app/index.html: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 39.0% (max 48.9%, includes the browser under test).

## res=2160, layers=1, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 18 | 1032.6 [1016.4, 1079.4] | 1531.4 [1095.0, 1699.3] | 11.1% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/r3-perf-app/index.html | 1 | 18 | 43.37 [41.19, 46.66] | 61.95 [47.43, 118.7] | 5.6% | 0.0420 [0.0392, 0.0452] | 0.0405 [0.0279, 0.109] | 0.0101 | 6/6 | +/-10.7% | **faster** |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/r3-perf-app/index.html: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.02); host CPU busy median 52.3% (max 56.8%, includes the browser under test).
