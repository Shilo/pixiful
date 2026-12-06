# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-06T23:42:41.893Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 2.01 [1.86, 2.05] | 5.35 [4.72, 5.73] | 5.1% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 2.01 [1.87, 2.06] | 4.96 [4.48, 5.38] | 4.8% | 1.00 [0.925, 1.09] | 0.927 [0.849, 1.02] | 1.00 | 2/5 | +/-12.6% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 2.17 [2.02, 2.22] | 5.76 [5.14, 6.22] | 4.6% | 1.08 [0.984, 1.20] | 1.08 [0.973, 1.20] | 1.00 | 2/5 | +/-15.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 530.5 | 1.00 | 44.00 | 0.383 | 97.51 | 339.7 | 4.25 | 499.0 | 1.00 | 50.05 |
| ui/vp-backend?renderer=webgl2 | 493.8 | 1.00 | 41.00 | 0.371 | 97.18 | 304.9 | 4.41 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 552.3 | 1.00 | 39.00 | 0.384 | 93.52 | 343.1 | 4.52 | 501.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.16 ms (min 1.00, max 1.22); host CPU busy median 47.9% (max 62.5%, includes the browser under test).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 2.05 [1.89, 2.25] | 14.66 [13.27, 16.42] | 11.6% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 1.81 [1.68, 1.85] | 12.60 [10.12, 14.54] | 11.8% | 0.883 [0.666, 0.970] | 0.860 [0.628, 1.33] | 1.00 | 4/5 | +/-30.8% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | | | error: page.goto: Timeout 30000ms exceeded. | | | | | | | | |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 715.4 | 1.00 | 47.00 | 0.377 | 100.8 | 674.4 | 3.25 | 499.0 | 4.00 | 574.2 |
| ui/vp-backend?renderer=webgl2 | 707.8 | 1.00 | 41.00 | 0.207 | 95.34 | 527.0 | 3.44 | 501.0 | 4.00 | 219.2 |

Machine load: calibration loop median 1.01 ms (min 1.01, max 1.22); host CPU busy median 47.8% (max 54.5%, includes the browser under test).
