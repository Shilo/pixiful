# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T22:09:00.371Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9511): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network reference
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 15 | 637.6 [632.4, 642.7] | 658.6 [643.6, 658.9] | 6.7% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r3-device/index.js | 1 | 15 | 530.5 [509.7, 541.0] | 550.9 [540.2, 552.4] | 0.0% | 0.832 [0.795, 0.847] | 0.837 [0.821, 0.858] | 0.0366 | 5/5 | +/-4.6% | **faster** |
| load/mount-cold?lib=/bench/browser/builds/r3-phone/index.js | 1 | 15 | 522.5 [507.9, 532.5] | 546.8 [533.1, 557.9] | 0.0% | 0.819 [0.804, 0.829] | 0.830 [0.810, 0.867] | 0.0366 | 5/5 | +/-2.2% | **faster** |
| load/mount-cold?lib=/bench/browser/builds/r3-phone/index.js #2 | 1 | 15 | 526.9 [520.1, 535.8] | 544.7 [534.7, 548.5] | 6.7% | 0.826 [0.815, 0.840] | 0.827 [0.806, 0.852] | 0.0366 | 5/5 | +/-2.2% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.420 | 139.0 | 243.0 | 19.09 | 121.4 | 48.73 | 4.99 | 2399.0 | 4.00 | 375.2 |
| load/mount-cold?lib=/bench/browser/builds/r3-device/index.js | 0.425 | 109.0 | 168.0 | 12.75 | 59.72 | 247.6 | 6.46 | 2439.0 | 4.00 | 312.3 |
| load/mount-cold?lib=/bench/browser/builds/r3-phone/index.js | 0.575 | 109.0 | 168.0 | 13.80 | 71.66 | 252.0 | 6.50 | 2439.0 | 5.00 | 389.6 |
| load/mount-cold?lib=/bench/browser/builds/r3-phone/index.js #2 | 0.480 | 109.0 | 168.0 | 13.65 | 66.46 | 295.9 | 6.49 | 2439.0 | 6.00 | 427.6 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r3-device/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-phone/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-phone/index.js #2: webgl2.

Machine load: calibration loop median 0.915 ms (min 0.790, max 2.43); host CPU busy median 31.4% (max 38.9%, includes the browser under test). Rounds over 1.25x the median calibration: 1, 3.
