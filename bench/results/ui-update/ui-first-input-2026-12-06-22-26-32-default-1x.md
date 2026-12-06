# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-06T22:26:32.262Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 50 | 43.45 [39.88, 44.18] | 51.04 [47.96, 55.72] | 0.0% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 1 | 50 | 20.90 [19.84, 24.29] | 34.30 [29.80, 42.29] | 4.0% | 0.481 [0.454, 0.574] | 0.672 [0.576, 0.823] | 0.000365 | 10/10 | +/-18.2% | **faster** |
| ui/first-input?lib=/bench/browser/builds/ui-c/index.js | 1 | 50 | 25.64 [20.89, 27.55] | 34.62 [30.96, 46.66] | 2.0% | 0.590 [0.483, 0.690] | 0.678 [0.636, 0.861] | 0.000365 | 10/10 | +/-29.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/integ/index.js | 121.2 | 126.0 | 260.0 | 9.86 | 90.08 | 31.32 | 3.32 | 2160.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 114.9 | 136.0 | 246.0 | 9.58 | 38.56 | 23.93 | 3.93 | 2104.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/ui-c/index.js | 112.1 | 106.0 | 196.0 | 8.16 | 31.83 | 29.79 | 4.26 | 3818.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.445, max 0.510); host CPU busy median 48.0% (max 61.6%, includes the browser under test).
