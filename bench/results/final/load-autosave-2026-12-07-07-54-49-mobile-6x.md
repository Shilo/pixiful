# Browser bench: load-autosave

L7 app autosave of a 4K project: latency and longest blocked frame

- Date: 2026-12-07T07:54:49.943Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x (setup at 1x), network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=1, metric="latency"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 15 | 7427.1 [7240.4, 7563.0] | 7937.4 [7535.4, 8119.4] | 13.3% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 1 | 15 | 1369.6 [1337.6, 1432.8] | 1483.7 [1433.5, 1511.0] | 0.0% | 0.184 [0.178, 0.198] | 0.187 [0.177, 0.202] | 0.0244 | 5/5 | +/-7.7% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html | 838.7 | 30.00 | 54.00 | 8.09 | 33.36 | 990.0 | 73.68 | 511.0 | 12.00 | 21049.9 |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 800.5 | 0.00 | 0.00 | 0.00 | 0.00 | 154.7 | 3.74 | 535.0 | 6.00 | 396.4 |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/final-app/index.html: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.59, max 1.60); host CPU busy median 22.5% (max 24.3%, includes the browser under test).

## res=2160, layers=1, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 15 | 6808.9 [6328.1, 6923.9] | 7094.9 [6913.4, 7178.0] | 6.7% |  |  |  |  |  |  |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 1 | 15 | 65.77 [61.06, 72.36] | 88.86 [71.28, 91.25] | 13.3% | 0.00966 [0.00910, 0.0108] | 0.0125 [0.0100, 0.0132] | 0.0244 | 5/5 | +/-12.7% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/autosave?app=/bench/browser/builds/ca0823c-app/index.html | 829.3 | 30.00 | 54.00 | 8.53 | 35.61 | 1041.0 | 73.68 | 511.0 | 12.00 | 21591.0 |
| load/autosave?app=/bench/browser/builds/final-app/index.html | 782.8 | 0.00 | 0.00 | 0.00 | 0.00 | 158.7 | 3.75 | 535.0 | 6.00 | 390.8 |

Renderer used: load/autosave?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/autosave?app=/bench/browser/builds/final-app/index.html: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.59, max 1.61); host CPU busy median 26.4% (max 27.1%, includes the browser under test).
