# Browser bench: ui-hd-pan

HD hand-tool pan, 120 rAF-paced moves at 3 zoom steps above fit, 8 layers

- Date: 2026-12-06T22:45:00.745Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-pan?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.0750 [0.0750, 0.0750] | 0.0950 [0.0950, 0.105] | 8.1% |  |  |  |  |  |  |
| ui/hd-pan?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1200 | 0.0600 [0.0600, 0.0600] | 0.0900 [0.0850, 0.100] | 16.1% | 0.800 [0.800, 0.867] | 0.947 [0.824, 1.06] | 0.0351 | 5/5 | +/-5.9% | **faster** |
| ui/hd-pan?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.0750 [0.0750, 0.0750] | 0.140 [0.130, 0.155] | 15.8% | 1.00 [0.933, 1.07] | 1.48 [0.944, 2.13] | 1.00 | 3/5 | +/-10.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-pan?lib=/bench/browser/builds/integ/index.js | 455.4 | 2.00 | 124.0 | 0.249 | 28.89 | 74.44 | 3.37 | 634.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/ca0823c/index.js | 671.6 | 2.00 | 124.0 | 0.244 | 28.77 | 56.80 | 2.95 | 618.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/ui-c/index.js | 468.0 | 0.00 | 120.0 | 0.00 | 28.74 | 74.09 | 3.38 | 630.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.725 ms (min 0.450, max 2.97); host CPU busy median 46.2% (max 61.6%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 4.

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-pan?lib=/bench/browser/builds/integ/index.js (baseline) | 1 | 1200 | 0.0750 [0.0750, 0.0750] | 0.125 [0.115, 0.140] | 14.6% |  |  |  |  |  |  |
| ui/hd-pan?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1200 | 0.0650 [0.0650, 0.0650] | 0.0950 [0.0900, 0.100] | 9.6% | 0.867 [0.800, 0.867] | 0.758 [0.691, 0.832] | 0.0351 | 5/5 | +/-5.9% | **faster** |
| ui/hd-pan?lib=/bench/browser/builds/ui-c/index.js | 1 | 1200 | 0.0750 [0.0750, 0.0750] | 0.105 [0.100, 0.115] | 5.1% | 1.00 [0.938, 1.07] | 0.838 [0.780, 0.952] | 1.00 | 1/5 | +/-9.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-pan?lib=/bench/browser/builds/integ/index.js | 692.5 | 2.00 | 124.0 | 0.275 | 28.92 | 111.7 | 3.38 | 634.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/ca0823c/index.js | 1792.1 | 2.00 | 124.0 | 0.293 | 29.53 | 82.04 | 2.93 | 618.0 | 0.00 | 0.00 |
| ui/hd-pan?lib=/bench/browser/builds/ui-c/index.js | 738.0 | 0.00 | 120.0 | 0.00 | 29.45 | 110.6 | 3.38 | 630.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.540 ms (min 0.460, max 0.855); host CPU busy median 55.7% (max 63.8%, includes the browser under test). Rounds over 1.25x the median calibration: 3.
