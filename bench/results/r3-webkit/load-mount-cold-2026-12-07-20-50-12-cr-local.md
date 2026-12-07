# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T20:50:12.796Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 28.90 [27.64, 31.67] | 60.42 [38.90, 343.6] | 10.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 28.15 [27.34, 32.02] | 40.07 [36.02, 42.13] | 0.0% | 0.974 [0.881, 1.12] | 0.663 [0.118, 1.06] | 0.970 | 4/10 | +/-18.5% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js | 1 | 30 | 26.97 [26.04, 28.16] | 42.90 [31.53, 57.60] | 16.7% | 0.933 [0.874, 0.979] | 0.710 [0.124, 1.41] | 0.769 | 6/10 | +/-8.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.135 | 55.00 | 107.0 | 3.20 | 18.12 | 8.28 | 4.32 | 1577.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 0.145 | 46.00 | 59.00 | 2.85 | 16.81 | 47.93 | 4.91 | 1741.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js | 0.120 | 47.00 | 60.00 | 2.65 | 15.47 | 50.26 | 4.81 | 1727.0 | 0.00 | 0.00 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js: webgl2.

Machine load: calibration loop median 0.490 ms (min 0.440, max 1.59); host CPU busy median 47.9% (max 61.6%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 6.
