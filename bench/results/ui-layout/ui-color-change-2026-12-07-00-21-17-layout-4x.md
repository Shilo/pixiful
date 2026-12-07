# Browser bench: ui-color-change

Bc color change by clicking a quick swatch, 64x64 x 8 layers

- Date: 2026-12-07T00:21:17.941Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/color-change?lib=/bench/browser/builds/base/index.js (baseline) | 20 | 800 | 3.68 [3.62, 3.82] | 9.44 [8.84, 10.38] | 6.9% |  |  |  |  |  |  |
| ui/color-change?lib=/bench/browser/builds/layout/index.js | 20 | 800 | 3.40 [3.24, 3.43] | 10.03 [9.12, 12.71] | 10.1% | 0.925 [0.830, 0.996] | 1.06 [0.899, 1.40] | 0.483 | 7/10 | +/-14.0% | **no significant difference** |
| ui/color-change?lib=/bench/browser/builds/final/index.js | 20 | 800 | 3.61 [3.43, 3.78] | 10.17 [9.26, 13.81] | 5.0% | 0.982 [0.839, 1.14] | 1.08 [0.938, 1.50] | 0.733 | 4/10 | +/-24.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/color-change?lib=/bench/browser/builds/base/index.js | 358.5 | 240.0 | 299.0 | 57.89 | 194.6 | 141.5 | 2.97 | 626.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/layout/index.js | 358.0 | 240.0 | 313.0 | 55.12 | 187.4 | 141.5 | 2.98 | 626.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/final/index.js | 376.8 | 240.0 | 319.0 | 63.29 | 211.1 | 147.7 | 2.97 | 626.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 0.990, max 1.81); host CPU busy median 19.5% (max 30.7%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 9.
