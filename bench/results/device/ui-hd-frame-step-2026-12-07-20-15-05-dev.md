# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-07T20:15:05.982Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 112 | 59.73 [59.20, 60.16] | 64.44 [62.50, 67.66] | 9.8% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/r2/index.js | 8 | 112 | 27.27 [25.58, 28.96] | 37.96 [35.92, 40.07] | 0.0% | 0.457 [0.435, 0.477] | 0.589 [0.527, 0.609] | 0.00866 | 7/7 | +/-6.7% | **faster** |
| ui/hd-frame-step?lib=/bench/browser/builds/r3-device/index.js | 8 | 112 | 26.71 [25.12, 28.13] | 37.12 [36.30, 39.14] | 0.0% | 0.447 [0.419, 0.470] | 0.576 [0.546, 0.601] | 0.00866 | 7/7 | +/-8.6% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 409.3 | 192.0 | 288.0 | 78.85 | 251.9 | 525.9 | 2.80 | 578.0 | 16.00 | 898.8 |
| ui/hd-frame-step?lib=/bench/browser/builds/r2/index.js | 442.6 | 20.00 | 20.00 | 20.82 | 25.83 | 641.2 | 3.12 | 524.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/r3-device/index.js | 468.8 | 20.00 | 20.00 | 20.75 | 25.16 | 692.7 | 3.01 | 524.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/r2/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.30 ms (min 0.855, max 1.75); host CPU busy median 22.9% (max 34.0%, includes the browser under test). Rounds over 1.25x the median calibration: 3.

## res=2160, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 112 | 113.1 [112.1, 114.4] | 164.5 [162.3, 167.3] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/r2/index.js | 8 | 112 | 51.45 [49.57, 53.21] | 61.02 [59.93, 63.70] | 0.0% | 0.455 [0.438, 0.475] | 0.371 [0.366, 0.381] | 0.00866 | 7/7 | +/-5.9% | **faster** |
| ui/hd-frame-step?lib=/bench/browser/builds/r3-device/index.js | 8 | 112 | 50.20 [47.89, 51.66] | 61.87 [58.14, 63.92] | 0.9% | 0.444 [0.424, 0.460] | 0.376 [0.352, 0.392] | 0.00866 | 7/7 | +/-6.0% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 655.5 | 192.0 | 288.0 | 72.47 | 231.4 | 1638.0 | 3.23 | 632.0 | 16.00 | 2018.3 |
| ui/hd-frame-step?lib=/bench/browser/builds/r2/index.js | 634.3 | 20.00 | 20.00 | 16.96 | 22.77 | 1877.5 | 4.28 | 524.0 | 7.00 | 374.6 |
| ui/hd-frame-step?lib=/bench/browser/builds/r3-device/index.js | 643.2 | 20.00 | 20.00 | 16.24 | 20.47 | 1896.8 | 3.29 | 524.0 | 6.00 | 329.8 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/r2/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.40 ms (min 1.31, max 2.20); host CPU busy median 43.4% (max 52.6%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 6.
