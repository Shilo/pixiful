# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T20:42:08.462Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 1080 | 1.42 [1.33, 1.52] | 2.95 [2.71, 3.20] | 2.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 1 | 180 | 1.52 [1.32, 1.69] | 2.94 [2.35, 4.06] | 3.9% | 1.13 [0.906, 1.31] | 1.15 [0.776, 1.64] | 0.527 | 0/1 | +/-30.0% | **no significant difference** (unclustered) |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.56 [1.41, 1.69] | 3.05 [2.88, 3.27] | 1.0% | 1.10 [1.05, 1.18] | 1.03 [0.999, 1.10] | 0.278 | 1/6 | +/-9.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 339.9 | 1.00 | 43.00 | 0.355 | 43.25 | 212.4 | 3.45 | 503.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 376.0 | 1.00 | 45.00 | 0.420 | 42.40 | 211.9 | 3.31 | 505.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 370.7 | 1.00 | 46.00 | 0.275 | 43.29 | 219.6 | 4.30 | 505.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js: webgpu.

Machine load: calibration loop median 1.45 ms (min 0.975, max 1.83); host CPU busy median 87.6% (max 96.8%, includes the browser under test). Rounds over 1.25x the median calibration: 4.

## res=1080, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 1080 | 0.812 [0.735, 0.910] | 1.57 [1.52, 1.63] | 0.4% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | | | error: page.evaluate: Error: asked for renderer webgl2, editor uses canvas2d | | | | | | | | |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.20 [1.16, 1.26] | 1.86 [1.82, 1.95] | 1.6% | 1.47 [1.36, 1.62] | 1.19 [1.11, 1.27] | 0.0350 | 0/6 | +/-13.5% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 340.2 | 0.00 | 0.00 | 0.00 | 0.00 | 72.01 | 3.77 | 648.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 334.2 | 0.00 | 0.00 | 0.00 | 0.00 | 106.4 | 3.90 | 652.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: canvas2d; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js: webgpu.

Machine load: calibration loop median 1.46 ms (min 0.825, max 1.98); host CPU busy median 44.5% (max 46.5%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 6.

## res=2160, op="stroke"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 1080 | 1.51 [1.36, 1.65] | 3.41 [3.26, 3.73] | 1.1% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 1 | 540 | 1.41 [1.30, 1.56] | 2.96 [2.64, 3.10] | 1.9% | 0.946 [0.804, 1.15] | 0.842 [0.714, 0.934] | 0.151 | 2/3 | +/-29.4% | **no significant difference** (unclustered) |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.55 [1.36, 1.71] | 3.25 [2.98, 3.42] | 0.7% | 1.02 [0.931, 1.09] | 0.952 [0.858, 1.01] | 0.630 | 3/6 | +/-11.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 405.7 | 1.00 | 45.00 | 0.375 | 35.54 | 298.2 | 4.16 | 503.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 435.5 | 1.00 | 45.00 | 0.307 | 34.25 | 264.6 | 4.49 | 505.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 413.9 | 1.00 | 44.00 | 0.280 | 35.61 | 277.4 | 4.48 | 505.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js: webgpu.

Machine load: calibration loop median 1.74 ms (min 1.31, max 1.88); host CPU busy median 39.4% (max 42.4%, includes the browser under test).

## res=2160, op="pan"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 1080 | 0.765 [0.712, 0.855] | 1.56 [1.49, 1.63] | 0.2% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.19 [1.14, 1.25] | 1.84 [1.75, 1.88] | 0.9% | 1.55 [1.45, 1.60] | 1.18 [1.14, 1.25] | 0.0350 | 0/6 | +/-7.0% | **slower** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 1080 | 1.22 [1.17, 1.32] | 1.82 [1.78, 1.87] | 1.2% | 1.59 [1.50, 1.64] | 1.16 [1.14, 1.22] | 0.0350 | 0/6 | +/-6.7% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 402.6 | 0.00 | 0.00 | 0.00 | 0.00 | 83.98 | 2.95 | 520.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 444.5 | 0.00 | 0.00 | 0.00 | 0.00 | 102.0 | 4.17 | 520.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 397.3 | 0.00 | 0.00 | 0.00 | 0.00 | 103.9 | 3.03 | 524.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js: webgpu.

Machine load: calibration loop median 1.30 ms (min 1.05, max 1.90); host CPU busy median 34.1% (max 38.3%, includes the browser under test). Rounds over 1.25x the median calibration: 1.
