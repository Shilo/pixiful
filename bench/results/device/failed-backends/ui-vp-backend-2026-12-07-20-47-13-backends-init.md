# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T20:47:13.100Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="init"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js (baseline) | 1 | 18 | 20.64 [19.28, 25.70] | 30.24 [26.67, 31.80] | 0.0% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-device/index.js | | | error: page.evaluate: Error: asked for renderer webgl2, editor uses canvas2d | | | | | | | | |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 1 | 18 | 81.39 [80.81, 88.86] | 98.49 [89.80, 111.4] | 5.6% | 3.94 [3.58, 4.40] | 3.26 [2.82, 3.72] | 0.00507 | 0/6 | +/-16.0% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js | 376.9 | 64.00 | 103.0 | 6.34 | 21.85 | 10.97 | 3.37 | 2512.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-device/index.js | 375.2 | 69.00 | 118.0 | 7.27 | 34.48 | 11.27 | 4.43 | 2697.0 | 0.00 | 0.00 |

Machine load: calibration loop median 1.65 ms (min 1.31, max 1.88); host CPU busy median 29.4% (max 31.9%, includes the browser under test).

Page errors:

- ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-device/index.js: InvalidStateError: Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The image argument is a canvas element with a width or height of 0.
