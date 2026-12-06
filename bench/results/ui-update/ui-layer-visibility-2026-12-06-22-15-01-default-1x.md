# Browser bench: ui-layer-visibility

B4 toggle layer visibility (eye click), 64x64 x 32 layers

- Date: 2026-12-06T22:15:01.399Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/layer-visibility?lib=/bench/browser/builds/integ/index.js (baseline) | 16 | 640 | 0.697 [0.678, 0.720] | 1.14 [1.06, 1.23] | 2.5% |  |  |  |  |  |  |
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js | 16 | 640 | 2.70 [2.56, 2.77] | 4.20 [4.07, 4.44] | 0.6% | 3.87 [3.24, 4.33] | 3.68 [3.20, 4.09] | 0.000363 | 0/10 | +/-23.0% | **slower** |
| ui/layer-visibility?lib=/bench/browser/builds/ui-c/index.js | 16 | 640 | 0.520 [0.500, 0.545] | 0.915 [0.845, 0.970] | 2.8% | 0.746 [0.638, 0.835] | 0.802 [0.666, 0.887] | 0.0113 | 10/10 | +/-21.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/layer-visibility?lib=/bench/browser/builds/integ/index.js | 225.6 | 64.00 | 64.00 | 16.01 | 42.52 | 99.36 | 2.96 | 1874.0 | 0.00 | 0.00 |
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js | 219.2 | 192.0 | 320.0 | 27.74 | 81.64 | 112.9 | 2.88 | 1858.0 | 0.00 | 0.00 |
| ui/layer-visibility?lib=/bench/browser/builds/ui-c/index.js | 242.3 | 64.00 | 64.00 | 11.47 | 34.68 | 85.85 | 4.23 | 1682.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.620 ms (min 0.445, max 0.795); host CPU busy median 73.3% (max 80.5%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 8.
