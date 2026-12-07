# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-07T15:11:00.312Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1680 | 0.585 [0.580, 0.590] | 1.02 [1.01, 1.19] | 10.0% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1 | 1680 | 0.615 [0.615, 0.620] | 1.40 [1.22, 1.42] | 9.6% | 1.05 [1.04, 1.07] | 1.37 [1.01, 1.41] | 0.00754 | 0/7 | +/-1.9% | **slower** |
| ui/hd-stroke?lib=/bench/browser/builds/r2/index.js | 1 | 1680 | 0.610 [0.605, 0.610] | 1.20 [1.02, 1.21] | 6.2% | 1.04 [1.03, 1.05] | 1.18 [0.854, 1.24] | 0.00754 | 0/7 | +/-1.3% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 2999.1 | 42.00 | 97.00 | 16.80 | 109.5 | 533.9 | 3.26 | 627.0 | 2.00 | 120.1 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1992.0 | 0.00 | 22.00 | 0.00 | 41.27 | 370.6 | 3.62 | 627.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/r2/index.js | 2008.5 | 0.00 | 22.00 | 0.00 | 44.80 | 356.2 | 3.51 | 627.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 1.59 ms (min 1.59, max 1.61); host CPU busy median 26.2% (max 28.5%, includes the browser under test).

## res=2160, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 1680 | 0.605 [0.605, 0.605] | 1.21 [1.20, 1.40] | 8.3% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 1 | 1680 | 0.800 [0.800, 0.805] | 1.41 [1.40, 1.60] | 4.4% | 1.32 [1.31, 1.34] | 1.16 [0.875, 1.38] | 0.00754 | 0/7 | +/-1.3% | **slower** |
| ui/hd-stroke?lib=/bench/browser/builds/r2/index.js | 1 | 1680 | 0.620 [0.620, 0.620] | 1.21 [1.20, 1.24] | 7.6% | 1.02 [1.02, 1.31] | 1.00 [0.843, 1.18] | 0.00754 | 0/7 | +/-19.6% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 10288.0 | 42.00 | 98.00 | 15.68 | 112.7 | 1017.3 | 4.11 | 615.0 | 4.00 | 262.8 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 6132.0 | 0.00 | 15.00 | 0.00 | 41.02 | 534.4 | 3.88 | 627.0 | 2.00 | 115.0 |
| ui/hd-stroke?lib=/bench/browser/builds/r2/index.js | 6261.6 | 0.00 | 11.00 | 0.00 | 40.89 | 510.0 | 4.28 | 627.0 | 1.00 | 63.84 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.59, max 1.79); host CPU busy median 23.8% (max 26.3%, includes the browser under test).
