# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T16:57:14.953Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 27.03 [25.40, 29.19] | 68.15 [42.75, 331.9] | 10.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 30 | 37.14 [32.56, 42.55] | 54.08 [45.54, 66.63] | 3.3% | 1.37 [1.18, 1.57] | 0.793 [0.151, 1.29] | 0.0753 | 3/10 | +/-22.7% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 38.43 [36.26, 47.18] | 62.88 [58.47, 69.35] | 0.0% | 1.42 [1.31, 1.78] | 0.923 [0.189, 1.45] | 0.0753 | 1/10 | +/-24.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.115 | 55.00 | 107.0 | 2.82 | 18.50 | 7.97 | 4.32 | 1577.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 0.110 | 48.00 | 60.00 | 2.84 | 17.43 | 15.21 | 4.89 | 1735.0 | 0.00 | 0.00 |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 0.110 | 49.00 | 60.00 | 2.68 | 15.28 | 41.56 | 4.92 | 1741.0 | 0.00 | 0.00 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2.

Machine load: calibration loop median 0.475 ms (min 0.440, max 1.00); host CPU busy median 30.1% (max 53.6%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 6, 8, 9.
