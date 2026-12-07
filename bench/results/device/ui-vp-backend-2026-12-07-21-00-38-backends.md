# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T21:00:38.728Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 1080 | 1.45 [1.35, 1.56] | 2.99 [2.79, 3.20] | 1.6% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.43 [1.33, 1.50] | 2.81 [2.61, 3.08] | 2.6% | 0.983 [0.943, 1.03] | 0.939 [0.895, 0.978] | 0.942 | 3/6 | +/-6.2% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.58 [1.44, 1.71] | 3.00 [2.90, 3.22] | 1.0% | 1.09 [1.03, 1.13] | 1.00 [0.968, 1.05] | 0.0919 | 0/6 | +/-6.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 331.5 | 1.00 | 45.00 | 0.353 | 42.55 | 207.2 | 3.45 | 503.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 364.0 | 1.00 | 45.00 | 0.339 | 42.29 | 196.9 | 3.97 | 505.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 325.1 | 1.00 | 45.00 | 0.325 | 43.44 | 219.4 | 3.85 | 505.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js: webgpu.

Machine load: calibration loop median 1.55 ms (min 1.30, max 1.60); host CPU busy median 61.9% (max 84.0%, includes the browser under test).

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 1080 | 0.765 [0.715, 0.870] | 1.53 [1.46, 1.59] | 0.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.20 [1.15, 1.27] | 1.85 [1.77, 1.94] | 1.3% | 1.57 [1.47, 1.62] | 1.21 [1.17, 1.27] | 0.0406 | 0/6 | +/-7.4% | **slower** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.24 [1.17, 1.33] | 1.85 [1.75, 1.92] | 1.1% | 1.61 [1.50, 1.68] | 1.21 [1.17, 1.25] | 0.0406 | 0/6 | +/-8.3% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 329.4 | 0.00 | 0.00 | 0.00 | 0.00 | 71.48 | 4.07 | 648.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 374.3 | 0.00 | 0.00 | 0.00 | 0.00 | 102.9 | 4.02 | 652.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 338.3 | 0.00 | 0.00 | 0.00 | 0.00 | 101.4 | 4.04 | 652.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js: webgpu.

Machine load: calibration loop median 1.56 ms (min 1.35, max 1.67); host CPU busy median 41.2% (max 67.7%, includes the browser under test).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 1080 | 1.61 [1.45, 1.76] | 3.45 [3.31, 3.72] | 1.4% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.40 [1.30, 1.49] | 2.83 [2.65, 3.00] | 1.7% | 0.871 [0.830, 0.914] | 0.820 [0.771, 0.883] | 0.0406 | 6/6 | +/-7.1% | **faster** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.57 [1.38, 1.70] | 3.17 [2.96, 3.47] | 1.1% | 0.978 [0.947, 1.01] | 0.919 [0.858, 0.982] | 0.942 | 5/6 | +/-5.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 397.7 | 1.00 | 45.00 | 0.301 | 40.30 | 298.5 | 4.19 | 503.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 411.3 | 1.00 | 45.00 | 0.294 | 37.84 | 265.1 | 4.54 | 505.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 406.9 | 1.00 | 45.00 | 0.265 | 37.66 | 276.8 | 4.53 | 505.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js: webgpu.

Machine load: calibration loop median 1.44 ms (min 0.970, max 2.00); host CPU busy median 71.6% (max 75.5%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 1080 | 0.707 [0.650, 0.778] | 1.60 [1.51, 1.66] | 0.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.21 [1.16, 1.29] | 1.92 [1.83, 2.00] | 0.9% | 1.72 [1.62, 1.80] | 1.20 [1.06, 1.34] | 0.0406 | 0/6 | +/-7.8% | **slower** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.19 [1.14, 1.25] | 1.87 [1.80, 1.93] | 0.7% | 1.69 [1.58, 1.77] | 1.17 [1.07, 1.32] | 0.0406 | 0/6 | +/-8.6% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 408.8 | 0.00 | 0.00 | 0.00 | 0.00 | 83.46 | 2.94 | 520.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 456.7 | 0.00 | 0.00 | 0.00 | 0.00 | 104.4 | 4.16 | 520.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 395.3 | 0.00 | 0.00 | 0.00 | 0.00 | 103.4 | 2.97 | 524.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js: webgpu.

Machine load: calibration loop median 1.36 ms (min 0.955, max 1.63); host CPU busy median 47.8% (max 49.6%, includes the browser under test).
