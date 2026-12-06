# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-06T23:06:27.379Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 24.28 [5.65, 96.20] | 767.1 [540.8, 883.7] | 3.8% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 20.23 [2.31, 66.93] | 701.5 [567.9, 876.9] | 3.8% | 0.833 [0.523, 1.05] | 0.914 [0.715, 1.20] | 0.0734 | 5/5 | +/-64.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/integ/index.js | 1250.2 | 16.00 | 16.00 | 18.99 | 46.89 | 3537.3 | 3.30 | 850.0 | 9.00 | 3210.0 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ui-c/index.js | 1083.2 | 16.00 | 16.00 | 9.59 | 38.75 | 3247.0 | 3.48 | 802.0 | 8.00 | 2876.4 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 2.03); host CPU busy median 51.2% (max 62.3%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 67.15 [30.60, 728.6] | 3026.1 [2592.6, 3450.9] | 0.0% |  |  |  |  |  |  |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 58.15 [17.35, 455.6] | 2664.6 [2093.1, 3238.3] | 2.5% | 0.866 [0.542, 1.23] | 0.881 [0.659, 1.07] | 1.00 | 3/5 | +/-79.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/integ/index.js | 2760.9 | 16.00 | 16.00 | 22.92 | 60.07 | 14059.9 | 2.74 | 666.0 | 17.00 | 13909.1 |
| ui/hd-layer-toggle?lib=/bench/browser/builds/ui-c/index.js | 2381.0 | 16.00 | 16.00 | 11.10 | 36.44 | 11554.5 | 3.16 | 802.0 | 16.00 | 11357.1 |

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.24); host CPU busy median 65.0% (max 67.1%, includes the browser under test).
