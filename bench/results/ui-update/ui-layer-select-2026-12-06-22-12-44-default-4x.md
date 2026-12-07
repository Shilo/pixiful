# Browser bench: ui-layer-select

B4s select a layer (row click), 64x64 x 32 layers

- Date: 2026-12-06T22:12:44.535Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/layer-select?lib=/bench/browser/builds/integ/index.js (baseline) | 16 | 640 | 1.63 [1.62, 1.64] | 5.42 [3.57, 9.43] | 9.4% |  |  |  |  |  |  |
| ui/layer-select?lib=/bench/browser/builds/ca0823c/index.js | 16 | 640 | 9.90 [9.77, 10.09] | 32.84 [30.84, 40.83] | 24.7% | 6.09 [5.33, 6.69] | 6.06 [3.54, 11.23] | 0.000365 | 0/10 | +/-17.6% | **slower** |
| ui/layer-select?lib=/bench/browser/builds/ui-c/index.js | 16 | 640 | 1.22 [1.21, 1.23] | 3.03 [2.27, 4.58] | 15.6% | 0.751 [0.675, 0.770] | 0.560 [0.327, 0.945] | 0.000365 | 10/10 | +/-9.8% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/layer-select?lib=/bench/browser/builds/integ/index.js | 686.2 | 64.00 | 64.00 | 33.23 | 175.2 | 137.2 | 3.63 | 1250.0 | 1.00 | 50.54 |
| ui/layer-select?lib=/bench/browser/builds/ca0823c/index.js | 553.2 | 192.0 | 320.0 | 91.57 | 328.2 | 276.2 | 3.20 | 1234.0 | 0.00 | 0.00 |
| ui/layer-select?lib=/bench/browser/builds/ui-c/index.js | 631.7 | 0.00 | 64.00 | 0.00 | 19.10 | 112.5 | 3.36 | 1058.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.24); host CPU busy median 51.2% (max 57.0%, includes the browser under test).
