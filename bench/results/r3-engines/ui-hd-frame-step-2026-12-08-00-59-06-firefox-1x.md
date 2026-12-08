# Browser bench: ui-hd-frame-step

HD frame step through 4 full-coverage frames, 1 layer

- Date: 2026-12-08T00:59:06.961Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: firefox 159.0, headless, GPU preset `default`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar; WebGPU: no adapter
- Timer: cross-origin isolated true, resolution 20.00 us
- Design: 6 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 2 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## res=1080, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 96 | 34.54 [33.80, 35.72] | 49.07 [42.82, 57.21] | 7.3% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/r3-perf/index.js | 8 | 96 | 5.77 [5.52, 6.34] | 16.43 [15.49, 19.60] | 1.0% | 0.167 [0.162, 0.182] | 0.335 [0.221, 0.415] | 0.0101 | 6/6 | +/-8.9% | **faster** |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.12); host CPU busy median 33.5% (max 40.1%, includes the browser under test).

## res=2160, frames=4, layers=1, sample="shown", gap=400

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 8 | 96 | 91.09 [89.55, 95.11] | 138.2 [111.1, 161.9] | 8.3% |  |  |  |  |  |  |
| ui/hd-frame-step?lib=/bench/browser/builds/r3-perf/index.js | 8 | 96 | 14.74 [14.12, 15.94] | 38.90 [28.20, 43.03] | 9.4% | 0.162 [0.156, 0.171] | 0.282 [0.192, 0.374] | 0.0101 | 6/6 | +/-6.4% | **faster** |

Renderer used: ui/hd-frame-step?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/hd-frame-step?lib=/bench/browser/builds/r3-perf/index.js: webgl2.

Machine load: calibration loop median 0.980 ms (min 0.980, max 1.00); host CPU busy median 33.6% (max 38.1%, includes the browser under test).
