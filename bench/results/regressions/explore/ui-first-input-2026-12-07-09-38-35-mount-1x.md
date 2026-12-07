# Browser bench: ui-first-input

B7 mount to first pencil input with the chunk cached (cold mount in metrics.coldMs)

- Date: 2026-12-07T09:38:35.594Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 8 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 5 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/first-input?lib=/bench/browser/builds/final/index.js (baseline) | 1 | 40 | 20.15 [19.19, 21.50] | 25.59 [22.38, 31.18] | 5.0% |  |  |  |  |  |  |
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 1 | 40 | 13.35 [13.10, 13.69] | 27.10 [15.40, 29.46] | 15.0% | 0.662 [0.621, 0.700] | 1.06 [0.559, 1.11] | 0.0272 | 7/8 | +/-8.9% | **faster** |
| ui/first-input?lib=/bench/browser/builds/base/index.js | 1 | 40 | 20.01 [19.13, 20.35] | 22.59 [22.17, 25.01] | 0.0% | 0.993 [0.889, 1.04] | 0.883 [0.715, 1.07] | 0.958 | 4/8 | +/-12.2% | **no significant difference** |
| ui/first-input?lib=/bench/browser/builds/cand3/index.js | 1 | 40 | 13.78 [13.15, 15.23] | 21.87 [17.39, 25.10] | 10.0% | 0.684 [0.625, 0.788] | 0.855 [0.608, 1.08] | 0.00408 | 8/8 | +/-18.0% | **faster** |
| ui/first-input?renderer=canvas2d&lib=/bench/browser/builds/cand3/index.js | 1 | 40 | 12.33 [12.06, 12.71] | 15.41 [13.73, 17.74] | 7.5% | 0.612 [0.561, 0.663] | 0.602 [0.444, 0.762] | 0.00376 | 8/8 | +/-12.6% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/first-input?lib=/bench/browser/builds/final/index.js | 102.6 | 91.00 | 126.0 | 6.85 | 25.66 | 28.83 | 4.61 | 3825.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/ca0823c/index.js | 92.27 | 136.0 | 246.0 | 8.12 | 32.13 | 21.27 | 4.04 | 3976.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/base/index.js | 101.8 | 91.00 | 126.0 | 6.53 | 25.12 | 28.39 | 4.61 | 3825.0 | 0.00 | 0.00 |
| ui/first-input?lib=/bench/browser/builds/cand3/index.js | 101.3 | 91.00 | 126.0 | 6.35 | 24.31 | 28.96 | 3.42 | 603.0 | 0.00 | 0.00 |
| ui/first-input?renderer=canvas2d&lib=/bench/browser/builds/cand3/index.js | 91.63 | 86.00 | 121.0 | 6.11 | 22.52 | 19.90 | 3.62 | 3880.0 | 0.00 | 0.00 |

Renderer used: ui/first-input?lib=/bench/browser/builds/final/index.js: webgl2; ui/first-input?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/first-input?lib=/bench/browser/builds/base/index.js: webgl2; ui/first-input?lib=/bench/browser/builds/cand3/index.js: webgl2; ui/first-input?renderer=canvas2d&lib=/bench/browser/builds/cand3/index.js: canvas2d.

Machine load: calibration loop median 0.445 ms (min 0.440, max 0.460); host CPU busy median 30.6% (max 42.0%, includes the browser under test).
