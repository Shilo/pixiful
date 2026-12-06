# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-06T22:35:26.619Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 50 | 42.93 [37.69, 45.07] | 56.05 [49.09, 60.37] | 0.0% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/c-only/index.js | 1 | 50 | 35.66 [33.71, 43.11] | 58.67 [49.23, 77.22] | 4.0% | 0.830 [0.771, 1.10] | 1.05 [0.822, 1.50] | 0.427 | 6/10 | +/-29.3% | **no significant difference** |
| ui/first-input?lib=/bench/browser/builds/ui-c/index.js | 1 | 50 | 26.72 [23.37, 30.37] | 44.36 [34.43, 51.39] | 4.0% | 0.622 [0.547, 0.728] | 0.792 [0.659, 0.902] | 0.000656 | 10/10 | +/-22.7% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/integ/index.js | 129.4 | 126.0 | 260.0 | 9.78 | 89.45 | 31.54 | 3.28 | 2160.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/c-only/index.js | 122.2 | 106.0 | 198.0 | 7.70 | 78.18 | 28.45 | 3.25 | 2134.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/ui-c/index.js | 118.4 | 106.0 | 197.0 | 8.45 | 33.46 | 31.03 | 4.26 | 3818.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.445, max 1.19); host CPU busy median 56.0% (max 72.9%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 7.
