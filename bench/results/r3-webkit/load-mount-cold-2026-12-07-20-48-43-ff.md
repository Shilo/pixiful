# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T20:48:43.061Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headed, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: adapter without info
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 30 | 58.23 [51.58, 63.27] | 94.84 [71.41, 101.6] | 10.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 30 | 61.16 [54.53, 65.87] | 104.2 [76.74, 105.6] | 10.0% | 1.05 [0.929, 1.23] | 1.10 [0.863, 1.45] | 0.385 | 4/10 | +/-22.5% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js | 1 | 30 | 73.37 [61.08, 84.98] | 113.0 [95.15, 286.9] | 3.3% | 1.26 [1.08, 1.51] | 1.19 [0.979, 3.52] | 0.00917 | 0/10 | +/-27.2% | **slower** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.10); host CPU busy median 35.6% (max 48.5%, includes the browser under test).
