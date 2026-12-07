# Browser bench: load-app-cold

L1 standalone app cold start (empty cache, reference network) to first pencil input

- Date: 2026-12-07T07:08:42.935Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network reference, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 24 | 504.2 [497.8, 510.7] | 518.6 [512.6, 542.6] | 4.2% |  |  |  |  |  |  |
| load/app-cold?app=/bench/browser/builds/final-app/index.html | 1 | 24 | 417.9 [411.6, 422.4] | 428.9 [425.4, 440.7] | 0.0% | 0.829 [0.814, 0.847] | 0.827 [0.791, 0.849] | 0.000939 | 8/8 | +/-2.9% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html | 0.580 | 153.0 | 252.0 | 26.69 | 143.9 | 46.19 | 4.27 | 1606.0 | 3.00 | 300.3 |
| load/app-cold?app=/bench/browser/builds/final-app/index.html | 0.590 | 124.0 | 177.0 | 22.45 | 93.87 | 44.52 | 4.95 | 1918.0 | 4.00 | 396.0 |

Renderer used: load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/app-cold?app=/bench/browser/builds/final-app/index.html: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.990, max 1.21); host CPU busy median 12.3% (max 14.6%, includes the browser under test).
