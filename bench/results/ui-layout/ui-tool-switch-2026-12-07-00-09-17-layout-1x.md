# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-07T00:09:17.023Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/base/index.js (baseline) | 20 | 800 | 1.50 [1.47, 1.52] | 2.98 [2.71, 3.49] | 11.5% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/layout/index.js | 20 | 800 | 1.68 [1.67, 1.69] | 4.20 [3.21, 4.74] | 14.8% | 1.12 [1.05, 1.16] | 1.41 [0.780, 2.14] | 0.0890 | 2/10 | +/-7.1% | **no significant difference** |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js | 20 | 800 | 1.72 [1.70, 1.74] | 5.70 [5.40, 5.82] | 14.6% | 1.15 [1.08, 1.25] | 1.91 [1.02, 2.57] | 0.0685 | 2/10 | +/-11.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/base/index.js | 141.8 | 376.0 | 676.0 | 21.35 | 96.06 | 87.03 | 4.37 | 4682.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/layout/index.js | 128.9 | 240.0 | 244.0 | 17.85 | 75.10 | 87.04 | 4.38 | 4682.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/final/index.js | 121.3 | 240.0 | 244.0 | 19.36 | 83.17 | 92.74 | 4.39 | 4682.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.440, max 0.710); host CPU busy median 18.5% (max 42.4%, includes the browser under test). Rounds over 1.25x the median calibration: 10.
