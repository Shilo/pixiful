# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-07T00:18:21.146Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/base/index.js (baseline) | 1 | 50 | 27.98 [26.77, 29.91] | 51.18 [34.40, 56.28] | 8.0% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/layout/index.js | 1 | 50 | 25.85 [24.63, 26.82] | 31.29 [29.98, 41.81] | 4.0% | 0.924 [0.830, 0.994] | 0.611 [0.552, 0.941] | 0.0640 | 8/10 | +/-13.8% | **no significant difference** |
| ui/first-input?lib=/bench/browser/builds/final/index.js | 1 | 50 | 24.91 [24.59, 25.94] | 36.08 [30.66, 47.75] | 8.0% | 0.890 [0.831, 0.949] | 0.705 [0.584, 1.20] | 0.0624 | 9/10 | +/-10.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/base/index.js | 103.4 | 106.0 | 197.0 | 7.47 | 30.22 | 26.06 | 4.49 | 3833.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/layout/index.js | 100.9 | 86.00 | 121.0 | 6.28 | 23.52 | 23.55 | 4.48 | 3833.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/final/index.js | 95.74 | 86.00 | 121.0 | 6.40 | 23.93 | 23.55 | 4.49 | 3833.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.445, max 0.465); host CPU busy median 19.4% (max 34.9%, includes the browser under test).
