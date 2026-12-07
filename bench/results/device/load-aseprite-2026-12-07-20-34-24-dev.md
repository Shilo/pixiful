# Browser bench: load-aseprite

L6 Aseprite open and save, 1920x1080 x 4 layers

- Date: 2026-12-07T20:34:24.605Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9124): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## op="save", res=2160, layers=4, metric="gap"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 5960.1 [5249.8, 6344.1] | 6947.1 [6384.0, 7094.1] | 0.0% |  |  |  |  |  |  |
| load/aseprite?lib=/bench/browser/builds/r2/index.js | 1 | 18 | 182.6 [150.6, 203.7] | 271.2 [211.1, 276.2] | 0.0% | 0.0306 [0.0268, 0.0367] | 0.0390 [0.0329, 0.0391] | 0.0101 | 6/6 | +/-25.0% | **faster** |
| load/aseprite?lib=/bench/browser/builds/r3-device/index.js | 1 | 18 | 155.3 [135.3, 184.1] | 257.6 [190.1, 293.5] | 5.6% | 0.0261 [0.0228, 0.0319] | 0.0371 [0.0300, 0.0414] | 0.0101 | 6/6 | +/-27.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/aseprite?lib=/bench/browser/builds/ca0823c/index.js | 1132.7 | 0.00 | 0.00 | 0.00 | 0.00 | 1.53 | 2.98 | 541.0 | 7.00 | 19620.6 |
| load/aseprite?lib=/bench/browser/builds/r2/index.js | 967.7 | 0.00 | 0.00 | 0.00 | 0.00 | 34.59 | 3.03 | 559.0 | 8.00 | 868.5 |
| load/aseprite?lib=/bench/browser/builds/r3-device/index.js | 977.2 | 0.00 | 0.00 | 0.00 | 0.00 | 33.98 | 3.01 | 559.0 | 7.00 | 784.6 |

Renderer used: load/aseprite?lib=/bench/browser/builds/ca0823c/index.js: unset; load/aseprite?lib=/bench/browser/builds/r2/index.js: webgl2; load/aseprite?lib=/bench/browser/builds/r3-device/index.js: webgl2.

Machine load: calibration loop median 2.31 ms (min 1.03, max 6.27); host CPU busy median 42.1% (max 51.4%, includes the browser under test). Rounds over 1.25x the median calibration: 2.
