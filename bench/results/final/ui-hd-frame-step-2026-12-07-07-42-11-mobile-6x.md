# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-07T07:42:11.812Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 6x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, frames=4, layers=1, sample="shown", gap=0

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 4 | 40 | 118.2 [114.4, 132.3] | 150.5 [133.7, 159.3] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 4 | 40 | 70.40 [66.09, 73.72] | 82.88 [80.78, 94.79] | 15.0% | 0.596 [0.539, 0.630] | 0.551 [0.510, 0.623] | 0.0487 | 5/5 | +/-11.8% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 914.8 | 96.00 | 144.0 | 29.94 | 106.2 | 724.0 | 2.80 | 526.0 | 8.00 | 883.6 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 815.3 | 10.00 | 10.00 | 3.65 | 4.04 | 423.5 | 3.45 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.59 ms (min 1.59, max 1.80); host CPU busy median 16.0% (max 26.0%, includes the browser under test).

## res=1080, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 4 | 40 | 123.3 [113.1, 135.3] | 155.3 [144.1, 167.4] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 4 | 40 | 21.79 [19.07, 23.42] | 26.27 [25.47, 28.91] | 0.0% | 0.177 [0.165, 0.182] | 0.169 [0.157, 0.186] | 0.0487 | 5/5 | +/-7.2% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 875.2 | 96.00 | 144.0 | 29.58 | 107.7 | 756.2 | 2.81 | 526.0 | 8.00 | 909.0 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 792.1 | 10.00 | 10.00 | 3.60 | 4.05 | 558.7 | 3.08 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.59 ms (min 1.59, max 1.62); host CPU busy median 14.5% (max 15.0%, includes the browser under test).

## res=2160, frames=4, layers=1, sample="shown", gap=0

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 4 | 40 | 316.7 [316.3, 317.5] | 371.7 [334.1, 449.8] | 35.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 4 | 40 | 246.6 [239.4, 255.0] | 283.5 [269.5, 299.8] | 0.0% | 0.779 [0.766, 0.788] | 0.763 [0.609, 0.895] | 0.0487 | 5/5 | +/-2.1% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 1949.9 | 96.00 | 144.0 | 31.48 | 108.4 | 2286.9 | 3.20 | 526.0 | 8.00 | 2565.0 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 1541.3 | 10.00 | 10.00 | 3.40 | 4.03 | 1582.8 | 3.40 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.59 ms (min 1.42, max 1.85); host CPU busy median 13.9% (max 18.2%, includes the browser under test).

## res=2160, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 4 | 40 | 366.4 [353.1, 375.1] | 488.7 [445.6, 525.0] | 12.5% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 4 | 40 | 28.76 [26.72, 34.78] | 287.8 [41.66, 289.0] | 12.5% | 0.0785 [0.0720, 0.0893] | 0.589 [0.0816, 0.704] | 0.0487 | 5/5 | +/-16.7% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 1982.6 | 96.00 | 144.0 | 35.22 | 119.6 | 2745.3 | 3.19 | 526.0 | 8.00 | 3241.0 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 1559.9 | 10.00 | 10.00 | 5.61 | 4.45 | 2342.9 | 3.18 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2.

Machine load: calibration loop median 1.60 ms (min 1.59, max 1.63); host CPU busy median 14.9% (max 22.8%, includes the browser under test).
