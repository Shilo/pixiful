# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T16:29:22.698Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 63.37 [57.26, 76.73] | 131.8 [81.92, 137.6] | 11.1% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 18 | 285.4 [271.6, 368.9] | 510.8 [385.3, 764.9] | 5.6% | 4.50 [3.51, 5.69] | 3.88 [2.31, 5.85] | 0.0101 | 0/6 | +/-41.3% | **slower** |
| load/mount-cold?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 1 | 18 | 62.67 [60.49, 67.59] | 80.42 [68.18, 81.70] | 11.1% | 0.989 [0.808, 1.10] | 0.610 [0.510, 0.915] | 0.689 | 3/6 | +/-25.1% | **no significant difference** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.52); host CPU busy median 33.1% (max 39.5%, includes the browser under test). Rounds over 1.25x the median calibration: 6.
