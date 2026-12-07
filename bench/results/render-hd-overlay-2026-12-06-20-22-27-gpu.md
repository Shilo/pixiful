# Browser bench: render-hd-overlay

HD/4K: overlay-only frames over a 4K 8-layer document

- Date: 2026-12-06T20:22:27.015Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run disabled), 2 warmup + 8 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## workload="overlay", doc="3840x2160", layers=8, zoom="fit"

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 6 | 48 | 2.88 [2.66, 3.16] | 5.13 [4.39, 8.32] | 4.2% |  |  |  |  |  |  |
| render/canvas2d-split | 6 | 48 | 1.60 [1.52, 1.77] | 2.46 [2.19, 2.61] | 0.0% | 0.556 [0.432, 0.728] | 0.480 [0.313, 0.772] | 0.0609 | 6/6 | +/-45.3% | **no significant difference** |
| render/webgl2 | 6 | 48 | 1.16 [0.805, 1.46] | 2.40 [2.08, 2.67] | 0.0% | 0.403 [0.167, 0.678] | 0.469 [0.173, 0.828] | 0.0609 | 6/6 | +/-172.0% | **no significant difference** |
| render/webgl1 | 6 | 48 | 1.66 [1.38, 1.94] | 2.79 [2.22, 3.00] | 0.0% | 0.577 [0.238, 0.862] | 0.544 [0.264, 0.957] | 0.0609 | 5/6 | +/-150.9% | **no significant difference** |
| render/webgpu | 6 | 48 | 1.93 [1.60, 2.33] | 3.19 [2.75, 94.22] | 2.1% | 0.670 [0.321, 1.03] | 0.623 [0.306, 23.52] | 0.0609 | 4/6 | +/-130.8% | **no significant difference** |
| render/webgl2-layers | 6 | 48 | 0.903 [0.793, 0.982] | 1.58 [1.35, 1.87] | 0.0% | 0.314 [0.211, 0.397] | 0.309 [0.207, 0.410] | 0.0609 | 6/6 | +/-57.2% | **no significant difference** |
| render/webgpu-layers | 6 | 48 | 1.14 [1.05, 1.42] | 2.01 [1.80, 2.33] | 0.0% | 0.398 [0.274, 0.595] | 0.391 [0.171, 0.587] | 0.0609 | 6/6 | +/-73.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 33.17 | 1.00 | 0.00 | 0.0630 | 0.00 | 0.0360 | 1.63 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 30.41 | 1.00 | 0.00 | 0.0600 | 0.00 | 0.0390 | 1.62 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 41.71 | 1.00 | 1.00 | 0.0560 | 0.0910 | 0.0390 | 1.75 | 25.00 | 0.00 | 0.00 |
| render/webgl1 | 49.61 | 1.00 | 1.00 | 0.0530 | 0.0870 | 0.0390 | 1.70 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 48.97 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0680 | 1.68 | 34.00 | 1.00 | 118.9 |
| render/webgl2-layers | 389.0 | 1.00 | 1.00 | 0.0600 | 0.0880 | 0.0370 | 1.73 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 215.1 | 1.00 | 1.00 | 0.0550 | 0.0740 | 0.0370 | 1.66 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.890 ms (min 0.290, max 0.910); host CPU busy median 53.1% (max 54.9%, includes the browser under test).

## workload="overlay", doc="3840x2160", layers=8, zoom=1

| Variant | Iterations/trial | n | Median ms per iteration [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| render/canvas2d-current (baseline) | 1 | 48 | 3.88 [3.81, 3.99] | 5.50 [4.93, 9.72] | 14.6% |  |  |  |  |  |  |
| render/canvas2d-split | 1 | 48 | 1.62 [1.48, 1.79] | 3.01 [2.26, 3.38] | 6.3% | 0.417 [0.286, 0.472] | 0.547 [0.242, 0.793] | 0.0609 | 6/6 | +/-43.1% | **no significant difference** |
| render/webgl2 | 1 | 48 | 1.44 [1.14, 1.84] | 4.22 [2.42, 11.63] | 6.3% | 0.371 [0.180, 0.569] | 0.768 [0.271, 2.65] | 0.0609 | 6/6 | +/-127.7% | **no significant difference** |
| render/webgl1 | 1 | 48 | 1.76 [0.955, 2.44] | 6.65 [4.08, 15998.3] | 12.5% | 0.452 [0.192, 0.685] | 1.21 [0.424, 3796.2] | 0.0609 | 6/6 | +/-148.0% | **no significant difference** |
| render/webgpu | 1 | 48 | 1.90 [1.72, 2.12] | 4.96 [2.66, 6.59] | 8.3% | 0.491 [0.359, 0.645] | 0.901 [0.510, 1.41] | 0.0609 | 6/6 | +/-51.8% | **no significant difference** |
| render/webgl2-layers | 1 | 48 | 0.830 [0.810, 0.955] | 1.92 [1.63, 2.88] | 14.6% | 0.214 [0.173, 0.380] | 0.348 [0.134, 0.652] | 0.0609 | 6/6 | +/-75.2% | **no significant difference** |
| render/webgpu-layers | 1 | 48 | 1.11 [0.985, 1.57] | 2.20 [2.05, 3.62] | 2.1% | 0.285 [0.210, 0.467] | 0.399 [0.177, 0.843] | 0.0609 | 6/6 | +/-77.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| render/canvas2d-current | 40.57 | 1.00 | 0.00 | 0.0590 | 0.00 | 0.0380 | 1.59 | 24.00 | 0.00 | 0.00 |
| render/canvas2d-split | 38.71 | 1.00 | 0.00 | 0.0570 | 0.00 | 0.0350 | 1.58 | 25.00 | 0.00 | 0.00 |
| render/webgl2 | 73.97 | 0.00 | 0.00 | 0.00 | 0.00 | 0.0480 | 1.71 | 25.00 | 1.00 | 56.93 |
| render/webgl1 | 92.16 | 1.00 | 1.00 | 0.0540 | 0.0780 | 0.0440 | 1.66 | 25.00 | 0.00 | 0.00 |
| render/webgpu | 39.93 | 1.00 | 1.00 | 0.0570 | 0.0730 | 0.0390 | 1.64 | 34.00 | 0.00 | 0.00 |
| render/webgl2-layers | 306.6 | 1.00 | 1.00 | 0.0540 | 0.0930 | 0.0390 | 1.69 | 25.00 | 0.00 | 0.00 |
| render/webgpu-layers | 177.6 | 1.00 | 1.00 | 0.0540 | 0.0730 | 0.0380 | 1.63 | 34.00 | 0.00 | 0.00 |

Machine load: calibration loop median 0.905 ms (min 0.290, max 1.30); host CPU busy median 70.5% (max 77.0%, includes the browser under test). Rounds over 1.25x the median calibration: 1.
