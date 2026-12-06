# Browser bench: ui-layer-visibility

B4 toggle layer visibility (eye click), 64x64 x 32 layers

- Date: 2026-12-06T22:32:13.915Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/layer-visibility?lib=/bench/browser/builds/integ/index.js (baseline) | 16 | 640 | 0.450 [0.445, 0.460] | 0.780 [0.710, 0.825] | 6.9% |  |  |  |  |  |  |
| ui/layer-visibility?lib=/bench/browser/builds/c-only/index.js | 16 | 640 | 0.360 [0.355, 0.365] | 0.520 [0.500, 0.540] | 5.2% | 0.800 [0.734, 0.839] | 0.667 [0.434, 0.820] | 0.000365 | 10/10 | +/-10.0% | **faster** |
| ui/layer-visibility?lib=/bench/browser/builds/ui-c/index.js | 16 | 640 | 0.340 [0.335, 0.345] | 0.525 [0.505, 0.545] | 8.0% | 0.756 [0.710, 0.782] | 0.673 [0.461, 0.821] | 0.000365 | 10/10 | +/-7.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/layer-visibility?lib=/bench/browser/builds/integ/index.js | 201.2 | 64.00 | 64.00 | 11.31 | 30.38 | 66.90 | 2.97 | 1874.0 | 0.00 | 0.00 |
| ui/layer-visibility?lib=/bench/browser/builds/c-only/index.js | 205.8 | 64.00 | 64.00 | 8.37 | 24.98 | 61.04 | 4.23 | 1682.0 | 0.00 | 0.00 |
| ui/layer-visibility?lib=/bench/browser/builds/ui-c/index.js | 194.0 | 64.00 | 64.00 | 8.02 | 23.46 | 59.46 | 4.23 | 1682.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.440, max 0.540); host CPU busy median 42.9% (max 52.8%, includes the browser under test).
