# Browser bench: ui-frame-step

B5 next frame ('.') through a 64-frame animation, timeline open

- Date: 2026-12-06T22:18:52.514Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/frame-step?lib=/bench/browser/builds/integ/index.js (baseline) | 16 | 640 | 0.900 [0.885, 0.915] | 1.47 [1.34, 1.64] | 5.8% |  |  |  |  |  |  |
| ui/frame-step?lib=/bench/browser/builds/ca0823c/index.js | 16 | 640 | 1.95 [1.93, 1.96] | 3.06 [2.81, 3.19] | 9.4% | 2.16 [2.06, 2.28] | 2.08 [1.41, 2.51] | 0.000361 | 0/10 | +/-7.4% | **slower** |
| ui/frame-step?lib=/bench/browser/builds/ui-c/index.js | 16 | 640 | 0.495 [0.490, 0.505] | 0.765 [0.725, 0.825] | 6.4% | 0.550 [0.530, 0.576] | 0.520 [0.381, 0.626] | 0.000361 | 10/10 | +/-6.2% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/frame-step?lib=/bench/browser/builds/integ/index.js | 170.3 | 128.0 | 128.0 | 15.55 | 34.76 | 39.44 | 2.90 | 1070.0 | 0.00 | 0.00 |
| ui/frame-step?lib=/bench/browser/builds/ca0823c/index.js | 152.8 | 512.0 | 704.0 | 20.43 | 63.25 | 56.65 | 3.47 | 1054.0 | 0.00 | 0.00 |
| ui/frame-step?lib=/bench/browser/builds/ui-c/index.js | 158.3 | 65.00 | 65.00 | 6.03 | 4.50 | 29.07 | 4.19 | 878.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.570); host CPU busy median 44.8% (max 48.8%, includes the browser under test). Rounds over 1.25x the median calibration: 1.
