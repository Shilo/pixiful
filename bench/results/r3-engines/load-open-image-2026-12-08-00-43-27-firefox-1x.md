# Browser bench: load-open-image

L3 open an image file to the first complete frame

- Date: 2026-12-08T00:43:27.395Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x (setup at 1x), network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 3 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## format="png", res=1080

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 70.06 [67.15, 72.56] | 74.27 [72.67, 77.36] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 49.63 [48.55, 50.65] | 52.31 [50.84, 52.46] | 0.0% | 0.708 [0.679, 0.743] | 0.704 [0.675, 0.720] | 0.0203 | 6/6 | +/-6.6% | **faster** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.04); host CPU busy median 47.9% (max 54.1%, includes the browser under test).

## format="png", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 224.8 [220.6, 233.6] | 248.6 [237.9, 267.7] | 5.6% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 215.6 [206.1, 220.8] | 223.4 [221.1, 223.7] | 0.0% | 0.959 [0.897, 0.997] | 0.899 [0.825, 0.956] | 0.0306 | 5/6 | +/-7.9% | **faster** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 1.00 ms (min 0.980, max 1.02); host CPU busy median 54.5% (max 56.4%, includes the browser under test).

## format="gif", res=1080

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 41.57 [40.79, 43.65] | 50.27 [44.26, 50.68] | 11.1% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 34.66 [33.07, 35.67] | 38.51 [36.26, 39.00] | 0.0% | 0.834 [0.757, 0.872] | 0.766 [0.705, 0.906] | 0.0203 | 6/6 | +/-10.6% | **faster** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 52.2% (max 55.5%, includes the browser under test).

## format="gif", res=2160

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| load/open-image?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 1 | 18 | 124.3 [116.2, 126.9] | 135.9 [127.2, 142.4] | 0.0% |  |  |  |  |  |  |
| load/open-image?lib=/bench/browser/builds/r3-perf/index.js | 1 | 18 | 141.2 [137.0, 152.1] | 162.2 [153.6, 194.9] | 5.6% | 1.14 [1.12, 1.23] | 1.19 [1.10, 1.45] | 0.0203 | 0/6 | +/-7.1% | **slower** |

Renderer used: load/open-image?lib=/bench/browser/builds/ca0823c/index.js: unset; load/open-image?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.02); host CPU busy median 56.1% (max 73.2%, includes the browser under test).
