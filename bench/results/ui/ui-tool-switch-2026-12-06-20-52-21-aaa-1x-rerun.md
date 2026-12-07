# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-06T20:52:21.628Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 2
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 20 | 800 | 1.63 [1.62, 1.65] | 2.21 [2.12, 2.32] | 4.5% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js #2 | 20 | 800 | 1.65 [1.63, 1.67] | 2.69 [2.40, 2.83] | 7.1% | 1.01 [0.974, 1.06] | 1.22 [1.02, 1.33] | 1.00 | 4/10 | +/-6.1% | **no significant difference** |
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js #3 | 20 | 800 | 1.61 [1.59, 1.64] | 2.24 [2.18, 2.30] | 3.0% | 0.988 [0.955, 1.05] | 1.01 [0.891, 1.10] | 1.00 | 5/10 | +/-6.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js | 122.0 | 444.0 | 744.0 | 27.13 | 109.1 | 90.58 | 3.13 | 5042.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js #2 | 124.0 | 444.0 | 744.0 | 28.81 | 115.1 | 94.45 | 3.13 | 5042.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js #3 | 120.0 | 444.0 | 744.0 | 26.96 | 107.9 | 89.43 | 3.12 | 5042.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.475); host CPU busy median 28.3% (max 34.0%, includes the browser under test).
