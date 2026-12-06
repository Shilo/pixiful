# Browser bench: ui-pencil-stroke

B2 pencil stroke, 120 pointer moves per stroke, 64x64 x 8 layers, Layers panel open

- Date: 2026-12-06T22:03:52.572Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/pencil-stroke?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 3600 | 0.810 [0.805, 0.820] | 16.33 [15.66, 17.12] | 14.8% |  |  |  |  |  |  |
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 3600 | 0.690 [0.645, 0.785] | 18.40 [17.48, 19.38] | 16.3% | 0.852 [0.755, 1.13] | 1.13 [1.03, 1.23] | 0.108 | 8/10 | +/-33.3% | **no significant difference** |
| ui/pencil-stroke?lib=/bench/browser/builds/ui-c/index.js | 1 | 3600 | 0.800 [0.795, 0.810] | 13.14 [12.06, 14.60] | 13.4% | 0.988 [0.927, 1.24] | 0.805 [0.565, 0.939] | 0.385 | 5/10 | +/-23.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/pencil-stroke?lib=/bench/browser/builds/integ/index.js | 524.6 | 31.00 | 158.0 | 16.00 | 385.1 | 617.4 | 3.70 | 629.0 | 5.00 | 316.9 |
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js | 454.3 | 31.00 | 146.0 | 15.76 | 227.6 | 585.2 | 3.11 | 637.0 | 0.00 | 0.00 |
| ui/pencil-stroke?lib=/bench/browser/builds/ui-c/index.js | 399.9 | 27.00 | 140.0 | 8.89 | 220.8 | 600.9 | 3.63 | 626.0 | 1.00 | 51.35 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.19); host CPU busy median 45.0% (max 55.7%, includes the browser under test).
