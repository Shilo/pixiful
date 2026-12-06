# Browser bench: render-overlay

Render backends: overlay-only frame (ants or hover), pixels unchanged

- Date: 2026-12-06T20:28:42.554Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="overlay", doc=1024, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/webgl2 (baseline) | 23 | 100 | 1.01 [0.793, 1.12] | 1.54 [1.42, 1.67] | 0.0% |  |  |  |  |  |  |
| render/webgl2 #2 | 23 | 100 | 0.880 [0.733, 0.980] | 1.43 [1.35, 1.50] | 0.0% | 0.870 [0.728, 1.32] | 0.929 [0.793, 1.07] | 0.850 | 5/10 | +/-53.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/webgl2 | 33.22 | 0.00 | 0.00 | 0.00 | 0.00 | 0.136 | 1.84 | 25.00 | 2.00 | 345.2 |
| render/webgl2 #2 | 27.11 | 0.00 | 0.00 | 0.00 | 0.00 | 0.141 | 1.85 | 25.00 | 2.00 | 270.7 |

Machine load: calibration loop median 0.490 ms (min 0.465, max 1.33); host CPU busy median 38.0% (max 42.6%, includes the browser under test). Rounds over 1.25x the median calibration: 5, 6, 7, 8.
