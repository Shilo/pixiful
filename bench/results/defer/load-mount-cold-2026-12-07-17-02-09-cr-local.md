# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T17:02:09.601Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 28.36 [26.57, 29.94] | 44.43 [35.24, 308.1] | 10.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 30 | 36.61 [32.23, 40.63] | 53.97 [45.32, 67.46] | 3.3% | 1.29 [1.05, 1.52] | 1.21 [0.165, 1.53] | 0.0423 | 1/10 | +/-30.5% | **slower** |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 31.48 [29.04, 34.20] | 43.92 [36.16, 64.65] | 3.3% | 1.11 [1.02, 1.24] | 0.989 [0.130, 1.64] | 0.0423 | 1/10 | +/-15.2% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.105 | 55.00 | 107.0 | 2.62 | 15.37 | 7.47 | 4.32 | 1577.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 0.0950 | 48.00 | 60.00 | 2.62 | 16.36 | 14.94 | 4.91 | 1735.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 0.105 | 47.00 | 60.00 | 2.50 | 15.51 | 40.60 | 4.91 | 1741.0 | 0.00 | 0.00 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2.

Machine load: calibration loop median 0.490 ms (min 0.440, max 1.01); host CPU busy median 17.8% (max 19.5%, includes the browser under test). Rounds over 1.25x the median calibration: 6.
