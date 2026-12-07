# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T21:06:54.500Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="init"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 18 | 20.66 [20.04, 25.10] | 31.92 [26.07, 36.02] | 5.6% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 1 | 18 | 19.07 [18.22, 21.36] | 30.56 [21.88, 30.91] | 16.7% | 0.923 [0.866, 1.02] | 0.957 [0.719, 1.07] | 0.230 | 4/6 | +/-12.2% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 18 | 82.58 [81.13, 88.22] | 97.50 [90.76, 98.38] | 11.1% | 4.00 [3.60, 4.31] | 3.05 [2.52, 3.38] | 0.0101 | 0/6 | +/-13.8% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 369.8 | 64.00 | 103.0 | 6.25 | 21.85 | 10.65 | 3.42 | 2519.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | 402.2 | 67.00 | 106.0 | 7.24 | 23.73 | 8.09 | 3.22 | 2427.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 359.5 | 70.00 | 118.0 | 6.93 | 33.25 | 10.88 | 4.43 | 2697.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.38 ms (min 0.840, max 1.71); host CPU busy median 45.7% (max 46.3%, includes the browser under test).

Page errors:

- ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: InvalidStateError: Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The image argument is a canvas element with a width or height of 0.
