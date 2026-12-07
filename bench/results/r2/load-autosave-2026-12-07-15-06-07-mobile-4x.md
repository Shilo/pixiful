# Browser bench: load-autosave

L7 app autosave of a 4K project: latency and longest blocked frame

- Date: 2026-12-07T15:06:07.884Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x (setup at 1x), network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=1, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 18 | 4368.6 [4314.0, 4403.2] | 4513.1 [4411.2, 4544.5] | 0.0% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 1 | 18 | 50.15 [40.96, 52.25] | 57.12 [52.61, 59.70] | 0.0% | 0.0115 [0.00998, 0.0118] | 0.0127 [0.0122, 0.0136] | 0.0101 | 6/6 | +/-12.8% | **faster** |
| load/autosave?app=/bench/browser/builds/r2-app/index.html | 1 | 18 | 30.09 [28.68, 31.98] | 36.97 [32.60, 37.16] | 0.0% | 0.00689 [0.00662, 0.00727] | 0.00819 [0.00709, 0.00843] | 0.0101 | 6/6 | +/-7.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html | 843.5 | 30.00 | 54.00 | 7.85 | 23.40 | 660.7 | 38.31 | 511.0 | 9.00 | 13899.5 |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 792.5 | 0.00 | 0.00 | 0.00 | 0.00 | 96.25 | 3.74 | 535.0 | 2.00 | 129.0 |
| load/autosave?app=/bench/browser/builds/r2-app/index.html | 792.6 | 0.00 | 0.00 | 0.00 | 0.00 | 100.4 | 3.79 | 535.0 | 1.00 | 69.38 |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/final-app/index.html: webgl2; load/autosave?app=/bench/browser/builds/r2-app/index.html: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.01); host CPU busy median 26.6% (max 36.7%, includes the browser under test).
