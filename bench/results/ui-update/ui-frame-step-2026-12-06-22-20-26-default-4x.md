# Browser bench: ui-frame-step

B5 next frame ('.') through a 64-frame animation, timeline open

- Date: 2026-12-06T22:20:26.710Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/frame-step?lib=/bench/browser/builds/integ/index.js (baseline) | 16 | 640 | 4.00 [3.83, 4.04] | 22.33 [11.94, 26.45] | 13.1% |  |  |  |  |  |  |
| ui/frame-step?lib=/bench/browser/builds/ca0823c/index.js | 16 | 640 | 13.29 [12.70, 14.83] | 51.39 [45.76, 54.29] | 1.7% | 3.32 [2.91, 6.82] | 2.30 [1.85, 5.54] | 0.000365 | 0/10 | +/-83.8% | **slower** |
| ui/frame-step?lib=/bench/browser/builds/ui-c/index.js | 16 | 640 | 2.20 [2.18, 2.21] | 4.25 [4.00, 4.62] | 8.1% | 0.550 [0.502, 0.599] | 0.190 [0.156, 0.475] | 0.000365 | 10/10 | +/-13.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/frame-step?lib=/bench/browser/builds/integ/index.js | 747.4 | 128.0 | 128.0 | 59.63 | 158.4 | 173.8 | 2.89 | 1070.0 | 0.00 | 0.00 |
| ui/frame-step?lib=/bench/browser/builds/ca0823c/index.js | 593.0 | 512.0 | 704.0 | 145.0 | 499.1 | 335.6 | 3.13 | 1054.0 | 0.00 | 0.00 |
| ui/frame-step?lib=/bench/browser/builds/ui-c/index.js | 606.2 | 65.00 | 65.00 | 26.02 | 20.66 | 135.6 | 4.13 | 878.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.19); host CPU busy median 45.3% (max 64.3%, includes the browser under test).
