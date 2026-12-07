# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T15:48:22.637Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.4370.61 (msedge), headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js (baseline) | 1 | 1440 | 2.01 [1.98, 2.03] | 3.89 [3.83, 4.07] | 3.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 2.02 [2.01, 2.04] | 4.07 [4.04, 4.26] | 2.6% | 1.01 [0.923, 1.11] | 1.05 [0.908, 1.25] | 0.528 | 5/8 | +/-14.0% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 2.23 [2.21, 2.26] | 4.63 [4.44, 4.68] | 1.9% | 1.11 [1.10, 1.21] | 1.19 [1.07, 1.20] | 0.0257 | 0/8 | +/-6.9% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 584.2 | 1.00 | 43.00 | 0.375 | 68.23 | 277.8 | 3.95 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 569.6 | 1.00 | 44.00 | 0.375 | 73.62 | 265.3 | 4.01 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 643.8 | 1.00 | 46.00 | 0.372 | 69.19 | 292.3 | 4.12 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js: webgpu.

Machine load: calibration loop median 1.03 ms (min 1.01, max 1.21); host CPU busy median 58.5% (max 67.7%, includes the browser under test).

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js (baseline) | 1 | 1440 | 1.06 [0.970, 1.20] | 1.82 [1.80, 1.84] | 0.5% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.810 [0.810, 0.815] | 1.27 [1.23, 1.41] | 2.2% | 0.764 [0.695, 0.802] | 0.697 [0.673, 0.778] | 0.0110 | 7/8 | +/-10.8% | **faster** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.805 [0.800, 0.810] | 1.24 [1.22, 1.39] | 2.1% | 0.759 [0.685, 0.793] | 0.683 [0.662, 0.771] | 0.00745 | 8/8 | +/-11.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 593.6 | 0.00 | 0.00 | 0.00 | 0.00 | 94.66 | 3.23 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 570.8 | 0.00 | 0.00 | 0.00 | 0.00 | 77.99 | 3.13 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 566.3 | 0.00 | 0.00 | 0.00 | 0.00 | 78.68 | 3.24 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js: webgpu.

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.18); host CPU busy median 51.4% (max 58.8%, includes the browser under test).

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js (baseline) | 1 | 1440 | 2.19 [2.03, 2.23] | 4.05 [3.84, 4.24] | 0.9% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 1.99 [1.85, 2.01] | 3.63 [3.42, 3.86] | 2.8% | 0.910 [0.883, 0.973] | 0.895 [0.826, 0.985] | 0.00745 | 8/8 | +/-7.2% | **faster** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 2.25 [2.22, 2.41] | 4.44 [4.26, 4.72] | 1.9% | 1.03 [1.00, 1.17] | 1.10 [1.02, 1.22] | 0.0257 | 1/8 | +/-11.2% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 874.4 | 1.00 | 42.00 | 0.372 | 62.73 | 406.2 | 3.86 | 499.0 | 1.00 | 52.74 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 828.5 | 1.00 | 43.00 | 0.219 | 64.26 | 360.0 | 3.77 | 501.0 | 1.00 | 52.86 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 892.8 | 1.00 | 44.00 | 0.368 | 61.70 | 401.8 | 4.39 | 501.0 | 1.00 | 57.34 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js: webgpu.

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.16); host CPU busy median 50.4% (max 52.9%, includes the browser under test).

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js (baseline) | 1 | 1440 | 1.20 [1.01, 1.21] | 1.90 [1.85, 2.02] | 0.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.815 [0.810, 0.820] | 1.40 [1.25, 1.42] | 2.2% | 0.682 [0.675, 0.731] | 0.734 [0.622, 0.765] | 0.00745 | 8/8 | +/-5.9% | **faster** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 1 | 1440 | 0.805 [0.800, 0.810] | 1.26 [1.23, 1.40] | 2.2% | 0.674 [0.667, 0.726] | 0.661 [0.608, 0.760] | 0.00745 | 8/8 | +/-6.3% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js | 933.1 | 0.00 | 0.00 | 0.00 | 0.00 | 108.0 | 3.26 | 499.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js | 1050.9 | 0.00 | 0.00 | 0.00 | 0.00 | 83.06 | 3.20 | 501.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js | 904.9 | 0.00 | 0.00 | 0.00 | 0.00 | 80.92 | 3.26 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r2/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r2/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r2/index.js: webgpu.

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.18); host CPU busy median 50.8% (max 52.7%, includes the browser under test).
