# Browser bench: render-present

Render backends: full-frame present, doc 64²..2048², zoom fit/1/8/32

- Date: 2026-12-06T20:28:08.232Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 10 interleaved rounds (random order per round, fresh page per variant run), 3 warmup + 10 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="present", doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 16 | 100 | 0.921 [0.867, 1.08] | 2.72 [1.77, 2.93] | 6.0% |  |  |  |  |  |  |
| render/canvas2d-current #2 | 16 | 100 | 1.35 [1.16, 1.51] | 2.38 [2.17, 2.58] | 0.0% | 1.46 [0.975, 1.70] | 0.873 [0.827, 1.57] | 0.473 | 5/10 | +/-49.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 13.12 | 0.00 | 0.00 | 0.00 | 0.00 | 0.249 | 1.56 | 24.00 | 2.00 | 218.7 |
| render/canvas2d-current #2 | 14.03 | 0.00 | 0.00 | 0.00 | 0.00 | 0.176 | 1.56 | 24.00 | 2.00 | 329.2 |

Machine load: calibration loop median 0.455 ms (min 0.440, max 0.695); host CPU busy median 23.9% (max 35.4%, includes the browser under test). Rounds over 1.25x the median calibration: 5, 6, 10.
