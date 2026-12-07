# Browser bench: ui-hd-stroke

HD pencil strokes, 120 rAF-paced moves, full-coverage 1920x1080 / 3840x2160 document, 1 and 8 layers

- Date: 2026-12-07T10:44:12.502Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1680 | 0.685 [0.645, 0.780] | 2.03 [1.81, 2.31] | 8.6% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js | 1 | 1680 | 0.620 [0.615, 0.625] | 2.16 [1.71, 2.68] | 8.0% | 0.905 [0.772, 0.977] | 1.07 [0.745, 2.98] | 0.0626 | 6/7 | +/-18.3% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1680 | 0.610 [0.605, 0.615] | 2.81 [2.32, 4.00] | 10.1% | 0.891 [0.778, 0.946] | 1.39 [0.966, 3.47] | 0.0357 | 7/7 | +/-14.9% | **faster** |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 1 | 1680 | 0.690 [0.650, 0.775] | 3.45 [2.63, 5.58] | 8.9% | 1.01 [0.828, 1.14] | 1.70 [0.985, 3.60] | 1.00 | 3/7 | +/-25.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 948.7 | 0.00 | 15.00 | 0.00 | 61.47 | 397.1 | 3.57 | 627.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js | 918.1 | 0.00 | 16.00 | 0.00 | 60.10 | 480.0 | 4.73 | 627.0 | 1.00 | 54.55 |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1930.4 | 42.00 | 100.0 | 18.76 | 95.43 | 655.7 | 3.11 | 627.0 | 3.00 | 179.6 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 951.4 | 0.00 | 16.00 | 0.00 | 64.72 | 428.2 | 3.57 | 627.0 | 0.00 | 0.00 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1: webgl2.

Machine load: calibration loop median 1.01 ms (min 1.00, max 1.41); host CPU busy median 37.7% (max 50.0%, includes the browser under test). Rounds over 1.25x the median calibration: 5.

## res=2160, layers=8, pointer="touch"

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js (baseline) | 1 | 1680 | 0.800 [0.790, 0.805] | 1.51 [1.41, 1.62] | 3.7% |  |  |  |  |  |  |
| ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js | 1 | 1680 | 0.585 [0.580, 0.590] | 1.22 [1.19, 1.24] | 3.0% | 0.731 [0.704, 0.976] | 0.808 [0.709, 0.866] | 0.288 | 7/7 | +/-26.3% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 1 | 1680 | 0.430 [0.420, 0.450] | 1.25 [1.21, 1.42] | 8.3% | 0.537 [0.506, 0.772] | 0.828 [0.619, 0.992] | 0.160 | 7/7 | +/-35.3% | **no significant difference** |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 1 | 1680 | 0.610 [0.600, 0.620] | 1.42 [1.39, 1.60] | 6.7% | 0.762 [0.727, 1.01] | 0.944 [0.817, 1.10] | 1.00 | 4/7 | +/-26.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js | 2132.0 | 0.00 | 20.00 | 0.00 | 46.64 | 498.1 | 3.85 | 627.0 | 2.00 | 121.5 |
| ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js | 2161.3 | 0.00 | 20.00 | 0.00 | 32.65 | 368.7 | 4.09 | 627.0 | 0.00 | 0.00 |
| ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js | 6683.9 | 42.00 | 95.00 | 13.74 | 90.40 | 688.0 | 4.14 | 615.0 | 1.00 | 68.00 |
| ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1 | 2116.4 | 0.00 | 20.00 | 0.00 | 31.28 | 381.5 | 3.81 | 627.0 | 2.00 | 103.3 |

Renderer used: ui/hd-stroke?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/fix3/index.js: webgl2; ui/hd-stroke?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-stroke?lib=/bench/browser/builds/final/index.js&aa=1: webgl2.

Machine load: calibration loop median 1.02 ms (min 1.01, max 1.22); host CPU busy median 45.5% (max 59.4%, includes the browser under test).
