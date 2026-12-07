# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-06T23:11:08.006Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, frames=4, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 24.69 [12.08, 43.35] | 59.15 [52.08, 65.06] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 2.13 [1.81, 2.80] | 52.92 [41.96, 125.7] | 8.8% | 0.0861 [0.0728, 0.170] | 0.895 [0.695, 2.34] | 0.0431 | 4/5 | +/-83.5% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/integ/index.js | 956.1 | 32.00 | 32.00 | 18.38 | 47.33 | 609.3 | 2.79 | 566.0 | 2.00 | 108.3 |
| ui/hd-frame-step?lib=/bench/browser/builds/ui-c/index.js | 694.3 | 20.00 | 20.00 | 5.96 | 6.62 | 547.5 | 3.28 | 518.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.17 ms (min 1.00, max 1.20); host CPU busy median 69.4% (max 74.4%, includes the browser under test).

## res=2160, frames=4, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 33.01 [18.62, 143.8] | 233.9 [207.6, 246.5] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 23.23 [3.51, 148.9] | 225.2 [217.2, 232.2] | 0.0% | 0.704 [0.208, 2.50] | 0.963 [0.932, 1.40] | 0.676 | 4/5 | +/-490.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/integ/index.js | 1262.3 | 32.00 | 32.00 | 15.63 | 41.17 | 1548.8 | 2.94 | 566.0 | 8.00 | 1192.2 |
| ui/hd-frame-step?lib=/bench/browser/builds/ui-c/index.js | 1269.8 | 20.00 | 20.00 | 8.70 | 9.32 | 1801.8 | 2.97 | 518.0 | 8.00 | 1470.3 |

Machine load: calibration loop median 1.04 ms (min 1.02, max 1.19); host CPU busy median 44.7% (max 70.3%, includes the browser under test).
