# Browser bench: render-hd-init

HD/4K: cold-page init + first frame of a 4K document

- Date: 2026-12-06T20:25:11.898Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 0 warmup + 1 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="init", doc="3840x2160", layers=1, zoom="fit"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 8 | 61.87 [59.90, 75.48] | 76.89 [61.96, 77.38] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 8 | 63.32 [60.79, 73.44] | 75.09 [63.59, 75.98] | 12.5% | 1.02 [0.822, 1.12] | 0.977 [0.827, 1.08] | 1.00 | 3/8 | +/-24.7% | **no significant difference** |
| render/webgl2 | 1 | 8 | 55.42 [51.66, 76.73] | 83.22 [55.94, 86.71] | 0.0% | 0.896 [0.836, 1.02] | 1.08 [0.927, 1.16] | 1.00 | 7/8 | +/-15.0% | **no significant difference** |
| render/webgl1 | 1 | 8 | 58.00 [56.29, 66.99] | 67.92 [61.45, 68.43] | 0.0% | 0.937 [0.764, 1.07] | 0.883 [0.817, 0.952] | 0.499 | 7/8 | +/-26.8% | **no significant difference** |
| render/webgpu | 1 | 8 | 182.9 [157.6, 200.3] | 203.5 [187.7, 205.2] | 0.0% | 2.96 [2.27, 3.11] | 2.65 [2.46, 2.85] | 0.0113 | 0/8 | +/-25.3% | **slower** |
| render/webgl2-layers | 1 | 8 | 36.82 [33.97, 52.14] | 64.73 [37.64, 66.01] | 25.0% | 0.595 [0.496, 0.748] | 0.842 [0.505, 0.853] | 0.168 | 8/8 | +/-34.2% | **no significant difference** |
| render/webgpu-layers | 1 | 8 | 183.0 [166.8, 188.9] | 189.2 [183.1, 189.4] | 12.5% | 2.96 [2.33, 3.07] | 2.46 [2.37, 2.69] | 0.0113 | 0/8 | +/-21.8% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 207.4 | 1.00 | 1.00 | 0.0630 | 0.0820 | 0.142 | 1.86 | 24.00 | 1.00 | 62.09 |
| render/canvas2d-split | 211.8 | 1.00 | 1.00 | 0.0750 | 0.0890 | 0.150 | 1.85 | 25.00 | 1.00 | 63.83 |
| render/webgl2 | 207.0 | 1.00 | 1.00 | 0.0550 | 0.0830 | 0.149 | 1.74 | 25.00 | 1.00 | 56.16 |
| render/webgl1 | 208.7 | 1.00 | 1.00 | 0.0560 | 0.0870 | 0.142 | 1.66 | 25.00 | 1.00 | 58.72 |
| render/webgpu | 210.7 | 3.00 | 3.00 | 0.145 | 0.210 | 0.0970 | 1.54 | 25.00 | 0.00 | 0.00 |
| render/webgl2-layers | 201.5 | 1.00 | 1.00 | 0.0600 | 0.137 | 0.789 | 1.61 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 219.8 | 3.00 | 3.00 | 0.159 | 0.197 | 0.0670 | 1.53 | 25.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.470 ms (min 0.450, max 0.640); host CPU busy median 44.5% (max 55.7%, includes the browser under test). Rounds over 1.25x the median calibration: 8.

## workload="init", doc="3840x2160", layers=8, zoom="fit"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 8 | 579.8 [574.9, 596.2] | 599.5 [587.5, 601.3] | 0.0% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 8 | 582.6 [578.2, 599.5] | 608.2 [587.3, 612.8] | 0.0% | 1.00 [0.978, 1.02] | 1.01 [0.990, 1.04] | 1.00 | 3/8 | +/-3.2% | **equivalent** |
| render/webgl2 | 1 | 8 | 587.6 [574.6, 600.0] | 609.5 [592.9, 614.6] | 0.0% | 1.01 [0.976, 1.03] | 1.02 [0.994, 1.03] | 1.00 | 2/8 | +/-4.2% | **no significant difference** |
| render/webgl1 | 1 | 8 | 576.4 [568.8, 589.6] | 593.4 [579.3, 595.5] | 0.0% | 0.994 [0.964, 1.01] | 0.990 [0.973, 1.01] | 1.00 | 7/8 | +/-3.4% | **no significant difference** |
| render/webgpu | 1 | 8 | 711.3 [700.3, 722.0] | 745.4 [712.5, 758.0] | 25.0% | 1.23 [1.19, 1.25] | 1.24 [1.19, 1.29] | 0.0113 | 0/8 | +/-3.6% | **slower** |
| render/webgl2-layers | 1 | 8 | 258.0 [183.6, 279.9] | 312.7 [260.7, 330.4] | 12.5% | 0.445 [0.316, 0.483] | 0.522 [0.434, 0.554] | 0.0113 | 8/8 | +/-35.2% | **faster** |
| render/webgpu-layers | 1 | 8 | 395.8 [347.5, 417.2] | 433.8 [410.9, 442.7] | 0.0% | 0.683 [0.602, 0.723] | 0.724 [0.684, 0.750] | 0.0113 | 8/8 | +/-14.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 463.1 | 1.00 | 1.00 | 0.0610 | 0.0820 | 0.160 | 1.78 | 24.00 | 1.00 | 580.2 |
| render/canvas2d-split | 454.4 | 1.00 | 1.00 | 0.0620 | 0.0830 | 0.247 | 1.77 | 25.00 | 1.00 | 586.7 |
| render/webgl2 | 440.2 | 1.00 | 1.00 | 0.0560 | 0.0890 | 0.144 | 1.80 | 25.00 | 1.00 | 595.8 |
| render/webgl1 | 456.0 | 1.00 | 1.00 | 0.0580 | 0.0930 | 0.214 | 1.74 | 25.00 | 1.00 | 579.6 |
| render/webgpu | 445.8 | 3.00 | 3.00 | 0.127 | 0.139 | 0.168 | 1.72 | 25.00 | 1.00 | 552.1 |
| render/webgl2-layers | 450.0 | 1.00 | 1.00 | 0.0550 | 0.0840 | 0.154 | 1.96 | 25.00 | 1.00 | 260.9 |
| render/webgpu-layers | 450.2 | 3.00 | 3.00 | 0.144 | 0.169 | 0.167 | 1.61 | 25.00 | 1.00 | 79.81 |

Machine load: calibration loop median 0.480 ms (min 0.455, max 0.755); host CPU busy median 40.7% (max 41.3%, includes the browser under test). Rounds over 1.25x the median calibration: 5.
