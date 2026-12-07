# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-07T22:10:21.492Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9511): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 25 | 44.34 [41.81, 48.12] | 51.65 [48.55, 53.02] | 0.0% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/r3-device/index.js | 1 | 25 | 39.11 [34.93, 42.41] | 51.57 [46.74, 54.29] | 0.0% | 0.882 [0.806, 0.971] | 0.998 [0.890, 1.10] | 0.0367 | 5/5 | +/-14.3% | **faster** |
| ui/first-input?lib=/bench/browser/builds/r3-phone/index.js | 1 | 25 | 38.16 [32.95, 41.55] | 49.29 [43.27, 49.85] | 0.0% | 0.861 [0.718, 0.941] | 0.954 [0.835, 1.01] | 0.0366 | 5/5 | +/-21.3% | **faster** |
| ui/first-input?lib=/bench/browser/builds/r3-phone/index.js #2 | 1 | 25 | 38.05 [34.92, 45.70] | 49.80 [46.28, 56.99] | 0.0% | 0.858 [0.815, 0.909] | 0.964 [0.877, 1.12] | 0.0366 | 5/5 | +/-8.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 233.3 | 296.0 | 529.0 | 22.23 | 105.2 | 35.29 | 4.28 | 2113.0 | 1.00 | 50.88 |
| ui/first-input?lib=/bench/browser/builds/r3-device/index.js | 245.3 | 201.0 | 339.0 | 17.93 | 72.40 | 38.90 | 5.39 | 4590.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/r3-phone/index.js | 248.8 | 201.0 | 339.0 | 17.68 | 71.47 | 38.20 | 5.40 | 4590.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/r3-phone/index.js #2 | 244.4 | 201.0 | 339.0 | 17.15 | 72.90 | 39.76 | 5.41 | 4590.0 | 1.00 | 53.24 |

Renderer used: ui/first-input?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/first-input?lib=/bench/browser/builds/r3-device/index.js: webgl2; ui/first-input?lib=/bench/browser/builds/r3-phone/index.js: webgl2; ui/first-input?lib=/bench/browser/builds/r3-phone/index.js #2: webgl2.

Machine load: calibration loop median 1.37 ms (min 0.985, max 1.72); host CPU busy median 21.7% (max 27.4%, includes the browser under test). Rounds over 1.25x the median calibration: 1.
