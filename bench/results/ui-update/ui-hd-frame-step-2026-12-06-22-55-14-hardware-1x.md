# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-06T22:55:14.131Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, frames=4, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 0.710 [0.680, 0.775] | 1.12 [1.00, 1.36] | 2.5% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 8 | 80 | 1.54 [1.50, 1.59] | 2.35 [1.98, 2.51] | 12.5% | 2.17 [1.79, 2.28] | 2.10 [1.41, 2.35] | 0.0477 | 0/5 | +/-19.0% | **slower** |
| ui/hd-frame-step?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 0.365 [0.355, 0.375] | 0.500 [0.476, 0.510] | 0.0% | 0.514 [0.410, 0.558] | 0.449 [0.376, 0.575] | 0.0477 | 5/5 | +/-24.6% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/integ/index.js | 211.0 | 32.00 | 32.00 | 3.17 | 7.75 | 136.9 | 2.92 | 566.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 214.5 | 96.00 | 128.0 | 4.12 | 11.37 | 214.0 | 3.28 | 550.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/ui-c/index.js | 198.5 | 20.00 | 20.00 | 1.44 | 1.42 | 137.6 | 2.89 | 518.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.565 ms (min 0.455, max 0.580); host CPU busy median 53.6% (max 63.1%, includes the browser under test).

## res=2160, frames=4, layers=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/integ/index.js (baseline) | 8 | 80 | 0.690 [0.670, 0.730] | 13.99 [13.70, 14.28] | 13.8% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 8 | 80 | 1.48 [1.46, 1.55] | 46.95 [1.92, 66.92] | 8.8% | 2.14 [2.02, 2.33] | 3.36 [0.135, 4.76] | 0.0477 | 0/5 | +/-10.8% | **slower** |
| ui/hd-frame-step?lib=/bench/browser/builds/ui-c/index.js | 8 | 80 | 0.380 [0.350, 0.410] | 1.64 [0.618, 13.44] | 10.0% | 0.551 [0.496, 0.735] | 0.117 [0.0719, 0.963] | 0.0477 | 5/5 | +/-32.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/integ/index.js | 358.9 | 32.00 | 32.00 | 3.01 | 7.39 | 445.3 | 2.85 | 566.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js | 393.4 | 96.00 | 128.0 | 3.87 | 11.01 | 753.2 | 2.60 | 550.0 | 8.00 | 465.7 |
| ui/hd-frame-step?lib=/bench/browser/builds/ui-c/index.js | 356.4 | 20.00 | 20.00 | 1.36 | 1.45 | 453.9 | 2.94 | 518.0 | 0.00 | 0.00 |

Machine load: calibration loop median 0.450 ms (min 0.445, max 0.460); host CPU busy median 48.0% (max 63.8%, includes the browser under test).
