# Browser bench: ui-pencil-stroke

B2 pencil stroke, 120 pointer moves per stroke, 64x64 x 8 layers, Layers panel open

- Date: 2026-12-07T16:03:28.197Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 2880 | 0.190 [0.180, 0.200] | 0.700 [0.680, 0.741] | 10.1% |  |  |  |  |  |  |
| ui/pencil-stroke?lib=/bench/browser/builds/r2/index.js | 1 | 2880 | 0.240 [0.240, 0.240] | 0.900 [0.860, 0.940] | 10.8% | 1.26 [1.20, 1.33] | 1.29 [1.15, 1.42] | 0.000868 | 0/8 | +/-7.8% | **slower** |

Renderer used: ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/pencil-stroke?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.04); host CPU busy median 78.0% (max 81.5%, includes the browser under test).
