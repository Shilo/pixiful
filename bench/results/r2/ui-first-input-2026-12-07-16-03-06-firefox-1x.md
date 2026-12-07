# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-07T16:03:06.799Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 40 | 64.59 [57.49, 68.90] | 78.76 [71.22, 91.74] | 2.5% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/r2/index.js | 1 | 40 | 41.00 [39.25, 44.78] | 52.16 [50.99, 73.94] | 2.5% | 0.635 [0.581, 0.766] | 0.662 [0.568, 0.940] | 0.00136 | 8/8 | +/-21.9% | **faster** |

Renderer used: ui/first-input?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/first-input?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 1.02 ms (min 1.00, max 1.06); host CPU busy median 85.8% (max 88.5%, includes the browser under test).
