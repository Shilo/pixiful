# Browser bench: load-autosave

L7 app autosave of a 4K project: latency and longest blocked frame

- Date: 2026-12-07T20:38:38.068Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=1, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 18 | 1737.8 [1729.5, 1782.0] | 1868.2 [1789.2, 1871.0] | 11.1% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/r2-app/index.html | 1 | 18 | 46.40 [43.56, 52.53] | 60.58 [56.38, 63.31] | 0.0% | 0.0267 [0.0249, 0.0291] | 0.0324 [0.0304, 0.0355] | 0.0101 | 6/6 | +/-11.7% | **faster** |
| load/autosave?app=/bench/browser/builds/r3-device-app/index.html | 1 | 18 | 47.51 [45.77, 52.29] | 59.13 [52.47, 60.19] | 0.0% | 0.0273 [0.0258, 0.0307] | 0.0317 [0.0278, 0.0339] | 0.0101 | 6/6 | +/-13.2% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html | 1610.0 | 27.00 | 51.00 | 3.61 | 17.77 | 491.5 | 38.33 | 515.0 | 10.00 | 5887.3 |
| load/autosave?app=/bench/browser/builds/r2-app/index.html | 1543.8 | 0.00 | 0.00 | 0.00 | 0.00 | 178.2 | 3.81 | 539.0 | 3.00 | 173.0 |
| load/autosave?app=/bench/browser/builds/r3-device-app/index.html | 1615.2 | 0.00 | 0.00 | 0.00 | 0.00 | 172.4 | 3.87 | 539.0 | 3.00 | 180.5 |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/r2-app/index.html: webgl2; load/autosave?app=/bench/browser/builds/r3-device-app/index.html: webgl2.

Machine load: calibration loop median 1.43 ms (min 1.38, max 1.55); host CPU busy median 54.1% (max 77.2%, includes the browser under test).
