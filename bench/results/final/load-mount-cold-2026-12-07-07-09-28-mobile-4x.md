# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T07:09:28.468Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network reference, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 24 | 611.8 [608.8, 616.5] | 700.7 [629.7, 714.2] | 12.5% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/final/index.js | 1 | 24 | 518.0 [513.0, 521.8] | 534.4 [529.4, 537.4] | 0.0% | 0.847 [0.837, 0.854] | 0.763 [0.746, 0.830] | 0.000939 | 8/8 | +/-1.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.600 | 148.0 | 249.0 | 29.17 | 145.2 | 44.25 | 3.97 | 1452.0 | 4.00 | 505.8 |
| load/mount-cold?lib=/bench/browser/builds/final/index.js | 0.595 | 115.0 | 171.0 | 22.29 | 97.92 | 53.40 | 4.72 | 1488.0 | 4.00 | 417.8 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.930, max 1.19); host CPU busy median 12.1% (max 13.3%, includes the browser under test).
