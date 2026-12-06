# Browser bench: render-stroke

Render backends: stroke segment (8 px brush) upload + present

- Date: 2026-12-06T20:28:31.393Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="stroke", doc=1024, zoom=8, brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 16 | 100 | 1.15 [0.906, 1.26] | 1.86 [1.75, 1.93] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-current #2 | 16 | 100 | 1.20 [1.13, 1.34] | 2.06 [1.94, 2.14] | 1.0% | 1.05 [0.940, 1.60] | 1.11 [0.898, 1.30] | 0.791 | 3/10 | +/-46.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 22.01 | 0.00 | 0.00 | 0.00 | 0.00 | 0.131 | 1.69 | 24.00 | 2.00 | 247.9 |
| render/canvas2d-current #2 | 21.44 | 0.00 | 0.00 | 0.00 | 0.00 | 0.125 | 1.69 | 24.00 | 2.00 | 256.6 |

Machine load: calibration loop median 0.465 ms (min 0.445, max 1.07); host CPU busy median 43.1% (max 59.1%, includes the browser under test). Rounds over 1.25x the median calibration: 7.
