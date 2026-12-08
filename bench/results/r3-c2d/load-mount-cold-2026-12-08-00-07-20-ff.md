# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-08T00:07:20.136Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headed, GPU preset `default`, CPU throttle 1x, network none, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: adapter without info
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=32

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js (baseline) | 1 | 24 | 95.65 [82.87, 110.3] | 144.1 [116.5, 191.0] | 4.2% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r3-pre/index.js | 1 | 24 | 83.17 [77.34, 88.38] | 146.7 [93.26, 184.3] | 8.3% | 0.870 [0.713, 1.04] | 1.02 [0.787, 1.26] | 1.00 | 7/8 | +/-30.5% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-tip/index.js | 1 | 24 | 79.37 [71.91, 96.44] | 117.7 [99.96, 137.3] | 0.0% | 0.830 [0.638, 1.05] | 0.817 [0.682, 0.989] | 1.00 | 5/8 | +/-43.2% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-c2d/index.js | 1 | 24 | 80.28 [77.34, 84.42] | 113.0 [84.75, 118.6] | 16.7% | 0.839 [0.680, 1.01] | 0.784 [0.577, 0.989] | 1.00 | 6/8 | +/-32.7% | **no significant difference** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-pre/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-tip/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-c2d/index.js: webgl2.

Machine load: calibration loop median 1.02 ms (min 0.980, max 1.04); host CPU busy median 86.6% (max 90.9%, includes the browser under test).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js (baseline) | 1 | 24 | 85.54 [78.66, 98.68] | 161.3 [107.4, 179.4] | 8.3% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r3-pre/index.js | 1 | 24 | 81.02 [71.42, 96.26] | 166.7 [113.7, 205.7] | 16.7% | 0.947 [0.826, 1.17] | 1.03 [0.638, 1.51] | 1.00 | 3/8 | +/-28.2% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-tip/index.js | 1 | 24 | 81.33 [74.70, 88.38] | 107.7 [90.86, 320.5] | 4.2% | 0.951 [0.817, 1.12] | 0.668 [0.515, 2.33] | 1.00 | 5/8 | +/-25.4% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-c2d/index.js | 1 | 24 | 78.32 [71.67, 90.48] | 130.1 [99.18, 200.8] | 4.2% | 0.916 [0.774, 1.15] | 0.807 [0.617, 1.42] | 1.00 | 5/8 | +/-32.8% | **no significant difference** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-pre/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-tip/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-c2d/index.js: webgl2.

Machine load: calibration loop median 1.02 ms (min 1.00, max 1.14); host CPU busy median 84.6% (max 92.7%, includes the browser under test).
