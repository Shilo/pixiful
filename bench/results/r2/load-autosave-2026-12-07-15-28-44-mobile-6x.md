# Browser bench: load-autosave

L7 app autosave of a 4K project: latency and longest blocked frame

- Date: 2026-12-07T15:28:44.555Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x (setup at 1x), network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=1, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 18 | 6520.5 [6365.0, 6553.9] | 6642.7 [6561.9, 6920.3] | 0.0% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 1 | 18 | 66.14 [63.74, 72.90] | 81.78 [73.49, 91.20] | 5.6% | 0.0101 [0.00984, 0.0116] | 0.0123 [0.0105, 0.0139] | 0.0101 | 6/6 | +/-12.4% | **faster** |
| load/autosave?app=/bench/browser/builds/r2-app/index.html | 1 | 18 | 36.84 [35.50, 38.58] | 46.25 [39.45, 51.86] | 11.1% | 0.00565 [0.00551, 0.00591] | 0.00696 [0.00577, 0.00786] | 0.0101 | 6/6 | +/-5.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html | 845.6 | 30.00 | 54.00 | 12.20 | 43.50 | 997.4 | 73.68 | 511.0 | 12.00 | 20930.6 |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 788.9 | 0.00 | 0.00 | 0.00 | 0.00 | 145.4 | 3.74 | 535.0 | 6.00 | 394.1 |
| load/autosave?app=/bench/browser/builds/r2-app/index.html | 783.6 | 0.00 | 0.00 | 0.00 | 0.00 | 139.4 | 3.80 | 535.0 | 3.00 | 187.7 |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/final-app/index.html: webgl2; load/autosave?app=/bench/browser/builds/r2-app/index.html: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.60, max 1.80); host CPU busy median 23.5% (max 25.1%, includes the browser under test).
