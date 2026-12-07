# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T17:00:52.027Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headed, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: adapter without info
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 52.59 [49.62, 57.12] | 71.74 [62.03, 82.18] | 3.3% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 30 | 80.35 [77.96, 85.85] | 116.6 [97.94, 135.8] | 16.7% | 1.53 [1.36, 1.78] | 1.63 [1.28, 1.96] | 0.000365 | 0/10 | +/-21.4% | **slower** |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 53.27 [51.48, 57.46] | 71.04 [60.92, 80.32] | 6.7% | 1.01 [0.868, 1.15] | 0.990 [0.764, 1.27] | 0.910 | 5/10 | +/-22.5% | **no significant difference** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2.

Machine load: calibration loop median 1.48 ms (min 0.980, max 2.36); host CPU busy median 25.0% (max 45.7%, includes the browser under test). Rounds over 1.25x the median calibration: 6, 9.
