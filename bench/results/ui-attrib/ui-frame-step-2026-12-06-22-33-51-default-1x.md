# Browser bench: ui-frame-step

B5 next frame ('.') through a 64-frame animation, timeline open

- Date: 2026-12-06T22:33:51.090Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/frame-step?lib=/bench/browser/builds/integ/index.js (baseline) | 16 | 640 | 0.855 [0.840, 0.865] | 1.27 [1.22, 1.32] | 6.6% |  |  |  |  |  |  |
| ui/frame-step?lib=/bench/browser/builds/c-only/index.js | 16 | 640 | 0.490 [0.485, 0.495] | 0.725 [0.700, 0.750] | 7.7% | 0.573 [0.544, 0.598] | 0.571 [0.517, 0.646] | 0.000361 | 10/10 | +/-7.0% | **faster** |
| ui/frame-step?lib=/bench/browser/builds/ui-c/index.js | 16 | 640 | 0.490 [0.485, 0.495] | 0.825 [0.760, 0.975] | 9.2% | 0.573 [0.558, 0.590] | 0.650 [0.537, 1.14] | 0.000361 | 10/10 | +/-4.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/frame-step?lib=/bench/browser/builds/integ/index.js | 177.6 | 128.0 | 128.0 | 13.77 | 32.15 | 36.38 | 2.89 | 1070.0 | 0.00 | 0.00 |
| ui/frame-step?lib=/bench/browser/builds/c-only/index.js | 165.4 | 65.00 | 65.00 | 5.99 | 4.38 | 27.92 | 4.13 | 878.0 | 0.00 | 0.00 |
| ui/frame-step?lib=/bench/browser/builds/ui-c/index.js | 170.2 | 65.00 | 65.00 | 5.93 | 4.53 | 28.14 | 4.20 | 878.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.440, max 0.590); host CPU busy median 51.1% (max 56.7%, includes the browser under test). Rounds over 1.25x the median calibration: 4.
