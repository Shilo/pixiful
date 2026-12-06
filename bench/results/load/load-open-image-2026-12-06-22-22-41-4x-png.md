# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-06T22:22:41.510Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 4x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="png", res=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/before/index.js (baseline) | 1 | 15 | 48.95 [40.46, 53.20] | 59.79 [53.41, 61.83] | 0.0% |  |  |  |  |  |  |
| load/open-image | 1 | 15 | 39.95 [37.65, 45.39] | 111.4 [46.53, 142.7] | 13.3% | 0.816 [0.746, 1.04] | 1.86 [0.752, 2.31] | 0.593 | 3/5 | +/-26.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/before/index.js | 82.67 | 25.00 | 50.00 | 8.43 | 79.95 | 89.88 | 2.73 | 691.0 | 0.00 | 0.00 |
| load/open-image | 77.67 | 25.00 | 52.00 | 7.27 | 71.38 | 74.59 | 2.71 | 691.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.20); host CPU busy median 63.1% (max 71.8%, includes the browser under test).

## format="png", res=1080

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/before/index.js (baseline) | 1 | 15 | 203.5 [190.7, 222.5] | 231.9 [221.6, 237.8] | 0.0% |  |  |  |  |  |  |
| load/open-image | 1 | 15 | 214.6 [204.7, 228.1] | 245.7 [229.4, 259.5] | 6.7% | 1.05 [0.941, 1.19] | 1.06 [1.01, 1.09] | 0.593 | 1/5 | +/-18.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/before/index.js | 166.0 | 25.00 | 73.00 | 6.05 | 102.1 | 242.7 | 3.27 | 563.0 | 3.00 | 303.5 |
| load/open-image | 155.3 | 24.00 | 70.00 | 7.07 | 116.6 | 263.7 | 3.26 | 563.0 | 3.00 | 331.4 |

Machine load: calibration loop median 1.18 ms (min 1.01, max 1.22); host CPU busy median 45.6% (max 59.3%, includes the browser under test).
