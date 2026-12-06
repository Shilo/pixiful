# Browser bench: ui-layer-select

B4s select a layer (row click), 64x64 x 32 layers

- Date: 2026-12-06T22:10:27.405Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/layer-select?lib=/bench/browser/builds/integ/index.js (baseline) | 16 | 640 | 0.375 [0.365, 0.390] | 1.12 [1.09, 1.15] | 13.8% |  |  |  |  |  |  |
| ui/layer-select?lib=/bench/browser/builds/ca0823c/index.js | 16 | 640 | 2.03 [1.95, 2.11] | 5.20 [4.68, 6.06] | 7.3% | 5.41 [4.38, 6.69] | 4.66 [3.12, 8.47] | 0.000365 | 0/10 | +/-35.4% | **slower** |
| ui/layer-select?lib=/bench/browser/builds/ui-c/index.js | 16 | 640 | 0.270 [0.260, 0.280] | 0.770 [0.740, 0.795] | 13.6% | 0.720 [0.613, 0.836] | 0.691 [0.485, 1.08] | 0.0173 | 8/10 | +/-24.7% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/layer-select?lib=/bench/browser/builds/integ/index.js | 182.2 | 64.00 | 64.00 | 8.44 | 36.49 | 35.22 | 3.63 | 1250.0 | 0.00 | 0.00 |
| ui/layer-select?lib=/bench/browser/builds/ca0823c/index.js | 190.9 | 192.0 | 320.0 | 17.60 | 70.87 | 59.92 | 3.23 | 1234.0 | 0.00 | 0.00 |
| ui/layer-select?lib=/bench/browser/builds/ui-c/index.js | 208.1 | 0.00 | 64.00 | 0.00 | 4.76 | 25.91 | 3.36 | 1058.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.475 ms (min 0.445, max 1.57); host CPU busy median 47.6% (max 52.7%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 6, 8, 10.
