# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-06T23:27:04.785Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="frame", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 15 | 333.3 [326.5, 348.1] | 504.5 [346.3, 652.0] | 20.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 15 | 300.4 [298.5, 310.0] | 353.4 [318.9, 357.0] | 13.3% | 0.901 [0.857, 1.01] | 0.700 [0.547, 1.01] | 0.862 | 4/5 | +/-12.0% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 15 | 301.1 [297.0, 309.3] | 323.6 [309.5, 336.7] | 6.7% | 0.903 [0.861, 1.00] | 0.641 [0.488, 0.967] | 0.663 | 4/5 | +/-11.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 1137.2 | 6.00 | 6.00 | 2.69 | 9.79 | 948.7 | 2.97 | 570.0 | 1.00 | 378.6 |
| ui/vp-backend?renderer=webgl2 | 1090.6 | 6.00 | 6.00 | 2.44 | 8.43 | 834.8 | 3.07 | 572.0 | 1.00 | 295.6 |
| ui/vp-backend?renderer=webgpu | 1081.9 | 6.00 | 6.00 | 2.41 | 8.30 | 836.5 | 3.38 | 572.0 | 1.00 | 282.3 |

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.18); host CPU busy median 60.9% (max 66.5%, includes the browser under test).

## res=1080, op="open", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 15 | 501.3 [483.9, 539.2] | 577.1 [541.9, 582.9] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 15 | 495.3 [456.2, 538.0] | 556.2 [530.5, 563.9] | 6.7% | 0.988 [0.779, 1.09] | 0.964 [0.952, 1.02] | 1.00 | 3/5 | +/-26.8% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 15 | 497.1 [409.7, 535.0] | 613.9 [548.0, 633.2] | 0.0% | 0.991 [0.805, 1.13] | 1.06 [0.913, 1.12] | 1.00 | 2/5 | +/-27.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 1738.0 | 42.00 | 86.00 | 22.52 | 191.3 | 1170.8 | 3.07 | 561.0 | 3.00 | 317.7 |
| ui/vp-backend?renderer=webgl2 | 1846.3 | 42.00 | 86.00 | 24.58 | 219.0 | 1154.0 | 3.10 | 563.0 | 3.00 | 355.6 |
| ui/vp-backend?renderer=webgpu | 1930.0 | 42.00 | 88.00 | 19.99 | 169.9 | 1171.0 | 3.17 | 563.0 | 3.00 | 278.5 |

Machine load: calibration loop median 1.18 ms (min 0.875, max 1.26); host CPU busy median 75.8% (max 81.6%, includes the browser under test).

## res=2160, op="frame", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 15 | 1325.3 [1197.8, 1466.1] | 1521.4 [1466.1, 1535.3] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 15 | 1346.7 [1170.3, 1472.3] | 1625.8 [1471.6, 1860.8] | 0.0% | 1.02 [0.839, 1.23] | 1.07 [0.927, 1.25] | 1.00 | 3/5 | +/-31.4% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 15 | 1377.2 [1219.0, 1454.6] | 1555.6 [1466.3, 1581.2] | 0.0% | 1.04 [0.837, 1.19] | 1.02 [0.944, 1.10] | 1.00 | 2/5 | +/-28.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 2215.9 | 6.00 | 6.00 | 3.47 | 12.54 | 4027.4 | 3.13 | 570.0 | 2.00 | 1521.8 |
| ui/vp-backend?renderer=webgl2 | 2225.1 | 6.00 | 6.00 | 3.29 | 13.02 | 3712.5 | 3.45 | 572.0 | 5.00 | 1465.5 |
| ui/vp-backend?renderer=webgpu | 2586.9 | 6.00 | 6.00 | 3.47 | 13.70 | 3933.8 | 3.10 | 572.0 | 2.00 | 1513.0 |

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.22); host CPU busy median 53.8% (max 61.6%, includes the browser under test).

## res=2160, op="open", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 15 | 1335.4 [1306.9, 1373.7] | 1480.9 [1376.2, 1554.0] | 6.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 15 | 1210.3 [1176.5, 1221.6] | 1337.7 [1232.7, 1409.8] | 6.7% | 0.906 [0.860, 0.982] | 0.903 [0.796, 1.05] | 0.173 | 5/5 | +/-10.0% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 15 | 1325.8 [1279.8, 1472.6] | 1589.2 [1476.9, 1644.7] | 0.0% | 0.993 [0.888, 1.14] | 1.07 [0.949, 1.20] | 1.00 | 2/5 | +/-19.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 3436.4 | 42.00 | 77.00 | 12.92 | 113.2 | 3751.1 | 3.31 | 561.0 | 3.00 | 294.9 |
| ui/vp-backend?renderer=webgl2 | 3577.2 | 42.00 | 80.00 | 14.50 | 108.3 | 3380.1 | 3.82 | 674.0 | 4.00 | 268.3 |
| ui/vp-backend?renderer=webgpu | 4070.9 | 42.00 | 78.00 | 15.67 | 127.5 | 3877.0 | 3.92 | 674.0 | 4.00 | 287.7 |

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.18); host CPU busy median 31.4% (max 43.6%, includes the browser under test).
