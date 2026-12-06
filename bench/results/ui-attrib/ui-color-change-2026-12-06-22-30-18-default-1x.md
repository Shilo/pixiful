# Browser bench: ui-color-change

Bc color change by clicking a quick swatch, 64x64 x 8 layers

- Date: 2026-12-06T22:30:18.915Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/color-change?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 1.20 [1.17, 1.23] | 2.90 [2.47, 4.04] | 5.5% |  |  |  |  |  |  |
| ui/color-change?lib=/bench/browser/builds/c-only/index.js | 20 | 800 | 0.780 [0.765, 0.805] | 1.57 [1.51, 1.64] | 2.9% | 0.650 [0.596, 0.714] | 0.541 [0.353, 0.771] | 0.000363 | 10/10 | +/-13.7% | **faster** |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 0.765 [0.750, 0.785] | 2.32 [1.91, 2.92] | 6.5% | 0.637 [0.588, 0.695] | 0.799 [0.469, 1.27] | 0.000363 | 10/10 | +/-12.6% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/color-change?lib=/bench/browser/builds/integ/index.js | 136.5 | 320.0 | 401.0 | 26.78 | 93.18 | 48.42 | 3.10 | 866.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/c-only/index.js | 145.3 | 240.0 | 401.0 | 13.06 | 43.55 | 34.52 | 2.76 | 626.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 132.9 | 240.0 | 401.0 | 14.59 | 48.48 | 35.86 | 2.76 | 626.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.445, max 0.675); host CPU busy median 44.7% (max 50.7%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 4.
