# Browser bench: ui-pencil-stroke

B2 pencil stroke, 120 pointer moves per stroke, 64x64 x 8 layers, Layers panel open

- Date: 2026-12-07T20:00:20.182Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 2520 | 0.345 [0.340, 0.350] | 0.590 [0.575, 0.615] | 3.1% |  |  |  |  |  |  |
| ui/pencil-stroke?lib=/bench/browser/builds/r2/index.js | 1 | 2520 | 0.380 [0.370, 0.385] | 0.625 [0.610, 0.645] | 2.7% | 1.10 [1.06, 1.15] | 1.06 [1.02, 1.11] | 0.00409 | 0/7 | +/-6.0% | **slower** |
| ui/pencil-stroke?lib=/bench/browser/builds/r3-device/index.js | 1 | 2520 | 0.385 [0.380, 0.390] | 0.630 [0.620, 0.645] | 2.5% | 1.12 [1.08, 1.16] | 1.07 [1.03, 1.10] | 0.00409 | 0/7 | +/-5.0% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js | 298.6 | 76.00 | 209.0 | 12.05 | 106.4 | 308.0 | 3.54 | 814.0 | 0.00 | 0.00 |
| ui/pencil-stroke?lib=/bench/browser/builds/r2/index.js | 370.5 | 67.00 | 186.0 | 10.32 | 102.8 | 325.6 | 4.18 | 786.0 | 0.00 | 0.00 |
| ui/pencil-stroke?lib=/bench/browser/builds/r3-device/index.js | 334.9 | 67.00 | 185.0 | 10.07 | 102.5 | 331.0 | 4.22 | 790.0 | 0.00 | 0.00 |

Renderer used: ui/pencil-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/pencil-stroke?lib=/bench/browser/builds/r2/index.js: webgl2; ui/pencil-stroke?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.31 ms (min 0.760, max 1.84); host CPU busy median 42.4% (max 45.1%, includes the browser under test). Rounds over 1.25x the median calibration: 7.
