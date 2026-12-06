# Browser bench: render-present

Render backends: full-frame present, doc 64²..2048², zoom fit/1/8/32

- Date: 2026-12-06T20:28:19.156Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="present", doc=2048, zoom=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/webgl2 (baseline) | 16 | 100 | 1.54 [1.04, 1.80] | 2.64 [2.38, 2.97] | 0.0% |  |  |  |  |  |  |
| render/webgl2 #2 | 16 | 100 | 1.55 [1.40, 1.71] | 2.61 [2.38, 2.72] | 0.0% | 1.01 [0.776, 1.99] | 0.991 [0.781, 1.08] | 0.970 | 4/10 | +/-96.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/webgl2 | 46.70 | 0.00 | 0.00 | 0.00 | 0.00 | 0.124 | 1.85 | 25.00 | 2.00 | 390.1 |
| render/webgl2 #2 | 47.24 | 0.00 | 0.00 | 0.00 | 0.00 | 0.130 | 1.85 | 25.00 | 2.00 | 330.0 |

Machine load: calibration loop median 0.455 ms (min 0.445, max 1.27); host CPU busy median 31.8% (max 37.2%, includes the browser under test). Rounds over 1.25x the median calibration: 10.
