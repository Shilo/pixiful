# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-06T22:23:05.406Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `default`, CPU throttle 6x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="png", res=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/before/index.js (baseline) | 1 | 15 | 67.27 [63.21, 73.62] | 96.55 [73.36, 101.3] | 13.3% |  |  |  |  |  |  |
| load/open-image | 1 | 15 | 65.75 [54.90, 67.58] | 93.66 [69.31, 95.65] | 13.3% | 0.977 [0.771, 1.23] | 0.970 [0.684, 1.25] | 0.593 | 4/5 | +/-40.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/before/index.js | 81.71 | 25.00 | 48.00 | 11.76 | 123.7 | 137.4 | 2.72 | 691.0 | 5.00 | 307.7 |
| load/open-image | 75.14 | 25.00 | 49.00 | 12.11 | 120.6 | 122.4 | 2.70 | 691.0 | 3.00 | 219.5 |

Machine load: calibration loop median 1.79 ms (min 1.59, max 1.99); host CPU busy median 51.5% (max 59.2%, includes the browser under test).

## format="png", res=1080

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/before/index.js (baseline) | 1 | 15 | 297.4 [288.9, 304.3] | 328.4 [307.0, 335.0] | 6.7% |  |  |  |  |  |  |
| load/open-image | 1 | 15 | 319.6 [309.5, 334.5] | 340.5 [331.6, 340.9] | 6.7% | 1.07 [1.02, 1.13] | 1.04 [0.990, 1.11] | 0.0366 | 0/5 | +/-7.6% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/before/index.js | 152.4 | 24.00 | 72.00 | 9.08 | 160.0 | 367.7 | 3.47 | 593.0 | 4.00 | 469.6 |
| load/open-image | 150.2 | 24.00 | 67.00 | 10.68 | 174.3 | 393.2 | 3.46 | 593.0 | 4.00 | 539.7 |

Machine load: calibration loop median 1.61 ms (min 1.59, max 1.62); host CPU busy median 31.6% (max 32.4%, includes the browser under test).

## format="png", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/before/index.js (baseline) | 1 | 15 | 1462.8 [1108.5, 1868.9] | 2089.5 [1771.1, 2269.0] | 0.0% |  |  |  |  |  |  |
| load/open-image | 1 | 15 | 1437.1 [1218.1, 1796.1] | 2050.5 [1812.9, 2191.8] | 0.0% | 0.982 [0.842, 1.40] | 0.981 [0.799, 1.15] | 0.593 | 2/5 | +/-43.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/before/index.js | 397.2 | 24.00 | 71.00 | 14.64 | 258.4 | 2070.9 | 2.77 | 529.0 | 17.00 | 2714.8 |
| load/open-image | 391.2 | 24.00 | 71.00 | 11.50 | 254.4 | 2236.3 | 2.76 | 529.0 | 16.00 | 2707.1 |

Machine load: calibration loop median 1.60 ms (min 1.60, max 1.61); host CPU busy median 43.2% (max 51.9%, includes the browser under test).
