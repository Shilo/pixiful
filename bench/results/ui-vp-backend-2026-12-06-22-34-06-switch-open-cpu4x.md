# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 backend (stroke, overlay, pan, zoom, frame switch, open)

- Date: 2026-12-06T22:34:06.158Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="frame", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 10 | 312.2 [307.6, 321.2] | 325.4 [317.0, 325.7] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 10 | 293.4 [287.0, 303.1] | 308.7 [298.6, 310.1] | 0.0% | 0.940 [0.918, 0.961] | 0.949 [0.935, 0.954] | 0.0487 | 5/5 | +/-3.3% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 975.9 | 4.00 | 4.00 | 1.47 | 5.21 | 593.2 | 2.72 | 567.0 | 1.00 | 324.2 |
| ui/vp-backend?renderer=webgl2 | 990.9 | 4.00 | 4.00 | 1.78 | 5.48 | 537.6 | 3.44 | 569.0 | 1.00 | 297.3 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.01); host CPU busy median 48.6% (max 59.3%, includes the browser under test).

## res=1080, op="open", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 10 | 403.2 [383.8, 409.0] | 421.0 [407.6, 429.8] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 10 | 399.1 [367.2, 408.2] | 416.7 [400.4, 417.1] | 0.0% | 0.990 [0.917, 1.04] | 0.990 [0.971, 1.03] | 0.676 | 3/5 | +/-9.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 1426.8 | 28.00 | 62.00 | 8.93 | 77.39 | 667.9 | 3.26 | 783.0 | 2.00 | 148.6 |
| ui/vp-backend?renderer=webgl2 | 1457.4 | 28.00 | 63.00 | 10.08 | 88.14 | 650.7 | 3.11 | 785.0 | 2.00 | 163.4 |

Machine load: calibration loop median 1.02 ms (min 1.00, max 1.41); host CPU busy median 49.8% (max 54.6%, includes the browser under test). Rounds over 1.25x the median calibration: 1.

## res=2160, op="frame", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 10 | 1551.9 [1415.7, 1675.8] | 1769.4 [1636.2, 1819.8] | 10.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 10 | 1429.7 [1322.7, 1524.4] | 1695.9 [1456.7, 1771.4] | 20.0% | 0.921 [0.874, 0.942] | 0.958 [0.800, 1.04] | 0.630 | 5/5 | +/-5.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 2166.9 | 4.00 | 4.00 | 1.08 | 4.67 | 3096.4 | 3.29 | 567.0 | 27.00 | 2873.4 |
| ui/vp-backend?renderer=webgl2 | 2057.1 | 4.00 | 4.00 | 3.98 | 5.75 | 2693.7 | 2.95 | 569.0 | 16.00 | 1983.2 |

Machine load: calibration loop median 1.17 ms (min 1.01, max 2.23); host CPU busy median 57.3% (max 60.1%, includes the browser under test). Rounds over 1.25x the median calibration: 1.

## res=2160, op="open", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 10 | 1427.9 [1087.1, 1582.5] | 1806.0 [1470.7, 1912.2] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 10 | 1635.6 [1393.5, 1752.4] | 1819.4 [1704.4, 1855.5] | 0.0% | 1.15 [0.957, 1.50] | 1.01 [0.970, 1.19] | 0.630 | 1/5 | +/-37.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 3903.2 | 28.00 | 52.00 | 8.84 | 106.9 | 2681.0 | 3.62 | 682.0 | 20.00 | 1351.5 |
| ui/vp-backend?renderer=webgl2 | 3814.8 | 28.00 | 51.00 | 14.66 | 126.1 | 3083.6 | 3.36 | 674.0 | 26.00 | 1791.9 |

Machine load: calibration loop median 1.21 ms (min 1.01, max 1.29); host CPU busy median 48.4% (max 52.5%, includes the browser under test).
