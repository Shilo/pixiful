# Browser bench: ui-tool-switch

B1 tool switch by keyboard shortcut (B E G I U M V), 64x64 x 8 layers

- Date: 2026-12-06T22:28:22.398Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/tool-switch?lib=/bench/browser/builds/integ/index.js (baseline) | 20 | 800 | 3.56 [3.49, 3.66] | 7.52 [7.28, 8.03] | 3.0% |  |  |  |  |  |  |
| ui/tool-switch?lib=/bench/browser/builds/c-only/index.js | 20 | 800 | 3.46 [3.40, 3.58] | 7.31 [6.94, 7.95] | 2.6% | 0.973 [0.865, 1.09] | 0.972 [0.588, 1.16] | 0.623 | 7/10 | +/-17.8% | **no significant difference** |
| ui/tool-switch?lib=/bench/browser/builds/ui-c/index.js | 20 | 800 | 1.79 [1.77, 1.84] | 3.77 [3.49, 4.34] | 4.4% | 0.502 [0.434, 0.568] | 0.501 [0.286, 0.795] | 0.000365 | 10/10 | +/-21.2% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/tool-switch?lib=/bench/browser/builds/integ/index.js | 139.8 | 444.0 | 892.0 | 36.92 | 455.5 | 125.0 | 4.37 | 1613.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/c-only/index.js | 149.4 | 376.0 | 676.0 | 31.90 | 468.9 | 120.7 | 4.06 | 1260.0 | 0.00 | 0.00 |
| ui/tool-switch?lib=/bench/browser/builds/ui-c/index.js | 150.3 | 376.0 | 676.0 | 27.18 | 118.0 | 109.1 | 3.89 | 4682.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.440, max 0.750); host CPU busy median 48.8% (max 56.1%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 6.
