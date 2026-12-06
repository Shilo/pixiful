# Browser bench: ui-pencil-stroke

B2 pencil stroke, 120 pointer moves per stroke, 64x64 x 8 layers, Layers panel open

- Date: 2026-12-06T21:58:36.244Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/pencil-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 3600 | 0.165 [0.160, 0.165] | 0.340 [0.325, 0.360] | 12.9% |  |  |  |  |  |  |
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 3600 | 0.150 [0.150, 0.150] | 0.315 [0.305, 0.325] | 14.6% | 0.909 [0.882, 0.941] | 0.926 [0.864, 0.969] | 0.0413 | 10/10 | +/-4.7% | **faster** |
| ui/pencil-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 3600 | 0.165 [0.165, 0.165] | 0.340 [0.330, 0.350] | 14.8% | 1.00 [1.00, 1.03] | 1.00 [0.920, 1.06] | 0.610 | 3/10 | +/-2.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/pencil-stroke?lib=/bench/browser/builds/integ/index.js | 184.9 | 33.00 | 138.0 | 3.06 | 60.17 | 140.1 | 3.42 | 629.0 | 0.00 | 0.00 |
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js | 149.3 | 33.00 | 131.0 | 2.92 | 37.22 | 135.0 | 3.24 | 637.0 | 0.00 | 0.00 |
| ui/pencil-stroke?lib=/bench/browser/builds/ui-c/index.js | 172.7 | 27.00 | 126.0 | 2.19 | 37.69 | 140.1 | 3.70 | 626.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.475 ms (min 0.445, max 1.24); host CPU busy median 47.1% (max 50.0%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 5, 6, 10.
