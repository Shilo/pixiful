# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T16:57:29.221Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 529.5 [528.2, 532.6] | 540.9 [535.0, 546.8] | 3.3% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 30 | 457.4 [453.5, 461.1] | 479.2 [465.4, 485.2] | 3.3% | 0.864 [0.852, 0.870] | 0.886 [0.860, 0.903] | 0.000365 | 10/10 | +/-1.4% | **faster** |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 468.4 [462.6, 473.2] | 502.8 [481.2, 516.3] | 6.7% | 0.885 [0.870, 0.893] | 0.930 [0.893, 0.944] | 0.000365 | 10/10 | +/-1.9% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.125 | 61.00 | 111.0 | 4.73 | 24.41 | 11.49 | 4.33 | 1577.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 0.120 | 52.00 | 63.00 | 3.58 | 18.74 | 20.39 | 4.90 | 1735.0 | 1.00 | 54.11 |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 0.130 | 52.00 | 63.00 | 3.85 | 21.95 | 51.67 | 4.91 | 1741.0 | 0.00 | 0.00 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2.

Machine load: calibration loop median 0.460 ms (min 0.395, max 0.960); host CPU busy median 42.2% (max 71.7%, includes the browser under test). Rounds over 1.25x the median calibration: 5.
