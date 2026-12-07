# Browser bench: ui-pencil-stroke

B2 pencil stroke, 120 pointer moves per stroke, 64x64 x 8 layers, Layers panel open

- Date: 2026-12-07T16:11:10.892Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 2880 | 30.58 [30.54, 30.62] | 31.94 [31.80, 32.14] | 4.4% |  |  |  |  |  |  |
| ui/pencil-stroke?lib=/bench/browser/builds/r2/index.js | 1 | 2880 | 30.52 [30.50, 30.54] | 31.74 [31.66, 31.84] | 2.9% | 0.998 [0.996, 1.00] | 0.994 [0.696, 1.00] | 0.372 | 5/8 | +/-0.3% | **equivalent** |

Renderer used: ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/pencil-stroke?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.00); host CPU busy median 24.3% (max 50.6%, includes the browser under test).
