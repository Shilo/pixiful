# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-06T23:39:52.907Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.490 [0.470, 0.510] | 0.980 [0.925, 1.04] | 3.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.395 [0.375, 0.448] | 0.840 [0.785, 0.895] | 3.6% | 0.806 [0.705, 0.973] | 0.858 [0.818, 0.976] | 0.575 | 4/5 | +/-25.8% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.440 [0.420, 0.485] | 0.875 [0.785, 0.935] | 1.9% | 0.898 [0.769, 1.07] | 0.893 [0.730, 1.11] | 1.00 | 2/5 | +/-26.7% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 191.6 | 1.00 | 49.00 | 0.0720 | 16.38 | 66.42 | 4.42 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 185.0 | 1.00 | 48.00 | 0.0630 | 14.47 | 60.36 | 4.49 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 274.3 | 1.00 | 48.00 | 0.0560 | 14.00 | 66.44 | 4.61 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.480); host CPU busy median 51.6% (max 64.7%, includes the browser under test).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 0.605 [0.550, 0.635] | 1.40 [1.28, 1.52] | 2.4% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 0.500 [0.480, 0.530] | 1.11 [1.02, 1.19] | 2.8% | 0.826 [0.642, 1.02] | 0.796 [0.656, 0.947] | 1.00 | 4/5 | +/-39.0% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 0.570 [0.535, 0.613] | 1.34 [1.23, 1.48] | 2.9% | 0.942 [0.794, 1.21] | 0.957 [0.806, 1.27] | 1.00 | 3/5 | +/-35.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 213.6 | 1.00 | 51.00 | 0.0870 | 18.16 | 128.5 | 3.28 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 337.0 | 1.00 | 49.00 | 0.125 | 13.22 | 89.83 | 3.37 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 390.7 | 1.00 | 48.00 | 0.0750 | 19.65 | 139.5 | 3.49 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.490 ms (min 0.450, max 1.36); host CPU busy median 73.6% (max 98.6%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 3.
