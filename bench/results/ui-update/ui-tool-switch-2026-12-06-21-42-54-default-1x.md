# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-06T21:42:54.436Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 3.74 [3.63, 3.88] | 7.95 [7.29, 10.41] | 5.5% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js | 20 | 800 | 2.18 [2.12, 2.27] | 3.69 [3.50, 3.84] | 1.8% | 0.584 [0.541, 0.626] | 0.464 [0.322, 0.549] | 0.000365 | 10/10 | +/-11.0% | **faster** |
| ui/tool-switch?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 1.98 [1.94, 2.05] | 3.36 [3.21, 3.61] | 2.4% | 0.530 [0.487, 0.571] | 0.423 [0.304, 0.502] | 0.000365 | 10/10 | +/-12.2% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/integ/index.js | 147.4 | 444.0 | 892.0 | 37.68 | 488.5 | 127.2 | 4.37 | 1517.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js | 148.2 | 444.0 | 744.0 | 38.62 | 167.7 | 125.1 | 3.15 | 5042.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/ui-c/index.js | 152.3 | 376.0 | 676.0 | 29.55 | 135.2 | 124.2 | 3.93 | 4682.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.790); host CPU busy median 56.8% (max 73.0%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 3, 6.
