# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T17:02:23.651Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 538.6 [530.5, 543.8] | 547.8 [545.3, 548.7] | 0.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 30 | 470.8 [464.9, 476.2] | 503.2 [484.9, 507.0] | 3.3% | 0.874 [0.854, 0.897] | 0.919 [0.883, 0.925] | 0.000365 | 10/10 | +/-3.5% | **faster** |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 462.3 [456.8, 464.8] | 480.5 [468.6, 523.5] | 6.7% | 0.858 [0.850, 0.872] | 0.877 [0.856, 0.957] | 0.000365 | 10/10 | +/-1.9% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.230 | 61.00 | 111.0 | 4.39 | 25.47 | 12.17 | 4.33 | 1577.0 | 1.00 | 53.00 |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 0.275 | 52.00 | 63.00 | 4.30 | 25.44 | 24.83 | 4.92 | 1735.0 | 1.00 | 91.93 |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 0.205 | 52.00 | 66.00 | 3.56 | 19.88 | 103.7 | 4.92 | 1741.0 | 0.00 | 0.00 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2.

Machine load: calibration loop median 1.63 ms (min 0.445, max 2.93); host CPU busy median 18.5% (max 22.1%, includes the browser under test). Rounds over 1.25x the median calibration: 3.
