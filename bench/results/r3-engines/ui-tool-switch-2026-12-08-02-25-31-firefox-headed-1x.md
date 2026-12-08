# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-08T02:25:31.539Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headed, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: adapter without info
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 20 | 480 | 3.10 [3.04, 3.21] | 5.38 [5.22, 5.52] | 0.6% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/r3-perf/index.js | 20 | 480 | 3.46 [3.34, 3.59] | 5.60 [5.28, 5.86] | 0.8% | 1.12 [1.04, 1.18] | 1.04 [0.941, 1.08] | 0.0927 | 0/6 | +/-9.6% | **no significant difference** |

Renderer used: ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/tool-switch?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 41.4% (max 55.3%, includes the browser under test).
