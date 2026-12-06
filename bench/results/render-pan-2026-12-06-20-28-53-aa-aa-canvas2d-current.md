# Browser bench: render-pan

Render backends: rAF pan, per-frame cost with sync

- Date: 2026-12-06T20:28:53.880Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="pan", doc=2048, zoom="fit"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 30 | 960 | 4.38 [4.27, 4.55] | 9.67 [9.27, 9.97] | 3.3% |  |  |  |  |  |  |
| render/canvas2d-current #2 | 30 | 960 | 5.00 [4.86, 5.17] | 9.91 [9.63, 10.54] | 4.6% | 1.14 [0.959, 1.38] | 1.03 [0.869, 1.35] | 0.156 | 2/8 | +/-30.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 43.67 | 0.00 | 0.00 | 0.00 | 0.00 | 639.5 | 1.67 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-current #2 | 45.44 | 0.00 | 0.00 | 0.00 | 0.00 | 701.0 | 1.67 | 24.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.445, max 0.880); host CPU busy median 22.0% (max 27.1%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 8.
