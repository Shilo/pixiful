# Browser bench: load-autosave

L7 app autosave of a 4K project: latency and longest blocked frame

- Date: 2026-12-08T02:18:13.056Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headed, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: adapter without info
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=1, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 18 | 1740.6 [1718.5, 1816.9] | 2009.4 [1826.7, 2069.4] | 11.1% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/r3-perf-app/index.html | 1 | 18 | 61.76 [57.58, 68.32] | 84.37 [69.34, 86.78] | 0.0% | 0.0355 [0.0315, 0.0396] | 0.0420 [0.0337, 0.0480] | 0.00507 | 6/6 | +/-17.6% | **faster** |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/r3-perf-app/index.html: webgl2.

Machine load: calibration loop median 1.46 ms (min 0.980, max 2.04); host CPU busy median 28.2% (max 32.7%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 5.
