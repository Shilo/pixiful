# Browser bench: ui-zen-tool-switch

B1z tool switch by keyboard shortcut in zen mode, 64x64 x 8 layers

- Date: 2026-12-07T00:15:16.237Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?zen=1&lib=/bench/browser/builds/base/index.js (baseline) | 20 | 800 | 34.43 [32.67, 36.47] | 88.89 [85.47, 91.71] | 0.5% |  |  |  |  |  |  |
| ui/tool-switch?zen=1&lib=/bench/browser/builds/layout/index.js | 20 | 800 | 33.97 [32.78, 35.61] | 82.13 [79.03, 84.89] | 1.1% | 0.987 [0.725, 1.38] | 0.924 [0.832, 1.09] | 0.678 | 6/10 | +/-58.1% | **no significant difference** |
| ui/tool-switch?zen=1&lib=/bench/browser/builds/final/index.js | 20 | 800 | 22.65 [21.79, 23.42] | 49.69 [48.56, 52.38] | 0.4% | 0.658 [0.424, 0.758] | 0.559 [0.523, 0.629] | 0.0146 | 9/10 | +/-51.5% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?zen=1&lib=/bench/browser/builds/base/index.js | 516.0 | 673.0 | 1238.0 | 291.7 | 3784.7 | 836.7 | 3.92 | 1186.0 | 32.00 | 2080.9 |
| ui/tool-switch?zen=1&lib=/bench/browser/builds/layout/index.js | 541.6 | 400.0 | 603.0 | 173.0 | 1978.0 | 626.7 | 3.64 | 1356.0 | 16.00 | 1073.3 |
| ui/tool-switch?zen=1&lib=/bench/browser/builds/final/index.js | 517.3 | 400.0 | 610.0 | 167.3 | 732.8 | 655.8 | 4.21 | 4687.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 0.995, max 1.38); host CPU busy median 43.9% (max 54.5%, includes the browser under test). Rounds over 1.25x the median calibration: 7.
