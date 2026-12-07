# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T15:39:52.234Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js (baseline) | 1 | 1440 | 0.305 [0.300, 0.315] | 0.540 [0.505, 0.560] | 2.2% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.310 [0.300, 0.315] | 0.535 [0.520, 0.550] | 2.2% | 1.02 [0.984, 1.03] | 0.990 [0.955, 1.02] | 0.635 | 3/8 | +/-3.6% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.345 [0.335, 0.350] | 0.585 [0.565, 0.605] | 1.7% | 1.13 [1.10, 1.16] | 1.08 [1.03, 1.16] | 0.00713 | 0/8 | +/-4.3% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 190.6 | 1.00 | 49.00 | 0.0530 | 8.61 | 42.65 | 3.95 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 191.0 | 1.00 | 49.00 | 0.0520 | 8.95 | 42.08 | 3.97 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 199.8 | 1.00 | 49.00 | 0.0530 | 8.74 | 46.34 | 4.10 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js: webgpu.

Machine load: calibration loop median 0.450 ms (min 0.445, max 0.475); host CPU busy median 16.9% (max 20.8%, includes the browser under test).

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js (baseline) | 1 | 1440 | 0.180 [0.135, 0.185] | 0.255 [0.250, 0.265] | 0.7% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.120 [0.115, 0.120] | 0.175 [0.175, 0.180] | 0.8% | 0.667 [0.639, 0.694] | 0.687 [0.674, 0.720] | 0.00713 | 8/8 | +/-6.1% | **faster** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.120 [0.115, 0.125] | 0.180 [0.175, 0.185] | 0.6% | 0.667 [0.639, 0.714] | 0.706 [0.660, 0.754] | 0.00713 | 8/8 | +/-8.3% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 191.5 | 0.00 | 0.00 | 0.00 | 0.00 | 13.48 | 3.20 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 190.0 | 0.00 | 0.00 | 0.00 | 0.00 | 11.34 | 3.12 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 194.9 | 0.00 | 0.00 | 0.00 | 0.00 | 11.13 | 3.19 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js: webgpu.

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.800); host CPU busy median 16.5% (max 23.8%, includes the browser under test). Rounds over 1.25x the median calibration: 6.

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js (baseline) | 1 | 1440 | 0.390 [0.375, 0.405] | 0.730 [0.705, 0.770] | 0.8% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.355 [0.345, 0.360] | 0.580 [0.560, 0.595] | 2.5% | 0.910 [0.861, 0.961] | 0.794 [0.741, 0.840] | 0.0348 | 7/8 | +/-8.2% | **faster** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.425 [0.410, 0.440] | 0.745 [0.720, 0.790] | 0.7% | 1.09 [1.02, 1.20] | 1.02 [0.910, 1.15] | 0.0711 | 1/8 | +/-11.8% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 205.6 | 1.00 | 49.00 | 0.0550 | 8.95 | 77.02 | 4.32 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 209.9 | 1.00 | 49.00 | 0.0530 | 8.88 | 62.91 | 4.32 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 237.0 | 1.00 | 50.00 | 0.0560 | 9.52 | 76.87 | 4.51 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js: webgpu.

Machine load: calibration loop median 0.465 ms (min 0.445, max 0.470); host CPU busy median 26.2% (max 35.2%, includes the browser under test).

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js (baseline) | 1 | 1440 | 0.235 [0.223, 0.240] | 0.415 [0.400, 0.435] | 1.9% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.165 [0.160, 0.165] | 0.295 [0.285, 0.310] | 5.4% | 0.702 [0.666, 0.727] | 0.711 [0.670, 0.781] | 0.00713 | 8/8 | +/-6.4% | **faster** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.165 [0.165, 0.170] | 0.285 [0.275, 0.300] | 2.9% | 0.702 [0.680, 0.744] | 0.687 [0.632, 0.763] | 0.00713 | 8/8 | +/-6.7% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 205.2 | 0.00 | 0.00 | 0.00 | 0.00 | 21.63 | 3.25 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 215.9 | 0.00 | 0.00 | 0.00 | 0.00 | 16.28 | 3.18 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 254.0 | 0.00 | 0.00 | 0.00 | 0.00 | 16.57 | 3.26 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js: webgpu.

Machine load: calibration loop median 0.455 ms (min 0.445, max 0.815); host CPU busy median 48.0% (max 54.2%, includes the browser under test). Rounds over 1.25x the median calibration: 3.
