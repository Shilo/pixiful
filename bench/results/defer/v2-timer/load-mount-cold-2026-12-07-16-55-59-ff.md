# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T16:55:59.682Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headed, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: adapter without info
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 53.51 [51.58, 55.95] | 82.56 [60.24, 189.8] | 16.7% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 30 | 86.74 [78.48, 88.93] | 109.2 [93.32, 129.3] | 6.7% | 1.62 [1.44, 1.69] | 1.32 [0.625, 2.05] | 0.000365 | 0/10 | +/-12.0% | **slower** |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 79.46 [77.60, 85.21] | 130.0 [97.59, 149.3] | 13.3% | 1.48 [1.42, 1.64] | 1.57 [0.535, 2.43] | 0.000365 | 0/10 | +/-10.9% | **slower** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2.

Machine load: calibration loop median 1.02 ms (min 0.980, max 1.38); host CPU busy median 32.2% (max 41.4%, includes the browser under test). Rounds over 1.25x the median calibration: 6.
