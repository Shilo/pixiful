# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-08T02:16:18.590Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 20 | 480 | 30.66 [30.61, 30.74] | 32.10 [31.88, 33.41] | 6.0% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/r3-perf/index.js | 20 | 480 | 30.56 [30.48, 30.66] | 32.06 [31.80, 32.32] | 3.8% | 0.997 [0.994, 0.999] | 0.999 [0.972, 1.01] | 0.0927 | 5/6 | +/-0.4% | **equivalent** |

Renderer used: ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/tool-switch?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.52); host CPU busy median 34.3% (max 72.3%, includes the browser under test). Rounds over 1.25x the median calibration: 5.
