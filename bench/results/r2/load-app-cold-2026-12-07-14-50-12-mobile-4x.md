# Browser bench: load-app-cold

L1 standalone app cold start (empty cache, reference network) to first pencil input

- Date: 2026-12-07T14:50:12.149Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network reference, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html (baseline) | 1 | 24 | 527.6 [519.0, 535.1] | 568.0 [538.0, 574.1] | 8.3% |  |  |  |  |  |  |
| load/app-cold?app=/bench/browser/builds/final-app/index.html | 1 | 24 | 439.8 [435.8, 447.0] | 455.8 [451.4, 490.9] | 4.2% | 0.834 [0.816, 0.850] | 0.802 [0.787, 0.903] | 0.00188 | 8/8 | +/-3.0% | **faster** |
| load/app-cold?app=/bench/browser/builds/r2-app/index.html | 1 | 24 | 445.4 [437.5, 449.5] | 465.1 [450.4, 480.8] | 4.2% | 0.844 [0.818, 0.857] | 0.819 [0.796, 0.888] | 0.00188 | 8/8 | +/-3.3% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html | 0.765 | 153.0 | 252.0 | 37.55 | 199.4 | 57.80 | 4.25 | 1605.0 | 4.00 | 475.4 |
| load/app-cold?app=/bench/browser/builds/final-app/index.html | 0.605 | 124.0 | 177.0 | 26.60 | 125.3 | 51.25 | 4.93 | 1918.0 | 4.00 | 501.1 |
| load/app-cold?app=/bench/browser/builds/r2-app/index.html | 0.615 | 124.0 | 177.0 | 26.12 | 122.3 | 51.98 | 5.08 | 1918.0 | 4.00 | 488.1 |

Renderer used: load/app-cold?app=/bench/browser/builds/ca0823c-app/index.html: unset; load/app-cold?app=/bench/browser/builds/final-app/index.html: webgl2; load/app-cold?app=/bench/browser/builds/r2-app/index.html: webgl2.

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.20); host CPU busy median 26.1% (max 32.2%, includes the browser under test).
