# Browser bench: ui-zen-tool-switch

B1z tool switch by keyboard shortcut in zen mode, 64x64 x 8 layers

- Date: 2026-12-07T00:13:20.836Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?zen=1&lib=/bench/browser/builds/base/index.js (baseline) | 20 | 800 | 4.38 [4.23, 4.51] | 10.45 [9.05, 11.54] | 6.0% |  |  |  |  |  |  |
| ui/tool-switch?zen=1&lib=/bench/browser/builds/layout/index.js | 20 | 800 | 5.69 [5.22, 6.22] | 27.52 [16.53, 36.08] | 6.5% | 1.30 [0.981, 1.77] | 2.63 [1.07, 4.46] | 0.281 | 2/10 | +/-52.3% | **no significant difference** |
| ui/tool-switch?zen=1&lib=/bench/browser/builds/final/index.js | 20 | 800 | 3.11 [2.77, 3.32] | 11.03 [10.09, 14.82] | 5.0% | 0.711 [0.514, 0.984] | 1.06 [0.686, 2.40] | 0.281 | 7/10 | +/-59.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?zen=1&lib=/bench/browser/builds/base/index.js | 134.5 | 672.0 | 1150.0 | 44.26 | 577.2 | 143.4 | 3.76 | 1582.0 | 0.00 | 0.00 |
| ui/tool-switch?zen=1&lib=/bench/browser/builds/layout/index.js | 132.6 | 400.0 | 595.0 | 33.81 | 363.0 | 128.9 | 3.57 | 4687.0 | 0.00 | 0.00 |
| ui/tool-switch?zen=1&lib=/bench/browser/builds/final/index.js | 135.3 | 400.0 | 594.0 | 40.27 | 178.6 | 160.5 | 3.59 | 4687.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.445, max 1.06); host CPU busy median 25.6% (max 54.0%, includes the browser under test). Rounds over 1.25x the median calibration: 2.
