# Browser bench: ui-layer-visibility

B4 toggle layer visibility (eye click), 64x64 x 32 layers

- Date: 2026-12-06T19:45:51.655Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 16 | 640 | 35.02 [34.05, 35.95] | 46.79 [45.08, 48.05] | 0.2% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js | 1057.8 | 192.0 | 320.0 | 162.5 | 499.8 | 539.9 | 3.61 | 1858.0 | 1.00 | 57.56 |

Machine load: calibration loop median 1.20 ms (min 1.01, max 2.41); host CPU busy median 39.2% (max 43.2%, includes the browser under test). Rounds over 1.25x the median calibration: 10.
