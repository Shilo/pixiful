# Browser bench: render-init

Render backends: cold-page init to first synced frame (256² doc, 1440x900 stage)

- Date: 2026-12-06T20:29:42.688Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 15 interleaved rounds (random order per round, fresh page per variant run), 0 warmup + 1 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="init", doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/webgl2 (baseline) | 1 | 15 | 11.74 [8.69, 13.24] | 21.28 [13.53, 30.17] | 6.7% |  |  |  |  |  |  |
| render/webgl2 #2 | 1 | 15 | 9.87 [8.10, 12.92] | 13.31 [12.42, 13.35] | 0.0% | 0.841 [0.629, 1.10] | 0.626 [0.430, 0.978] | 0.320 | 9/15 | +/-49.2% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/webgl2 | 9.43 | 1.00 | 1.00 | 0.0570 | 0.150 | 0.0660 | 1.60 | 25.00 | 0.00 | 0.00 |
| render/webgl2 #2 | 10.16 | 1.00 | 1.00 | 0.0580 | 0.143 | 0.0880 | 1.61 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.465 ms (min 0.440, max 1.41); host CPU busy median 38.8% (max 61.7%, includes the browser under test). Rounds over 1.25x the median calibration: 2, 5, 12, 13.
