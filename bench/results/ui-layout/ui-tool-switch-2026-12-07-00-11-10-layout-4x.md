# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-07T00:11:10.701Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/base/index.js (baseline) | 20 | 800 | 7.63 [7.43, 7.83] | 34.35 [31.48, 36.67] | 5.0% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/layout/index.js | 20 | 800 | 8.24 [8.04, 8.45] | 41.30 [39.47, 43.67] | 2.4% | 1.08 [0.907, 1.48] | 1.20 [0.960, 1.46] | 0.483 | 3/10 | +/-41.9% | **no significant difference** |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js | 20 | 800 | 8.72 [8.46, 9.04] | 40.15 [36.81, 41.77] | 3.0% | 1.14 [0.947, 1.33] | 1.17 [0.973, 1.39] | 0.483 | 3/10 | +/-27.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/base/index.js | 403.7 | 376.0 | 711.0 | 116.3 | 615.2 | 518.8 | 3.31 | 4682.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/layout/index.js | 372.6 | 240.0 | 253.0 | 86.13 | 396.2 | 445.5 | 4.47 | 4682.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js | 359.7 | 240.0 | 253.0 | 90.86 | 455.8 | 464.5 | 4.37 | 4682.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.04 ms (min 0.995, max 1.35); host CPU busy median 23.6% (max 44.3%, includes the browser under test). Rounds over 1.25x the median calibration: 9.
