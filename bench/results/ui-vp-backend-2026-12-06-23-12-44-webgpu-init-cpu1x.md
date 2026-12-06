# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-06T23:12:44.967Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 6 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="init"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 30 | 15.77 [15.06, 16.00] | 16.36 [16.15, 16.76] | 20.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 30 | 15.23 [14.67, 15.98] | 17.31 [16.65, 17.57] | 0.0% | 0.965 [0.911, 1.01] | 1.06 [1.02, 1.08] | 0.675 | 3/5 | +/-7.7% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 30 | 82.38 [79.15, 82.52] | 82.66 [82.61, 91.35] | 3.3% | 5.22 [4.15, 5.34] | 5.05 [4.93, 5.64] | 0.0239 | 0/5 | +/-19.7% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 230.2 | 66.00 | 114.0 | 4.64 | 28.80 | 6.91 | 3.36 | 2444.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2 | 267.6 | 67.00 | 115.0 | 4.83 | 29.64 | 17.39 | 4.11 | 4105.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu | 262.5 | 108.0 | 203.0 | 7.41 | 57.09 | 12.88 | 3.75 | 2006.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.485 ms (min 0.465, max 0.970); host CPU busy median 60.7% (max 65.6%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 3.
