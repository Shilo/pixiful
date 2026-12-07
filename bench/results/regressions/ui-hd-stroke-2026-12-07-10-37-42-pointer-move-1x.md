# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-07T10:37:42.528Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1680 | 0.170 [0.165, 0.173] | 0.525 [0.480, 0.540] | 7.4% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js | 1 | 1680 | 0.185 [0.180, 0.190] | 0.490 [0.460, 0.525] | 10.3% | 1.09 [0.925, 1.23] | 0.933 [0.738, 1.30] | 0.717 | 2/7 | +/-22.8% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1680 | 0.140 [0.140, 0.150] | 0.425 [0.405, 0.445] | 5.5% | 0.824 [0.700, 1.16] | 0.810 [0.645, 1.15] | 0.363 | 6/7 | +/-43.6% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 1 | 1680 | 0.160 [0.155, 0.160] | 0.430 [0.410, 0.445] | 12.1% | 0.941 [0.775, 1.13] | 0.819 [0.615, 1.24] | 1.00 | 5/7 | +/-30.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 182.3 | 1.00 | 37.00 | 0.0770 | 11.80 | 89.77 | 3.54 | 501.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js | 181.8 | 1.00 | 37.00 | 0.0550 | 12.01 | 98.29 | 4.69 | 501.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 177.1 | 15.00 | 57.00 | 1.79 | 20.71 | 195.8 | 3.07 | 501.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 183.8 | 1.00 | 37.00 | 0.0600 | 11.11 | 79.30 | 3.54 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1: webgl2.

Machine load: calibration loop median 0.455 ms (min 0.450, max 0.630); host CPU busy median 22.5% (max 40.4%, includes the browser under test). Rounds over 1.25x the median calibration: 4, 5.

## res=2160, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1680 | 0.185 [0.180, 0.190] | 0.565 [0.550, 0.585] | 8.5% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js | 1 | 1680 | 0.175 [0.170, 0.185] | 0.575 [0.540, 0.610] | 5.5% | 0.946 [0.875, 1.14] | 1.02 [0.793, 1.25] | 1.00 | 5/7 | +/-21.0% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1680 | 0.150 [0.150, 0.155] | 0.330 [0.315, 0.350] | 7.9% | 0.811 [0.682, 0.886] | 0.584 [0.387, 0.819] | 0.108 | 7/7 | +/-20.6% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 1 | 1680 | 0.185 [0.180, 0.190] | 0.625 [0.585, 0.650] | 8.8% | 1.00 [0.805, 1.25] | 1.11 [0.843, 1.48] | 1.00 | 3/7 | +/-37.0% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 205.4 | 1.00 | 37.00 | 0.0640 | 12.12 | 135.1 | 4.87 | 501.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js | 203.2 | 1.00 | 37.00 | 0.0600 | 17.57 | 137.2 | 3.57 | 501.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 276.7 | 15.00 | 57.00 | 1.18 | 13.83 | 228.9 | 4.06 | 489.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 194.6 | 1.00 | 37.00 | 0.0930 | 13.19 | 147.4 | 4.85 | 501.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1: webgl2.

Machine load: calibration loop median 0.455 ms (min 0.445, max 1.09); host CPU busy median 29.5% (max 58.3%, includes the browser under test). Rounds over 1.25x the median calibration: 3.
