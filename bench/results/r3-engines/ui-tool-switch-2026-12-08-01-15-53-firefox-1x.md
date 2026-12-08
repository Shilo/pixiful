# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-08T01:15:53.710Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 20 | 800 | 2.92 [2.88, 2.98] | 5.18 [5.08, 5.28] | 6.0% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/r3-perf/index.js | 20 | 800 | 3.06 [3.02, 3.16] | 5.54 [5.32, 5.79] | 2.6% | 1.05 [1.01, 1.19] | 1.07 [0.988, 1.70] | 0.173 | 3/10 | +/-12.7% | **no significant difference** |

Renderer used: ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/tool-switch?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.02); host CPU busy median 32.3% (max 94.9%, includes the browser under test).
