# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-07T22:10:44.475Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9511): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1200 | 0.400 [0.390, 0.405] | 0.685 [0.645, 0.716] | 2.9% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/r3-device/index.js | 1 | 1200 | 0.465 [0.455, 0.475] | 0.765 [0.750, 0.830] | 3.7% | 1.16 [1.12, 1.23] | 1.12 [1.08, 1.21] | 0.0366 | 0/5 | +/-6.7% | **slower** |
| ui/hd-stroke?lib=/bench/browser/builds/r3-phone/index.js | 1 | 1200 | 0.470 [0.460, 0.475] | 0.770 [0.760, 0.810] | 1.9% | 1.18 [1.15, 1.21] | 1.12 [1.09, 1.20] | 0.0366 | 0/5 | +/-3.4% | **slower** |
| ui/hd-stroke?lib=/bench/browser/builds/r3-phone/index.js #2 | 1 | 1200 | 0.475 [0.465, 0.485] | 0.790 [0.765, 0.825] | 2.5% | 1.19 [1.17, 1.22] | 1.15 [1.10, 1.25] | 0.0366 | 0/5 | +/-2.6% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1354.7 | 42.00 | 80.00 | 6.05 | 39.12 | 445.1 | 3.98 | 676.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/r3-device/index.js | 1331.5 | 0.00 | 15.00 | 0.00 | 23.05 | 306.7 | 4.59 | 646.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/r3-phone/index.js | 1321.7 | 0.00 | 14.00 | 0.00 | 24.06 | 306.4 | 4.27 | 648.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/r3-phone/index.js #2 | 1338.4 | 0.00 | 17.00 | 0.00 | 23.15 | 315.4 | 4.19 | 646.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/r3-device/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/r3-phone/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/r3-phone/index.js #2: webgl2.

Machine load: calibration loop median 1.30 ms (min 1.01, max 1.45); host CPU busy median 36.3% (max 56.3%, includes the browser under test).
