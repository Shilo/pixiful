# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-07T22:14:21.754Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 5 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="gif", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/r3-tip0/index.js (baseline) | 1 | 15 | 94.60 [91.55, 108.7] | 119.7 [106.1, 127.5] | 6.7% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js | 1 | 15 | 79.24 [72.98, 93.52] | 109.2 [92.35, 109.4] | 0.0% | 0.838 [0.785, 0.977] | 0.913 [0.793, 1.00] | 0.420 | 4/5 | +/-16.9% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/r3-tip0/index.js | 426.5 | 19.00 | 36.00 | 0.979 | 5.87 | 95.35 | 3.60 | 590.0 | 3.00 | 235.6 |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js | 408.4 | 19.00 | 35.00 | 0.837 | 7.07 | 58.82 | 3.07 | 532.0 | 4.00 | 240.0 |

Renderer used: load/open-image?lib=/bench/browser/builds/r3-tip0/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-phone/index.js: webgl2.

Machine load: calibration loop median 0.460 ms (min 0.450, max 0.925); host CPU busy median 54.6% (max 78.1%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 5.

## format="png", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/r3-tip0/index.js (baseline) | 1 | 15 | 190.2 [171.0, 207.6] | 218.7 [208.7, 228.3] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js | 1 | 15 | 169.8 [160.4, 185.6] | 190.6 [180.2, 199.7] | 0.0% | 0.893 [0.759, 1.05] | 0.871 [0.779, 0.970] | 0.420 | 4/5 | +/-26.4% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/r3-tip0/index.js | 466.4 | 19.00 | 47.00 | 0.992 | 13.45 | 141.6 | 3.51 | 532.0 | 3.00 | 187.6 |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js | 488.4 | 19.00 | 33.00 | 1.15 | 6.90 | 68.14 | 3.01 | 532.0 | 4.00 | 292.4 |

Renderer used: load/open-image?lib=/bench/browser/builds/r3-tip0/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-phone/index.js: webgl2.

Machine load: calibration loop median 0.510 ms (min 0.445, max 0.685); host CPU busy median 59.5% (max 69.4%, includes the browser under test). Rounds over 1.25x the median calibration: 2.
