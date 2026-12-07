# Browser bench: load-app-cold

L1 standalone app cold start (empty cache, reference network) to first pencil input

- Date: 2026-12-07T15:09:36.651Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x, network reference, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 24 | 643.1 [633.7, 654.9] | 722.3 [670.7, 770.9] | 8.3% |  |  |  |  |  |  |
| load/app-cold?app=/bench/browser/builds/final-app/index.html | 1 | 24 | 527.4 [519.3, 536.6] | 571.6 [556.2, 576.7] | 0.0% | 0.820 [0.800, 0.840] | 0.791 [0.720, 0.855] | 0.00188 | 8/8 | +/-3.5% | **faster** |
| load/app-cold?app=/bench/browser/builds/r2-app/index.html | 1 | 24 | 543.5 [534.5, 556.0] | 597.5 [560.6, 616.8] | 8.3% | 0.845 [0.825, 0.865] | 0.827 [0.774, 0.890] | 0.00188 | 8/8 | +/-3.5% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html | 1.22 | 154.0 | 252.0 | 69.70 | 362.2 | 109.3 | 4.29 | 1606.0 | 4.00 | 1033.7 |
| load/app-cold?app=/bench/browser/builds/final-app/index.html | 1.20 | 124.0 | 177.0 | 52.25 | 237.1 | 90.42 | 4.89 | 1660.0 | 4.00 | 895.9 |
| load/app-cold?app=/bench/browser/builds/r2-app/index.html | 1.20 | 124.0 | 177.0 | 53.10 | 241.1 | 98.83 | 4.90 | 1660.0 | 4.00 | 924.8 |

Renderer used: load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/app-cold?app=/bench/browser/builds/final-app/index.html: webgl2; load/app-cold?app=/bench/browser/builds/r2-app/index.html: webgl2.

Machine load: calibration loop median 1.61 ms (min 1.59, max 1.81); host CPU busy median 27.6% (max 32.9%, includes the browser under test).
