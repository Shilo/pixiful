# Browser bench: render-init

Render backends: cold-page init to first synced frame (256² doc, 1440x900 stage)

- Date: 2026-12-06T20:34:20.101Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 15 interleaved rounds (random order per round, fresh page per variant run), 0 warmup + 1 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="init", doc=256, zoom="fit"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 15 | 15.97 [12.09, 25.47] | 39.70 [20.98, 55.19] | 6.7% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 15 | 18.47 [13.61, 23.86] | 27.42 [22.66, 28.77] | 0.0% | 1.16 [0.822, 1.34] | 0.691 [0.486, 1.14] | 0.678 | 4/15 | +/-41.4% | **no significant difference** |
| render/webgl2 | 1 | 15 | 30.97 [25.13, 32.78] | 34.49 [32.95, 35.71] | 0.0% | 1.94 [1.31, 2.08] | 0.869 [0.605, 1.59] | 0.00560 | 1/15 | +/-39.0% | **slower** |
| render/webgl1 | 1 | 15 | 24.75 [23.10, 31.61] | 33.88 [31.32, 34.22] | 0.0% | 1.55 [1.24, 1.91] | 0.853 [0.581, 1.55] | 0.00842 | 1/15 | +/-36.2% | **slower** |
| render/webgpu | 1 | 15 | 137.0 [126.1, 148.8] | 206.3 [151.1, 304.5] | 6.7% | 8.58 [5.40, 11.44] | 5.20 [2.86, 11.84] | 0.0000136 | 0/15 | +/-71.1% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 23.34 | 1.00 | 1.00 | 0.216 | 0.380 | 0.211 | 1.59 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 20.06 | 1.00 | 1.00 | 0.589 | 0.389 | 2.45 | 1.46 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 18.67 | 1.00 | 1.00 | 0.222 | 0.641 | 2.99 | 1.60 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 20.10 | 1.00 | 1.00 | 0.218 | 0.614 | 2.64 | 1.54 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 21.83 | 3.00 | 3.00 | 0.599 | 1.05 | 0.216 | 1.51 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 1.01 ms (min 0.995, max 1.66); host CPU busy median 43.1% (max 79.4%, includes the browser under test). Rounds over 1.25x the median calibration: 4.
