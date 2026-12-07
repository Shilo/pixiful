# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-07T00:18:39.351Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/base/index.js (baseline) | 1 | 50 | 128.5 [124.2, 134.0] | 187.3 [150.5, 233.0] | 8.0% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/layout/index.js | 1 | 50 | 119.4 [114.3, 124.2] | 147.2 [132.5, 150.0] | 0.0% | 0.929 [0.868, 0.973] | 0.786 [0.643, 0.978] | 0.0903 | 9/10 | +/-8.5% | **no significant difference** |
| ui/first-input?lib=/bench/browser/builds/final/index.js | 1 | 50 | 117.8 [113.4, 124.1] | 146.5 [133.5, 161.6] | 4.0% | 0.916 [0.876, 0.964] | 0.782 [0.592, 1.08] | 0.0903 | 9/10 | +/-7.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/base/index.js | 332.0 | 107.0 | 203.0 | 34.28 | 182.9 | 112.3 | 4.70 | 2028.0 | 6.00 | 568.1 |
| ui/first-input?lib=/bench/browser/builds/layout/index.js | 348.4 | 93.00 | 133.0 | 31.17 | 167.9 | 105.8 | 4.73 | 2035.0 | 6.00 | 523.3 |
| ui/first-input?lib=/bench/browser/builds/final/index.js | 336.4 | 93.00 | 133.0 | 29.76 | 178.2 | 108.2 | 4.74 | 2035.0 | 6.00 | 544.8 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.06); host CPU busy median 17.7% (max 29.5%, includes the browser under test).
