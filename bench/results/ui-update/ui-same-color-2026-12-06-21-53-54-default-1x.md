# Browser bench: ui-same-color

Bs same color again (quick swatch), 64x64 x 8 layers

- Date: 2026-12-06T21:53:54.136Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## same=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/color-change?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 0.290 [0.280, 0.300] | 0.715 [0.577, 0.745] | 6.5% |  |  |  |  |  |  |
| ui/color-change?lib=/bench/browser/builds/ca0823c/index.js | 20 | 800 | 2.48 [2.29, 2.58] | 6.96 [6.79, 7.11] | 11.8% | 8.54 [7.32, 9.70] | 9.74 [9.10, 12.87] | 0.000365 | 0/10 | +/-22.3% | **slower** |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 0.290 [0.275, 0.305] | 0.720 [0.650, 0.795] | 7.1% | 1.00 [0.874, 1.18] | 1.01 [0.713, 1.45] | 0.791 | 6/10 | +/-23.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/color-change?lib=/bench/browser/builds/integ/index.js | 165.0 | 160.0 | 161.0 | 17.37 | 28.31 | 9.53 | 2.67 | 626.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/ca0823c/index.js | 207.1 | 320.0 | 481.0 | 39.94 | 122.1 | 94.22 | 2.89 | 850.0 | 0.00 | 0.00 |
| ui/color-change?lib=/bench/browser/builds/ui-c/index.js | 210.9 | 160.0 | 162.0 | 17.36 | 27.47 | 8.99 | 2.68 | 626.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.445, max 1.53); host CPU busy median 47.7% (max 53.0%, includes the browser under test). Rounds over 1.25x the median calibration: 2.
