# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-06T19:59:55.521Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 80 | 2.46 [2.30, 2.58] | 227.5 [96.23, 273.9] | 15.0% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 618.1 | 48.00 | 80.00 | 5.17 | 16.54 | 2273.6 | 2.97 | 834.0 | 13.00 | 2331.6 |

Machine load: calibration loop median 0.470 ms (min 0.450, max 0.765); host CPU busy median 76.6% (max 82.6%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 3.

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 80 | 2.62 [2.45, 2.85] | 643.9 [102.5, 863.5] | 15.0% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 1783.2 | 48.00 | 80.00 | 5.45 | 17.45 | 9355.1 | 2.96 | 834.0 | 15.00 | 9447.8 |

Machine load: calibration loop median 0.695 ms (min 0.455, max 0.840); host CPU busy median 79.0% (max 93.5%, includes the browser under test).
