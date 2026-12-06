# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 backend (stroke, overlay, pan, zoom, frame switch, open)

- Date: 2026-12-06T22:25:55.201Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="frame", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 10 | 113.4 [111.2, 116.6] | 117.5 [115.5, 118.0] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 10 | 104.8 [97.81, 113.5] | 116.4 [110.1, 116.7] | 0.0% | 0.924 [0.878, 0.980] | 0.991 [0.892, 1.00] | 0.630 | 3/5 | +/-8.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 279.6 | 5.00 | 6.00 | 0.385 | 1.12 | 126.8 | 3.29 | 567.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 284.6 | 5.00 | 7.00 | 0.411 | 1.13 | 118.9 | 3.17 | 569.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.445, max 0.625); host CPU busy median 44.1% (max 61.0%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=1080, op="open", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 10 | 113.1 [109.2, 115.8] | 116.8 [115.3, 116.9] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 10 | 113.9 [110.2, 117.5] | 117.7 [116.5, 117.8] | 0.0% | 1.01 [1.00, 1.01] | 1.01 [1.00, 1.02] | 0.147 | 0/5 | +/-0.6% | **equivalent** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 406.9 | 28.00 | 54.00 | 1.68 | 12.33 | 143.6 | 3.92 | 783.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 407.2 | 28.00 | 54.00 | 1.49 | 11.63 | 128.7 | 4.38 | 785.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.455); host CPU busy median 34.1% (max 38.5%, includes the browser under test).

## res=2160, op="frame", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 10 | 297.9 [294.8, 299.8] | 300.2 [299.5, 300.3] | 10.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 10 | 297.8 [295.1, 299.6] | 299.9 [299.5, 300.0] | 0.0% | 0.999 [0.997, 1.00] | 0.999 [0.999, 1.00] | 1.00 | 3/5 | +/-0.4% | **equivalent** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 541.8 | 4.00 | 4.00 | 0.332 | 0.991 | 501.0 | 3.23 | 567.0 | 1.00 | 261.6 |
| ui/vp-backend?renderer=webgl2 | 511.7 | 4.00 | 4.00 | 0.330 | 1.00 | 478.0 | 2.84 | 569.0 | 1.00 | 243.9 |

Machine load: calibration loop median 0.450 ms (min 0.450, max 0.585); host CPU busy median 40.4% (max 43.0%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

## res=2160, op="open", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 10 | 302.3 [288.2, 313.8] | 316.9 [308.6, 317.0] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 10 | 296.5 [286.7, 300.3] | 301.0 [299.9, 301.3] | 0.0% | 0.981 [0.950, 1.01] | 0.950 [0.947, 0.984] | 0.630 | 5/5 | +/-4.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 981.5 | 28.00 | 66.00 | 1.95 | 13.73 | 557.8 | 3.14 | 783.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 916.8 | 28.00 | 66.00 | 1.81 | 13.52 | 516.8 | 3.06 | 785.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.445, max 0.475); host CPU busy median 50.3% (max 53.0%, includes the browser under test).
