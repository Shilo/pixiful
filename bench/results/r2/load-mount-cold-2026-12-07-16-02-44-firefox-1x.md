# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T16:02:44.829Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `hardware`, CPU throttle 1x, network reference, viewport 1280x800 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 24 | 77.90 [70.80, 80.83] | 94.56 [85.02, 136.8] | 4.2% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 24 | 238.1 [232.2, 241.5] | 252.2 [245.6, 266.4] | 8.3% | 3.06 [2.87, 3.34] | 2.67 [1.95, 2.99] | 0.000939 | 0/8 | +/-11.5% | **slower** |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 1.02 ms (min 0.980, max 1.02); host CPU busy median 83.3% (max 87.4%, includes the browser under test).
