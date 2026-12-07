# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-07T09:53:28.245Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 12 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="gif", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 36 | 97.71 [94.09, 102.5] | 117.7 [107.2, 122.1] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/final/index.js | 1 | 36 | 95.60 [92.35, 99.86] | 116.1 [109.0, 120.3] | 0.0% | 0.978 [0.916, 1.04] | 0.986 [0.894, 1.11] | 1.00 | 8/12 | +/-9.1% | **no significant difference** |
| load/open-image?lib=/bench/browser/builds/final/index.js #2 | 1 | 36 | 97.86 [94.44, 100.7] | 108.3 [106.5, 114.0] | 0.0% | 1.00 [0.937, 1.05] | 0.920 [0.878, 1.04] | 1.00 | 6/12 | +/-8.8% | **no significant difference** |
| load/open-image?lib=/bench/browser/builds/mem2/index.js | 1 | 36 | 95.93 [92.79, 98.85] | 137.9 [111.3, 149.1] | 11.1% | 0.982 [0.929, 1.03] | 1.17 [0.883, 1.33] | 1.00 | 7/12 | +/-7.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | 411.1 | 25.00 | 53.00 | 1.34 | 8.15 | 90.28 | 2.47 | 513.0 | 4.00 | 328.9 |
| load/open-image?lib=/bench/browser/builds/final/index.js | 438.0 | 19.00 | 36.00 | 0.931 | 5.88 | 90.28 | 3.53 | 586.0 | 3.00 | 215.9 |
| load/open-image?lib=/bench/browser/builds/final/index.js #2 | 413.0 | 19.00 | 36.00 | 0.949 | 6.40 | 93.68 | 3.51 | 587.0 | 4.00 | 260.5 |
| load/open-image?lib=/bench/browser/builds/mem2/index.js | 411.2 | 19.00 | 36.00 | 0.938 | 6.05 | 90.47 | 3.51 | 586.0 | 3.00 | 220.3 |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/final/index.js: webgl2; load/open-image?lib=/bench/browser/builds/final/index.js #2: webgl2; load/open-image?lib=/bench/browser/builds/mem2/index.js: webgl2.

Machine load: calibration loop median 0.465 ms (min 0.445, max 0.970); host CPU busy median 53.4% (max 79.2%, includes the browser under test). Rounds over 1.25x the median calibration: 5, 9.
