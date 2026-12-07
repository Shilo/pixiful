# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-06T20:17:49.506Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 80 | 627.5 [519.4, 842.8] | 1516.3 [1391.1, 1641.4] | 0.0% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 2139.5 | 48.00 | 80.00 | 40.14 | 144.3 | 12650.7 | 2.82 | 834.0 | 15.00 | 12984.0 |

Machine load: calibration loop median 1.02 ms (min 1.00, max 1.19); host CPU busy median 51.1% (max 85.6%, includes the browser under test).

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 80 | 1503.5 [608.0, 2361.9] | 5619.3 [4915.5, 6202.0] | 0.0% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 7779.2 | 48.00 | 80.00 | 34.39 | 102.3 | 42456.1 | 2.89 | 834.0 | 16.00 | 42610.8 |

Machine load: calibration loop median 1.02 ms (min 1.00, max 1.17); host CPU busy median 47.6% (max 50.3%, includes the browser under test).
