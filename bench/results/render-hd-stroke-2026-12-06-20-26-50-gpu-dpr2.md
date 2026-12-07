# Browser bench: render-hd-stroke

HD/4K: continuous stroke over a photographic base with N layers

- Date: 2026-12-06T20:26:50.415Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 2
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run disabled), 2 warmup + 8 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="stroke", doc="3840x2160", layers=8, zoom="fit", brush=8

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 8 | 64 | 3.23 [3.11, 3.40] | 5.26 [5.04, 5.35] | 18.8% |  |  |  |  |  |  |
| render/canvas2d-split | 8 | 64 | 4.01 [3.86, 4.24] | 6.65 [6.26, 6.77] | 9.4% | 1.24 [0.992, 1.47] | 1.26 [0.863, 1.87] | 0.162 | 2/8 | +/-32.2% | **no significant difference** |
| render/webgl2 | 8 | 64 | 2.00 [1.67, 2.21] | 4.53 [4.24, 4.77] | 1.6% | 0.620 [0.371, 1.02] | 0.861 [0.461, 1.32] | 0.162 | 7/8 | +/-106.4% | **no significant difference** |
| render/webgl1 | 8 | 64 | 2.15 [1.94, 2.51] | 4.16 [4.02, 4.54] | 0.0% | 0.666 [0.524, 1.22] | 0.790 [0.480, 1.19] | 0.162 | 6/8 | +/-82.6% | **no significant difference** |
| render/webgpu | 8 | 64 | 5.02 [4.86, 5.28] | 6.41 [5.83, 6.55] | 1.6% | 1.55 [1.35, 1.72] | 1.22 [1.05, 1.74] | 0.0194 | 0/8 | +/-18.6% | **slower** |
| render/webgl2-layers | 8 | 64 | 2.59 [2.49, 2.86] | 6.09 [3.76, 6.87] | 9.4% | 0.804 [0.688, 1.07] | 1.16 [0.675, 1.32] | 0.162 | 6/8 | +/-36.7% | **no significant difference** |
| render/webgpu-layers | 8 | 64 | 5.34 [5.27, 5.45] | 7.95 [7.64, 8.37] | 15.6% | 1.65 [1.38, 1.86] | 1.51 [1.10, 2.26] | 0.0117 | 0/8 | +/-23.7% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 30.56 | 1.00 | 0.00 | 0.0590 | 0.00 | 0.0390 | 1.74 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 32.21 | 1.00 | 0.00 | 0.0580 | 0.00 | 0.0350 | 1.75 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 40.19 | 1.00 | 1.00 | 0.0540 | 0.0890 | 0.0350 | 1.90 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 46.40 | 1.00 | 1.00 | 0.0580 | 0.0920 | 0.0430 | 1.92 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 32.57 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0340 | 1.85 | 37.00 | 0.00 | 0.00 |
| render/webgl2-layers | 222.4 | 1.00 | 1.00 | 0.0570 | 0.0900 | 0.0380 | 1.85 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 178.4 | 1.00 | 1.00 | 0.0520 | 0.0730 | 0.0350 | 1.78 | 37.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.635 ms (min 0.290, max 0.680); host CPU busy median 46.3% (max 52.8%, includes the browser under test).
