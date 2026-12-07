# Browser bench: ui-layer-visibility

B4 toggle layer visibility (eye click), 64x64 x 32 layers

- Date: 2026-12-07T14:34:20.522Z
- Host: win32 10.0.26300 x64, 13th Gen Intel(R) Core(TM) i7-13700K (24 logical), 31.7 GiB, Node v25.0.0
- Browser: chromium 159.0.8154.6, headless, GPU preset `hardware`, CPU throttle 1x, network none, viewport 1440x900 @ dpr 1
- WebGL2: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti (0x00002482) Direct3D11 vs_5_0 ps_5_0, D3D11); WebGPU: nvidia ampere
- Timer: cross-origin isolated true, resolution 5.00 us
- Design: 20 interleaved rounds (random order per round, fresh page per variant run), 1 warmup + 4 timed trials per variant per round, seed 1
- Verdict rule: Holm-adjusted Mann-Whitney p < 0.05 and the 95% bootstrap CI of the median ratio excludes 1; "equivalent" if that CI lies within +/-3%. Ratios are candidate / baseline (below 1 is faster).

## default parameters

| Variant | Iterations/trial | n | Median ms per sample [95% CI] | p95 [95% CI] | Outliers | Median ratio [95% CI] | p95 ratio | p (Holm) | Rounds faster | MDE | Verdict |
|---|---:|---:|---|---|---:|---|---|---:|---:|---:|---|
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js (baseline) | 16 | 1280 | 1.82 [1.80, 1.83] | 4.27 [3.86, 4.65] | 13.0% |  |  |  |  |  |  |
| ui/layer-visibility?lib=/bench/browser/builds/final/index.js | 16 | 1280 | 0.305 [0.305, 0.310] | 0.695 [0.650, 0.745] | 11.3% | 0.168 [0.165, 0.173] | 0.163 [0.134, 0.203] | 1.34e-7 | 20/20 | +/-3.5% | **faster** |
| ui/layer-visibility?lib=/bench/browser/builds/r2/index.js | 16 | 1280 | 0.315 [0.310, 0.315] | 0.730 [0.671, 0.760] | 10.5% | 0.174 [0.168, 0.179] | 0.171 [0.135, 0.212] | 1.34e-7 | 20/20 | +/-4.4% | **faster** |

Per-round medians during timed trials (CDP Performance metrics, long animation frames, setup):

| Variant | Setup ms | Layouts | Style recalcs | Layout ms | Style ms | Script ms | JS heap MiB | DOM nodes | LoAF count | LoAF ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js | 182.9 | 192.0 | 320.0 | 20.97 | 64.57 | 90.86 | 2.89 | 1858.0 | 0.00 | 0.00 |
| ui/layer-visibility?lib=/bench/browser/builds/final/index.js | 185.7 | 64.00 | 64.00 | 9.53 | 27.54 | 64.55 | 4.04 | 1684.0 | 0.00 | 0.00 |
| ui/layer-visibility?lib=/bench/browser/builds/r2/index.js | 187.3 | 64.00 | 64.00 | 10.10 | 30.24 | 64.51 | 4.11 | 1684.0 | 0.00 | 0.00 |

Renderer used: ui/layer-visibility?lib=/bench/browser/builds/ca0823c/index.js: unset; ui/layer-visibility?lib=/bench/browser/builds/final/index.js: webgl2; ui/layer-visibility?lib=/bench/browser/builds/r2/index.js: webgl2.

Machine load: calibration loop median 0.460 ms (min 0.445, max 0.775); host CPU busy median 28.8% (max 47.8%, includes the browser under test). Rounds over 1.25x the median calibration: 3, 5, 8.
