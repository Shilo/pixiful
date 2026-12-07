# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-06T23:11:05.954Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="frame", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 15 | 116.6 [112.3, 116.6] | 121.7 [116.6, 133.1] | 6.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 15 | 99.97 [99.78, 111.2] | 116.7 [112.8, 116.7] | 0.0% | 0.857 [0.856, 0.954] | 0.959 [0.876, 1.00] | 0.0975 | 5/5 | +/-8.1% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 15 | 110.0 [99.93, 116.6] | 116.7 [116.6, 116.7] | 0.0% | 0.943 [0.857, 1.00] | 0.959 [0.876, 1.00] | 1.00 | 4/5 | +/-11.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 314.7 | 7.00 | 7.00 | 0.670 | 2.04 | 197.6 | 3.29 | 570.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 287.4 | 7.00 | 8.00 | 0.600 | 1.88 | 180.0 | 3.31 | 572.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 355.6 | 6.00 | 6.00 | 0.584 | 1.78 | 189.6 | 3.22 | 572.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.455 ms (min 0.450, max 0.485); host CPU busy median 59.4% (max 73.6%, includes the browser under test).

## res=1080, op="open", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 15 | 116.6 [110.5, 132.8] | 143.2 [121.6, 166.3] | 6.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 15 | 116.6 [110.9, 116.6] | 116.6 [116.6, 116.6] | 0.0% | 1.00 [0.878, 1.00] | 0.815 [0.701, 1.00] | 1.00 | 2/5 | +/-9.7% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 15 | 116.5 [111.0, 116.6] | 116.7 [116.6, 116.7] | 0.0% | 0.999 [0.878, 1.00] | 0.815 [0.701, 1.00] | 0.195 | 5/5 | +/-9.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 419.2 | 42.00 | 80.00 | 2.36 | 18.29 | 221.8 | 3.25 | 672.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 477.8 | 42.00 | 76.00 | 2.38 | 17.80 | 194.8 | 3.74 | 674.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 490.6 | 42.00 | 76.00 | 3.01 | 21.49 | 210.4 | 3.82 | 674.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.695 ms (min 0.445, max 0.825); host CPU busy median 54.2% (max 80.1%, includes the browser under test).

## res=2160, op="frame", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 15 | 299.9 [294.9, 310.5] | 318.1 [305.0, 319.0] | 13.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 15 | 300.0 [295.4, 300.6] | 304.7 [300.4, 305.5] | 0.0% | 1.00 [0.966, 1.00] | 0.958 [0.948, 1.01] | 1.00 | 3/5 | +/-2.7% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 15 | 299.9 [289.0, 300.0] | 302.9 [299.9, 307.5] | 13.3% | 1.00 [0.955, 1.00] | 0.952 [0.950, 1.00] | 1.00 | 4/5 | +/-3.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 541.7 | 6.00 | 6.00 | 0.525 | 1.63 | 697.8 | 3.26 | 570.0 | 1.00 | 243.6 |
| ui/vp-backend?renderer=webgl2 | 542.0 | 6.00 | 6.00 | 0.525 | 1.92 | 724.1 | 3.42 | 572.0 | 1.00 | 252.3 |
| ui/vp-backend?renderer=webgpu | 637.7 | 6.00 | 6.00 | 0.511 | 1.67 | 687.5 | 3.46 | 572.0 | 1.00 | 230.4 |

Machine load: calibration loop median 0.470 ms (min 0.440, max 0.850); host CPU busy median 47.6% (max 84.9%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

## res=2160, op="open", layers=4, frames=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 15 | 300.0 [294.8, 302.1] | 324.4 [302.2, 330.4] | 26.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 15 | 299.0 [293.6, 300.3] | 312.2 [300.4, 323.2] | 6.7% | 0.997 [0.979, 1.00] | 0.962 [0.910, 1.05] | 1.00 | 4/5 | +/-1.6% | **equivalent** |
| ui/vp-backend?renderer=webgpu | 1 | 15 | 299.9 [293.9, 300.0] | 312.1 [300.0, 316.7] | 13.3% | 1.00 [0.986, 1.00] | 0.962 [0.913, 1.03] | 0.696 | 4/5 | +/-1.0% | **equivalent** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 955.1 | 42.00 | 98.00 | 2.83 | 21.64 | 835.1 | 3.45 | 561.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 946.9 | 42.00 | 98.00 | 2.76 | 22.92 | 778.4 | 3.55 | 563.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 947.3 | 42.00 | 99.00 | 2.87 | 21.89 | 774.1 | 3.65 | 563.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.480 ms (min 0.455, max 0.955); host CPU busy median 54.2% (max 63.4%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 4.
