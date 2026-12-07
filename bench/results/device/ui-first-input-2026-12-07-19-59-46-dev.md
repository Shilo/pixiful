# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-07T19:59:46.522Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 35 | 44.82 [42.12, 46.70] | 54.65 [49.11, 56.26] | 0.0% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/r2/index.js | 1 | 35 | 38.56 [35.17, 40.22] | 49.41 [46.24, 51.58] | 0.0% | 0.860 [0.808, 0.888] | 0.904 [0.863, 1.01] | 0.00659 | 7/7 | +/-7.0% | **faster** |
| ui/first-input?lib=/bench/browser/builds/r3-device/index.js | 1 | 35 | 37.95 [36.20, 40.26] | 52.41 [45.80, 60.08] | 2.9% | 0.847 [0.827, 0.891] | 0.959 [0.843, 1.08] | 0.00659 | 7/7 | +/-5.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 244.0 | 296.0 | 530.0 | 21.97 | 108.4 | 36.19 | 4.28 | 2113.0 | 1.00 | 51.69 |
| ui/first-input?lib=/bench/browser/builds/r2/index.js | 289.7 | 201.0 | 340.0 | 17.24 | 71.28 | 37.68 | 5.35 | 4590.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/r3-device/index.js | 296.3 | 201.0 | 340.0 | 17.39 | 73.32 | 39.21 | 5.39 | 4590.0 | 1.00 | 50.25 |

Renderer used: ui/first-input?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/first-input?lib=/bench/browser/builds/r2/index.js: webgl2; ui/first-input?lib=/bench/browser/builds/r3-device/index.js: webgl2, canvas2d.

Machine load: calibration loop median 1.31 ms (min 0.840, max 1.63); host CPU busy median 35.8% (max 46.1%, includes the browser under test). Rounds over 1.25x the median calibration: 1.
