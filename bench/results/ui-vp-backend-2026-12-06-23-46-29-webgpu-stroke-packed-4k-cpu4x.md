# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-06T23:46:29.951Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 900 | 2.41 [2.24, 2.62] | 7.10 [6.39, 7.78] | 4.6% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 900 | 2.21 [2.02, 2.37] | 4.99 [4.78, 5.69] | 4.1% | 0.917 [0.797, 0.961] | 0.703 [0.551, 0.872] | 0.287 | 5/5 | +/-14.3% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 900 | 2.41 [2.21, 2.51] | 5.49 [5.11, 5.89] | 3.1% | 0.997 [0.806, 1.10] | 0.774 [0.619, 0.967] | 1.00 | 2/5 | +/-25.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 603.4 | 1.00 | 44.00 | 0.371 | 77.89 | 500.0 | 3.25 | 499.0 | 2.00 | 115.0 |
| ui/vp-backend?renderer=webgl2 | 775.0 | 1.00 | 47.00 | 0.215 | 112.3 | 446.8 | 3.44 | 501.0 | 3.00 | 170.1 |
| ui/vp-backend?renderer=webgpu | 758.7 | 1.00 | 48.00 | 0.209 | 114.7 | 484.3 | 3.47 | 501.0 | 3.00 | 193.9 |

Machine load: calibration loop median 1.02 ms (min 1.00, max 1.18); host CPU busy median 36.4% (max 45.5%, includes the browser under test).
