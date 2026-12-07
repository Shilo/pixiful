# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T16:48:14.039Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 533.3 [530.9, 535.5] | 542.3 [538.5, 544.2] | 3.3% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 30 | 459.3 [451.6, 461.8] | 471.2 [463.3, 479.8] | 0.0% | 0.861 [0.846, 0.866] | 0.869 [0.854, 0.886] | 0.000365 | 10/10 | +/-1.6% | **faster** |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 450.5 [446.7, 454.2] | 474.5 [461.2, 492.0] | 16.7% | 0.845 [0.835, 0.853] | 0.875 [0.846, 0.910] | 0.000365 | 10/10 | +/-1.5% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.115 | 61.00 | 111.0 | 4.28 | 23.78 | 10.65 | 4.33 | 1577.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 0.120 | 52.00 | 63.00 | 3.14 | 17.07 | 18.55 | 4.90 | 1735.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 0.125 | 52.00 | 65.00 | 3.23 | 19.15 | 49.39 | 4.92 | 1741.0 | 0.00 | 0.00 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2.

Machine load: calibration loop median 0.465 ms (min 0.440, max 0.715); host CPU busy median 40.1% (max 48.5%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 5, 10.
