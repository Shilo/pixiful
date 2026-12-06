# Browser bench: ui-pencil-stroke

B2 pencil stroke, 120 pointer moves per stroke, 64x64 x 8 layers, Layers panel open

- Date: 2026-12-06T19:51:33.750Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## profile=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1800 | 0.140 [0.140, 0.145] | 0.380 [0.350, 0.400] | 12.6% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js | 134.5 | 33.00 | 130.0 | 2.78 | 34.65 | 133.7 | 3.14 | 637.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.450, max 0.560); host CPU busy median 24.4% (max 44.9%, includes the browser under test).
