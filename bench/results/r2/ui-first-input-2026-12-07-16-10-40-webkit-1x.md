# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-07T16:10:40.072Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: webkit 27.2, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: Apple GPU; WebGPU: unavailable
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 40 | 75.27 [74.70, 75.51] | 77.81 [76.42, 90.28] | 20.0% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/r2/index.js | 1 | 40 | 75.58 [75.05, 76.36] | 80.43 [77.99, 91.44] | 10.0% | 1.00 [0.999, 1.01] | 1.03 [0.887, 1.18] | 0.431 | 2/8 | +/-1.1% | **equivalent** |

Renderer used: ui/first-input?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/first-input?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.02); host CPU busy median 44.4% (max 58.8%, includes the browser under test).
