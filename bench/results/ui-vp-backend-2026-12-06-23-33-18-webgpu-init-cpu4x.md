# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-06T23:33:18.336Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 6 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="init"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d (baseline) | 1 | 30 | 51.89 [48.88, 54.42] | 73.70 [58.37, 86.69] | 10.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2 | 1 | 30 | 56.64 [54.11, 62.69] | 71.37 [66.15, 78.47] | 0.0% | 1.09 [1.00, 1.24] | 0.968 [0.801, 1.29] | 0.210 | 2/5 | +/-16.3% | **no significant difference** |
| ui/vp-backend?renderer=webgpu | 1 | 30 | 149.7 [146.3, 163.6] | 205.4 [179.1, 229.2] | 6.7% | 2.89 [2.82, 3.15] | 2.79 [2.64, 3.18] | 0.0244 | 0/5 | +/-8.2% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d | 562.9 | 72.00 | 120.0 | 21.15 | 156.5 | 26.71 | 3.00 | 1415.0 | 4.00 | 215.5 |
| ui/vp-backend?renderer=webgl2 | 589.0 | 72.00 | 120.0 | 22.11 | 157.6 | 43.54 | 3.25 | 1428.0 | 6.00 | 373.1 |
| ui/vp-backend?renderer=webgpu | 605.1 | 109.0 | 208.0 | 32.43 | 383.6 | 68.14 | 3.42 | 1885.0 | 6.00 | 494.1 |

Machine load: calibration loop median 1.02 ms (min 1.00, max 1.21); host CPU busy median 38.7% (max 48.7%, includes the browser under test).
