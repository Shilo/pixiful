# Browser bench: render-hd-init

HD/4K: cold-page init + first frame of a 4K document

- Date: 2026-12-06T21:22:17.713Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 0 warmup + 1 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="init", doc="3840x2160", layers=1, zoom="fit"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 6 | 168.2 [158.2, 172.6] | 172.7 [168.9, 172.9] | 16.7% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 6 | 164.4 [156.9, 166.3] | 167.1 [164.6, 167.8] | 0.0% | 0.977 [0.957, 0.993] | 0.967 [0.957, 0.976] | 0.919 | 5/6 | +/-2.7% | **no significant difference** |
| render/webgl2 | 1 | 6 | 153.4 [135.5, 157.4] | 157.5 [152.2, 157.7] | 0.0% | 0.912 [0.826, 0.960] | 0.912 [0.899, 0.930] | 0.162 | 6/6 | +/-11.4% | **no significant difference** |
| render/webgl1 | 1 | 6 | 150.5 [143.2, 163.9] | 167.8 [152.4, 171.6] | 0.0% | 0.895 [0.848, 0.976] | 0.971 [0.894, 0.996] | 0.328 | 5/6 | +/-10.6% | **no significant difference** |
| render/webgpu | 1 | 6 | 245.3 [232.8, 254.8] | 255.5 [248.2, 256.2] | 0.0% | 1.46 [1.36, 1.59] | 1.48 [1.44, 1.50] | 0.0609 | 0/6 | +/-11.8% | **no significant difference** |
| render/webgl2-layers | 1 | 6 | 63.42 [52.88, 87.16] | 89.40 [64.71, 91.64] | 0.0% | 0.377 [0.320, 0.506] | 0.518 [0.374, 0.532] | 0.0609 | 6/6 | +/-38.9% | **no significant difference** |
| render/webgpu-layers | 1 | 6 | 186.1 [175.2, 203.4] | 209.5 [188.2, 215.5] | 16.7% | 1.11 [1.02, 1.24] | 1.21 [1.09, 1.28] | 0.162 | 1/6 | +/-15.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 839.7 | 1.00 | 1.00 | 0.216 | 0.396 | 0.609 | 1.73 | 24.00 | 1.00 | 170.3 |
| render/canvas2d-split | 824.6 | 1.00 | 1.00 | 0.224 | 0.403 | 0.745 | 1.86 | 25.00 | 1.00 | 165.6 |
| render/webgl2 | 824.3 | 1.00 | 1.00 | 0.206 | 0.386 | 0.617 | 1.66 | 25.00 | 1.00 | 156.3 |
| render/webgl1 | 825.3 | 1.00 | 1.00 | 0.217 | 0.402 | 0.790 | 1.60 | 25.00 | 1.00 | 155.8 |
| render/webgpu | 829.6 | 3.00 | 3.00 | 0.593 | 0.642 | 0.611 | 1.54 | 25.00 | 1.00 | 142.3 |
| render/webgl2-layers | 826.9 | 1.00 | 1.00 | 0.222 | 0.606 | 3.04 | 1.62 | 25.00 | 1.00 | 67.83 |
| render/webgpu-layers | 825.2 | 3.00 | 3.00 | 0.610 | 0.996 | 0.610 | 1.54 | 25.00 | 1.00 | 63.63 |

Machine load: calibration loop median 1.00 ms (min 0.995, max 1.00); host CPU busy median 20.8% (max 29.3%, includes the browser under test).

## workload="init", doc="3840x2160", layers=8, zoom="fit"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 6 | 2408.3 [2366.8, 2500.4] | 2535.7 [2417.9, 2571.0] | 16.7% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 6 | 2416.9 [2404.8, 2971.0] | 2995.0 [2418.9, 3018.9] | 0.0% | 1.00 [0.993, 1.23] | 1.18 [0.996, 1.21] | 1.00 | 2/6 | +/-16.6% | **no significant difference** |
| render/webgl2 | 1 | 6 | 2392.8 [2361.9, 2791.4] | 2975.6 [2393.6, 3159.8] | 16.7% | 0.994 [0.986, 1.12] | 1.17 [0.986, 1.23] | 1.00 | 3/6 | +/-9.3% | **no significant difference** |
| render/webgl1 | 1 | 6 | 2436.4 [2393.2, 2691.2] | 2786.1 [2447.2, 2881.0] | 16.7% | 1.01 [0.984, 1.13] | 1.10 [0.973, 1.19] | 1.00 | 3/6 | +/-10.3% | **no significant difference** |
| render/webgpu | 1 | 6 | 2502.9 [2458.3, 2706.8] | 2798.7 [2509.3, 2890.6] | 16.7% | 1.04 [0.990, 1.14] | 1.10 [0.977, 1.20] | 0.272 | 1/6 | +/-10.6% | **no significant difference** |
| render/webgl2-layers | 1 | 6 | 275.7 [195.5, 500.1] | 546.9 [310.7, 593.7] | 0.0% | 0.114 [0.0814, 0.200] | 0.216 [0.128, 0.231] | 0.0609 | 6/6 | +/-90.2% | **no significant difference** |
| render/webgpu-layers | 1 | 6 | 520.4 [499.9, 573.6] | 580.8 [523.4, 588.0] | 0.0% | 0.216 [0.206, 0.241] | 0.229 [0.215, 0.243] | 0.0609 | 6/6 | +/-11.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 1828.3 | 1.00 | 1.00 | 0.371 | 0.413 | 1.14 | 1.81 | 24.00 | 1.00 | 2428.4 |
| render/canvas2d-split | 1881.9 | 1.00 | 1.00 | 0.221 | 0.402 | 0.812 | 1.81 | 25.00 | 1.00 | 2421.8 |
| render/webgl2 | 1841.5 | 1.00 | 1.00 | 0.208 | 0.397 | 0.781 | 2.99 | 25.00 | 1.00 | 2395.3 |
| render/webgl1 | 1835.0 | 1.00 | 1.00 | 0.213 | 0.391 | 0.803 | 2.92 | 25.00 | 1.00 | 2459.2 |
| render/webgpu | 1855.4 | 3.00 | 3.00 | 0.575 | 0.748 | 0.630 | 2.87 | 25.00 | 1.00 | 2387.1 |
| render/webgl2-layers | 1837.2 | 1.00 | 1.00 | 0.229 | 0.402 | 0.620 | 1.96 | 25.00 | 1.00 | 347.8 |
| render/webgpu-layers | 1838.3 | 3.00 | 3.00 | 0.607 | 0.626 | 0.612 | 1.61 | 25.00 | 1.00 | 426.8 |

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.19); host CPU busy median 31.6% (max 69.3%, includes the browser under test).
