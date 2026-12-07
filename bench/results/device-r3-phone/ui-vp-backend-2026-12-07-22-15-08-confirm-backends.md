# Browser bench: ui-vp-backend

Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend (stroke, overlay, pan, zoom, frame switch, open, init)

- Date: 2026-12-07T22:15:08.997Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9511): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, op="pan", clock=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-phone/index.js (baseline) | 1 | 900 | 0.813 [0.702, 0.940] | 1.55 [1.50, 1.63] | 0.4% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js | 1 | 900 | 1.24 [1.19, 1.36] | 1.89 [1.82, 1.98] | 0.4% | 1.53 [1.43, 1.64] | 1.22 [1.17, 1.28] | 0.0716 | 0/5 | +/-10.2% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-phone/index.js | 1 | 900 | 1.21 [1.17, 1.25] | 1.97 [1.86, 2.04] | 1.8% | 1.49 [1.42, 1.59] | 1.27 [1.22, 1.30] | 0.0716 | 0/5 | +/-8.5% | **no significant difference** |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js #2 | 1 | 900 | 1.30 [1.21, 1.38] | 2.01 [1.92, 2.08] | 1.4% | 1.60 [1.45, 1.73] | 1.29 [1.26, 1.33] | 0.0716 | 0/5 | +/-13.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-phone/index.js | 327.9 | 0.00 | 0.00 | 0.00 | 0.00 | 71.95 | 4.07 | 648.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js | 422.7 | 0.00 | 0.00 | 0.00 | 0.00 | 108.5 | 4.19 | 652.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-phone/index.js | 407.3 | 0.00 | 0.00 | 0.00 | 0.00 | 106.7 | 3.90 | 652.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js #2 | 382.3 | 0.00 | 0.00 | 0.00 | 0.00 | 108.4 | 4.10 | 652.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-phone/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-phone/index.js: webgpu; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js #2: webgl2.

Machine load: calibration loop median 1.36 ms (min 0.935, max 1.71); host CPU busy median 54.3% (max 74.0%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=2160, op="pan", clock=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-phone/index.js (baseline) | 1 | 900 | 0.785 [0.700, 0.935] | 1.60 [1.51, 1.66] | 0.3% |  |  |  |  |  |  |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js | 1 | 900 | 1.19 [1.16, 1.29] | 1.83 [1.76, 1.92] | 1.2% | 1.52 [1.42, 1.60] | 1.14 [1.11, 1.21] | 0.0716 | 0/5 | +/-9.1% | **no significant difference** |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-phone/index.js | 1 | 900 | 1.24 [1.18, 1.38] | 1.87 [1.80, 1.91] | 1.6% | 1.57 [1.43, 1.67] | 1.17 [1.10, 1.23] | 0.0716 | 0/5 | +/-11.6% | **no significant difference** |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js #2 | 1 | 900 | 1.23 [1.16, 1.35] | 1.87 [1.81, 1.98] | 0.9% | 1.57 [1.43, 1.69] | 1.17 [1.13, 1.26] | 0.0716 | 0/5 | +/-12.5% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-phone/index.js | 445.2 | 0.00 | 0.00 | 0.00 | 0.00 | 86.76 | 3.89 | 520.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js | 504.2 | 0.00 | 0.00 | 0.00 | 0.00 | 104.0 | 3.72 | 520.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-phone/index.js | 425.1 | 0.00 | 0.00 | 0.00 | 0.00 | 106.5 | 3.97 | 524.0 | 0.00 | 0.00 |
| ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js #2 | 503.9 | 0.00 | 0.00 | 0.00 | 0.00 | 104.7 | 3.76 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/vp-backend?renderer=canvas2d&lib=/bench/browser/builds/r3-phone/index.js: canvas2d; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js: webgl2; ui/vp-backend?renderer=webgpu&lib=/bench/browser/builds/r3-phone/index.js: webgpu; ui/vp-backend?renderer=webgl2&lib=/bench/browser/builds/r3-phone/index.js #2: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.760, max 2.55); host CPU busy median 52.5% (max 55.6%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 5.
