# Browser bench: render-hd-stroke

HD/4K: continuous stroke over a photographic base with N layers

- Date: 2026-12-06T20:29:49.967Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run disabled), 2 warmup + 8 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="stroke", doc="3840x2160", layers=8, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/webgl2 (baseline) | 19 | 64 | 1.63 [1.46, 1.73] | 2.08 [1.97, 2.27] | 0.0% |  |  |  |  |  |  |
| render/webgl2 #2 | 19 | 64 | 1.67 [1.52, 1.78] | 2.17 [1.99, 2.41] | 0.0% | 1.02 [0.954, 1.22] | 1.04 [0.904, 1.27] | 0.637 | 3/8 | +/-19.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/webgl2 | 38.66 | 1.00 | 1.00 | 0.0490 | 0.0810 | 0.0440 | 2.09 | 25.00 | 0.00 | 0.00 |
| render/webgl2 #2 | 36.59 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0630 | 2.09 | 25.00 | 2.00 | 341.9 |

Machine load: calibration loop median 0.795 ms (min 0.290, max 1.80); host CPU busy median 17.8% (max 19.9%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 3, 7.
