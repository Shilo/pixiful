# Browser bench: ui-color-change

Bc color change by clicking a quick swatch, 64x64 x 8 layers

- Date: 2026-12-06T21:51:11.768Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/color-change?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 8.26 [7.88, 8.53] | 28.86 [27.63, 30.33] | 12.8% |  |  |  |  |  |  |
| ui/color-change?lib=/bench/browser/builds/ca0823c/index.js | 20 | 800 | 24.83 [23.28, 26.21] | 44.82 [42.68, 47.79] | 1.1% | 3.01 [1.56, 3.78] | 1.55 [1.34, 2.06] | 0.000879 | 0/10 | +/-88.2% | **slower** |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 5.45 [5.24, 5.64] | 10.13 [9.38, 15.42] | 4.8% | 0.660 [0.615, 0.722] | 0.351 [0.279, 0.737] | 0.00132 | 10/10 | +/-12.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/color-change?lib=/bench/browser/builds/integ/index.js | 573.5 | 320.0 | 401.0 | 136.2 | 560.8 | 252.2 | 3.10 | 866.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/ca0823c/index.js | 534.9 | 480.0 | 802.0 | 173.4 | 747.1 | 405.0 | 2.91 | 850.0 | 1.00 | 54.41 |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 553.9 | 240.0 | 401.0 | 80.09 | 262.1 | 188.2 | 2.75 | 626.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.04 ms (min 1.00, max 2.01); host CPU busy median 65.8% (max 80.3%, includes the browser under test). Rounds over 1.25x the median calibration: 3.
