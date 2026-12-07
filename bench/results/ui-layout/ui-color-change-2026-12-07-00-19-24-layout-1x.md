# Browser bench: ui-color-change

Bc color change by clicking a quick swatch, 64x64 x 8 layers

- Date: 2026-12-07T00:19:24.854Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/color-change?lib=/bench/browser/builds/base/index.js (baseline) | 20 | 800 | 0.875 [0.810, 1.04] | 4.34 [3.54, 4.71] | 3.3% |  |  |  |  |  |  |
| ui/color-change?lib=/bench/browser/builds/layout/index.js | 20 | 800 | 0.890 [0.845, 0.995] | 4.21 [3.48, 4.63] | 1.0% | 1.02 [0.470, 2.57] | 0.970 [0.673, 1.43] | 0.483 | 6/10 | +/-236.4% | **no significant difference** |
| ui/color-change?lib=/bench/browser/builds/final/index.js | 20 | 800 | 1.09 [0.950, 1.19] | 3.42 [3.24, 4.13] | 1.8% | 1.25 [0.720, 1.91] | 0.789 [0.694, 1.13] | 0.483 | 5/10 | +/-100.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/color-change?lib=/bench/browser/builds/base/index.js | 131.6 | 240.0 | 401.0 | 19.42 | 64.47 | 43.62 | 3.70 | 626.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/layout/index.js | 135.0 | 240.0 | 401.0 | 19.69 | 66.34 | 44.24 | 3.69 | 626.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/final/index.js | 136.8 | 240.0 | 401.0 | 19.66 | 64.50 | 45.20 | 3.70 | 626.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.440, max 0.515); host CPU busy median 21.4% (max 37.9%, includes the browser under test).
