# Browser bench: load-mount-cold

L2 embedded element cold mount (reference network) to first pencil input, 256x256

- Date: 2026-12-07T19:58:19.961Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network reference
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## size=256

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 21 | 631.0 [622.8, 642.0] | 667.0 [650.6, 667.3] | 0.0% |  |  |  |  |  |  |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 1 | 21 | 618.1 [595.7, 627.6] | 643.3 [630.1, 646.0] | 0.0% | 0.980 [0.944, 1.01] | 0.964 [0.957, 0.983] | 0.0967 | 6/7 | +/-4.8% | **no significant difference** |
| load/mount-cold?lib=/bench/browser/builds/r3-device/index.js | 1 | 21 | 511.6 [502.6, 518.4] | 543.5 [521.5, 553.6] | 0.0% | 0.811 [0.784, 0.845] | 0.815 [0.784, 0.842] | 0.00433 | 7/7 | +/-5.5% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js | 0.455 | 139.0 | 243.0 | 18.24 | 113.2 | 47.84 | 4.98 | 2399.0 | 4.00 | 369.5 |
| load/mount-cold?lib=/bench/browser/builds/r2/index.js | 0.510 | 109.0 | 165.0 | 21.42 | 104.3 | 171.5 | 5.91 | 2431.0 | 5.00 | 736.7 |
| load/mount-cold?lib=/bench/browser/builds/r3-device/index.js | 0.445 | 109.0 | 168.0 | 10.97 | 50.93 | 258.3 | 6.21 | 2439.0 | 5.00 | 379.7 |

Renderer used: load/mount-cold?lib=/bench/browser/builds/ca0823c/index.js: unset; load/mount-cold?lib=/bench/browser/builds/r2/index.js: webgl2; load/mount-cold?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 1.70 ms (min 0.795, max 6.15); host CPU busy median 31.8% (max 46.2%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 7.
