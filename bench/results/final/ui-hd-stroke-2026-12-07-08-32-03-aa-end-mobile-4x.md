# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-07T08:32:03.355Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1200 | 0.385 [0.385, 0.385] | 0.595 [0.590, 0.610] | 2.7% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js #2 | 1 | 1200 | 0.375 [0.375, 0.380] | 0.600 [0.575, 0.610] | 2.8% | 0.974 [0.564, 1.01] | 1.01 [0.951, 1.04] | 0.461 | 3/5 | +/-52.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 6322.4 | 42.00 | 90.00 | 7.63 | 52.59 | 580.1 | 4.21 | 615.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js #2 | 6332.3 | 42.00 | 90.00 | 7.84 | 50.21 | 581.0 | 4.13 | 615.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js #2: unset.

Machine load: calibration loop median 1.00 ms (min 1.00, max 1.00); host CPU busy median 18.4% (max 31.1%, includes the browser under test).
