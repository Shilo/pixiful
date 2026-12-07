# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-07T22:13:30.254Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 158.0.8127.107 over CDP (http://localhost:9511): the device's own GPU and CPU, viewport 448x867 @ dpr 2.25, network none
- WebGL2: ANGLE (ARM, Mali-G715, OpenGL ES 3.2); WebGPU: arm valhall
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 7 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="gif", res=1080

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 21 | 58.86 [54.77, 67.33] | 81.48 [68.49, 84.98] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 1 | 21 | 65.38 [64.15, 70.03] | 82.88 [75.81, 86.17] | 0.0% | 1.11 [0.988, 1.19] | 1.02 [0.924, 1.14] | 0.205 | 1/7 | +/-14.1% | **no significant difference** |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js | 1 | 21 | 61.93 [56.09, 65.13] | 70.02 [65.72, 85.20] | 4.8% | 1.05 [0.938, 1.11] | 0.859 [0.814, 1.05] | 1.00 | 4/7 | +/-12.5% | **no significant difference** |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js #2 | 1 | 21 | 70.49 [64.67, 74.86] | 85.23 [76.15, 86.99] | 0.0% | 1.20 [1.01, 1.29] | 1.05 [0.977, 1.17] | 0.639 | 2/7 | +/-19.6% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | 349.9 | 117.0 | 211.0 | 9.69 | 33.70 | 47.28 | 2.49 | 517.0 | 3.00 | 166.9 |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 366.0 | 55.00 | 102.0 | 5.26 | 20.37 | 47.66 | 3.16 | 532.0 | 2.00 | 104.7 |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js | 395.5 | 61.00 | 114.0 | 5.49 | 18.43 | 35.62 | 3.08 | 532.0 | 1.00 | 65.86 |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js #2 | 381.4 | 55.00 | 102.0 | 5.05 | 20.81 | 38.33 | 3.09 | 532.0 | 2.00 | 118.0 |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-device/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-phone/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-phone/index.js #2: webgl2.

Machine load: calibration loop median 1.40 ms (min 0.825, max 1.97); host CPU busy median 47.9% (max 56.4%, includes the browser under test). Rounds over 1.25x the median calibration: 6.

## format="gif", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 21 | 194.8 [184.4, 206.7] | 220.0 [212.9, 221.0] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 1 | 21 | 215.1 [211.9, 221.6] | 243.5 [221.9, 253.4] | 14.3% | 1.10 [1.05, 1.14] | 1.11 [1.01, 1.18] | 0.0130 | 0/7 | +/-6.2% | **slower** |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js | 1 | 21 | 189.0 [183.9, 207.7] | 228.0 [211.1, 239.4] | 0.0% | 0.970 [0.919, 1.05] | 1.04 [0.956, 1.12] | 1.00 | 3/7 | +/-10.1% | **no significant difference** |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js #2 | 1 | 21 | 198.4 [187.4, 203.4] | 214.5 [209.8, 228.6] | 0.0% | 1.02 [0.952, 1.05] | 0.975 [0.952, 1.07] | 1.00 | 4/7 | +/-7.1% | **no significant difference** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js | 697.0 | 117.0 | 208.0 | 9.62 | 34.67 | 153.9 | 2.56 | 516.0 | 3.00 | 455.2 |
| load/open-image?lib=/bench/browser/builds/r3-device/index.js | 763.8 | 54.00 | 113.0 | 5.50 | 35.45 | 165.5 | 3.61 | 624.0 | 3.00 | 348.1 |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js | 745.9 | 54.00 | 102.0 | 5.44 | 32.90 | 127.7 | 3.22 | 589.0 | 3.00 | 366.2 |
| load/open-image?lib=/bench/browser/builds/r3-phone/index.js #2 | 749.2 | 54.00 | 102.0 | 5.48 | 33.46 | 116.8 | 3.28 | 589.0 | 3.00 | 349.8 |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-device/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-phone/index.js: webgl2; load/open-image?lib=/bench/browser/builds/r3-phone/index.js #2: webgl2.

Machine load: calibration loop median 1.31 ms (min 0.910, max 1.81); host CPU busy median 53.3% (max 66.0%, includes the browser under test). Rounds over 1.25x the median calibration: 7.
