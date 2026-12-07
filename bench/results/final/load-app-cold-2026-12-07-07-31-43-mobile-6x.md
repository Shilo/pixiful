# Browser bench: load-app-cold

L1 standalone app cold start (empty cache, reference network) to first pencil input

- Date: 2026-12-07T07:31:43.865Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x, network reference, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 24 | 573.6 [567.3, 584.1] | 592.7 [587.5, 599.3] | 0.0% |  |  |  |  |  |  |
| load/app-cold?app=/bench/browser/builds/final-app/index.html | 1 | 24 | 468.0 [464.2, 473.1] | 486.3 [473.9, 501.4] | 4.2% | 0.816 [0.800, 0.826] | 0.820 [0.801, 0.852] | 0.000939 | 8/8 | +/-2.3% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html | 0.980 | 153.0 | 252.0 | 44.81 | 230.8 | 78.71 | 4.25 | 1605.0 | 4.00 | 667.2 |
| load/app-cold?app=/bench/browser/builds/final-app/index.html | 0.985 | 124.0 | 177.0 | 34.25 | 155.1 | 68.69 | 4.88 | 1660.0 | 4.00 | 634.8 |

Renderer used: load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/app-cold?app=/bench/browser/builds/final-app/index.html: webgl2.

Machine load: calibration loop median 1.59 ms (min 0.770, max 1.79); host CPU busy median 11.1% (max 13.4%, includes the browser under test).
