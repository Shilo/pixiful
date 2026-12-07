# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T21:08:57.888Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headed, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: adapter without info
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 16 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 48 | 53.52 [52.04, 56.43] | 129.6 [76.28, 1342.2] | 10.4% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js | 1 | 48 | 60.27 [57.32, 63.86] | 104.3 [78.06, 127.6] | 6.3% | 1.13 [1.03, 1.24] | 0.805 [0.0648, 1.55] | 0.0244 | 3/16 | +/-14.3% | **slower** |
| load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js | 1 | 48 | 56.77 [54.40, 61.42] | 94.47 [73.60, 106.3] | 6.3% | 1.06 [0.965, 1.21] | 0.729 [0.0595, 1.29] | 0.127 | 7/16 | +/-17.3% | **no significant difference** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2-defer/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-webkit/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.22); host CPU busy median 49.5% (max 63.7%, includes the browser under test).
