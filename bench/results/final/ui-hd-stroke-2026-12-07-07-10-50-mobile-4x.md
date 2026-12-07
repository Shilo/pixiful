# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-07T07:10:50.943Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1200 | 0.415 [0.412, 0.425] | 1.00 [0.840, 1.03] | 6.4% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1 | 1200 | 0.595 [0.590, 0.600] | 1.20 [1.06, 1.22] | 3.3% | 1.43 [1.35, 1.51] | 1.19 [1.01, 1.43] | 0.0223 | 0/5 | +/-8.0% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 2088.4 | 42.00 | 95.00 | 11.34 | 77.93 | 432.7 | 3.28 | 627.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1132.4 | 0.00 | 22.00 | 0.00 | 36.03 | 314.1 | 3.57 | 627.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.17); host CPU busy median 50.5% (max 56.9%, includes the browser under test).

## res=2160, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1200 | 0.390 [0.385, 0.395] | 1.81 [1.77, 2.00] | 7.3% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1 | 1200 | 0.410 [0.405, 0.415] | 1.82 [1.68, 2.01] | 9.2% | 1.05 [1.03, 1.11] | 1.01 [0.720, 1.35] | 0.0465 | 0/5 | +/-5.7% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 6679.1 | 42.00 | 86.00 | 8.10 | 53.82 | 750.7 | 4.15 | 615.0 | 1.00 | 51.62 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1966.8 | 0.00 | 15.00 | 0.00 | 22.94 | 347.3 | 3.84 | 627.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.990, max 1.00); host CPU busy median 12.6% (max 26.6%, includes the browser under test).
