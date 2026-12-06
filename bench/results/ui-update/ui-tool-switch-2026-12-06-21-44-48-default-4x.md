# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-06T21:44:48.342Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 39.92 [38.63, 41.71] | 79.35 [73.76, 87.80] | 3.8% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js | 20 | 800 | 22.51 [21.94, 22.96] | 49.91 [45.58, 56.47] | 4.0% | 0.564 [0.523, 0.635] | 0.629 [0.523, 0.767] | 0.000769 | 10/10 | +/-14.9% | **faster** |
| ui/tool-switch?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 20.35 [19.95, 20.78] | 37.63 [35.99, 45.22] | 3.4% | 0.510 [0.490, 0.554] | 0.474 [0.404, 0.628] | 0.000365 | 10/10 | +/-9.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/integ/index.js | 574.1 | 444.0 | 1055.0 | 204.5 | 3415.6 | 762.5 | 3.83 | 1277.0 | 16.00 | 1039.2 |
| ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js | 489.9 | 444.0 | 797.0 | 187.7 | 845.2 | 579.1 | 3.56 | 5042.0 | 2.00 | 192.5 |
| ui/tool-switch?lib=/bench/browser/builds/ui-c/index.js | 543.3 | 376.0 | 707.0 | 154.4 | 740.5 | 621.9 | 4.03 | 4682.0 | 1.00 | 70.28 |

Machine load: calibration loop median 1.01 ms (min 0.855, max 1.42); host CPU busy median 52.8% (max 82.2%, includes the browser under test). Rounds over 1.25x the median calibration: 1.
