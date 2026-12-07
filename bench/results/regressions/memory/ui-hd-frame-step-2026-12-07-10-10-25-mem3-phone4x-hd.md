# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-07T10:10:25.609Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, frames=4, layers=1, pointer="touch", sample="shown", gap=400, deviceMemory=1

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js (baseline) | 4 | 48 | 18.48 [15.80, 19.57] | 24.89 [23.56, 29.18] | 0.0% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 4 | 48 | 15.62 [14.33, 19.08] | 26.07 [23.43, 26.53] | 0.0% | 0.845 [0.778, 1.04] | 1.05 [0.908, 1.07] | 0.689 | 5/6 | +/-23.1% | **no significant difference** |
| ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js | 4 | 48 | 18.38 [16.23, 19.61] | 24.26 [22.53, 27.29] | 0.0% | 0.995 [0.898, 1.09] | 0.975 [0.815, 1.03] | 1.00 | 2/6 | +/-14.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 782.9 | 10.00 | 10.00 | 3.59 | 3.82 | 409.5 | 3.16 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 713.6 | 10.00 | 10.00 | 2.77 | 3.95 | 423.8 | 3.17 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js | 674.1 | 10.00 | 10.00 | 3.05 | 3.28 | 424.9 | 3.34 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js: webgl2.

Machine load: calibration loop median 1.04 ms (min 1.00, max 1.21); host CPU busy median 57.5% (max 60.9%, includes the browser under test).

## res=1080, frames=4, layers=1, pointer="touch", sample="shown", gap=400, deviceMemory=0.5

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js (baseline) | 4 | 48 | 20.68 [18.05, 22.45] | 30.11 [25.87, 34.79] | 2.1% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 4 | 48 | 20.96 [18.96, 22.97] | 29.49 [27.07, 32.82] | 0.0% | 1.01 [0.935, 1.32] | 0.979 [0.797, 1.23] | 0.757 | 2/6 | +/-27.6% | **no significant difference** |
| ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js | 4 | 48 | 58.30 [56.16, 61.93] | 71.23 [67.22, 78.76] | 0.0% | 2.82 [2.44, 3.55] | 2.37 [1.98, 2.96] | 0.0203 | 0/6 | +/-30.7% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 963.9 | 10.00 | 10.00 | 4.69 | 4.69 | 531.0 | 3.15 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 1110.4 | 10.00 | 10.00 | 4.96 | 5.20 | 556.2 | 3.12 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js | 1060.5 | 10.00 | 10.00 | 4.50 | 5.58 | 386.6 | 3.03 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js: webgl2.

Machine load: calibration loop median 1.20 ms (min 1.01, max 1.42); host CPU busy median 83.6% (max 85.5%, includes the browser under test).
