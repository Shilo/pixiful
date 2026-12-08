# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T23:59:27.357Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js (baseline) | 1 | 30 | 34.09 [31.15, 38.79] | 47.24 [42.31, 50.19] | 0.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r3-pre/index.js | 1 | 30 | 28.59 [27.63, 29.48] | 36.71 [34.69, 40.01] | 3.3% | 0.839 [0.732, 0.955] | 0.777 [0.676, 0.910] | 0.113 | 9/10 | +/-21.0% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-tip/index.js | 1 | 30 | 29.72 [27.81, 32.63] | 40.19 [35.16, 43.39] | 3.3% | 0.872 [0.699, 1.03] | 0.851 [0.717, 0.986] | 0.151 | 6/10 | +/-32.2% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-c2d/index.js | 1 | 30 | 30.12 [28.62, 32.05] | 42.47 [34.63, 46.55] | 10.0% | 0.884 [0.734, 1.00] | 0.899 [0.706, 0.993] | 0.151 | 6/10 | +/-25.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 0.175 | 48.00 | 61.00 | 3.38 | 19.14 | 49.59 | 4.92 | 1745.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r3-pre/index.js | 0.135 | 46.00 | 60.00 | 2.93 | 16.39 | 51.84 | 4.82 | 1731.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r3-tip/index.js | 0.135 | 45.00 | 62.00 | 3.45 | 18.65 | 49.99 | 4.79 | 1731.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r3-c2d/index.js | 0.145 | 46.00 | 63.00 | 3.08 | 17.65 | 51.31 | 4.80 | 1731.0 | 0.00 | 0.00 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-pre/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-tip/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-c2d/index.js: webgl2.

Machine load: calibration loop median 0.465 ms (min 0.440, max 0.705); host CPU busy median 66.7% (max 73.4%, includes the browser under test). Rounds over 1.25x the median calibration: 3.
