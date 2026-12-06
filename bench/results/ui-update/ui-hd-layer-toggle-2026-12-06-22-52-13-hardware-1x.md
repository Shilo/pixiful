# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-06T22:52:13.892Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 0.435 [0.400, 0.465] | 90.14 [14.39, 123.0] | 12.5% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 8 | 80 | 2.23 [1.68, 2.61] | 161.6 [3.55, 219.0] | 8.8% | 5.13 [3.66, 5.93] | 1.79 [0.0432, 9.66] | 0.0487 | 0/5 | +/-41.1% | **slower** |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 0.310 [0.293, 0.350] | 80.34 [1.32, 111.6] | 12.5% | 0.713 [0.643, 0.868] | 0.891 [0.770, 17.30] | 0.0487 | 5/5 | +/-23.9% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/integ/index.js | 432.6 | 16.00 | 16.00 | 2.81 | 7.23 | 754.7 | 3.24 | 850.0 | 6.00 | 546.1 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 581.1 | 48.00 | 80.00 | 4.96 | 15.73 | 2317.9 | 3.74 | 834.0 | 13.00 | 2353.9 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ui-c/index.js | 363.8 | 16.00 | 16.00 | 1.64 | 5.12 | 718.4 | 3.13 | 802.0 | 5.00 | 459.5 |

Machine load: calibration loop median 0.455 ms (min 0.450, max 0.510); host CPU busy median 54.1% (max 68.0%, includes the browser under test).

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 0.582 [0.555, 0.640] | 437.6 [264.2, 666.1] | 21.3% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 8 | 80 | 2.84 [2.73, 3.13] | 710.5 [248.1, 874.7] | 21.3% | 4.87 [4.42, 5.35] | 1.62 [0.199, 1.98] | 0.0487 | 0/5 | +/-14.6% | **slower** |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 0.470 [0.438, 0.578] | 421.6 [318.9, 689.3] | 20.0% | 0.807 [0.715, 0.913] | 0.963 [0.901, 1.18] | 0.0487 | 5/5 | +/-19.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/integ/index.js | 676.8 | 16.00 | 16.00 | 3.35 | 8.64 | 2515.4 | 3.19 | 850.0 | 7.00 | 2268.1 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 1701.8 | 48.00 | 80.00 | 6.50 | 21.74 | 10566.8 | 2.97 | 834.0 | 15.00 | 10679.9 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ui-c/index.js | 622.6 | 16.00 | 16.00 | 2.35 | 7.22 | 2539.2 | 3.13 | 802.0 | 7.00 | 2279.9 |

Machine load: calibration loop median 0.640 ms (min 0.450, max 0.785); host CPU busy median 55.0% (max 66.3%, includes the browser under test).
