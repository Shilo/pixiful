# Browser bench: ui-hd-layer-toggle

HD layer visibility toggle (full recomposite and thumbnails), 8 layers

- Date: 2026-12-06T20:35:06.959Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 80 | 218.0 [5.70, 631.3] | 1921.6 [1575.3, 2202.5] | 1.3% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 3196.8 | 48.00 | 80.00 | 36.80 | 152.9 | 16010.0 | 2.83 | 834.0 | 15.00 | 16225.9 |

Machine load: calibration loop median 1.62 ms (min 1.60, max 1.80); host CPU busy median 41.2% (max 48.4%, includes the browser under test).

## res=2160, layers=8

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 80 | 2732.2 [1886.4, 3709.9] | 8005.9 [6866.4, 11660.8] | 0.0% |  |  |  |  |  |  |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-layer-toggle?lib=/bench/browser/builds/ca0823c/index.js | 11921.1 | 48.00 | 80.00 | 40.27 | 169.0 | 63489.5 | 2.69 | 668.0 | 16.00 | 64065.9 |

Machine load: calibration loop median 1.62 ms (min 1.60, max 2.03); host CPU busy median 60.8% (max 66.4%, includes the browser under test). Rounds over 1.25x the median calibration: 2.
