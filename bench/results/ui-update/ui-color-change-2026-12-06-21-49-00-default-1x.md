# Browser bench: ui-color-change

Bc color change by clicking a quick swatch, 64x64 x 8 layers

- Date: 2026-12-06T21:49:00.228Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/color-change?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 2.02 [1.95, 2.08] | 4.72 [4.67, 4.82] | 1.4% |  |  |  |  |  |  |
| ui/color-change?lib=/bench/browser/builds/ca0823c/index.js | 20 | 800 | 3.40 [3.20, 3.52] | 8.55 [7.23, 8.88] | 6.6% | 1.68 [1.43, 1.94] | 1.81 [1.45, 1.89] | 0.00341 | 0/10 | +/-24.0% | **slower** |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 1.21 [1.15, 1.26] | 3.12 [3.04, 3.18] | 6.0% | 0.597 [0.515, 0.739] | 0.661 [0.595, 0.700] | 0.00361 | 9/10 | +/-29.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/color-change?lib=/bench/browser/builds/integ/index.js | 166.7 | 320.0 | 401.0 | 44.56 | 151.2 | 79.61 | 3.10 | 866.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/ca0823c/index.js | 163.8 | 480.0 | 801.0 | 45.65 | 192.3 | 107.7 | 3.02 | 850.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 207.4 | 240.0 | 401.0 | 21.08 | 82.94 | 48.61 | 2.76 | 626.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.500 ms (min 0.445, max 1.52); host CPU busy median 45.2% (max 50.4%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 3, 5, 9.
