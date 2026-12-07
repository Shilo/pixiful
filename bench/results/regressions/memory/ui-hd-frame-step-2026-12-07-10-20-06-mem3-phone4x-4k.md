# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-07T10:20:06.101Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 4x, network none, viewport 390x844 @ dpr 3, touch screen
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=2160, frames=4, layers=1, pointer="touch", sample="shown", gap=400, deviceMemory=4

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js (baseline) | 4 | 48 | 33.59 [29.62, 36.37] | 49.50 [42.74, 70.70] | 6.3% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 4 | 48 | 29.30 [24.07, 31.29] | 43.21 [37.06, 74.26] | 2.1% | 0.872 [0.685, 1.08] | 0.873 [0.573, 1.65] | 1.00 | 3/6 | +/-38.7% | **no significant difference** |
| ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js | 4 | 48 | 29.69 [26.36, 33.11] | 42.29 [38.33, 50.17] | 0.0% | 0.884 [0.767, 1.11] | 0.854 [0.707, 0.973] | 1.00 | 3/6 | +/-30.3% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 1694.0 | 10.00 | 10.00 | 4.46 | 5.09 | 1711.5 | 3.25 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 1568.7 | 10.00 | 10.00 | 3.86 | 4.32 | 1651.7 | 3.43 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js | 1667.8 | 10.00 | 10.00 | 4.08 | 5.67 | 1689.5 | 3.48 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js: webgl2.

Machine load: calibration loop median 1.20 ms (min 1.02, max 1.39); host CPU busy median 85.8% (max 89.2%, includes the browser under test).

## res=2160, frames=4, layers=1, pointer="touch", sample="shown", gap=400, deviceMemory=2

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js (baseline) | 4 | 48 | 29.46 [27.48, 31.33] | 44.49 [38.99, 50.78] | 2.1% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 4 | 48 | 27.91 [26.24, 30.26] | 39.33 [35.77, 42.87] | 0.0% | 0.947 [0.856, 1.06] | 0.884 [0.694, 1.05] | 1.00 | 4/6 | +/-16.2% | **no significant difference** |
| ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js | 4 | 48 | 194.7 [187.9, 201.5] | 254.3 [219.3, 284.5] | 6.3% | 6.61 [5.91, 6.80] | 5.72 [4.21, 7.10] | 0.0203 | 0/6 | +/-10.6% | **slower** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js | 1575.9 | 10.00 | 10.00 | 3.49 | 3.88 | 1700.0 | 3.24 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2 | 1541.5 | 10.00 | 10.00 | 3.16 | 3.61 | 1419.6 | 3.23 | 520.0 | 0.00 | 0.00 |
| ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js | 1256.1 | 10.00 | 10.00 | 4.82 | 4.34 | 1419.1 | 3.04 | 520.0 | 0.00 | 0.00 |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/final/index.js: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/final/index.js #2: webgl2; ui/hd-frame-step?lib=/bench/browser/builds/mem3/index.js: webgl2.

Machine load: calibration loop median 1.19 ms (min 1.03, max 1.80); host CPU busy median 70.3% (max 86.4%, includes the browser under test). Rounds over 1.25x the median calibration: 3.
