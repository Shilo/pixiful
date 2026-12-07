# Browser bench: load-autosave

L7 app autosave of a 4K project: latency and longest blocked frame

- Date: 2026-12-07T07:26:43.884Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x (setup at 1x), network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=1, metric="latency"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 15 | 4548.5 [4489.3, 4561.1] | 4613.9 [4564.9, 4669.9] | 6.7% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 1 | 15 | 1150.3 [1144.0, 1152.8] | 1162.1 [1153.3, 1162.6] | 0.0% | 0.253 [0.251, 0.254] | 0.252 [0.249, 0.254] | 0.0244 | 5/5 | +/-0.9% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html | 824.0 | 30.00 | 54.00 | 4.62 | 17.89 | 600.8 | 38.31 | 511.0 | 8.00 | 12309.4 |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 780.4 | 0.00 | 0.00 | 0.00 | 0.00 | 79.09 | 3.74 | 535.0 | 1.00 | 68.06 |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/final-app/index.html: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.990, max 1.00); host CPU busy median 12.2% (max 13.0%, includes the browser under test).

## res=2160, layers=1, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 15 | 3796.2 [3064.6, 3830.3] | 3855.6 [3836.4, 3858.5] | 0.0% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 1 | 15 | 37.63 [36.58, 39.56] | 53.76 [39.56, 54.73] | 20.0% | 0.00991 [0.00959, 0.0124] | 0.0139 [0.0106, 0.0142] | 0.0244 | 5/5 | +/-20.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html | 832.7 | 30.00 | 54.00 | 4.31 | 15.89 | 599.0 | 73.68 | 511.0 | 7.00 | 12011.4 |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 783.1 | 0.00 | 0.00 | 0.00 | 0.00 | 84.63 | 3.74 | 535.0 | 1.00 | 69.63 |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/final-app/index.html: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.00); host CPU busy median 11.4% (max 11.8%, includes the browser under test).
