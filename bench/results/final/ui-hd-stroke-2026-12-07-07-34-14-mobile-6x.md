# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-07T07:34:14.364Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1200 | 0.420 [0.415, 0.420] | 1.20 [1.01, 1.22] | 9.8% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1 | 1200 | 0.600 [0.600, 0.605] | 1.41 [1.24, 1.60] | 6.2% | 1.43 [1.02, 1.47] | 1.18 [0.821, 1.79] | 0.0749 | 0/5 | +/-30.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 2868.0 | 42.00 | 95.00 | 14.11 | 101.4 | 538.7 | 3.10 | 612.0 | 1.00 | 51.54 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1398.5 | 0.00 | 21.00 | 0.00 | 37.51 | 331.1 | 3.57 | 627.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.60, max 1.63); host CPU busy median 18.1% (max 32.8%, includes the browser under test).

## res=2160, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1200 | 0.585 [0.585, 0.590] | 1.42 [1.24, 1.50] | 14.4% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1 | 1200 | 0.625 [0.620, 0.630] | 1.61 [1.43, 1.80] | 13.6% | 1.07 [1.05, 1.46] | 1.13 [0.888, 1.77] | 0.0734 | 0/5 | +/-26.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 10572.4 | 42.00 | 95.00 | 13.42 | 95.38 | 1104.1 | 4.07 | 615.0 | 2.00 | 111.8 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 3050.8 | 0.00 | 16.00 | 0.00 | 35.84 | 496.8 | 3.82 | 627.0 | 1.00 | 57.43 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.59, max 1.62); host CPU busy median 14.7% (max 16.0%, includes the browser under test).
